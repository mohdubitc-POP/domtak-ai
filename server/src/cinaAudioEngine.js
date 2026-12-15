import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';
import { v4 as uuidv4 } from 'uuid';
import { db } from './db.js';
import { getDecryptedSecret } from './secretsSettings.js';
import { uploadToEdgeStorage } from './storage.js';

async function persistCinaAudioToCloud(localFilePath, objectKey, fallbackUrl) {
  try {
    const cloudUrl = await uploadToEdgeStorage(localFilePath, objectKey);
    return cloudUrl || fallbackUrl;
  } catch (err) {
    console.warn('[CinaAudio] Cloud upload fallback to local:', err?.message);
    return fallbackUrl;
  }
}

const GCP_PROJECT = process.env.GCP_PROJECT_ID || 'ubitcbro-domtak';

let cachedToken = null;
let cachedTokenExpiry = 0;

async function getVertexAccessToken() {
  if (cachedToken && Date.now() < cachedTokenExpiry - 60_000) {
    return cachedToken;
  }
  if (process.env.K_SERVICE || process.env.GOOGLE_CLOUD_PROJECT) {
    try {
      const res = await fetch(
        'http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token',
        { headers: { 'Metadata-Flavor': 'Google' } }
      );
      if (res.ok) {
        const data = await res.json();
        cachedToken = data.access_token;
        cachedTokenExpiry = Date.now() + (data.expires_in || 3000) * 1000;
        return cachedToken;
      }
    } catch {
      // fallback below
    }
  }
  if (process.env.VERTEX_ACCESS_TOKEN) return process.env.VERTEX_ACCESS_TOKEN;
  const account = process.env.GCP_LOCAL_ACCOUNT || 'ubitcbro@gmail.com';
  const token = execSync(`gcloud auth print-access-token --account=${account}`, {
    encoding: 'utf-8',
    stdio: ['ignore', 'pipe', 'pipe']
  }).trim();
  cachedToken = token;
  cachedTokenExpiry = Date.now() + 45 * 60 * 1000;
  return token;
}

function probeDurationSec(filePath, fallback = 5) {
  try {
    if (!filePath || !fs.existsSync(filePath)) return fallback;
    const out = execSync(
      `ffprobe -v error -show_entries format=duration -of default=noprint_wrappers=1:nokey=1 "${filePath.replace(/"/g, '\\"')}"`,
      { encoding: 'utf8', timeout: 4000 }
    ).trim();
    const d = parseFloat(out);
    if (Number.isFinite(d) && d > 0) return Math.round(d * 10) / 10;
  } catch {
    // non-fatal
  }
  return fallback;
}

export function mapAudioAssetRow(r) {
  if (!r) return null;
  return {
    id: r.id,
    ownerUserId: r.owner_user_id,
    projectId: r.project_id || null,
    assetType: r.asset_type || 'sfx',
    scope: r.scope || 'scene',
    shotNumber: r.shot_number !== null && r.shot_number !== undefined ? Number(r.shot_number) : null,
    title: r.title,
    prompt: r.prompt || '',
    mood: r.mood || '',
    audioUrl: r.audio_url,
    localPath: r.local_path || null,
    durationSec: Number(r.duration_sec || 5),
    startOffsetSec: Number(r.start_offset_sec || 0),
    volume: Number(r.volume ?? 0.8),
    engine: r.engine || 'fal-sfx',
    pinned: Boolean(r.pinned),
    createdAt: r.created_at
  };
}

/**
 * Translates an Arabic/mixed SFX or Score brief into a crisp English cinema audio prompt
 * using lightweight text-only Gemini Flash (never sends images or user audio).
 */
