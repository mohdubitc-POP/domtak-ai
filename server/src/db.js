import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { DatabaseSync } from 'node:sqlite';
import { enqueuePostgresWrite } from './postgres.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DB_FILE = path.join(__dirname, '..', 'data', 'domtak.db');
const SCHEMA_FILE = path.join(__dirname, 'schema.sql');

fs.mkdirSync(path.dirname(DB_FILE), { recursive: true });

export const rawDb = new DatabaseSync(DB_FILE);

/**
 * Transparent Write-Through Proxy:
 * - Reads (`get`, `all`) execute synchronously on local SQLite (0ms latency).
 * - Writes (`run`) execute on local SQLite AND mirror live into Cloud SQL PostgreSQL (`domtak-pg`).
 */
export const db = {
  exec(sql) {
    return rawDb.exec(sql);
  },
  prepare(sql) {
    const stmt = rawDb.prepare(sql);
    const isWrite = /^\s*(INSERT|UPDATE|DELETE)\b/i.test(sql);
    if (!isWrite) return stmt;
    return {
      get: (...args) => stmt.get(...args),
      all: (...args) => stmt.all(...args),
      run: (...args) => {
        const res = stmt.run(...args);
        enqueuePostgresWrite(sql, args);
        return res;
      }
    };
  }
};

// Initialize relational schema
const schemaSql = fs.readFileSync(SCHEMA_FILE, 'utf-8');
db.exec(schemaSql);

// Safe migration: add hls_url and creative_media_url columns if upgrading existing domtak.db
try {
  db.exec('ALTER TABLE tracks ADD COLUMN hls_url TEXT');
} catch {}
try {
  db.exec('ALTER TABLE ad_campaigns ADD COLUMN creative_media_url TEXT');
} catch {}
try {
  db.exec('ALTER TABLE tracks ADD COLUMN media_sha256 TEXT');
} catch {}
try {
  db.exec("ALTER TABLE play_events ADD COLUMN listener_name TEXT NOT NULL DEFAULT 'Listener'");
} catch {}
try {
  db.exec("ALTER TABLE play_events ADD COLUMN country TEXT NOT NULL DEFAULT 'Global'");
} catch {}
try {
  db.exec("ALTER TABLE tracks ADD COLUMN category TEXT NOT NULL DEFAULT 'Music Video'");
} catch {}

// Global DDEX / IFPI Music Standard: Albums & EPs table (UPC/Catalog at Release level, unique ISRC per track/video)
db.exec(`
  CREATE TABLE IF NOT EXISTS albums (
    id TEXT PRIMARY KEY,
    artist_id TEXT NOT NULL,
    artist_name TEXT NOT NULL,
    title TEXT NOT NULL,
    release_type TEXT NOT NULL DEFAULT 'Album',
    upc_code TEXT NOT NULL,
    catalog_number TEXT NOT NULL,
    cover_url TEXT,
    genre TEXT NOT NULL DEFAULT 'Pop',
    release_year INTEGER NOT NULL DEFAULT 2026,
    description TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );
`);
try {
  db.exec('ALTER TABLE tracks ADD COLUMN album_id TEXT');
} catch {}
try {
  db.exec('ALTER TABLE tracks ADD COLUMN track_number INTEGER NOT NULL DEFAULT 1');
} catch {}
try {
  db.exec("ALTER TABLE artists ADD COLUMN vocal_signature_prompt TEXT NOT NULL DEFAULT ''");
} catch {}

// Global Music Credits Table (Lyricist, Composer, Producer/Arranger, AI Creative Director, Mixing/Mastering)
db.exec(`
  CREATE TABLE IF NOT EXISTS track_credits (
    id TEXT PRIMARY KEY,
    track_id TEXT NOT NULL,
    role TEXT NOT NULL,
    person_name TEXT NOT NULL,
    contribution_note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );
`);

// Lyria 3 Music Generation Studio: Reusable Musical Style Presets + Generated Songs History
db.exec(`
  CREATE TABLE IF NOT EXISTS lyria_style_presets (
    id TEXT PRIMARY KEY,
    artist_id TEXT,
    name TEXT NOT NULL,
    genre TEXT NOT NULL DEFAULT 'Arabic Pop',
    mood TEXT NOT NULL DEFAULT 'Emotional & Cinematic',
    bpm INTEGER NOT NULL DEFAULT 100,
    vocal_profile TEXT NOT NULL DEFAULT 'warm_female',
    instruments_json TEXT NOT NULL DEFAULT '[]',
    instrumental_only INTEGER NOT NULL DEFAULT 0,
    negative_prompt TEXT NOT NULL DEFAULT '',
    style_prompt TEXT NOT NULL DEFAULT '',
    is_default INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS lyria_song_generations (
    id TEXT PRIMARY KEY,
    artist_id TEXT NOT NULL,
    artist_name TEXT NOT NULL,
    title TEXT NOT NULL,
    model_id TEXT NOT NULL DEFAULT 'lyria-3-pro-preview',
    style_preset_id TEXT,
    prompt_compiled TEXT NOT NULL,
    lyrics TEXT NOT NULL DEFAULT '',
    negative_prompt TEXT NOT NULL DEFAULT '',
    instrumental_only INTEGER NOT NULL DEFAULT 0,
    duration_sec INTEGER NOT NULL DEFAULT 120,
    audio_url TEXT,
    status TEXT NOT NULL DEFAULT 'queued',
    vault_state TEXT NOT NULL DEFAULT 'draft',
    pinned INTEGER NOT NULL DEFAULT 0,
    expires_at TEXT,
    error_message TEXT,
    created_at TEXT NOT NULL
  );
`);

