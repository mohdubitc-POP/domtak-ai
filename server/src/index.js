import express from 'express';
import cors from 'cors';
import multer from 'multer';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { fileURLToPath } from 'url';
import { v4 as uuidv4 } from 'uuid';
import { db, mapArtistRow, mapTrackRow } from './db.js';
import { generateHlsAbrPackage } from './hls.js';
import { signJwt, verifyJwt } from './jwt.js';
import { aiModerateSubmission, aiTriageTakedown, computeFileSha256 } from './aiAutomation.js';
import { getStorageStatus } from './storage.js';

const execFileAsync = promisify(execFile);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 4000;
const UPLOADS_DIR = path.join(__dirname, '..', 'uploads');
const AUDIO_DIR = path.join(UPLOADS_DIR, 'audio');
const VIDEO_DIR = path.join(UPLOADS_DIR, 'video');
const HLS_DIR = path.join(UPLOADS_DIR, 'hls');
const COVERS_DIR = path.join(UPLOADS_DIR, 'covers');
const ADS_DIR = path.join(UPLOADS_DIR, 'ads');

fs.mkdirSync(AUDIO_DIR, { recursive: true });
fs.mkdirSync(VIDEO_DIR, { recursive: true });
fs.mkdirSync(HLS_DIR, { recursive: true });
fs.mkdirSync(COVERS_DIR, { recursive: true });
fs.mkdirSync(ADS_DIR, { recursive: true });

app.use(cors());
app.use(express.json());

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  const [salt, key] = stored.split(':');
  if (!salt || !key) return false;
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return crypto.timingSafeEqual(Buffer.from(key, 'hex'), Buffer.from(hash, 'hex'));
}

// Stateless HMAC-SHA256 JWT authentication (works across horizontally scaled GCP Cloud Run instances!)
function getAuthUser(req) {
  const auth = req.headers.authorization || '';
  const token = auth.replace(/^Bearer\s+/i, '').trim();
  if (!token) return null;
  const claims = verifyJwt(token);
  if (!claims?.sub) return null;
  return db.prepare('SELECT * FROM users WHERE id = ?').get(claims.sub) || null;
}

function mapUserRow(u) {
  return {
    id: u.id,
    role: u.role,
    email: u.email,
    displayName: u.display_name,
    country: u.country,
    legalEntityName: u.legal_entity_name,
    rosterSize: u.roster_size,
    payoutCurrency: u.payout_currency,
    personaCategory: u.persona_category,
    subscriptionTier: u.subscription_tier,
    artistId: u.artist_id,
    verificationStatus: u.verification_status,
    createdAt: u.created_at
  };
}

// Multer storage for audio, full video, cover art, and ad creatives
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    if (file.fieldname === 'cover') return cb(null, COVERS_DIR);
    if (file.fieldname === 'creativeMedia') return cb(null, ADS_DIR);
    cb(null, file.mimetype.startsWith('video/') ? VIDEO_DIR : AUDIO_DIR);
  },
  filename: (req, file, cb) => {
    const defaultExt =
      file.fieldname === 'cover' ? '.jpg' : file.mimetype.startsWith('video/') ? '.mp4' : '.mp3';
    const ext = path.extname(file.originalname) || defaultExt;
    cb(null, `${uuidv4()}${ext}`);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 250 * 1024 * 1024 }
});

async function getDurationSec(filePath) {
  try {
    const { stdout } = await execFileAsync('ffprobe', [
      '-v', 'error',
      '-show_entries', 'format=duration',
      '-of', 'default=noprint_wrappers=1:nokey=1',
      filePath
    ]);
    const parsed = Math.round(parseFloat(stdout.trim()));
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 30;
  } catch {
    return 30;
  }
}

async function extractAudioFromVideo(videoPath, outputMp3Path) {
  await execFileAsync('ffmpeg', ['-y', '-i', videoPath, '-vn', '-c:a', 'libmp3lame', '-b:a', '192k', outputMp3Path]);
}

function streamMediaFile(req, res, filePath, contentType) {
  if (!fs.existsSync(filePath)) return res.status(404).json({ error: 'Media file not found' });

  const stat = fs.statSync(filePath);
  const fileSize = stat.size;
  const range = req.headers.range;

  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Cache-Control', 'public, max-age=86400');

  if (range) {
    const parts = range.replace(/bytes=/, '').split('-');
    const start = parseInt(parts[0], 10);
    const end = parts[1] ? parseInt(parts[1], 10) : Math.min(start + 1024 * 1024 - 1, fileSize - 1);
    if (start >= fileSize || end >= fileSize) {
      res.status(416).setHeader('Content-Range', `bytes */${fileSize}`).end();
      return;
    }
    res.writeHead(206, {
      'Content-Range': `bytes ${start}-${end}/${fileSize}`,
      'Content-Length': end - start + 1,
      'Content-Type': contentType
    });
    fs.createReadStream(filePath, { start, end }).pipe(res);
  } else {
    res.writeHead(200, { 'Content-Length': fileSize, 'Content-Type': contentType });
    fs.createReadStream(filePath).pipe(res);
  }
}

// --- HEALTH & DB STATS ---
app.get('/api/health', (req, res) => {
  const counts = {
    users: db.prepare('SELECT COUNT(*) AS c FROM users').get().c,
    artists: db.prepare('SELECT COUNT(*) AS c FROM artists').get().c,
    tracks: db.prepare('SELECT COUNT(*) AS c FROM tracks').get().c,
    playlists: db.prepare('SELECT COUNT(*) AS c FROM playlists').get().c
  };
  res.json({
    status: 'ok',
    platform: 'DomTak.ai',
    auth: 'Stateless JWT (HS256)',
    automation: 'Autonomous AI Moderation + SHA-256 Duplicate Guard',
    storage: getStorageStatus(),
    postgresSchemaReady: 'server/src/schema.postgres.sql',
    counts,
    identityVerificationHook: 'ready_for_phase_3'
  });
});