async function translateAudioPromptToEnglish(rawPrompt, kind = 'sfx', mood = '') {
  const clean = String(rawPrompt || '').trim();
  if (!clean) return kind === 'score' ? 'Cinematic emotional orchestral film score, instrumental only, no vocals' : 'Cinematic ambient atmosphere sound effect';
  const hasArabic = /[\u0600-\u06FF]/.test(clean);
  if (!hasArabic && clean.length >= 16) return clean;
  try {
    const token = await getVertexAccessToken();
    const geminiModel = process.env.VERTEX_GEMINI_FLASH_MODEL || 'gemini-3.8-flash';
    const instruction =
      kind === 'score'
        ? 'You are a Hollywood & Arab cinema film composer. Translate and expand this soundtrack request into ONE concise English musical prompt (max 55 words) for a purely instrumental cinematic score (NO vocals, NO lyrics). Include instruments, tempo feel, harmony, and cinematic dynamics. Return ONLY the English prompt.'
        : 'You are a Hollywood cinema foley & sound effects designer. Translate and refine this sound effect request into ONE crisp English SFX prompt (max 30 words) describing the exact physical sound, texture, acoustics, and space. Return ONLY the English prompt.';
    const res = await fetch(
      `https://aiplatform.googleapis.com/v1/projects/${GCP_PROJECT}/locations/global/publishers/google/models/${geminiModel}:generateContent`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: `${instruction}\n\nRequest: ${clean}${mood ? `\nMood: ${mood}` : ''}` }] }],
          generationConfig: { temperature: 0.4, maxOutputTokens: 120 }
        }),
        signal: AbortSignal.timeout(8000)
      }
    );
    if (res.ok) {
      const data = await res.json().catch(() => ({}));
      const text = String(data?.candidates?.[0]?.content?.parts?.[0]?.text || '').trim().replace(/^["']|["']$/g, '');
      if (text.length > 8) return text;
    }
  } catch (err) {
    console.warn('[CinaAudio] Prompt translation fallback:', err?.message);
  }
  return clean;
}

/**
 * Generates a Cinema Soundtrack (Instrumental Score) for a full Film/Series OR a specific Scene.
 * Powered by Vertex AI Lyria 3 (`lyria-3-pro-preview` / `lyria-3-clip-preview`) in strict instrumental mode.
 */