// Safe additive migration for existing SQLite databases (Draft Vault columns on lyria_song_generations + Studio KYB columns on kyc_verifications)
for (const colSql of [
  `ALTER TABLE lyria_song_generations ADD COLUMN vault_state TEXT NOT NULL DEFAULT 'draft'`,
  `ALTER TABLE lyria_song_generations ADD COLUMN pinned INTEGER NOT NULL DEFAULT 0`,
  `ALTER TABLE lyria_song_generations ADD COLUMN expires_at TEXT`,
  `ALTER TABLE lyria_song_generations ADD COLUMN cover_url TEXT`,
  `ALTER TABLE kyc_verifications ADD COLUMN entity_type TEXT NOT NULL DEFAULT 'creator'`,
  `ALTER TABLE kyc_verifications ADD COLUMN company_legal_name TEXT NOT NULL DEFAULT ''`,
  `ALTER TABLE kyc_verifications ADD COLUMN company_domain TEXT NOT NULL DEFAULT ''`,
  `ALTER TABLE kyc_verifications ADD COLUMN corporate_email TEXT NOT NULL DEFAULT ''`,
  `ALTER TABLE kyc_verifications ADD COLUMN commercial_reg_number TEXT NOT NULL DEFAULT ''`,
  `ALTER TABLE kyc_verifications ADD COLUMN tax_id TEXT NOT NULL DEFAULT ''`,
  `ALTER TABLE kyc_verifications ADD COLUMN isrc_prefix TEXT NOT NULL DEFAULT ''`,
  `ALTER TABLE kyc_verifications ADD COLUMN representative_role TEXT NOT NULL DEFAULT ''`,
  `ALTER TABLE kyc_verifications ADD COLUMN verified_email TEXT NOT NULL DEFAULT ''`,
  `ALTER TABLE kyc_verifications ADD COLUMN two_fa_method TEXT NOT NULL DEFAULT ''`,
  `ALTER TABLE kyc_verifications ADD COLUMN two_fa_phone TEXT NOT NULL DEFAULT ''`,
  `ALTER TABLE transactions ADD COLUMN track_isrc TEXT NOT NULL DEFAULT ''`,
  `ALTER TABLE transactions ADD COLUMN whitelist_tiktok TEXT NOT NULL DEFAULT ''`,
  `ALTER TABLE transactions ADD COLUMN whitelist_instagram TEXT NOT NULL DEFAULT ''`,
  `ALTER TABLE transactions ADD COLUMN whitelist_facebook TEXT NOT NULL DEFAULT ''`
]) {
  try {
    db.exec(colSql);
  } catch {
    // column already exists
  }
}