// --- AUTH & GLOBAL ONBOARDING (LISTENER / PRO ARTIST / RECORD LABEL) ---
app.post('/api/auth/register', (req, res) => {
  const {
    role = 'artist',
    email,
    password,
    displayName,
    handle,
    country = 'United States',
    genre = 'Pop',
    legalEntityName = '',
    rosterSize = '1-5',
    payoutCurrency = 'USD',
    personaCategory = 'ai_persona',
    bio = '',
    acceptedTerms = false,
    acceptedRightsPolicy = false
  } = req.body;

  if (!email || !password || !displayName) {
    return res.status(400).json({ error: 'Display name, email, and password are required.' });
  }
  if (String(password).length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters.' });
  }
  if (!acceptedTerms || (role !== 'listener' && !acceptedRightsPolicy)) {
    return res.status(400).json({ error: 'You must accept the Platform Terms and Policies.' });
  }

  const normalizedEmail = String(email).trim().toLowerCase();
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(normalizedEmail);
  if (existing) {
    return res.status(409).json({ error: 'An account with this email already exists. Please Sign In.' });
  }

  const now = new Date().toISOString();
  const userId = `usr-${uuidv4().slice(0, 8)}`;
  let linkedArtistId = null;
  let linkedArtist = null;

  if (role === 'label' || role === 'artist') {
    const accountType =
      role === 'label'
        ? 'ai_label'
        : personaCategory === 'human_artist'
        ? 'human_artist'
        : personaCategory === 'digital_twin'
        ? 'digital_twin'
        : 'ai_persona';

    linkedArtistId = `${role === 'label' ? 'label' : 'artist'}-${uuidv4().slice(0, 8)}`;
    const cleanHandle =
      handle?.trim() || `@${String(displayName).toLowerCase().replace(/[^a-z0-9]/g, '') || 'creator'}`;

    const artistBio =
      bio.trim() ||
      (role === 'label'
        ? `Registered music label (${country}) • Roster: ${rosterSize} artists.`
        : `${personaCategory === 'digital_twin' ? 'Authorized Digital Twin' : personaCategory === 'human_artist' ? 'Independent Artist' : 'Original AI Persona'} based in ${country}.`);

    const grad =
      role === 'label'
        ? 'from-indigo-600 via-purple-700 to-pink-600'
        : 'from-violet-600 via-fuchsia-600 to-cyan-500';

    db.prepare(`
      INSERT INTO artists (
        id, owner_user_id, name, handle, account_type, label_id, bio, avatar_gradient,
        genre, followers_count, monthly_listeners, verification_status, external_identity_id,
        royalty_balance_usd, tips_balance_usd, licenses_balance_usd, paid_out_usd, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1, 'pending_link', NULL, 0, 0, 0, 0, ?)
    `).run(
      linkedArtistId,
      userId,
      String(displayName).trim(),
      cleanHandle.startsWith('@') ? cleanHandle : `@${cleanHandle}`,
      accountType,
      null,
      artistBio,
      grad,
      genre,
      now
    );

    linkedArtist = mapArtistRow(db.prepare('SELECT * FROM artists WHERE id = ?').get(linkedArtistId));
  }

  db.prepare(`
    INSERT INTO users (
      id, role, email, password_hash, display_name, country, legal_entity_name,
      roster_size, payout_currency, persona_category, subscription_tier, artist_id,
      verification_status, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'free', ?, 'pending_link', ?)
  `).run(
    userId,
    role,
    normalizedEmail,
    hashPassword(String(password)),
    String(displayName).trim(),
    country,
    legalEntityName.trim() || null,
    role === 'label' ? rosterSize : null,
    payoutCurrency,
    role === 'artist' ? personaCategory : null,
    linkedArtistId,
    now
  );

  // Automatically give every new user a starter "Car Mode Favorites" playlist!
  const plId = `pl-${uuidv4().slice(0, 8)}`;
  db.prepare(`
    INSERT INTO playlists (id, user_id, name, description, is_public, created_at)
    VALUES (?, ?, 'My Driving Mix', 'Audio-only favorites ready for Car Mode.', 1, ?)
  `).run(plId, userId, now);

  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
  const token = signJwt({ sub: user.id, role: user.role });

  res.status(201).json({ token, user: mapUserRow(user), artist: linkedArtist });
});

app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) return res.status(400).json({ error: 'Email and password are required.' });

  const normalizedEmail = String(email).trim().toLowerCase();
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(normalizedEmail);
  if (!user || !verifyPassword(String(password), user.password_hash)) {
    return res.status(401).json({ error: 'Invalid email or password.' });
  }

  const token = signJwt({ sub: user.id, role: user.role });
  res.json({ token, user: mapUserRow(user) });
});

app.get('/api/auth/me', (req, res) => {
  const user = getAuthUser(req);
  if (!user) return res.status(401).json({ error: 'Not authenticated' });
  res.json({ user: mapUserRow(user) });
});