export async function generateCinaScore({
  userId = 'demo-creator',
  projectId = null,
  scope = 'project',
  shotNumber = null,
  title = '',
  prompt = '',
  mood = 'Cinematic Drama',
  bpm = 86,
  instruments = [],
  durationSec = 30,
  uploadsDir
}) {
  const cleanPrompt = String(prompt || '').trim();
  if (!cleanPrompt) throw new Error('يرجى كتابة وصف الموسيقى التصويرية المطلوبة.');

  const englishScorePrompt = await translateAudioPromptToEnglish(cleanPrompt, 'score', mood);
  const instLine = Array.isArray(instruments) && instruments.length ? ` Featured instruments: ${instruments.join(', ')}.` : '';
  const finalPrompt = `Purely instrumental cinema film soundtrack score, NO vocals, NO singing, NO speech. Mood: ${mood || 'Cinematic'}. Tempo: around ${Number(bpm) || 86} BPM.${instLine} ${englishScorePrompt}`;

  const token = await getVertexAccessToken();
  const modelId = scope === 'scene' && Number(durationSec) <= 30 ? 'lyria-3-clip-preview' : 'lyria-3-pro-preview';
  const endpoint = `https://aiplatform.googleapis.com/v1beta1/projects/${GCP_PROJECT}/locations/global/interactions`;

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      model: modelId,
      input: finalPrompt
    }),
    signal: AbortSignal.timeout(120000)
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data?.error?.message || `تعذّر توليد الموسيقى التصويرية (${response.status})`);
  }

  let audioBase64 = '';
  let mimeType = 'audio/mpeg';
  const outputs = Array.isArray(data?.outputs) ? data.outputs : [];
  for (const out of outputs) {
    if (out?.type === 'audio' && out?.data) {
      audioBase64 = out.data;
      mimeType = out.mime_type || out.mimeType || 'audio/mpeg';
      break;
    }
    const parts = out?.content?.parts || out?.parts || [];
    for (const p of parts) {
      if (p?.inlineData?.data && String(p.inlineData.mimeType || '').startsWith('audio/')) {
        audioBase64 = p.inlineData.data;
        mimeType = p.inlineData.mimeType;
        break;
      }
    }
    if (audioBase64) break;
  }

  if (!audioBase64) {
    throw new Error('لم يُرجع محرك الموسيقى ملفاً صوتياً. جرّب تعديل وصف الموسيقى التصويرية.');
  }

  const ext = mimeType.includes('wav') ? '.wav' : '.mp3';
  const id = `caud-${uuidv4().slice(0, 8)}`;
  const audioDir = path.join(uploadsDir, 'cina-audio');
  fs.mkdirSync(audioDir, { recursive: true });
  const filename = `score-${id}${ext}`;
  const localPath = path.join(audioDir, filename);
  fs.writeFileSync(localPath, Buffer.from(audioBase64, 'base64'));

  const actualDuration = probeDurationSec(localPath, Number(durationSec) || 30);
  const audioUrl = await persistCinaAudioToCloud(localPath, `uploads/cina-audio/${filename}`, `/uploads/cina-audio/${filename}`);
  const finalTitle = String(title || '').trim() || (scope === 'scene' && shotNumber ? `موسيقى المشهد #${shotNumber}` : `موسيقى تصويرية — ${mood || 'سينمائية'}`);
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO studio_audio_assets (
      id, owner_user_id, project_id, asset_type, scope, shot_number, title, prompt, mood,
      audio_url, local_path, duration_sec, start_offset_sec, volume, engine, pinned, created_at
    ) VALUES (?, ?, ?, 'score', ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, 'lyria-score', 1, ?)`
  ).run(
    id,
    String(userId || 'demo-creator'),
    projectId ? String(projectId) : null,
    scope === 'scene' ? 'scene' : 'project',
    shotNumber !== null && shotNumber !== undefined ? Number(shotNumber) : null,
    finalTitle,
    cleanPrompt,
    String(mood || 'Cinematic'),
    audioUrl,
    localPath,
    actualDuration,
    0.45,
    now
  );

  return mapAudioAssetRow(db.prepare('SELECT * FROM studio_audio_assets WHERE id = ?').get(id));
}

/**
 * Generates a specific Cinema Sound Effect / Foley (SFX) in ~2s via fal.ai ElevenLabs SFX v2
 * (or direct ElevenLabs API fallback).
 */
export async function generateCinaSfx({
  userId = 'demo-creator',
  projectId = null,
  shotNumber = null,
  title = '',
  prompt = '',
  durationSec = 4,
  startOffsetSec = 0,
  volume = 0.85,
  uploadsDir
}) {
  const cleanPrompt = String(prompt || '').trim();
  if (!cleanPrompt) throw new Error('يرجى كتابة وصف المؤثر الصوتي المطلوب.');

  const clampedDur = Math.max(0.5, Math.min(22, Number(durationSec) || 4));
  const englishSfxPrompt = await translateAudioPromptToEnglish(cleanPrompt, 'sfx');

  const falKey = String(process.env.FAL_API_KEY || getDecryptedSecret('FAL_API_KEY') || '').trim();
  const elevenKey = String(process.env.ELEVENLABS_API_KEY || getDecryptedSecret('ELEVENLABS_API_KEY') || '').trim();

  let audioBuffer = null;
  let ext = '.mp3';
  let engineUsed = 'fal-sfx';

  // 1) Primary: fal.ai ElevenLabs Sound Effects v2 (~2s, ultra-crisp cinema foley)
  if (falKey) {
    const falRes = await fetch('https://fal.run/fal-ai/elevenlabs/sound-effects/v2', {
      method: 'POST',
      headers: {
        Authorization: `Key ${falKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        text: englishSfxPrompt,
        duration_seconds: clampedDur,
        prompt_influence: 0.45
      }),
      signal: AbortSignal.timeout(45000)
    });
    const falData = await falRes.json().catch(() => ({}));
    const remoteUrl = falData?.audio?.url || falData?.audio_file?.url || falData?.url || '';
    if (falRes.ok && remoteUrl) {
      const dl = await fetch(remoteUrl);
      if (dl.ok) {
        audioBuffer = Buffer.from(await dl.arrayBuffer());
        if (remoteUrl.toLowerCase().includes('.wav')) ext = '.wav';
        engineUsed = 'fal-sfx';
      }
    } else {
      console.warn('[CinaAudio] fal-ai/elevenlabs/sound-effects/v2 warning:', falRes.status, falData?.detail || falData?.error || '');
    }
  }

  // 2) Fallback: Direct ElevenLabs Sound Effects API (if user configured ELEVENLABS_API_KEY)
  if (!audioBuffer && elevenKey) {
    const elRes = await fetch('https://api.elevenlabs.io/v1/sound-generation', {
      method: 'POST',
      headers: {
        'xi-api-key': elevenKey,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        text: englishSfxPrompt,
        duration_seconds: clampedDur,
        prompt_influence: 0.45
      }),
      signal: AbortSignal.timeout(45000)
    });
    if (elRes.ok) {
      audioBuffer = Buffer.from(await elRes.arrayBuffer());
      ext = '.mp3';
      engineUsed = 'elevenlabs-sfx';
    }
  }

  if (!audioBuffer) {
    throw new Error('تعذّر توليد المؤثر الصوتي حالياً. تأكد من تفعيل مفتاح الصوتيات في لوحة الأدمن.');
  }

  const id = `csfx-${uuidv4().slice(0, 8)}`;
  const audioDir = path.join(uploadsDir, 'cina-audio');
  fs.mkdirSync(audioDir, { recursive: true });
  const filename = `sfx-${id}${ext}`;
  const localPath = path.join(audioDir, filename);
  fs.writeFileSync(localPath, audioBuffer);

  const actualDuration = probeDurationSec(localPath, clampedDur);
  const audioUrl = await persistCinaAudioToCloud(localPath, `uploads/cina-audio/${filename}`, `/uploads/cina-audio/${filename}`);
  const finalTitle = String(title || '').trim() || cleanPrompt.slice(0, 42);
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO studio_audio_assets (
      id, owner_user_id, project_id, asset_type, scope, shot_number, title, prompt, mood,
      audio_url, local_path, duration_sec, start_offset_sec, volume, engine, pinned, created_at
    ) VALUES (?, ?, ?, 'sfx', 'scene', ?, ?, ?, '', ?, ?, ?, ?, ?, ?, 0, ?)`
  ).run(
    id,
    String(userId || 'demo-creator'),
    projectId ? String(projectId) : null,
    shotNumber !== null && shotNumber !== undefined ? Number(shotNumber) : null,
    finalTitle,
    cleanPrompt,
    audioUrl,
    localPath,
    actualDuration,
    Math.max(0, Number(startOffsetSec) || 0),
    Math.max(0.05, Math.min(1.5, Number(volume) || 0.85)),
    engineUsed,
    now
  );

  return mapAudioAssetRow(db.prepare('SELECT * FROM studio_audio_assets WHERE id = ?').get(id));
}

export function saveUploadedCinaAudioAsset({
  userId = 'demo-creator',
  projectId = null,
  assetType = 'sfx',
  scope = 'scene',
  shotNumber = null,
  title = '',
  startOffsetSec = 0,
  volume = 0.8,
  file,
  uploadsDir
}) {
  if (!file?.buffer) throw new Error('يرجى اختيار ملف صوتي.');
  const ext = path.extname(file.originalname || '.mp3').toLowerCase() || '.mp3';
  const id = `cupl-${uuidv4().slice(0, 8)}`;
  const audioDir = path.join(uploadsDir, 'cina-audio');
  fs.mkdirSync(audioDir, { recursive: true });
  const filename = `${assetType === 'score' ? 'score' : 'sfx'}-${id}${ext}`;
  const localPath = path.join(audioDir, filename);
  fs.writeFileSync(localPath, file.buffer);

  const actualDuration = probeDurationSec(localPath, 5);
  const audioUrl = `/uploads/cina-audio/${filename}`;
  // Mirror uploaded audio to Cloudflare R2 / GCS in background so it survives Cloud Run restarts
  uploadToEdgeStorage(localPath, `uploads/cina-audio/${filename}`)
    .then((cloudUrl) => {
      if (cloudUrl) {
        db.prepare('UPDATE studio_audio_assets SET audio_url = ? WHERE id = ?').run(cloudUrl, id);
      }
    })
    .catch(() => {});
  const baseTitle = path.basename(file.originalname || filename, ext).replace(/[_-]+/g, ' ').trim();
  const finalTitle = String(title || '').trim() || baseTitle || (assetType === 'score' ? 'موسيقى تصويرية مرفوعة' : 'مؤثر صوتي مرفوع');
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO studio_audio_assets (
      id, owner_user_id, project_id, asset_type, scope, shot_number, title, prompt, mood,
      audio_url, local_path, duration_sec, start_offset_sec, volume, engine, pinned, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, '', '', ?, ?, ?, ?, ?, 'upload', 1, ?)`
  ).run(
    id,
    String(userId || 'demo-creator'),
    projectId ? String(projectId) : null,
    assetType === 'score' ? 'score' : 'sfx',
    scope === 'project' ? 'project' : 'scene',
    shotNumber !== null && shotNumber !== undefined && shotNumber !== '' ? Number(shotNumber) : null,
    finalTitle,
    audioUrl,
    localPath,
    actualDuration,
    Math.max(0, Number(startOffsetSec) || 0),
    Math.max(0.05, Math.min(1.5, Number(volume) || (assetType === 'score' ? 0.45 : 0.85))),
    now
  );

  return mapAudioAssetRow(db.prepare('SELECT * FROM studio_audio_assets WHERE id = ?').get(id));
}

