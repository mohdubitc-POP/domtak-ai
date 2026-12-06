import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { DatabaseSync } from 'node:sqlite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DB_FILE = path.join(__dirname, '..', 'data', 'domtak.db');
const SCHEMA_FILE = path.join(__dirname, 'schema.sql');

fs.mkdirSync(path.dirname(DB_FILE), { recursive: true });

export const db = new DatabaseSync(DB_FILE);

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

seedIfEmpty();
seedAdsIfEmpty();
seedPlayEventsIfEmpty();

// Row mappers to clean camelCase JSON for frontend
export function mapArtistRow(r) {
  return {
    id: r.id,
    ownerUserId: r.owner_user_id,
    name: r.name,
    handle: r.handle,
    accountType: r.account_type,
    labelId: r.label_id,
    bio: r.bio,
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