app.post('/api/auth/upgrade', (req, res) => {
  const user = getAuthUser(req);
  if (!user) return res.status(401).json({ error: 'Please sign in first to choose a plan.' });

  const requestedTier = req.body?.tier === 'domtak_audio' ? 'domtak_audio' : 'domtak_full';
  const priceUsd = requestedTier === 'domtak_audio' ? 2.99 : 4.99;
  const planTitle =
    requestedTier === 'domtak_audio'
      ? 'DomTak+ Audio & Car Mode ($2.99/mo)'
      : 'DomTak+ Full Video & Hi-Fi ($4.99/mo)';

  db.prepare(`UPDATE users SET subscription_tier = ? WHERE id = ?`).run(requestedTier, user.id);
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO transactions (id, type, track_id, track_title, artist_id, buyer_user_id, buyer_name, amount_usd, creator_share_usd, platform_fee_usd, created_at)
    VALUES (?, 'subscription', NULL, ?, NULL, ?, ?, ?, ?, ?, ?)
  `).run(
    `tx-${uuidv4().slice(0, 8)}`,
    planTitle,
    user.id,
    user.display_name,
    priceUsd,
    Number((priceUsd * 0.8).toFixed(2)),
    Number((priceUsd * 0.2).toFixed(2)),
    now
  );

  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id);
  res.json({ user: mapUserRow(updated), message: `Activated ${planTitle}!` });
});

// --- MEDIA STREAMING ROUTES ---
app.get('/api/stream/audio/:filename', (req, res) => {
  const safeName = path.basename(req.params.filename);
  const filePath = path.join(AUDIO_DIR, safeName);
  const ext = path.extname(safeName).toLowerCase();
  const mime = ext === '.wav' ? 'audio/wav' : ext === '.m4a' ? 'audio/mp4' : ext === '.ogg' ? 'audio/ogg' : 'audio/mpeg';
  streamMediaFile(req, res, filePath, mime);
});

app.get('/api/stream/video/:filename', (req, res) => {
  const safeName = path.basename(req.params.filename);
  const filePath = path.join(VIDEO_DIR, safeName);
  const ext = path.extname(safeName).toLowerCase();
  const mime = ext === '.webm' ? 'video/webm' : 'video/mp4';
  streamMediaFile(req, res, filePath, mime);
});

app.get('/api/stream/ads/:filename', (req, res) => {
  const safeName = path.basename(req.params.filename);
  const filePath = path.join(ADS_DIR, safeName);
  const ext = path.extname(safeName).toLowerCase();
  const mime = ext === '.mp4' ? 'video/mp4' : ext === '.webm' ? 'video/webm' : ext === '.wav' ? 'audio/wav' : 'audio/mpeg';
  streamMediaFile(req, res, filePath, mime);
});

app.get('/api/stream/cover/:filename', (req, res) => {
  const safeName = path.basename(req.params.filename);
  const filePath = path.join(COVERS_DIR, safeName);
  if (!fs.existsSync(filePath)) return res.status(404).json({ error: 'Cover image not found' });
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.sendFile(filePath);
});

// Serve Real HLS Adaptive Bitrate Manifests (.m3u8) and Segments (.ts)
app.use(
  '/api/stream/hls',
  express.static(HLS_DIR, {
    setHeaders: (res, filePath) => {
      if (filePath.endsWith('.m3u8')) {
        res.setHeader('Content-Type', 'application/vnd.apple.mpegurl');
        res.setHeader('Cache-Control', 'public, max-age=60');
      } else if (filePath.endsWith('.ts')) {
        res.setHeader('Content-Type', 'video/mp2t');
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      }
    }
  })
);

// --- TRACKS & RELEASES API ---
app.get('/api/tracks', (req, res) => {
  const { q, genre, category, artistId, videoOnly } = req.query;
  const conditions = [];
  const params = [];

  if (q) {
    conditions.push('(LOWER(title) LIKE ? OR LOWER(artist_name) LIKE ? OR LOWER(genre) LIKE ? OR LOWER(category) LIKE ?)');
    const like = `%${String(q).toLowerCase()}%`;
    params.push(like, like, like, like);
  }
  if (genre && genre !== 'All') {
    conditions.push('LOWER(genre) = ?');
    params.push(String(genre).toLowerCase());
  }
  if (category && category !== 'All') {
    conditions.push('LOWER(category) = ?');
    params.push(String(category).toLowerCase());
  }
  if (artistId) {
    conditions.push('artist_id = ?');
    params.push(String(artistId));
  }
  if (videoOnly === 'true') {
    conditions.push('has_video = 1');
  }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const rows = db.prepare(`SELECT * FROM tracks ${where} ORDER BY created_at DESC`).all(...params);
  const splitStmt = db.prepare('SELECT * FROM royalty_splits WHERE track_id = ?');

  const tracks = rows.map((r) => mapTrackRow(r, splitStmt.all(r.id)));
  res.json({ tracks });
});

app.post(
  '/api/tracks/upload',
  upload.fields([
    { name: 'media', maxCount: 1 },
    { name: 'cover', maxCount: 1 }
  ]),
  async (req, res) => {
    try {
      const files = req.files || {};
      const mediaFile = files.media?.[0];
      const coverFile = files.cover?.[0];

      if (!mediaFile) {
        return res.status(400).json({ error: 'Please attach an audio (MP3/WAV/FLAC) or video (MP4/MOV) file.' });
      }
      if (coverFile) {
        const allowedImg = ['image/jpeg', 'image/png', 'image/webp'];
        if (!allowedImg.includes(coverFile.mimetype)) {
          fs.unlinkSync(coverFile.path);
          return res.status(400).json({ error: 'Cover art must be JPG, PNG, or WebP.' });
        }
        if (coverFile.size > 10 * 1024 * 1024) {
          fs.unlinkSync(coverFile.path);
          return res.status(400).json({ error: 'Cover art must be 10MB or smaller.' });
        }
      }

      const {
        title,
        artistId,
        genre = 'Pop',
        category = 'Music Video',
        releaseType = 'Single',
        language = 'English',
        explicit = 'false',
        isrc = '',
        toolUsed = 'AI Music Engine',
        humanContribution = 'Curated & Mastered by Creator',
        licensePriceUsd = '29',
        commercialRightsConfirmed = 'true',
        splitsJson = ''
      } = req.body;

      if (!title || !artistId) {
        return res.status(400).json({ error: 'Title and Artist/Persona are required.' });
      }

      const artist = db.prepare('SELECT * FROM artists WHERE id = ?').get(artistId);
      if (!artist) return res.status(404).json({ error: 'Selected artist or persona not found.' });

      // 1. Autonomous Zero-Employee Duplicate File Blocker (SHA-256)
      const mediaSha256 = computeFileSha256(mediaFile.path);
      const duplicate = db.prepare('SELECT id, title, artist_name FROM tracks WHERE media_sha256 = ?').get(mediaSha256);
      if (duplicate) {
        fs.unlinkSync(mediaFile.path);
        if (coverFile) fs.unlinkSync(coverFile.path);
        return res.status(409).json({
          error: `Duplicate media blocked automatically: this file already exists on DomTak.ai ("${duplicate.title}" by ${duplicate.artist_name}).`
        });
      }

      // 2. Autonomous AI Content & Anti-Impersonation Check
      const aiVerdict = await aiModerateSubmission({
        title,
        text: `${humanContribution} ${toolUsed}`,
        artistType: artist.account_type
      });
      if (!aiVerdict.approved) {
        fs.unlinkSync(mediaFile.path);
        if (coverFile) fs.unlinkSync(coverFile.path);
        return res.status(422).json({ error: aiVerdict.reason });
      }

      // Validate optional Royalty Splits JSON
      let parsedSplits = [];
      if (splitsJson) {
        try {
          parsedSplits = JSON.parse(splitsJson);
          if (Array.isArray(parsedSplits) && parsedSplits.length > 0) {
            const total = parsedSplits.reduce((s, item) => s + Number(item.sharePercent || 0), 0);
            if (Math.round(total) !== 100) {
              return res.status(400).json({ error: `Royalty splits must total 100% (currently ${total}%).` });
            }
          }
        } catch {
          return res.status(400).json({ error: 'Invalid royalty splits format.' });
        }
      }

      const isVideo = mediaFile.mimetype.startsWith('video/');
      let audioUrl = '';
      let videoUrl = null;
      let hlsUrl = null;
      let durationSec = 30;

      if (isVideo) {
        const videoFilename = mediaFile.filename;
        const videoSlug = path.parse(videoFilename).name;
        const videoPath = path.join(VIDEO_DIR, videoFilename);
        const extractedAudioName = `${videoSlug}-audio.mp3`;
        const extractedAudioPath = path.join(AUDIO_DIR, extractedAudioName);
        const hlsOutDir = path.join(HLS_DIR, videoSlug);

        // Extract Car-Mode MP3 + Generate Real HLS Adaptive Bitrate (720p + 480p)
        await Promise.all([
          extractAudioFromVideo(videoPath, extractedAudioPath),
          generateHlsAbrPackage(videoPath, hlsOutDir)
        ]);
        durationSec = await getDurationSec(videoPath);
        videoUrl = `/api/stream/video/${videoFilename}`;
        hlsUrl = `/api/stream/hls/${videoSlug}/master.m3u8`;
        audioUrl = `/api/stream/audio/${extractedAudioName}`;
      } else {
        const audioFilename = mediaFile.filename;
        durationSec = await getDurationSec(path.join(AUDIO_DIR, audioFilename));
        audioUrl = `/api/stream/audio/${audioFilename}`;
      }

      const gradients = [
        'from-violet-600 via-fuchsia-600 to-cyan-500',
        'from-amber-500 via-orange-600 to-rose-600',
        'from-emerald-500 via-teal-600 to-sky-600',
        'from-blue-600 via-indigo-700 to-purple-600'
      ];
      const count = db.prepare('SELECT COUNT(*) AS c FROM tracks').get().c;
      const coverGradient = gradients[count % gradients.length];
      const coverUrl = coverFile ? `/api/stream/cover/${coverFile.filename}` : null;
      const now = new Date().toISOString();

      const releaseId = `rel-${uuidv4().slice(0, 8)}`;
      const trackId = `track-${uuidv4().slice(0, 8)}`;
      const autoIsrc = `DT-AI-26-${uuidv4().slice(0, 5).toUpperCase()}`;

      // Create Release record
      db.prepare(`
        INSERT INTO releases (id, artist_id, title, release_type, cover_url, cover_gradient, upc_code, copyright_line, genre, language, release_date, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        releaseId,
        artist.id,
        title.trim(),
        releaseType,
        coverUrl,
        coverGradient,
        `DT-UPC-26-${uuidv4().slice(0, 4).toUpperCase()}`,
        `℗ ${new Date().getFullYear()} ${artist.name}`,
        genre,
        language,
        now.slice(0, 10),
        now
      );

      // Create Track record (with SHA-256 fingerprint & Category)
      db.prepare(`
        INSERT INTO tracks (
          id, release_id, artist_id, artist_name, title, genre, category, release_type, language, explicit, isrc, media_sha256,
          duration_sec, audio_url, video_url, hls_url, has_video, cover_url, cover_gradient, plays_count, likes_count,
          is_ai_generated, tool_used, human_contribution, commercial_rights_confirmed, originality_check_passed,
          license_price_usd, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 1, ?, ?, ?, 1, ?, ?)
      `).run(
        trackId,
        releaseId,
        artist.id,
        artist.name,
        title.trim(),
        genre,
        category,
        releaseType,
        language,
        explicit === 'true' ? 1 : 0,
        isrc.trim() || autoIsrc,
        mediaSha256,
        durationSec,
        audioUrl,
        videoUrl,
        hlsUrl,
        isVideo ? 1 : 0,
        coverUrl,
        coverGradient,
        toolUsed,
        humanContribution,
        commercialRightsConfirmed === 'true' ? 1 : 0,
        Math.max(5, Number(licensePriceUsd) || 29),
        now
      );

      // Insert Royalty Splits (default 100% to artist if not provided)
      const splitInsert = db.prepare(`
        INSERT INTO royalty_splits (id, track_id, recipient_name, recipient_email, role_label, share_percent, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `);
      if (parsedSplits.length > 0) {
        for (const s of parsedSplits) {
          splitInsert.run(
            `sp-${uuidv4().slice(0, 8)}`,
            trackId,
            String(s.recipientName || artist.name).trim(),
            s.recipientEmail ? String(s.recipientEmail).trim() : null,
            String(s.roleLabel || 'Collaborator').trim(),
            Number(s.sharePercent),
            now
          );
        }
      } else {
        splitInsert.run(`sp-${uuidv4().slice(0, 8)}`, trackId, artist.name, null, 'Primary Rights Holder', 100, now);
      }

      const createdRow = db.prepare('SELECT * FROM tracks WHERE id = ?').get(trackId);
      const splits = db.prepare('SELECT * FROM royalty_splits WHERE track_id = ?').all(trackId);

      res.status(201).json({
        track: mapTrackRow(createdRow, splits),
        carModeOptimized: true,
        message: isVideo
          ? 'Full video + Cover Art + Royalty Splits published & Car-Mode audio extracted!'
          : 'Audio release + Cover Art + Royalty Splits published to DomTak.ai!'
      });
    } catch (err) {
      console.error('Upload error:', err);
      res.status(500).json({ error: 'Failed to process uploaded media file.' });
    }
  }
);