export function listCinaAudioAssets({ userId = null, projectId = null, assetType = null } = {}) {
  const clauses = [];
  const params = [];
  if (userId) {
    clauses.push('owner_user_id = ?');
    params.push(String(userId));
  }
  if (projectId) {
    clauses.push('(project_id = ? OR project_id IS NULL)');
    params.push(String(projectId));
  }
  if (assetType === 'score' || assetType === 'sfx') {
    clauses.push('asset_type = ?');
    params.push(assetType);
  }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = db.prepare(`SELECT * FROM studio_audio_assets ${where} ORDER BY pinned DESC, created_at DESC LIMIT 80`).all(...params);
  return rows.map(mapAudioAssetRow);
}

export function updateCinaAudioAsset(id, patch = {}) {
  const existing = db.prepare('SELECT * FROM studio_audio_assets WHERE id = ?').get(String(id));
  if (!existing) return null;
  const title = patch.title !== undefined ? String(patch.title).trim() || existing.title : existing.title;
  const shotNumber =
    patch.shotNumber !== undefined
      ? patch.shotNumber === null || patch.shotNumber === ''
        ? null
        : Number(patch.shotNumber)
      : existing.shot_number;
  const startOffsetSec = patch.startOffsetSec !== undefined ? Math.max(0, Number(patch.startOffsetSec) || 0) : existing.start_offset_sec;
  const volume = patch.volume !== undefined ? Math.max(0.05, Math.min(1.5, Number(patch.volume) || 0.8)) : existing.volume;
  const pinned = patch.pinned !== undefined ? (patch.pinned ? 1 : 0) : existing.pinned;
  const scope = patch.scope === 'project' || patch.scope === 'scene' ? patch.scope : existing.scope;

  db.prepare(
    `UPDATE studio_audio_assets SET title = ?, shot_number = ?, start_offset_sec = ?, volume = ?, pinned = ?, scope = ? WHERE id = ?`
  ).run(title, shotNumber, startOffsetSec, volume, pinned, scope, String(id));

  return mapAudioAssetRow(db.prepare('SELECT * FROM studio_audio_assets WHERE id = ?').get(String(id)));
}

export function deleteCinaAudioAsset(id) {
  const existing = db.prepare('SELECT * FROM studio_audio_assets WHERE id = ?').get(String(id));
  if (!existing) return false;
  if (existing.local_path && fs.existsSync(existing.local_path)) {
    try {
      fs.unlinkSync(existing.local_path);
    } catch {
      // ignore disk cleanup error
    }
  }
  db.prepare('DELETE FROM studio_audio_assets WHERE id = ?').run(String(id));
  return true;
}