function seedIfEmpty() {
  const row = db.prepare('SELECT COUNT(*) AS cnt FROM artists').get();
  if (row && row.cnt > 0) return;

  const now = new Date().toISOString();

  // Seed Label first (for foreign key reference)
  const insertArtist = db.prepare(`
    INSERT INTO artists (
      id, owner_user_id, name, handle, account_type, label_id, bio, avatar_gradient,
      genre, followers_count, monthly_listeners, verification_status, external_identity_id,
      royalty_balance_usd, tips_balance_usd, licenses_balance_usd, paid_out_usd, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insertArtist.run(
    'label-mirage',
    null,
    'Mirage AI Records',
    '@mirage.records',
    'ai_label',
    null,
    'Next-gen AI music label managing original virtual artists across MENA, Europe & US.',
    'from-indigo-600 via-purple-700 to-pink-600',
    'Multi-Genre Label',
    34100,
    119600,
    'pending_link',
    null,
    3390.75,
    1405.0,
    2340.0,
    1200.0,
    now
  );

  insertArtist.run(
    'artist-nova',
    null,
    'NOVA-9',
    '@nova9.ai',
    'ai_persona',
    'label-mirage',
    'Cyber-synth vocalist crafted for late-night drives. 100% original synthetic voice.',
    'from-violet-600 via-fuchsia-600 to-cyan-500',
    'Pop',
    14820,
    48200,
    'pending_link',
    null,
    1240.5,
    485.0,
    890.0,
    400.0,
    now
  );

  insertArtist.run(
    'artist-layla',
    null,
    'Layla Al-Noor AI',
    '@layla.synth',
    'ai_persona',
    'label-mirage',
    'Neo-Arabic electronic & desert ambient soundscapes. Commercial rights cleared.',
    'from-amber-500 via-orange-600 to-rose-600',
    'Arabic Electronic',
    22350,
    71400,
    'pending_link',
    null,
    2150.25,
    920.0,
    1450.0,
    800.0,
    now
  );

  insertArtist.run(
    'artist-kairo',
    null,
    'Kairo Pulse',
    '@kairopulse',
    'ai_persona',
    null,
    'Independent AI producer blending lo-fi beats, chillwave, and cinematic basslines.',
    'from-emerald-500 via-teal-600 to-sky-600',
    'Lo-Fi / Chill',
    9410,
    31900,
    'pending_link',
    null,
    780.0,
    310.0,
    620.0,
    250.0,
    now
  );

  // Seed Releases
  const insertRelease = db.prepare(`
    INSERT INTO releases (id, artist_id, title, release_type, cover_url, cover_gradient, upc_code, copyright_line, genre, language, release_date, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insertRelease.run('rel-1', 'artist-nova', 'Neon Horizon', 'Single', '/images/nova-cover.jpg', 'from-violet-600 via-indigo-700 to-cyan-500', 'DT-UPC-2026-0001', '℗ 2026 Mirage AI Records', 'Pop', 'English', '2026-12-01', now);
  insertRelease.run('rel-2', 'artist-layla', 'Desert Synth Mirage', 'Single', '/images/layla-cover.jpg', 'from-amber-500 via-red-600 to-purple-800', 'DT-UPC-2026-0002', '℗ 2026 Mirage AI Records', 'Arabic Electronic', 'Arabic', '2026-12-03', now);
  insertRelease.run('rel-3', 'artist-kairo', 'Midnight Highway Drive', 'Single', '/images/kairo-cover.jpg', 'from-emerald-500 via-cyan-700 to-slate-900', 'DT-UPC-2026-0003', '℗ 2026 Kairo Pulse', 'Lo-Fi / Chill', 'Instrumental', '2026-12-04', now);

  // Seed Tracks
  const insertTrack = db.prepare(`
    INSERT INTO tracks (
      id, release_id, artist_id, artist_name, title, genre, release_type, language, explicit, isrc,
      duration_sec, audio_url, video_url, hls_url, has_video, cover_url, cover_gradient, plays_count, likes_count,
      is_ai_generated, tool_used, human_contribution, commercial_rights_confirmed, originality_check_passed,
      license_price_usd, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insertTrack.run(
    'track-1', 'rel-1', 'artist-nova', 'NOVA-9', 'Neon Horizon (Car Mix)', 'Pop', 'Single', 'English', 0, 'DT-AI-26-00101',
    24, '/api/stream/audio/neon-horizon.mp3', '/api/stream/video/neon-horizon.mp4', '/api/stream/hls/neon-horizon/master.m3u8', 1, '/images/nova-cover.jpg',
    'from-violet-600 via-indigo-700 to-cyan-500', 18420, 2140, 1, 'Original Synthetic Pipeline',
    'Lyrics & Mastering by Creator', 1, 1, 29, '2026-12-01T14:20:00Z'
  );

  insertTrack.run(
    'track-2', 'rel-2', 'artist-layla', 'Layla Al-Noor AI', 'Desert Synth Mirage', 'Arabic Electronic', 'Single', 'Arabic', 0, 'DT-AI-26-00102',
    24, '/api/stream/audio/desert-synth.mp3', '/api/stream/video/desert-synth.mp4', '/api/stream/hls/desert-synth/master.m3u8', 1, '/images/layla-cover.jpg',
    'from-amber-500 via-red-600 to-purple-800', 29850, 4310, 1, 'Hybrid Vocal Synth',
    'Arabic Lyrics & Arrangement', 1, 1, 39, '2026-12-03T18:10:00Z'
  );

  insertTrack.run(
    'track-3', 'rel-3', 'artist-kairo', 'Kairo Pulse', 'Midnight Highway Drive', 'Lo-Fi / Chill', 'Single', 'Instrumental', 0, 'DT-AI-26-00103',
    24, '/api/stream/audio/midnight-drive.mp3', '/api/stream/video/midnight-drive.mp4', '/api/stream/hls/midnight-drive/master.m3u8', 1, '/images/kairo-cover.jpg',
    'from-emerald-500 via-cyan-700 to-slate-900', 12190, 1580, 1, 'Generative Beat Engine',
    'Arrangement & Stem Mixing', 1, 1, 19, '2026-12-04T20:00:00Z'
  );

  // Seed Royalty Splits
  const insertSplit = db.prepare(`
    INSERT INTO royalty_splits (id, track_id, recipient_name, recipient_email, role_label, share_percent, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  insertSplit.run('sp-1', 'track-1', 'NOVA-9 Creator', 'nova@domtak.ai', 'Primary Creator', 70, now);
  insertSplit.run('sp-2', 'track-1', 'Mirage AI Records', 'finance@mirage.ai', 'Record Label', 30, now);
  insertSplit.run('sp-3', 'track-2', 'Layla Studio', 'layla@domtak.ai', 'Lyrics & Vocal Director', 65, now);
  insertSplit.run('sp-4', 'track-2', 'Mirage AI Records', 'finance@mirage.ai', 'Record Label', 35, now);
  insertSplit.run('sp-5', 'track-3', 'Kairo Pulse', 'kairo@domtak.ai', 'Independent Producer', 100, now);

  // Seed Comments
  const insertComment = db.prepare(`
    INSERT INTO comments (id, track_id, user_id, author_name, body, timestamp_sec, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  insertComment.run('cmt-1', 'track-1', null, 'Tariq M.', 'Sounds insane in Car Mode on the highway!', 6, '2026-12-04T19:00:00Z');
  insertComment.run('cmt-2', 'track-2', null, 'Sara K.', 'Love the Arabic synth drop here — licensed it for my YouTube channel.', 12, '2026-12-05T11:20:00Z');

  // Seed Transactions
  const insertTx = db.prepare(`
    INSERT INTO transactions (id, type, track_id, track_title, artist_id, buyer_user_id, buyer_name, amount_usd, creator_share_usd, platform_fee_usd, license_certificate_id, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertTx.run('tx-1', 'sync_license', 'track-2', 'Desert Synth Mirage', 'artist-layla', null, 'Oasis Gaming Studio', 39, 33.15, 5.85, 'DT-LIC-9081A', '2026-12-04T11:30:00Z');
  insertTx.run('tx-2', 'fan_tip', 'track-1', 'Neon Horizon (Car Mix)', 'artist-nova', null, 'Tariq M.', 10, 9.0, 1.0, null, '2026-12-05T09:15:00Z');
}

function seedAdsIfEmpty() {
  const row = db.prepare('SELECT COUNT(*) AS cnt FROM ad_campaigns').get();
  if (row && row.cnt > 0) return;
  const now = new Date().toISOString();

  const insertAd = db.prepare(`
    INSERT INTO ad_campaigns (
      id, advertiser_name, campaign_title, ad_format, target_genre, target_country,
      budget_usd, cpm_usd, impressions, clicks, click_url, creative_headline, creative_media_url, status, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?)
  `);

  insertAd.run(
    'camp-1',
    'SonicAI Studio',
    'Car-Mode Audio Spot — AI Mastering',
    'audio_car',
    'All',
    'Global',
    500,
    5.5,
    14200,
    412,
    'https://domtak.ai/pro',
    'Master your AI vocals in 10 seconds — try SonicAI Pro free.',
    '/api/stream/ads/demo-audio-ad.mp3',
    now
  );

  insertAd.run(
    'camp-2',
    'Riyadh EV Motors',
    'Full HD Pre-Roll — Electric Drive',
    'video_preroll',
    'Arabic Electronic',
    'Saudi Arabia',
    1200,
    9.0,
    28450,
    980,
    'https://domtak.ai/ads',
    'Built for quiet roads & pure sound — test drive the 2027 EV.',
    '/api/stream/ads/demo-video-ad.mp4',
    now
  );

  db.prepare(`
    INSERT OR IGNORE INTO ad_api_keys (id, partner_name, api_key, requests_count, created_at)
    VALUES ('key-demo-1', 'DomTak Partner DSP Demo', 'dt_ad_live_demo_8842a9f1c0', 124, ?)
  `).run(now);
}

function seedPlayEventsIfEmpty() {
  const row = db.prepare('SELECT COUNT(*) AS cnt FROM play_events').get();
  if (row && row.cnt >= 10) return;

  const samples = [
    ['pe-s1', 'track-2', 'خالد العتيبي', 'Saudi Arabia', 'video', '2026-12-06T07:10:00Z'],
    ['pe-s2', 'track-2', 'سارة المنصور', 'Saudi Arabia', 'car_mode', '2026-12-06T07:12:00Z'],
    ['pe-s3', 'track-1', 'Liam Carter', 'United States', 'audio', '2026-12-06T07:15:00Z'],
    ['pe-s4', 'track-1', 'Omar Al-Harbi', 'United Arab Emirates', 'video', '2026-12-06T07:18:00Z'],
    ['pe-s5', 'track-3', 'Hannah Weber', 'Germany', 'audio', '2026-12-06T07:20:00Z'],
    ['pe-s6', 'track-2', 'طارق الحسن', 'Jordan', 'car_mode', '2026-12-06T07:22:00Z'],
    ['pe-s7', 'track-1', 'Nora Al-Thani', 'Qatar', 'video', '2026-12-06T07:25:00Z'],
    ['pe-s8', 'track-3', 'يوسف المصري', 'Egypt', 'audio', '2026-12-06T07:28:00Z'],
    ['pe-s9', 'track-2', 'فهد الدوسري', 'Saudi Arabia', 'video', '2026-12-06T07:30:00Z'],
    ['pe-s10', 'track-1', 'Emma Brooks', 'United Kingdom', 'audio', '2026-12-06T07:32:00Z'],
    ['pe-s11', 'track-3', 'أحمد السالم', 'United Arab Emirates', 'car_mode', '2026-12-06T07:35:00Z'],
    ['pe-s12', 'track-2', 'David Kim', 'United States', 'video', '2026-12-06T07:38:00Z']
  ];

  const ins = db.prepare(`
    INSERT OR IGNORE INTO play_events (id, track_id, user_id, listener_name, country, mode, created_at)
    VALUES (?, ?, NULL, ?, ?, ?, ?)
  `);
  for (const s of samples) ins.run(...s);
}

function seedContentEcosystemIfEmpty() {
  const now = new Date().toISOString();

  // 1. Seed Non-Music AI Originals into tracks (Comedy Sketches, AI Documentary, AI Short Film, AI Podcast)
  const insertOriginal = db.prepare(`
    INSERT OR IGNORE INTO tracks (
      id, release_id, artist_id, artist_name, title, genre, category, release_type, language, explicit, isrc,
      duration_sec, audio_url, video_url, hls_url, has_video, cover_url, cover_gradient, plays_count, likes_count,
      is_ai_generated, tool_used, human_contribution, commercial_rights_confirmed, originality_check_passed,
      license_price_usd, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insertOriginal.run(
    'orig-comedy-1', 'rel-1', 'artist-kairo', 'Kairo Studio AI', 'مقابلة عمل مع روبوت في 2030 — سكتش كوميدي', 'Comedy', 'AI Comedy Sketches',
    'Single', 'Arabic', 0, 'DT-AI-26-00201', 24, '/api/stream/audio/midnight-drive.mp3', '/api/stream/video/midnight-drive.mp4',
    '/api/stream/hls/midnight-drive/master.m3u8', 1, '/images/kairo-cover.jpg', 'from-amber-500 via-orange-600 to-rose-600',
    19420, 3120, 1, 'DomTak Comedy Pipeline', 'Script, Voices & Timing by Creator', 1, 1, 49, '2026-12-05T14:00:00Z'
  );

  insertOriginal.run(
    'orig-doc-1', 'rel-2', 'label-mirage', 'Mirage AI Docs', 'كيف غيّر الذكاء الاصطناعي مدن المستقبل — وثائقي AI', 'Documentary', 'AI Documentary',
    'Single', 'Arabic', 0, 'DT-AI-26-00202', 24, '/api/stream/audio/desert-synth.mp3', '/api/stream/video/desert-synth.mp4',
    '/api/stream/hls/desert-synth/master.m3u8', 1, '/images/hero-stage.jpg', 'from-cyan-600 via-blue-700 to-indigo-900',
    27650, 4890, 1, 'Cinematic AI Documentary Engine', 'Research, Narration & Editing', 1, 1, 79, '2026-12-05T16:30:00Z'
  );

  insertOriginal.run(
    'orig-film-1', 'rel-1', 'artist-nova', 'NOVA-9 Studios', 'الرسالة الأخيرة من المريخ — فيلم AI قصير', 'Sci-Fi Cinema', 'AI Short Film',
    'Single', 'Arabic', 0, 'DT-AI-26-00203', 24, '/api/stream/audio/neon-horizon.mp3', '/api/stream/video/neon-horizon.mp4',
    '/api/stream/hls/neon-horizon/master.m3u8', 1, '/images/nova-cover.jpg', 'from-violet-600 via-fuchsia-700 to-slate-900',
    15890, 2740, 1, 'AI Cinema Pipeline', 'Screenplay & Direction by Creator', 1, 1, 99, '2026-12-05T19:00:00Z'
  );

  insertOriginal.run(
    'orig-podcast-1', 'rel-2', 'artist-layla', 'Layla Al-Noor AI', 'بودكاست دُم تَك: مستقبل الفنانين الافتراضيين', 'Podcast', 'Podcast & Talk',
    'Single', 'Arabic', 0, 'DT-AI-26-00204', 24, '/api/stream/audio/desert-synth.mp3', '/api/stream/video/desert-synth.mp4',
    '/api/stream/hls/desert-synth/master.m3u8', 1, '/images/layla-cover.jpg', 'from-emerald-600 via-teal-700 to-zinc-900',
    11240, 1650, 1, 'Hybrid Studio Podcast', 'Live Interview & Hosting', 1, 1, 29, '2026-12-06T08:00:00Z'
  );

  // 2. Seed Taks (Vertical Short Videos 9:16)
  const takCount = db.prepare('SELECT COUNT(*) AS cnt FROM short_videos').get();
  if (!takCount || takCount.cnt === 0) {
    const insertTak = db.prepare(`
      INSERT INTO short_videos (
        id, creator_id, creator_name, title, title_ar, caption, caption_ar, video_url, hls_url, poster_url,
        category, mood, language, tags, linked_track_id, linked_series_id, duration_sec, views_count, likes_count, replays_count, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    insertTak.run(
      'tak-1', 'artist-kairo', 'Kairo Studio AI',
      'AI Job Interview Gone Wrong', 'لما الروبوت يعملك مقابلة عمل 😂',
      'Comedy sketch: When your AI interviewer asks for 10 years of prompt experience.',
      'سكتش كوميدي: لما الروبوت يطلب منك خبرة 10 سنوات في تقنية نزلت مبارح!',
      '/api/stream/video/midnight-drive.mp4', '/api/stream/hls/midnight-drive/master.m3u8', '/images/kairo-cover.jpg',
      'AI Comedy Sketches', 'Funny', 'Arabic', 'comedy,sketches,ai,funny,office',
      'orig-comedy-1', null, 24, 48200, 6420, 1890, now
    );

    insertTak.run(
      'tak-2', 'label-mirage', 'Mirage AI Docs',
      '60 Seconds Inside Smart Cities 2050', 'مدن المستقبل في 60 ثانية — وثائقي AI',
      'Quick AI documentary preview exploring autonomous energy skylines.',
      'لقطة من وثائقي مدن 2050: كيف ستعمل المدن الذكية بالطاقة النظيفة؟',
      '/api/stream/video/desert-synth.mp4', '/api/stream/hls/desert-synth/master.m3u8', '/images/hero-stage.jpg',
      'AI Documentary', 'Educational', 'Arabic', 'documentary,future,cities,science,ai',
      'orig-doc-1', null, 24, 62100, 8910, 2450, now
    );

    insertTak.run(
      'tak-3', 'artist-nova', 'NOVA-9',
      'Neon Horizon — Drop Moment', 'لحظة الدروب في أغنية Neon Horizon 🔥',
      'Behind the virtual stage drop — tap to play the full track.',
      'أقوى 20 ثانية من المسرح الافتراضي — اضغط للاستماع للأغنية الكاملة.',
      '/api/stream/video/neon-horizon.mp4', '/api/stream/hls/neon-horizon/master.m3u8', '/images/nova-cover.jpg',
      'Music Video', 'Energetic', 'English', 'music,synth,concert,live,nova',
      'track-1', null, 24, 53400, 7120, 3100, now
    );

    insertTak.run(
      'tak-4', 'artist-nova', 'NOVA-9 Studios',
      'Echoes of Orbit 2099 — Episode 1 Teaser', 'إعلان الحلقة الأولى — مسلسل صدى المدار 2099',
      'The signal from Sector 9 was never meant to be decoded.',
      'الإشارة اللي وصلت من المدار 9 غيرت كل شيء… شاهد الحلقة الأولى الآن.',
      '/api/stream/video/neon-horizon.mp4', '/api/stream/hls/neon-horizon/master.m3u8', '/images/nova-cover.jpg',
      'AI Series', 'Suspense', 'Arabic', 'series,scifi,drama,orbit,cinema',
      null, 'series-orbit-2099', 24, 41900, 5830, 1740, now
    );

    insertTak.run(
      'tak-5', 'artist-layla', 'Layla Al-Noor AI',
      'Desert Synth — Sunset Acoustic Cut', 'سراب الصحراء — مقتطف الغروب',
      'Arabic electronic desert vibes in 9:16 vertical mode.',
      'أجواء إلكتروني عربي على الغروب — مثالي لسماعات السيارة.',
      '/api/stream/video/desert-synth.mp4', '/api/stream/hls/desert-synth/master.m3u8', '/images/layla-cover.jpg',
      'Music Video', 'Chill', 'Arabic', 'arabic,electronic,desert,music,chill',
      'track-2', null, 24, 71800, 9640, 4120, now
    );

    insertTak.run(
      'tak-6', 'artist-kairo', 'Kairo Studio AI',
      'AI Chef Tries Arabic Coffee', 'شيف ذكاء اصطناعي يجرب القهوة العربية لأول مرة ☕',
      'Comedy sketch: When an AI robot tries to rate cardamom levels.',
      'سكتش كوميدي جديد: الروبوت انصدم من طعم الهيل بالقهوة العربية!',
      '/api/stream/video/midnight-drive.mp4', '/api/stream/hls/midnight-drive/master.m3u8', '/images/kairo-cover.jpg',
      'AI Comedy Sketches', 'Funny', 'Arabic', 'comedy,sketches,coffee,arabic,funny',
      'orig-comedy-1', null, 24, 39500, 5190, 1620, now
    );
  }

  // 3. Seed AI Series & Episodes
  const seriesCount = db.prepare('SELECT COUNT(*) AS cnt FROM series').get();
  if (!seriesCount || seriesCount.cnt === 0) {
    const insertSeries = db.prepare(`
      INSERT INTO series (
        id, creator_id, creator_name, title, title_ar, description, description_ar,
        poster_url, banner_url, cover_gradient, genre, genre_ar, language, release_year, total_seasons, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    insertSeries.run(
      'series-orbit-2099', 'artist-nova', 'NOVA-9 Studios',
      'Echoes of Orbit 2099', 'صدى المدار 2099',
      'An original AI sci-fi drama following a rogue acoustic engineer who discovers hidden human memories encoded in deep-space radio waves.',
      'مسلسل خيال علمي ودراما بالذكاء الاصطناعي: مهندس صوت في محطة مدارية يكتشف ذكريات بشرية مخفية داخل إشارات فضائية قديمة.',
      '/images/nova-cover.jpg', '/images/hero-stage.jpg', 'from-violet-700 via-indigo-900 to-zinc-950',
      'AI Sci-Fi Drama', 'خيال علمي ودراما AI', 'Arabic', 2026, 2, now
    );

    insertSeries.run(
      'series-neon-alley', 'artist-kairo', 'Kairo Studio AI',
      'Neon Alley Chronicles', 'حكايات شارع النيون',
      'Fast-paced AI comedy-drama about a struggling virtual studio trying to launch the world’s first sentient band.',
      'كوميديا ودراما سريعة عن استوديو افتراضي صغير يحاول إطلاق أول فرقة AI بروح حقيقية وسط مواقف كوميدية يومية.',
      '/images/kairo-cover.jpg', '/images/layla-cover.jpg', 'from-amber-600 via-rose-700 to-zinc-950',
      'AI Comedy-Drama', 'كوميديا ودراما AI', 'Arabic', 2026, 1, now
    );

    const insertEp = db.prepare(`
      INSERT INTO series_episodes (
        id, series_id, season_number, episode_number, title, title_ar, description, description_ar,
        video_url, hls_url, thumbnail_url, duration_sec, plays_count, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    insertEp.run(
      'ep-orbit-1', 'series-orbit-2099', 1, 1,
      'Episode 1: The Signal', 'الحلقة 1: الإشارة المجهولة',
      'Sector 9 picks up a melody that should not exist in vacuum.',
      'المحطة تلتقط تردداً موسيقياً غامضاً لا يمكن أن يوجد في الفضاء.',
      '/api/stream/video/neon-horizon.mp4', '/api/stream/hls/neon-horizon/master.m3u8', '/images/nova-cover.jpg', 24, 18400, now
    );

    insertEp.run(
      'ep-orbit-2', 'series-orbit-2099', 1, 2,
      'Episode 2: Ghost Frequency', 'الحلقة 2: تردد الشبح',
      'Decoding the second layer reveals a voice from Earth 2026.',
      'فك الشيفرة الثانية يكشف صوتاً يعود للأرض عام 2026.',
      '/api/stream/video/desert-synth.mp4', '/api/stream/hls/desert-synth/master.m3u8', '/images/hero-stage.jpg', 24, 14200, now
    );

    insertEp.run(
      'ep-neon-1', 'series-neon-alley', 1, 1,
      'Episode 1: Audition Chaos', 'الحلقة 1: فوضى تجارب الأداء',
      'Three AI avatars walk into a tiny garage studio.',
      'ثلاث شخصيات افتراضية تدخل تجارب الأداء وتقلب الاستوديو رأساً على عقب.',
      '/api/stream/video/midnight-drive.mp4', '/api/stream/hls/midnight-drive/master.m3u8', '/images/kairo-cover.jpg', 24, 21900, now
    );

    insertEp.run(
      'ep-neon-2', 'series-neon-alley', 1, 2,
      'Episode 2: Live Glitch', 'الحلقة 2: خطأ البث المباشر',
      'First live stream goes viral for the wrong hilarious reason.',
      'أول بث مباشر للفرقة ينتشر عالمياً بسبب موقف كوميدي غير متوقع.',
      '/api/stream/video/desert-synth.mp4', '/api/stream/hls/desert-synth/master.m3u8', '/images/layla-cover.jpg', 24, 16750, now
    );
  }

  // Ensure Season 2 sample episode exists on Orbit 2099 even on existing local DBs
  db.prepare(`
    INSERT OR IGNORE INTO series_episodes (
      id, series_id, season_number, episode_number, title, title_ar, description, description_ar,
      video_url, hls_url, thumbnail_url, duration_sec, plays_count, created_at
    ) VALUES (
      'ep-orbit-s2-1', 'series-orbit-2099', 2, 1,
      'Season 2 Ep 1: Return to Earth', 'الموسم 2 — الحلقة 1: العودة للأرض',
      'The crew intercepts a live broadcast coming from a forgotten studio in 2099.',
      'الطاقم يلتقط بثاً حياً غامضاً قادماً من استوديو منسي على الأرض في 2099.',
      '/api/stream/video/neon-horizon.mp4', '/api/stream/hls/neon-horizon/master.m3u8', '/images/hero-stage.jpg', 24, 9840, ?
    )
  `).run(now);
  db.prepare("UPDATE series SET total_seasons = 2 WHERE id = 'series-orbit-2099' AND total_seasons < 2").run();
}

seedIfEmpty();
seedAdsIfEmpty();
seedPlayEventsIfEmpty();
seedContentEcosystemIfEmpty();

// Safe schema migration for Studio/Artist branding, creator category, social links & Character LoRA
for (const colSql of [
  "ALTER TABLE artists ADD COLUMN avatar_url TEXT",
  "ALTER TABLE artists ADD COLUMN banner_url TEXT",
  "ALTER TABLE artists ADD COLUMN creator_category TEXT NOT NULL DEFAULT 'singer'",
  "ALTER TABLE artists ADD COLUMN social_links_json TEXT NOT NULL DEFAULT '{}'",
  "ALTER TABLE artists ADD COLUMN lora_path TEXT",
  "ALTER TABLE artists ADD COLUMN trailer_url TEXT",
  "ALTER TABLE artists ADD COLUMN voice_ref_url TEXT",
  "ALTER TABLE artists ADD COLUMN voice_ref_modal_path TEXT",
  "ALTER TABLE artists ADD COLUMN voice_dialect TEXT",
  "ALTER TABLE artists ADD COLUMN voice_engine TEXT",
  "ALTER TABLE artists ADD COLUMN voice_capsule_path TEXT",
  "ALTER TABLE ad_campaigns ADD COLUMN advertiser_id TEXT",
  "ALTER TABLE tracks ADD COLUMN identifai_asset_id TEXT",
  "ALTER TABLE tracks ADD COLUMN description TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE tracks ADD COLUMN hashtags TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE tracks ADD COLUMN lyrics TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE tracks ADD COLUMN visibility TEXT NOT NULL DEFAULT 'public'",
  "ALTER TABLE tracks ADD COLUMN scheduled_at TEXT",
  "ALTER TABLE tracks ADD COLUMN comments_enabled INTEGER NOT NULL DEFAULT 1",
  "ALTER TABLE tracks ADD COLUMN is_made_for_kids INTEGER NOT NULL DEFAULT 0",
  "ALTER TABLE comments ADD COLUMN parent_id TEXT",
  "ALTER TABLE comments ADD COLUMN is_pinned INTEGER NOT NULL DEFAULT 0",
  "ALTER TABLE comments ADD COLUMN is_creator_reply INTEGER NOT NULL DEFAULT 0",
  "ALTER TABLE comments ADD COLUMN is_hidden INTEGER NOT NULL DEFAULT 0",
  "ALTER TABLE character_lora_jobs ADD COLUMN identifai_asset_id TEXT",
  "ALTER TABLE character_lora_jobs ADD COLUMN train_call_id TEXT"
]) {
  try { db.exec(colSql); } catch { /* already exists */ }
}

db.exec(`
  CREATE TABLE IF NOT EXISTS advertiser_accounts (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    company_name TEXT NOT NULL DEFAULT '',
    country TEXT NOT NULL DEFAULT 'Global',
    verified INTEGER NOT NULL DEFAULT 0,
    otp_code TEXT,
    otp_expires_at TEXT,
    card_brand TEXT,
    card_last4 TEXT,
    card_holder TEXT,
    card_exp TEXT,
    total_spent_usd REAL NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS advertiser_charges (
    id TEXT PRIMARY KEY,
    advertiser_id TEXT NOT NULL,
    campaign_id TEXT,
    amount_usd REAL NOT NULL,
    card_last4 TEXT NOT NULL,
    description TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS character_lora_jobs (
    id TEXT PRIMARY KEY,
    artist_id TEXT NOT NULL,
    trigger_token TEXT NOT NULL,
    mode TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'draft',
    prompt TEXT NOT NULL DEFAULT '',
    source_photos_json TEXT NOT NULL DEFAULT '[]',
    angle_sheet_json TEXT NOT NULL DEFAULT '[]',
    motion_clips_json TEXT NOT NULL DEFAULT '[]',
    lora_path TEXT,
    identifai_asset_id TEXT,
    train_call_id TEXT,
    rules_accepted INTEGER NOT NULL DEFAULT 0,
    error_message TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS creator_api_keys (
    id TEXT PRIMARY KEY,
    artist_id TEXT NOT NULL,
    label TEXT NOT NULL,
    api_key TEXT NOT NULL UNIQUE,
    scopes TEXT NOT NULL DEFAULT 'content:read,content:write,comments:read,comments:reply',
    webhook_url TEXT,
    last_used_at TEXT,
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS studio_team_members (
    id TEXT PRIMARY KEY,
    studio_id TEXT NOT NULL,
    member_name TEXT NOT NULL,
    member_email TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'editor',
    status TEXT NOT NULL DEFAULT 'active',
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS platform_emails (
    id TEXT PRIMARY KEY,
    direction TEXT NOT NULL,
    from_email TEXT NOT NULL,
    to_email TEXT NOT NULL,
    subject TEXT NOT NULL DEFAULT '',
    body_text TEXT NOT NULL DEFAULT '',
    body_html TEXT NOT NULL DEFAULT '',
    resend_email_id TEXT,
    in_reply_to TEXT,
    status TEXT NOT NULL DEFAULT 'received',
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS custom_requests (
    id TEXT PRIMARY KEY,
    artist_id TEXT NOT NULL,
    artist_name TEXT NOT NULL,
    buyer_name TEXT NOT NULL,
    buyer_email TEXT NOT NULL,
    tier TEXT NOT NULL,
    amount_usd REAL NOT NULL,
    recipient_name TEXT NOT NULL,
    dedication_notes TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'held',
    delivery_url TEXT,
    revisions_used INTEGER NOT NULL DEFAULT 0,
    due_at TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS isrc_sequences (
    year_two TEXT PRIMARY KEY,
    last_seq INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS share_events (
    id TEXT PRIMARY KEY,
    content_type TEXT NOT NULL,
    content_id TEXT NOT NULL,
    sharer_user_id TEXT,
    channel TEXT NOT NULL DEFAULT 'link',
    dedication_from TEXT NOT NULL DEFAULT '',
    dedication_msg TEXT NOT NULL DEFAULT '',
    clicks INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS character_media_vault (
    id TEXT PRIMARY KEY,
    artist_id TEXT NOT NULL,
    kind TEXT NOT NULL,
    title TEXT NOT NULL,
    url TEXT NOT NULL,
    modal_path TEXT,
    source TEXT NOT NULL DEFAULT 'capsule',
    promoted_to_cina INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS cina_projects (
    id TEXT PRIMARY KEY,
    owner_artist_id TEXT,
    project_type TEXT NOT NULL DEFAULT 'music_video',
    title TEXT NOT NULL,
    season_num INTEGER NOT NULL DEFAULT 1,
    episode_num INTEGER NOT NULL DEFAULT 1,
    episode_title TEXT NOT NULL DEFAULT '',
    character_artist_id TEXT,
    status TEXT NOT NULL DEFAULT 'draft',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS studio_visual_assets (
    id TEXT PRIMARY KEY,
    owner_user_id TEXT NOT NULL DEFAULT 'demo-creator',
    title TEXT NOT NULL,
    image_url TEXT NOT NULL,
    aspect_ratio TEXT NOT NULL DEFAULT '16:9',
    prompt TEXT NOT NULL DEFAULT '',
    text_overlay_json TEXT,
    pinned INTEGER NOT NULL DEFAULT 0,
    expires_at TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS studio_audio_assets (
    id TEXT PRIMARY KEY,
    owner_user_id TEXT NOT NULL DEFAULT 'demo-creator',
    project_id TEXT,
    asset_type TEXT NOT NULL DEFAULT 'sfx',
    scope TEXT NOT NULL DEFAULT 'scene',
    shot_number INTEGER,
    title TEXT NOT NULL,
    prompt TEXT NOT NULL DEFAULT '',
    mood TEXT NOT NULL DEFAULT '',
    audio_url TEXT NOT NULL,
    local_path TEXT,
    duration_sec REAL NOT NULL DEFAULT 5,
    start_offset_sec REAL NOT NULL DEFAULT 0,
    volume REAL NOT NULL DEFAULT 0.8,
    engine TEXT NOT NULL DEFAULT 'fal-sfx',
    pinned INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS cina_chat_messages (
    id TEXT PRIMARY KEY,
    owner_user_id TEXT NOT NULL DEFAULT 'demo-creator',
    project_id TEXT,
    role TEXT NOT NULL,
    text TEXT NOT NULL,
    voice_url TEXT,
    actions_json TEXT,
    attachments_json TEXT,
    created_at TEXT NOT NULL
  );
`);

try {
  const projCols = db.prepare(`PRAGMA table_info(cina_projects)`).all().map((c) => c.name);
  if (!projCols.includes('blueprint_json')) {
    db.exec(`ALTER TABLE cina_projects ADD COLUMN blueprint_json TEXT`);
  }
} catch {
  // ignore if already present
}

try {
  const vaultCols = db.prepare(`PRAGMA table_info(character_media_vault)`).all().map((c) => c.name);
  if (!vaultCols.includes('promoted_to_cina')) {
    db.exec(`ALTER TABLE character_media_vault ADD COLUMN promoted_to_cina INTEGER NOT NULL DEFAULT 0`);
  }
} catch {
  // ignore migration errors if already present
}

// Row mappers to clean camelCase JSON for frontend
export function mapArtistRow(r) {
  let socialLinks = {};
  try { socialLinks = r.social_links_json ? JSON.parse(r.social_links_json) : {}; } catch { socialLinks = {}; }
  return {
    id: r.id,
    ownerUserId: r.owner_user_id,
    name: r.name,
    handle: r.handle,
    accountType: r.account_type,
    creatorCategory: r.creator_category || (r.account_type === 'ai_label' ? 'studio' : 'singer'),
    labelId: r.label_id,
    bio: r.bio,
    avatarUrl: r.avatar_url || null,
    bannerUrl: r.banner_url || null,
    socialLinks,
    loraPath: r.lora_path || null,
    trailerUrl: r.trailer_url || null,
    voiceRefUrl: r.voice_ref_url || null,
    voiceRefModalPath: r.voice_ref_modal_path || null,
    voiceDialect: r.voice_dialect || null,
    voiceEngine: r.voice_engine || null,
    voiceCapsulePath: r.voice_capsule_path || null,
    avatarGradient: r.avatar_gradient,
    genre: r.genre,
    followers: r.followers_count,
    monthlyListeners: r.monthly_listeners,
    verificationStatus: r.verification_status,
    externalIdentityId: r.external_identity_id,
    earnings: {
      fanPoweredRoyalties: Number(r.royalty_balance_usd.toFixed(2)),
      tips: Number(r.tips_balance_usd.toFixed(2)),
      syncLicenses: Number(r.licenses_balance_usd.toFixed(2)),
      paidOut: Number(r.paid_out_usd.toFixed(2)),
      availableToWithdraw: Number(
        Math.max(0, r.royalty_balance_usd + r.tips_balance_usd + r.licenses_balance_usd - r.paid_out_usd).toFixed(2)
      )
    }
  };
}

export function mapTrackRow(r, splits = []) {
  return {
    id: r.id,
    releaseId: r.release_id,
    title: r.title,
    artistId: r.artist_id,
    artistName: r.artist_name,
    genre: r.genre,
    category: r.category || 'Music Video',
    releaseType: r.release_type,
    language: r.language,
    explicit: Boolean(r.explicit),
    isrc: r.isrc,
    durationSec: r.duration_sec,
    audioUrl: r.audio_url,
    videoUrl: r.video_url,
    hlsUrl: r.hls_url || null,
    hasVideo: Boolean(r.has_video),
    coverUrl: r.cover_url,
    coverGradient: r.cover_gradient,
    plays: r.plays_count,
    likes: r.likes_count,
    description: r.description || '',
    hashtags: r.hashtags || '',
    lyrics: r.lyrics || '',
    visibility: r.visibility || 'public',
    scheduledAt: r.scheduled_at || null,
    commentsEnabled: r.comments_enabled === undefined ? true : Boolean(r.comments_enabled),
    isMadeForKids: Boolean(r.is_made_for_kids),
    identifaiAssetId: r.identifai_asset_id || null,
    aiDisclosure: {
      isAiGenerated: Boolean(r.is_ai_generated),
      toolUsed: r.tool_used,
      humanContribution: r.human_contribution,
      commercialRightsConfirmed: Boolean(r.commercial_rights_confirmed),
      originalityCheckPassed: Boolean(r.originality_check_passed)
    },
    licensePriceUsd: r.license_price_usd,
    royaltySplits: splits.map((s) => ({
      id: s.id,
      recipientName: s.recipient_name,
      recipientEmail: s.recipient_email,
      roleLabel: s.role_label,
      sharePercent: s.share_percent
    })),
    createdAt: r.created_at
  };
}