app.post('/api/tracks/:id/play', (req, res) => {
  const track = db.prepare('SELECT * FROM tracks WHERE id = ?').get(req.params.id);
  if (!track) return res.status(404).json({ error: 'Track not found' });

  const user = getAuthUser(req);
  const mode = ['audio', 'video', 'car_mode'].includes(req.body?.mode) ? req.body.mode : 'audio';
  const listenerName = user?.display_name || req.body?.listenerName || 'Guest Listener';
  const country = user?.country || req.body?.country || 'Saudi Arabia';
  const royaltyIncrement = user?.subscription_tier === 'domtak_plus' || user?.subscription_tier === 'domtak_full' ? 0.025 : 0.01;

  db.prepare('UPDATE tracks SET plays_count = plays_count + 1 WHERE id = ?').run(track.id);
  db.prepare('UPDATE artists SET royalty_balance_usd = royalty_balance_usd + ? WHERE id = ?').run(
    royaltyIncrement,
    track.artist_id
  );
  db.prepare(
    'INSERT INTO play_events (id, track_id, user_id, listener_name, country, mode, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).run(`pe-${uuidv4().slice(0, 8)}`, track.id, user?.id || null, listenerName, country, mode, new Date().toISOString());

  const updated = db.prepare('SELECT plays_count FROM tracks WHERE id = ?').get(track.id);
  res.json({ plays: updated.plays_count });
});

app.post('/api/tracks/:id/like', (req, res) => {
  const track = db.prepare('SELECT * FROM tracks WHERE id = ?').get(req.params.id);
  if (!track) return res.status(404).json({ error: 'Track not found' });

  const user = getAuthUser(req);
  if (user) {
    const exists = db.prepare('SELECT 1 FROM track_likes WHERE user_id = ? AND track_id = ?').get(user.id, track.id);
    if (exists) {
      db.prepare('DELETE FROM track_likes WHERE user_id = ? AND track_id = ?').run(user.id, track.id);
      db.prepare('UPDATE tracks SET likes_count = MAX(0, likes_count - 1) WHERE id = ?').run(track.id);
    } else {
      db.prepare('INSERT INTO track_likes (user_id, track_id, created_at) VALUES (?, ?, ?)').run(
        user.id,
        track.id,
        new Date().toISOString()
      );
      db.prepare('UPDATE tracks SET likes_count = likes_count + 1 WHERE id = ?').run(track.id);
    }
  } else {
    db.prepare('UPDATE tracks SET likes_count = likes_count + 1 WHERE id = ?').run(track.id);
  }

  const updated = db.prepare('SELECT likes_count FROM tracks WHERE id = ?').get(track.id);
  res.json({ likes: updated.likes_count });
});

// --- COMMENTS (Timed Community Comments) ---
app.get('/api/tracks/:id/comments', (req, res) => {
  const rows = db
    .prepare('SELECT * FROM comments WHERE track_id = ? ORDER BY created_at DESC')
    .all(req.params.id);
  res.json({
    comments: rows.map((c) => ({
      id: c.id,
      trackId: c.track_id,
      authorName: c.author_name,
      body: c.body,
      timestampSec: c.timestamp_sec,
      createdAt: c.created_at
    }))
  });
});

app.post('/api/tracks/:id/comments', async (req, res) => {
  const track = db.prepare('SELECT id FROM tracks WHERE id = ?').get(req.params.id);
  if (!track) return res.status(404).json({ error: 'Track not found' });

  const user = getAuthUser(req);
  const { body, authorName, timestampSec = 0 } = req.body;
  if (!body || !String(body).trim()) return res.status(400).json({ error: 'Comment text is required.' });

  const verdict = await aiModerateSubmission({ text: String(body) });
  if (!verdict.approved) return res.status(422).json({ error: verdict.reason });

  const id = `cmt-${uuidv4().slice(0, 8)}`;
  const now = new Date().toISOString();
  const finalAuthor = user?.display_name || authorName?.trim() || 'Listener';

  db.prepare(`
    INSERT INTO comments (id, track_id, user_id, author_name, body, timestamp_sec, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(id, track.id, user?.id || null, finalAuthor, String(body).trim(), Math.max(0, Number(timestampSec) || 0), now);

  res.status(201).json({
    comment: { id, trackId: track.id, authorName: finalAuthor, body: String(body).trim(), timestampSec: Number(timestampSec) || 0, createdAt: now }
  });
});

// --- PLAYLISTS (For Listeners & Car Mode) ---
app.get('/api/playlists', (req, res) => {
  const user = getAuthUser(req);
  const rows = user
    ? db.prepare('SELECT * FROM playlists WHERE user_id = ? OR is_public = 1 ORDER BY created_at DESC').all(user.id)
    : db.prepare('SELECT * FROM playlists WHERE is_public = 1 ORDER BY created_at DESC').all();

  const tracksStmt = db.prepare(`
    SELECT t.* FROM playlist_tracks pt
    JOIN tracks t ON t.id = pt.track_id
    WHERE pt.playlist_id = ?
    ORDER BY pt.position ASC, pt.added_at DESC
  `);

  const playlists = rows.map((p) => ({
    id: p.id,
    userId: p.user_id,
    name: p.name,
    description: p.description,
    isPublic: Boolean(p.is_public),
    tracks: tracksStmt.all(p.id).map((t) => mapTrackRow(t)),
    createdAt: p.created_at
  }));
  res.json({ playlists });
});

app.post('/api/playlists', (req, res) => {
  const user = getAuthUser(req);
  if (!user) return res.status(401).json({ error: 'Sign in to create playlists.' });

  const { name, description = '' } = req.body;
  if (!name || !String(name).trim()) return res.status(400).json({ error: 'Playlist name is required.' });

  const id = `pl-${uuidv4().slice(0, 8)}`;
  const now = new Date().toISOString();
  db.prepare('INSERT INTO playlists (id, user_id, name, description, is_public, created_at) VALUES (?, ?, ?, ?, 1, ?)').run(
    id,
    user.id,
    String(name).trim(),
    String(description).trim(),
    now
  );

  res.status(201).json({ playlist: { id, userId: user.id, name: String(name).trim(), description, isPublic: true, tracks: [], createdAt: now } });
});

app.post('/api/playlists/:id/tracks', (req, res) => {
  const { trackId } = req.body;
  const pl = db.prepare('SELECT id FROM playlists WHERE id = ?').get(req.params.id);
  const tr = db.prepare('SELECT id FROM tracks WHERE id = ?').get(trackId);
  if (!pl || !tr) return res.status(404).json({ error: 'Playlist or track not found.' });

  const existing = db.prepare('SELECT 1 FROM playlist_tracks WHERE playlist_id = ? AND track_id = ?').get(pl.id, tr.id);
  if (!existing) {
    const pos = db.prepare('SELECT COUNT(*) AS c FROM playlist_tracks WHERE playlist_id = ?').get(pl.id).c;
    db.prepare('INSERT INTO playlist_tracks (playlist_id, track_id, position, added_at) VALUES (?, ?, ?, ?)').run(
      pl.id,
      tr.id,
      pos,
      new Date().toISOString()
    );
  }
  res.status(201).json({ message: 'Added to playlist!' });
});

// --- ARTISTS, LABELS & FOLLOWS ---
app.get('/api/artists', (req, res) => {
  const user = getAuthUser(req);
  const rows = db.prepare('SELECT * FROM artists ORDER BY followers_count DESC').all();
  const followedSet = new Set(
    user ? db.prepare('SELECT artist_id FROM follows WHERE user_id = ?').all(user.id).map((f) => f.artist_id) : []
  );
  res.json({
    artists: rows.map((r) => ({ ...mapArtistRow(r), isFollowing: followedSet.has(r.id) }))
  });
});

app.post('/api/artists', (req, res) => {
  const user = getAuthUser(req);
  const { name, handle, accountType = 'ai_persona', labelId = null, genre = 'Pop', bio = '' } = req.body;
  if (!name) return res.status(400).json({ error: 'Name is required' });

  const id = `${accountType === 'ai_label' ? 'label' : 'artist'}-${uuidv4().slice(0, 8)}`;
  const cleanHandle = handle?.trim() || `@${String(name).toLowerCase().replace(/[^a-z0-9]/g, '')}`;
  const now = new Date().toISOString();

  // If a logged-in Label creates an artist, automatically link it to their Label Roster!
  const effectiveLabelId =
    labelId || (user?.role === 'label' && accountType !== 'ai_label' ? user.artist_id : null);

  db.prepare(`
    INSERT INTO artists (
      id, owner_user_id, name, handle, account_type, label_id, bio, avatar_gradient,
      genre, followers_count, monthly_listeners, verification_status, external_identity_id,
      royalty_balance_usd, tips_balance_usd, licenses_balance_usd, paid_out_usd, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 'from-fuchsia-600 via-purple-600 to-indigo-600', ?, 1, 1, 'pending_link', NULL, 0, 0, 0, 0, ?)
  `).run(
    id,
    user?.id || null,
    String(name).trim(),
    cleanHandle.startsWith('@') ? cleanHandle : `@${cleanHandle}`,
    accountType,
    effectiveLabelId,
    bio.trim() || 'Original AI music persona on DomTak.ai.',
    genre,
    now
  );

  const created = db.prepare('SELECT * FROM artists WHERE id = ?').get(id);
  res.status(201).json({ artist: mapArtistRow(created) });
});

app.post('/api/artists/:id/follow', (req, res) => {
  const artist = db.prepare('SELECT * FROM artists WHERE id = ?').get(req.params.id);
  if (!artist) return res.status(404).json({ error: 'Artist not found' });

  const user = getAuthUser(req);
  let isFollowing = true;

  if (user) {
    const exists = db.prepare('SELECT 1 FROM follows WHERE user_id = ? AND artist_id = ?').get(user.id, artist.id);
    if (exists) {
      db.prepare('DELETE FROM follows WHERE user_id = ? AND artist_id = ?').run(user.id, artist.id);
      db.prepare('UPDATE artists SET followers_count = MAX(0, followers_count - 1) WHERE id = ?').run(artist.id);
      isFollowing = false;
    } else {
      db.prepare('INSERT INTO follows (user_id, artist_id, created_at) VALUES (?, ?, ?)').run(
        user.id,
        artist.id,
        new Date().toISOString()
      );
      db.prepare('UPDATE artists SET followers_count = followers_count + 1 WHERE id = ?').run(artist.id);
    }
  } else {
    db.prepare('UPDATE artists SET followers_count = followers_count + 1 WHERE id = ?').run(artist.id);
  }

  const updated = db.prepare('SELECT followers_count FROM artists WHERE id = ?').get(artist.id);
  res.json({ followers: updated.followers_count, isFollowing });
});

// --- MONETIZATION: TIPS, SYNC LICENSES, PAYOUTS & DASHBOARD ---
app.post('/api/monetization/tip', (req, res) => {
  const { trackId, amountUsd, supporterName } = req.body;
  const amount = Number(amountUsd);
  if (!trackId || !amount || amount < 1) {
    return res.status(400).json({ error: 'Valid trackId and amountUsd (>= 1) required' });
  }

  const track = db.prepare('SELECT * FROM tracks WHERE id = ?').get(trackId);
  if (!track) return res.status(404).json({ error: 'Track not found' });

  const user = getAuthUser(req);
  const creatorShare = Number((amount * 0.9).toFixed(2));
  const platformFee = Number((amount * 0.1).toFixed(2));
  const now = new Date().toISOString();
  const txId = `tx-${uuidv4().slice(0, 8)}`;

  db.prepare('UPDATE artists SET tips_balance_usd = tips_balance_usd + ? WHERE id = ?').run(creatorShare, track.artist_id);
  db.prepare(`
    INSERT INTO transactions (id, type, track_id, track_title, artist_id, buyer_user_id, buyer_name, amount_usd, creator_share_usd, platform_fee_usd, created_at)
    VALUES (?, 'fan_tip', ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    txId,
    track.id,
    track.title,
    track.artist_id,
    user?.id || null,
    supporterName?.trim() || user?.display_name || 'Web Fan',
    amount,
    creatorShare,
    platformFee,
    now
  );

  res.status(201).json({
    transaction: { id: txId, type: 'fan_tip', amountUsd: amount, creatorShareUsd: creatorShare },
    message: `Supported ${track.artist_name} with $${amount}!`
  });
});

app.post('/api/monetization/license', (req, res) => {
  const { trackId, buyerName } = req.body;
  const track = db.prepare('SELECT * FROM tracks WHERE id = ?').get(trackId);
  if (!track) return res.status(404).json({ error: 'Track not found' });

  const user = getAuthUser(req);
  const amount = track.license_price_usd || 29;
  const creatorShare = Number((amount * 0.85).toFixed(2));
  const platformFee = Number((amount * 0.15).toFixed(2));
  const now = new Date().toISOString();
  const txId = `tx-${uuidv4().slice(0, 8)}`;
  const certId = `DT-LIC-${uuidv4().slice(0, 6).toUpperCase()}`;

  db.prepare('UPDATE artists SET licenses_balance_usd = licenses_balance_usd + ? WHERE id = ?').run(
    creatorShare,
    track.artist_id
  );
  db.prepare(`
    INSERT INTO transactions (id, type, track_id, track_title, artist_id, buyer_user_id, buyer_name, amount_usd, creator_share_usd, platform_fee_usd, license_certificate_id, created_at)
    VALUES (?, 'sync_license', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    txId,
    track.id,
    track.title,
    track.artist_id,
    user?.id || null,
    buyerName?.trim() || user?.display_name || 'Commercial Studio',
    amount,
    creatorShare,
    platformFee,
    certId,
    now
  );

  res.status(201).json({
    transaction: { id: txId, type: 'sync_license', licenseCertificateId: certId, amountUsd: amount, creatorShareUsd: creatorShare },
    message: 'Commercial Sync License issued!'
  });
});

app.post('/api/monetization/payout', (req, res) => {
  const user = getAuthUser(req);
  const { artistId, amountUsd, method = 'Stripe Connect' } = req.body;
  const amount = Number(amountUsd);

  const artist = db.prepare('SELECT * FROM artists WHERE id = ?').get(artistId);
  if (!artist) return res.status(404).json({ error: 'Artist or Label not found.' });

  const available = artist.royalty_balance_usd + artist.tips_balance_usd + artist.licenses_balance_usd - artist.paid_out_usd;
  if (!amount || amount < 10 || amount > available) {
    return res.status(400).json({ error: `Enter a valid amount between $10 and $${available.toFixed(2)}.` });
  }

  const id = `pay-${uuidv4().slice(0, 8)}`;
  const now = new Date().toISOString();
  db.prepare('UPDATE artists SET paid_out_usd = paid_out_usd + ? WHERE id = ?').run(amount, artist.id);
  db.prepare(`
    INSERT INTO payouts (id, artist_id, user_id, amount_usd, currency, method, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, 'pending_processing', ?)
  `).run(id, artist.id, user?.id || null, amount, user?.payout_currency || 'USD', method, now);

  res.status(201).json({
    payout: { id, artistId: artist.id, amountUsd: amount, status: 'pending_processing', method, createdAt: now },
    message: `Payout request of $${amount.toFixed(2)} submitted via ${method}!`
  });
});

app.get('/api/monetization/dashboard', (req, res) => {
  const artistRows = db.prepare('SELECT * FROM artists').all();
  const artists = artistRows.map(mapArtistRow);
  const totals = artists.reduce(
    (acc, a) => {
      if (a.accountType !== 'ai_label') {
        acc.fanPoweredRoyalties += a.earnings.fanPoweredRoyalties;
        acc.tips += a.earnings.tips;
        acc.syncLicenses += a.earnings.syncLicenses;
        acc.availableToWithdraw += a.earnings.availableToWithdraw;
      }
      return acc;
    },
    { fanPoweredRoyalties: 0, tips: 0, syncLicenses: 0, availableToWithdraw: 0 }
  );

  const txRows = db.prepare('SELECT * FROM transactions ORDER BY created_at DESC LIMIT 15').all();
  const payoutRows = db.prepare('SELECT * FROM payouts ORDER BY created_at DESC LIMIT 10').all();

  res.json({
    totals: {
      fanPoweredRoyalties: Number(totals.fanPoweredRoyalties.toFixed(2)),
      tips: Number(totals.tips.toFixed(2)),
      syncLicenses: Number(totals.syncLicenses.toFixed(2)),
      availableToWithdraw: Number(totals.availableToWithdraw.toFixed(2)),
      grandTotal: Number((totals.fanPoweredRoyalties + totals.tips + totals.syncLicenses).toFixed(2))
    },
    artists,
    recentTransactions: txRows.map((t) => ({
      id: t.id,
      type: t.type,
      trackId: t.track_id,
      trackTitle: t.track_title,
      artistId: t.artist_id,
      buyerName: t.buyer_name,
      amountUsd: t.amount_usd,
      creatorShareUsd: t.creator_share_usd,
      platformFeeUsd: t.platform_fee_usd,
      licenseCertificateId: t.license_certificate_id,
      createdAt: t.created_at
    })),
    recentPayouts: payoutRows.map((p) => ({
      id: p.id,
      artistId: p.artist_id,
      amountUsd: p.amount_usd,
      currency: p.currency,
      method: p.method,
      status: p.status,
      createdAt: p.created_at
    }))
  });
});

// --- CREATOR STUDIO ANALYTICS (YouTube Studio / Spotify for Artists Standard) ---
app.get('/api/creator/analytics', (req, res) => {
  const { artistId } = req.query;
  const whereArtist = artistId ? 'WHERE t.artist_id = ?' : '';
  const params = artistId ? [String(artistId)] : [];

  const modeRows = db
    .prepare(
      `SELECT pe.mode, COUNT(*) AS cnt
       FROM play_events pe
       JOIN tracks t ON t.id = pe.track_id
       ${whereArtist}
       GROUP BY pe.mode`
    )
    .all(...params);

  const byMode = { audio: 0, video: 0, car_mode: 0 };
  for (const r of modeRows) {
    if (r.mode in byMode) byMode[r.mode] = r.cnt;
  }
  const totalEvents = byMode.audio + byMode.video + byMode.car_mode || 1;

  const countryRows = db
    .prepare(
      `SELECT pe.country,
              COUNT(*) AS total,
              SUM(CASE WHEN pe.mode = 'video' THEN 1 ELSE 0 END) AS video_views,
              SUM(CASE WHEN pe.mode IN ('audio', 'car_mode') THEN 1 ELSE 0 END) AS audio_plays
       FROM play_events pe
       JOIN tracks t ON t.id = pe.track_id
       ${whereArtist}
       GROUP BY pe.country
       ORDER BY total DESC`
    )
    .all(...params);

  const topCountries = countryRows.map((c) => ({
    country: c.country,
    total: c.total,
    videoViews: c.video_views,
    audioPlays: c.audio_plays,
    sharePercent: Math.round((c.total / totalEvents) * 100)
  }));

  const trackStats = db
    .prepare(
      `SELECT t.id, t.title, t.artist_name, t.isrc, t.plays_count, t.likes_count,
              COALESCE(SUM(CASE WHEN pe.mode = 'video' THEN 1 ELSE 0 END), 0) AS recent_video,
              COALESCE(SUM(CASE WHEN pe.mode IN ('audio', 'car_mode') THEN 1 ELSE 0 END), 0) AS recent_audio
       FROM tracks t
       LEFT JOIN play_events pe ON pe.track_id = t.id
       ${whereArtist}
       GROUP BY t.id
       ORDER BY t.plays_count DESC`
    )
    .all(...params);

  const recentAudience = db
    .prepare(
      `SELECT pe.id, pe.listener_name, pe.country, pe.mode, pe.created_at, t.title AS track_title, t.artist_name
       FROM play_events pe
       JOIN tracks t ON t.id = pe.track_id
       ${whereArtist}
       ORDER BY pe.created_at DESC
       LIMIT 15`
    )
    .all(...params);

  res.json({
    byMode,
    topCountries,
    trackStats: trackStats.map((t) => ({
      id: t.id,
      title: t.title,
      artistName: t.artist_name,
      isrc: t.isrc,
      plays: t.plays_count,
      likes: t.likes_count,
      recentVideo: t.recent_video,
      recentAudio: t.recent_audio
    })),
    recentAudience: recentAudience.map((a) => ({
      id: a.id,
      listenerName: a.listener_name,
      country: a.country,
      mode: a.mode,
      trackTitle: a.track_title,
      artistName: a.artist_name,
      createdAt: a.created_at
    }))
  });
});

// --- ADVERTISERS PORTAL & PROGRAMMATIC AD-SERVING API (/api/v1/ads/serve) ---
app.get('/api/ads/campaigns', (req, res) => {
  const campaigns = db.prepare('SELECT * FROM ad_campaigns ORDER BY created_at DESC').all().map((c) => ({
    id: c.id,
    advertiserName: c.advertiser_name,
    campaignTitle: c.campaign_title,
    adFormat: c.ad_format,
    targetGenre: c.target_genre,
    targetCountry: c.target_country,
    budgetUsd: c.budget_usd,
    cpmUsd: c.cpm_usd,
    impressions: c.impressions,
    clicks: c.clicks,
    clickUrl: c.click_url,
    creativeHeadline: c.creative_headline,
    creativeMediaUrl: c.creative_media_url || null,
    status: c.status,
    createdAt: c.created_at
  }));

  const apiKeys = db.prepare('SELECT * FROM ad_api_keys ORDER BY created_at DESC').all().map((k) => ({
    id: k.id,
    partnerName: k.partner_name,
    apiKey: k.api_key,
    requestsCount: k.requests_count,
    createdAt: k.created_at
  }));

  res.json({ campaigns, apiKeys });
});

app.post('/api/ads/campaigns', upload.single('creativeMedia'), (req, res) => {
  const {
    advertiserName,
    campaignTitle,
    adFormat = 'audio_car',
    targetGenre = 'All',
    targetCountry = 'Global',
    budgetUsd = 100,
    cpmUsd = 6.0,
    clickUrl = 'https://domtak.ai',
    creativeHeadline
  } = req.body;

  if (!advertiserName || !campaignTitle || !creativeHeadline) {
    return res.status(400).json({ error: 'Advertiser name, campaign title, and headline are required.' });
  }

  const creativeMediaUrl = req.file
    ? `/api/stream/ads/${req.file.filename}`
    : adFormat === 'video_preroll'
    ? '/api/stream/ads/demo-video-ad.mp4'
    : '/api/stream/ads/demo-audio-ad.mp3';

  const id = `camp-${uuidv4().slice(0, 8)}`;
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO ad_campaigns (
      id, advertiser_name, campaign_title, ad_format, target_genre, target_country,
      budget_usd, cpm_usd, impressions, clicks, click_url, creative_headline, creative_media_url, status, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?, 'active', ?)
  `).run(
    id,
    String(advertiserName).trim(),
    String(campaignTitle).trim(),
    adFormat,
    targetGenre,
    targetCountry,
    Math.max(20, Number(budgetUsd) || 100),
    Math.max(1, Number(cpmUsd) || 6),
    String(clickUrl).trim(),
    String(creativeHeadline).trim(),
    creativeMediaUrl,
    now
  );

  res.status(201).json({ id, creativeMediaUrl, message: 'Ad campaign launched on DomTak.ai Ad Network!' });
});

app.post('/api/v1/ads/click/:campaignId', (req, res) => {
  db.prepare('UPDATE ad_campaigns SET clicks = clicks + 1 WHERE id = ?').run(req.params.campaignId);
  res.json({ ok: true });
});

app.post('/api/ads/api-keys', (req, res) => {
  const { partnerName } = req.body;
  if (!partnerName || !String(partnerName).trim()) {
    return res.status(400).json({ error: 'Partner / Agency name is required.' });
  }
  const id = `key-${uuidv4().slice(0, 8)}`;
  const apiKey = `dt_ad_live_${crypto.randomBytes(12).toString('hex')}`;
  const now = new Date().toISOString();

  db.prepare('INSERT INTO ad_api_keys (id, partner_name, api_key, requests_count, created_at) VALUES (?, ?, ?, 0, ?)').run(
    id,
    String(partnerName).trim(),
    apiKey,
    now
  );

  res.status(201).json({ id, partnerName: String(partnerName).trim(), apiKey, createdAt: now });
});

// Public Programmatic Ad Decision Endpoint (for DSPs, Ad Networks & Mobile/Car Clients)
app.get('/api/v1/ads/serve', (req, res) => {
  const apiKeyHeader = req.headers['x-domtak-ad-key'] || req.query.apiKey;
  if (apiKeyHeader) {
    db.prepare('UPDATE ad_api_keys SET requests_count = requests_count + 1 WHERE api_key = ?').run(String(apiKeyHeader));
  }

  const { format = 'audio_car', genre = 'All', country = 'Global' } = req.query;

  let ad = db
    .prepare(
      `SELECT * FROM ad_campaigns
       WHERE status = 'active'
         AND ad_format = ?
         AND (target_genre = 'All' OR LOWER(target_genre) = LOWER(?))
         AND (target_country = 'Global' OR LOWER(target_country) = LOWER(?))
       ORDER BY impressions ASC LIMIT 1`
    )
    .get(String(format), String(genre), String(country));

  if (!ad) {
    ad = db.prepare(`SELECT * FROM ad_campaigns WHERE status = 'active' ORDER BY impressions ASC LIMIT 1`).get();
  }
  if (!ad) {
    return res.status(204).end();
  }

  db.prepare('UPDATE ad_campaigns SET impressions = impressions + 1 WHERE id = ?').run(ad.id);

  res.json({
    adDecisionId: `imp-${uuidv4().slice(0, 8)}`,
    network: 'DomTak.ai Programmatic Audio/Video Ad API v1',
    campaignId: ad.id,
    advertiser: ad.advertiser_name,
    format: ad.ad_format,
    headline: ad.creative_headline,
    creativeMediaUrl: ad.creative_media_url || null,
    clickUrl: ad.click_url,
    cpmUsd: ad.cpm_usd,
    targetingMatched: { format, genre, country },
    tracking: {
      impressionLogged: true,
      totalImpressions: ad.impressions + 1
    }
  });
});

// --- COMPLIANCE: AUTONOMOUS AI 48-HOUR DMCA / TAKEDOWN TRIAGE ---
app.post('/api/compliance/takedown', (req, res) => {
  const { trackId, reporterEmail, reason, details = '' } = req.body;
  if (!trackId || !reporterEmail || !reason) {
    return res.status(400).json({ error: 'Track, reporter email, and reason are required.' });
  }
  const triage = aiTriageTakedown({ reason, details });
  const id = `rep-${uuidv4().slice(0, 8)}`;
  db.prepare(`
    INSERT INTO takedown_reports (id, track_id, reporter_email, reason, details, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(id, trackId, String(reporterEmail).trim(), String(reason).trim(), String(details).trim(), triage.autoAction, new Date().toISOString());

  res.status(201).json({
    reportId: id,
    autoAction: triage.autoAction,
    slaHours: triage.slaHours,
    message: triage.note
  });
});

// Serve built frontend in production (GCP Cloud Run) — disable HTML caching so updates show immediately
const CLIENT_DIST = path.join(__dirname, '..', '..', 'client', 'dist');
if (fs.existsSync(CLIENT_DIST)) {
  app.use(
    express.static(CLIENT_DIST, {
      setHeaders: (res, filePath) => {
        if (filePath.endsWith('.html')) {
          res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
        }
      }
    })
  );
  app.get('/{*splat}', (req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.sendFile(path.join(CLIENT_DIST, 'index.html'));
  });
}

app.listen(PORT, () => {
  console.log(`🚀 DomTak.ai Streaming Platform API running on http://localhost:${PORT}`);
});
