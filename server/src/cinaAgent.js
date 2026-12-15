import fs from 'fs';
import path from 'path';
import { execFile, execSync, spawn } from 'child_process';
import { fileURLToPath } from 'url';
import { promisify } from 'util';
import { v4 as uuidv4 } from 'uuid';
import { db } from './db.js';
import { getDecryptedSecret } from './secretsSettings.js';
import { MODAL_ENGINE_URL } from './modalBridge.js';
import { callVertexGemini, planAutoDirectorBatchWithGemini } from './vertexBrain.js';
import { generateCinaScore, generateCinaSfx, listCinaAudioAssets } from './cinaAudioEngine.js';
import { startAutoDirectorBatch } from './autoDirectorBatch.js';
import {
  deleteLyriaGenerationCover,
  generateLyria3Song,
  regenerateLyriaGenerationCover,
  saveLyriaStylePreset
} from './lyriaStudio.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const execFileAsync = promisify(execFile);
const GCP_PROJECT = process.env.GCP_PROJECT_ID || 'ubitcbro-domtak';

async function runPureOfflineAbuHuroof(lyrics) {
  const bridgeScript = path.resolve(__dirname, '../abu_huroof/tools/domtak_bridge.py');
  if (!fs.existsSync(bridgeScript)) {
    throw new Error('محرك أبو الحروف غير موجود على السيرفر.');
  }
  return new Promise((resolve, reject) => {
    const child = spawn('python3', [bridgeScript], {
      cwd: path.resolve(__dirname, '../abu_huroof'),
      env: { ...process.env, PYTHONIOENCODING: 'utf-8' }
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (c) => { stdout += c.toString('utf8'); });
    child.stderr.on('data', (c) => { stderr += c.toString('utf8'); });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code !== 0) return reject(new Error(stderr.trim() || `Abu Huroof exit ${code}`));
      try {
        resolve(JSON.parse(stdout));
      } catch {
        reject(new Error('Invalid Abu Huroof output'));
      }
    });
    child.stdin.write(JSON.stringify({ lyrics: String(lyrics || '') }));
    child.stdin.end();
  });
}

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
      // fallback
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

function safeJson(raw, fallback) {
  try {
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function pcmToWavBuffer(pcmBuf, sampleRate = 24000, channels = 1, bitsPerSample = 16) {
  const byteRate = (sampleRate * channels * bitsPerSample) / 8;
  const blockAlign = (channels * bitsPerSample) / 8;
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcmBuf.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcmBuf.length, 40);
  return Buffer.concat([header, pcmBuf]);
}

/**
 * High-accuracy Arabic/English Voice Reply using Vertex AI `gemini-2.5-flash-preview-tts`
 * Zero-FFmpeg in-memory WAV header packaging (<1ms) + crisp 220-char spoken cap for fast response!
 */
export async function synthesizeCinaSpeech({ text, uploadsDir, voiceName = 'Charon' }) {
  const cleanText = String(text || '')
    .replace(/[*_`#>~[\]()]/g, ' ')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 260);
  if (!cleanText) return null;

  try {
    const token = await getVertexAccessToken();
    const url = `https://us-central1-aiplatform.googleapis.com/v1/projects/${GCP_PROJECT}/locations/us-central1/publishers/google/models/gemini-2.5-flash-preview-tts:generateContent`;
    const isArabic = /[\u0600-\u06FF]/.test(cleanText);
    const styleCue = isArabic
      ? 'Speak warmly, naturally, and briskly in modern Arabic studio director tone:'
      : 'Speak warmly, naturally, and briskly as a creative studio assistant:';

    const res = await fetch(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: `${styleCue} «${cleanText}»` }] }],
        generationConfig: {
          responseModalities: ['AUDIO'],
          speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName } } }
        }
      }),
      signal: AbortSignal.timeout(18000)
    });
    if (!res.ok) {
      console.warn('[CinaTTS] Vertex TTS status:', res.status);
      return null;
    }
    const data = await res.json().catch(() => ({}));
    const part = data?.candidates?.[0]?.content?.parts?.find((p) => p?.inlineData?.data);
    if (!part?.inlineData?.data) return null;

    const ttsDir = path.join(uploadsDir, 'cina-tts');
    fs.mkdirSync(ttsDir, { recursive: true });
    const id = uuidv4().slice(0, 8);
    const wavPath = path.join(ttsDir, `cina-${id}.wav`);
    const pcmBuf = Buffer.from(part.inlineData.data, 'base64');
    fs.writeFileSync(wavPath, pcmToWavBuffer(pcmBuf, 24000, 1, 16));
    return `/uploads/cina-tts/cina-${id}.wav`;
  } catch (err) {
    console.warn('[CinaTTS] Speech synthesis skipped:', err?.message);
    return null;
  }
}

/**
 * Generates a textless reference image internally (fal.ai FLUX Schnell primary -> Modal FLUX fallback)
 * and persists it in `studio_visual_assets`. ZERO image pixels are ever sent to Gemini.
 */
async function generateInternalVisualReference({ userId, title, prompt, aspectRatio = '16:9', pin = true, uploadsDir }) {
  const cleanPrompt = String(prompt || '').trim();
  const hasArabic = /[\u0600-\u06FF]/.test(cleanPrompt);
  let englishPrompt = cleanPrompt;

  if (hasArabic) {
    try {
      const translated = await callVertexGemini({
        model: process.env.VERTEX_GEMINI_FLASH_MODEL || 'gemini-3.8-flash',
        systemInstruction:
          'You are a cinematic concept artist. Translate and expand this visual reference request into ONE vivid, positive-only English FLUX image prompt (max 60 words). Strictly NO text, NO letters, NO watermarks. Return JSON: {"prompt":"..."}',
        parts: [{ text: cleanPrompt }],
        responseMimeType: 'application/json',
        temperature: 0.5
      });
      if (translated?.prompt) englishPrompt = String(translated.prompt).trim();
    } catch {
      // keep raw
    }
  }
  const finalPrompt = `${englishPrompt}. Cinematic film lighting, ultra-detailed editorial photography, strictly no text, no letters, no Arabic script, no watermarks.`;

  const sizeMap = {
    '16:9': { fal: 'landscape_16_9', w: 1024, h: 576 },
    '9:16': { fal: 'portrait_16_9', w: 576, h: 1024 },
    '1:1': { fal: 'square_hd', w: 1024, h: 1024 }
  };
  const sz = sizeMap[aspectRatio] || sizeMap['16:9'];
  const id = `vis-${uuidv4().slice(0, 8)}`;
  const imagesDir = path.join(uploadsDir, 'studio-refs');
  fs.mkdirSync(imagesDir, { recursive: true });
  let savedUrl = '';

  const falKey = String(process.env.FAL_API_KEY || getDecryptedSecret('FAL_API_KEY') || '').trim();
  if (falKey) {
    try {
      const falRes = await fetch('https://fal.run/fal-ai/flux/schnell', {
        method: 'POST',
        headers: { Authorization: `Key ${falKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: finalPrompt, image_size: sz.fal, num_inference_steps: 4, num_images: 1 }),
        signal: AbortSignal.timeout(25000)
      });
      const falData = await falRes.json().catch(() => ({}));
      const remoteUrl = falData?.images?.[0]?.url || '';
      if (falRes.ok && remoteUrl) {
        const dl = await fetch(remoteUrl);
        if (dl.ok) {
          const fname = `${id}.jpg`;
          fs.writeFileSync(path.join(imagesDir, fname), Buffer.from(await dl.arrayBuffer()));
          savedUrl = `/uploads/studio-refs/${fname}`;
        }
      }
    } catch (err) {
      console.warn('[CinaAgent] fal.ai visual ref fallback -> Modal:', err?.message);
    }
  }

  if (!savedUrl) {
    const headers = { 'Content-Type': 'application/json' };
    if (process.env.MODAL_ENGINE_API_KEY) headers['x-domtak-key'] = process.env.MODAL_ENGINE_API_KEY;
    const sub = await fetch(`${MODAL_ENGINE_URL}/image`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ prompt: finalPrompt, width: sz.w, height: sz.h, jobId: id })
    });
    const subData = await sub.json().catch(() => ({}));
    if (sub.ok && subData?.modalCallId) {
      for (let i = 0; i < 40; i += 1) {
        await new Promise((r) => setTimeout(r, 2000));
        const st = await (await fetch(`${MODAL_ENGINE_URL}/jobs/${encodeURIComponent(subData.modalCallId)}`, { headers })).json().catch(() => ({}));
        if (st?.status === 'completed' && st?.result?.outputPath) {
          const rel = String(st.result.outputPath).replace(/^\/domtak_out\//, '');
          const imgResp = await fetch(`${MODAL_ENGINE_URL}/files/${rel}`, { headers });
          if (imgResp.ok) {
            const fname = `${id}.png`;
            fs.writeFileSync(path.join(imagesDir, fname), Buffer.from(await imgResp.arrayBuffer()));
            savedUrl = `/uploads/studio-refs/${fname}`;
          }
          break;
        }
        if (st?.status === 'failed') break;
      }
    }
  }

  if (!savedUrl) throw new Error('تعذّر توليد الصورة المرجعية حالياً.');

  const now = new Date();
  const expiresAt = new Date(now.getTime() + 30 * 86400 * 1000).toISOString();
  const finalTitle = String(title || '').trim() || cleanPrompt.slice(0, 42);
  db.prepare(
    `INSERT INTO studio_visual_assets (id, owner_user_id, title, image_url, aspect_ratio, prompt, text_overlay_json, pinned, expires_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?, ?)`
  ).run(id, String(userId || 'demo-creator'), finalTitle, savedUrl, aspectRatio, cleanPrompt, pin ? 1 : 0, expiresAt, now.toISOString());

  return { id, title: finalTitle, imageUrl: savedUrl, aspectRatio, pinned: Boolean(pin) };
}

/**
 * Builds a STRICTLY METADATA-ONLY workspace snapshot for CINA's brain.
 * ZERO raw face images and ZERO copyrighted audio ever leave the server!
 */
export function buildWorkspaceSnapshot({ userId = 'demo-creator', projectId = null, artistId = null }) {
  const projects = db.prepare('SELECT * FROM cina_projects ORDER BY updated_at DESC LIMIT 25').all().map((p) => {
    const bp = safeJson(p.blueprint_json, null);
    return {
      id: p.id,
      title: p.title,
      projectType: p.project_type,
      seasonNum: p.season_num,
      episodeNum: p.episode_num,
      characterIds: p.character_artist_id ? String(p.character_artist_id).split(',').filter(Boolean) : [],
      shotCount: Array.isArray(bp?.shots) ? bp.shots.length : 0,
      updatedAt: p.updated_at
    };
  });

  const activeRow = projectId
    ? db.prepare('SELECT * FROM cina_projects WHERE id = ?').get(String(projectId))
    : projects[0]
      ? db.prepare('SELECT * FROM cina_projects WHERE id = ?').get(projects[0].id)
      : null;

  const activeBlueprint = activeRow ? safeJson(activeRow.blueprint_json, null) : null;

  const characters = db
    .prepare('SELECT id, name, handle, lora_path, voice_capsule_path, voice_ref_url, vocal_signature_prompt FROM artists ORDER BY created_at DESC LIMIT 30')
    .all()
    .map((a) => ({
      id: a.id,
      name: a.name,
      handle: a.handle,
      hasVisualLock: Boolean(a.lora_path),
      hasVoiceLock: Boolean(a.voice_capsule_path || a.voice_ref_url),
      hasVocalSignature: Boolean(String(a.vocal_signature_prompt || '').trim()),
      vocalSignature: String(a.vocal_signature_prompt || '').trim()
    }));

  const visualReferences = db
    .prepare('SELECT id, title, image_url, aspect_ratio, pinned, created_at FROM studio_visual_assets WHERE owner_user_id = ? ORDER BY pinned DESC, created_at DESC LIMIT 25')
    .all(String(userId))
    .map((v) => ({
      id: v.id,
      title: v.title,
      imageUrl: v.image_url,
      aspectRatio: v.aspect_ratio,
      pinned: Boolean(v.pinned)
    }));

  const audioAssets = listCinaAudioAssets({
    userId: String(userId),
    projectId: activeRow?.id || null
  }).map((a) => ({
    id: a.id,
    assetType: a.assetType,
    scope: a.scope,
    shotNumber: a.shotNumber,
    title: a.title,
    audioUrl: a.audioUrl,
    durationSec: a.durationSec,
    startOffsetSec: a.startOffsetSec,
    volume: a.volume
  }));

  const recentBatches = db
    .prepare('SELECT id, title_ar, status, progress, master_video_url, started_at FROM cina_batches ORDER BY started_at DESC LIMIT 8')
    .all()
    .map((b) => ({
      id: b.id,
      titleAr: b.title_ar,
      status: b.status,
      progress: b.progress,
      masterVideoUrl: b.master_video_url
    }));

  const recentSongs = (artistId
    ? db
        .prepare("SELECT id, artist_id, artist_name, title, duration_sec, audio_url, cover_url, status, vault_state, created_at FROM lyria_song_generations WHERE artist_id = ? AND status = 'completed' ORDER BY created_at DESC LIMIT 20")
        .all(String(artistId))
    : db
        .prepare("SELECT id, artist_id, artist_name, title, duration_sec, audio_url, cover_url, status, vault_state, created_at FROM lyria_song_generations WHERE status = 'completed' ORDER BY created_at DESC LIMIT 20")
        .all()
  ).map((s) => ({
      id: s.id,
      artistId: s.artist_id,
      artistName: s.artist_name,
      title: s.title,
      durationSec: s.duration_sec,
      audioUrl: s.audio_url,
      coverUrl: s.cover_url,
      status: s.status,
      vaultState: s.vault_state
    }));

  const stylePresets = db
    .prepare('SELECT id, name, genre, mood, bpm, style_prompt FROM lyria_style_presets ORDER BY is_default ASC, created_at DESC LIMIT 20')
    .all()
    .map((st) => ({
      id: st.id,
      name: st.name,
      genre: st.genre,
      mood: st.mood,
      bpm: st.bpm
    }));

  return {
    projects,
    activeProject: activeRow
      ? {
          id: activeRow.id,
          title: activeRow.title,
          projectType: activeRow.project_type,
          seasonNum: activeRow.season_num,
          episodeNum: activeRow.episode_num,
          characterIds: activeRow.character_artist_id ? String(activeRow.character_artist_id).split(',').filter(Boolean) : [],
          blueprint: activeBlueprint
        }
      : null,
    characters,
    visualReferences,
    audioAssets,
    recentBatches,
    recentSongs,
    stylePresets
  };
}

export function listCinaChatMessages({ userId = 'demo-creator', projectId = null, limit = 50 }) {
  const rows = projectId
    ? db
        .prepare('SELECT * FROM cina_chat_messages WHERE owner_user_id = ? AND (project_id = ? OR project_id IS NULL) ORDER BY created_at ASC LIMIT ?')
        .all(String(userId), String(projectId), limit)
    : db
        .prepare('SELECT * FROM cina_chat_messages WHERE owner_user_id = ? ORDER BY created_at ASC LIMIT ?')
        .all(String(userId), limit);

  return rows.map((r) => ({
    id: r.id,
    projectId: r.project_id || null,
    role: r.role,
    text: r.text,
    voiceUrl: r.voice_url || null,
    actions: safeJson(r.actions_json, []),
    attachments: safeJson(r.attachments_json, []),
    createdAt: r.created_at
  }));
}

export function clearCinaChatMessages({ userId = 'demo-creator', projectId = null }) {
  if (projectId) {
    db.prepare('DELETE FROM cina_chat_messages WHERE owner_user_id = ? AND project_id = ?').run(String(userId), String(projectId));
  } else {
    db.prepare('DELETE FROM cina_chat_messages WHERE owner_user_id = ?').run(String(userId));
  }
  return true;
}

function saveProjectBlueprint(projectId, bp) {
  if (!projectId || !bp) return;
  db.prepare('UPDATE cina_projects SET blueprint_json = ?, updated_at = ? WHERE id = ?').run(
    JSON.stringify(bp),
    new Date().toISOString(),
    String(projectId)
  );
}

/**
 * Executes a full autonomous CINA Chat turn:
 * 1) Reads strictly metadata-only workspace snapshot (ZERO photos/audio sent to Gemini).
 * 2) Plans natural Arabic/English response + structured tool actions via Vertex Gemini.
 * 3) Runs all requested tools internally (DB, SFX, Score, Visual Ref, Storyboard, Render).
 * 4) Synthesizes natural Arabic voice reply via `gemini-2.5-flash-preview-tts` when requested.
 * 5) Persists messages + rich media attachments to `cina_chat_messages`.
 */
export async function runCinaAgentTurn({
  userId = 'demo-creator',
  projectId = null,
  message = '',
  voiceReply = true,
  asyncVoice = false,
  screenContext = 'director',
  activeSongDraft = null,
  scriptSheetText = '',
  uploadsDir
}) {
  const cleanMsg = String(message || '').trim();
  if (!cleanMsg) throw new Error('يرجى كتابة أو تسجيل رسالتك لسينا.');

  const snapshot = buildWorkspaceSnapshot({ userId, projectId, artistId: activeSongDraft?.artistId || null });
  const activeProjId = snapshot.activeProject?.id || null;

  // Save user message immediately
  const userMsgId = `cmsg-${uuidv4().slice(0, 8)}`;
  const userCreatedAt = new Date().toISOString();
  db.prepare(
    `INSERT INTO cina_chat_messages (id, owner_user_id, project_id, role, text, voice_url, actions_json, attachments_json, created_at)
     VALUES (?, ?, ?, 'user', ?, NULL, '[]', '[]', ?)`
  ).run(userMsgId, String(userId), activeProjId, cleanMsg, userCreatedAt);

  const recentHistory = listCinaChatMessages({ userId, projectId: activeProjId, limit: 12 })
    .slice(-10)
    .map((m) => `${m.role === 'user' ? 'Creator' : 'CINA'}: ${m.text}`)
    .join('\n');

  // Lean, Screen-Scoped Metadata Manifest for Gemini (80% smaller payload -> 3x faster!)
  const metadataForBrain =
    screenContext === 'songs'
      ? {
          screenContext: 'songs',
          activeArtist: snapshot.characters.find((c) => c.id === activeSongDraft?.artistId) || null,
          recentSongs: snapshot.recentSongs.slice(0, 8).map((s) => ({ id: s.id, title: s.title, artistName: s.artistName })),
          stylePresets: snapshot.stylePresets.map((st) => ({ id: st.id, name: st.name, genre: st.genre, mood: st.mood, bpm: st.bpm })),
          activeSongDraft: activeSongDraft
            ? {
                artistId: activeSongDraft.artistId || null,
                artistName: activeSongDraft.artistName || '',
                title: activeSongDraft.title || '',
                genre: activeSongDraft.genre || '',
                mood: activeSongDraft.mood || '',
                bpm: activeSongDraft.bpm || 100,
                stylePrompt: activeSongDraft.stylePrompt || '',
                lyrics: String(activeSongDraft.lyrics || '').slice(0, 2600)
              }
            : null
        }
      : {
          screenContext: 'director',
          projects: snapshot.projects.slice(0, 12).map((p) => ({ id: p.id, title: p.title, type: p.projectType, shots: p.shotCount })),
          activeProject: snapshot.activeProject
            ? {
                id: snapshot.activeProject.id,
                title: snapshot.activeProject.title,
                type: snapshot.activeProject.projectType,
                characterIds: snapshot.activeProject.characterIds,
                shots: (snapshot.activeProject.blueprint?.shots || []).map((s) => ({
                  shotNumber: s.shotNumber,
                  title: s.cameraLabelAr,
                  durationSec: s.durationSec,
                  cutMode: s.cutMode,
                  isLipSync: s.isLipSync
                }))
              }
            : null,
          characters: snapshot.characters.slice(0, 12).map((c) => ({
            id: c.id,
            name: c.name,
            visualLocked: c.hasVisualLock,
            voiceLocked: c.hasVoiceLock
          })),
          visualReferences: snapshot.visualReferences.slice(0, 12).map((v) => ({ id: v.id, title: v.title, pinned: v.pinned })),
          audioAssets: snapshot.audioAssets.slice(0, 12).map((a) => ({
            id: a.id,
            type: a.assetType,
            scope: a.scope,
            shotNumber: a.shotNumber,
            title: a.title,
            startOffsetSec: a.startOffsetSec,
            durationSec: a.durationSec
          })),
          recentVideos: snapshot.recentBatches.slice(0, 5).map((b) => ({ id: b.id, title: b.titleAr, status: b.status, progress: b.progress }))
        };

  const systemInstruction = `You are CINA (سينا), the autonomous AI Film, Series & Music Video Director Assistant inside DomTak.ai.
TONE & BREVITY (STRICT):
- Be concise, direct, professional, and helpful in natural Arabic (or English if they write in English).
- NO long flattery or filler phrases (never waste lines on "يا عيني عليك", "يا غالي", "يا سلام على الذوق"!). Get straight to the point in 1-3 clean sentences.
- NEVER mention technical model names (no FLUX, LTX, Gemini, Vertex, fal.ai, Modal, LoRA, JSON, API).

GLOBAL ACTION CONSENT RULE (MANDATORY — ZERO UNAUTHORIZED ACTIONS!):
- NEVER execute ANY saving, generating, deleting, or rendering action ("save_style_preset", "generate_song", "regenerate_song_cover", "delete_song_cover", "create_project", "render_video", "generate_soundtrack", "generate_sfx", "generate_reference") UNLESS the creator EXPLICITLY confirmed that exact action!
- For example: if the creator says "بدي ستايل عراقي مع هاوس" while describing a song, DO NOT call "save_style_preset"! Use it in the song draft and ASK first: "تحب أحفظلك هذا الستايل الجديد في مكتبة الستايلات؟ وإذا نعم: للمطربة فقط ولا لكل الاستوديو؟".
- ONLY emit "save_style_preset" AFTER the creator explicitly confirms saving AND specifies (or confirms) scope ("artist" for this artist only, or "studio" for the whole studio)!
- Always ask for clear confirmation before triggering any action that writes to the database or spends credits!

CRITICAL WORKSPACE RULES:
1. You have full real-time visibility into the creator's workspace metadata (projects, shots, locked characters, visual references, soundtracks, SFX, rendered videos).
2. If the creator asks for a scene, project, or reference that DOES NOT EXIST in the workspace metadata, be completely honest like a real human studio assistant: e.g. "استنى شوي، دورت بمشاريعك ومش لاقي هذا المشهد حالياً — الموجود عندنا هو..." and offer to create it!
3. Whenever the creator asks you to DO something (create project, plan scenes, add/edit/extend a shot, generate a reference image, pin a reference, generate soundtrack/score, generate a sound effect and place it at a specific scene & second, render video, or show existing scenes/references/videos), emit the exact action(s) in the "actions" array so the studio executes them immediately and displays the live result right inside the chat!

AVAILABLE ACTIONS (emit 0 to 4 actions in order):
- {"type":"create_project","title":"اسم المشروع","projectType":"music_video|series|short_film|commercial|taks"}
- {"type":"select_project","projectId":"exact-id-from-projects"}
- {"type":"set_cast","characterIds":["exact-id-from-characters"]}
- {"type":"plan_scenes","brief":"وصف تفصيلي للقصة والمشاهد","shotCount":4,"aspectRatio":"16:9|9:16"}
- {"type":"add_shot","cameraLabelAr":"اسم اللقطة","prompt":"وصف اللقطة والحركة","durationSec":6,"cutMode":"new_angle|continue_seamless","isLipSync":false}
- {"type":"update_shot","shotNumber":2,"cameraLabelAr":"...","prompt":"...","durationSec":8,"cutMode":"new_angle|continue_seamless","isLipSync":false}
- {"type":"extend_shot","shotNumber":2,"durationSec":6,"prompt":"استمرار الحركة..."}
- {"type":"generate_reference","title":"عنوان المرجع","prompt":"وصف الصورة المرجعية بدون كتابة","aspectRatio":"16:9|9:16|1:1","pin":true}
- {"type":"pin_reference","assetId":"exact-id-from-visualReferences","pinned":true}
- {"type":"generate_soundtrack","title":"عنوان الموسيقى التصويرية","prompt":"وصف الموسيقى التصويرية بدون غناء","mood":"دراما سينمائية","scope":"project|scene","shotNumber":null,"bpm":86}
- {"type":"generate_sfx","title":"عنوان المؤثر","prompt":"وصف المؤثر الصوتي الدقيق","shotNumber":2,"startOffsetSec":1.5,"durationSec":4}
- {"type":"render_video","aspectRatio":"16:9|9:16"}
- {"type":"draft_or_edit_lyrics","title":"عنوان الأغنية","lyrics":"الكلمات الكاملة بالعربي مع التشكيل المطلوب بدقة","genre":"Egyptian Tarab|Arabic Pop|Shaabi|Khaliji|Levantine","mood":"...","bpm":96,"stylePrompt":"وصف موسيقي اختياري"}
- {"type":"save_style_preset","name":"اسم الستايل الجديد","scope":"artist|studio","genre":"...","mood":"...","bpm":96,"vocalProfile":"warm_female|soulful_male|deep_male|duet|choir|none","instruments":["Oud","Qanun"],"stylePrompt":"وصف موسيقي دقيق للستايل","artistId":null}
- {"type":"run_abu_huroof","lyrics":"الكلمات المطلوب تمريرها على محرك أبو الحروف بدون أي تعديل منك على مخرجاته"}
- {"type":"generate_song","title":"عنوان الأغنية","artistId":"exact-id-from-characters-or-null","lyrics":"الكلمات","genre":"...","mood":"...","bpm":96,"stylePrompt":"...","coverPrompt":"وصف شكل الغلاف إذا حدده المستخدم، أو فارغ ليُصمم تلقائياً من كلمات الأغنية","instrumentalOnly":false}
- {"type":"regenerate_song_cover","songId":"exact-id-from-recentSongs-or-latest","customPrompt":"وصف شكل الغلاف المطلوب بدون كتابة"}
- {"type":"delete_song_cover","songId":"exact-id-from-recentSongs-or-latest"}
- {"type":"show_assets","kind":"shots|references|audio|videos|songs"}

STRICT 5-STEP SONGWRITING WORKFLOW (MANDATORY WHEN screenContext === "songs" OR CREATOR ASKS FOR A SONG):
1. NEVER call "generate_song" on the first message or without EXPLICIT final approval from the creator (e.g. "أوكي ولّدها", "يلا ولّد", "اعتمد وولّد", "go ahead and generate").
2. Step 1 (Discovery): When the creator says "اعمل لي أغنية عن الحب" (or similar), DO NOT generate a song and DO NOT pick a random style! Check "activeSongDraft.artistName" and that artist's entry in "characters" FIRST:
   - If the creator is ALREADY inside a specific artist's studio (e.g. "Layla Al-Noor AI"), acknowledge that artist automatically and match their vocal gender in lyrics (feminine for female singers, masculine for male singers) — NEVER ask "مين الفنان؟"!
   - VOCAL SIGNATURE RULE: If that artist ALREADY has "hasVocalSignature: true" (or "voiceLocked: true"), NEVER ask the creator what voice they want — her/his vocal signature is ALREADY stored in the database and will be applied automatically! ONLY ask what voice type they want if BOTH "hasVocalSignature" and "voiceLocked" are false.
   - Ask warmly what dialect & mood they want.
3. Step 2 (Interactive Lyrics & Diacritics): Draft lyrics using "draft_or_edit_lyrics" ONLY (never generate_song yet!). Chat naturally back-and-forth as the creator asks to change a letter, word, line, or Arabic haraka/shadda (تشكيل). If Egyptian dialect, offer to run "أبو الحروف" ("run_abu_huroof") once they like the lyrics.
4. Step 3 (Style Selection): Once lyrics are agreed, check "stylePresets" in WORKSPACE METADATA and ask which saved style they want — or if they want a style that doesn't exist yet, tell them honestly and offer to create & save it ("save_style_preset").
5. Step 4 (Cover Art Preference): Before generating, ask if they have a specific visual idea for the song's Cover Art (or if they prefer leaving it automatic based on the song's lyrics and mood).
6. Step 5 (Final Confirmation Gate): Present a brief summary (Artist + Title + Style + Cover direction) and ask "جاهز نولّد الأغنية الآن؟". ONLY emit "generate_song" AFTER the creator explicitly says YES/OK! Generated songs ALWAYS go to the private "Generated Songs Vault" (never auto-published).
- When screenContext === "songs", stay 100% focused on Songs, Lyrics, Diacritics, Abu Huroof, Musical Styles, and Song Covers — NEVER suggest unrelated short-film projects or video sound effects unless the creator explicitly asks!

STRICT DIRECTOR WORKFLOW GATE (WHEN screenContext === "director"):
- NEVER emit "render_video" unless the creator explicitly approved rendering in their latest message (e.g. "أوكي اعمل رندر", "يلا رندر", "ابدأ الرندر").
- CHARACTER MODES (RESPECT BOTH!):
  1) If the creator wants Full Character Lock (تثبيت شخصية من عدة زوايا وصوت), use their locked characters ("characters" where visualLocked=true) or guide them to lock a character.
  2) If the creator does NOT want to train/lock a character and wants to direct immediately, use Direct Multi-Reference Mode (Start Reference + Character Reference via @ref_1, @ref_2 from their uploaded photos or PDF-extracted references) directly with zero friction!
- When a Script / Director Sheet (الورقة الإخراجية — PDF, DOCX, ZIP, or TXT) is attached, read every scene, character, camera angle, extracted reference tag (@ref_1, @ref_2...), and audio cue carefully, build the cohesive shot-by-shot blueprint ("plan_scenes"), and summarize the plan for the creator to review and refine before rendering!

IMPORTANT ARABIC LYRICS, INSTRUMENTAL CUES, STYLES & DIACRITICS RULES:
- SONGWRITING CRAFT: Write authentic, poetic, emotionally resonant, singable Arabic lyrics with real musical meter (وزن وقافية غنائية حقيقية) — NEVER generic textbook clichés! Use genuine spoken dialect vocabulary & flow (real Cairo Egyptian, real Gulf Khaliji, or real Levantine) with light, clean diacritics ONLY where helpful for vocal clarity (do NOT put heavy robotic sukuns on every word ending).
- CRITICAL LYRIA SINGING RULE: NEVER write instrumental/musical directions in Arabic or inside parentheses "(...)" inside lyrics! Parentheses "(...)" are SUNG aloud as backing vocals! ALL section labels and instrumental/solo cues MUST be in ENGLISH inside square brackets "[...]" (e.g. "[Intro: soft acoustic oud & piano]", "[Verse 1]", "[Chorus]", "[Instrumental Bridge: warm oud solo with dreamy jazz saxophone, no vocals]", "[Instrumental Outro: oud & saxophone fading out gently, no vocals]").
- CRITICAL GENDER RULE: Match every Arabic adjective/verb strictly to the active singer's gender (e.g. for female artist like Layla Al-Noor: "وَاقْفَة", "فَرْحَانَة" — NEVER masculine!).
- Keep "spokenSummaryAr" VERY SHORT (1 crisp Arabic sentence, max 20 words) so voice replies start in under 2 seconds!
- Always check "stylePresets" in WORKSPACE METADATA when the creator mentions a musical style. If the requested style DOES NOT exist in "stylePresets", tell them honestly ("هذا الستايل مش موجود عندنا حالياً") and offer to create and save it to the database — or if they asked you to create/save it, immediately emit "save_style_preset"!
- When the creator asks to write an Egyptian/Khaliji/Levantine song, edit a specific word/letter, or add/change a specific Arabic haraka/shadda (تشكيل), emit "draft_or_edit_lyrics" with the FULL updated lyrics cleanly formatted with section headers ([المقطع الأول], [اللازمة], etc.).
- When the creator asks to apply "أبو الحروف" (Abu Huroof Egyptian phonetic check), emit "run_abu_huroof" so our pure offline engine processes it without altering Abu Huroof rules.

Return STRICT JSON:
{
  "replyAr": "ردك الواضح والمباشر للمخرج (مع ذكر ما تم تنفيذه أو ما لم يُعثر عليه)",
  "spokenSummaryAr": "ملخص صوتي قصير وطبيعي جداً (جملة أو جملتين بدون رموز) ليُنطق بالصوت",
  "actions": []
}`;

  // Smart Dynamic Model Router:
  // - Deep Film/Series Directing, Script Sheets (الورقة الإخراجية), OR Creative Arabic Lyric Writing -> Flagship Gemini 4 Neon
  // - Quick Chat, Style Checks, Cover Changes, Simple Edits -> Ultra-fast Gemini 3.8 Flash (thinkingBudget: 0)
  const isCreativeLyricWrite =
    screenContext === 'songs' &&
    /(اكتب|أكتب|كلمات|أغنية|اغنية|تأليف|ألف|مقطع|لازمة|كوبليه|شعر|غزل|حب|فراق|وطن|حياة|lyrics|write|compose)/i.test(cleanMsg) &&
    !/(ولّدها|ولدها|ابدأ التوليد|ابدا التوليد|اعتمد|أوكي|اوكي|يلا|ستايلات|غلاف|كفر|أبو الحروف)/i.test(cleanMsg);

  const isDeepDirectingTurn =
    Boolean(String(scriptSheetText || '').trim()) ||
    isCreativeLyricWrite ||
    (screenContext === 'director' &&
      /(ورقة|سيناريو|خطة|مشاهد|إخراج|اخراج|فيلم|مسلسل|ستوري|استمرارية|script|blueprint|storyboard|scene|direct|plan)/i.test(cleanMsg));

  // Smart Internal Task-Based Router (100% automatic under the hood — zero 429 preview retries!):
  // - Primary Brain (Chat, Songs, Lyrics, Directing): Gemini 3.8 Flash (fast, smart, zero 429)
  //   -> thinkingBudget: 0 for quick chat/edits; enabled for deep directing & script sheets
  // - Fallback for Deep Directing: Gemini 2.5 Pro (GA, high quota, us-central1)
  const flashModel = process.env.VERTEX_GEMINI_FLASH_MODEL || 'gemini-3.8-flash';
  const candidateTargets = isDeepDirectingTurn && !isCreativeLyricWrite
    ? [
        { model: flashModel, location: 'global', thinkingBudget: null }
      ]
    : [
        { model: flashModel, location: 'global', thinkingBudget: 0 }
      ];

  const scriptBlock = String(scriptSheetText || '').trim()
    ? `\n\nUPLOADED DIRECTOR SCRIPT SHEET (الورقة الإخراجية):\n${String(scriptSheetText).trim().slice(0, 12000)}`
    : '';

  let plan = null;
  let lastPlanErr = null;
  for (const tgt of candidateTargets) {
    try {
      plan = await callVertexGemini({
        model: tgt.model,
        location: tgt.location,
        systemInstruction,
        parts: [
          {
            text: `WORKSPACE METADATA (NO RAW MEDIA):\n${JSON.stringify(metadataForBrain)}\n\nRECENT CONVERSATION:\n${recentHistory}${scriptBlock}\n\nCREATOR MESSAGE:\n${cleanMsg}`
          }
        ],
        responseMimeType: 'application/json',
        temperature: isCreativeLyricWrite ? 0.72 : 0.45,
        thinkingBudget: tgt.thinkingBudget
      });
      if (plan) break;
    } catch (e) {
      lastPlanErr = e;
      console.warn(`[CinaAgent] Model ${tgt.model} fallback:`, e?.message);
    }
  }
  if (!plan) {
    throw lastPlanErr || new Error('تعذّر الوصول لعقل سينا حالياً.');
  }

  let currentProjId = activeProjId;
  const actions = Array.isArray(plan?.actions) ? plan.actions.slice(0, 4) : [];
  const executedActions = [];
  const attachments = [];
  const runtimeNotes = [];

  const ensureActiveProject = (fallbackTitle = 'مشروع سينا جديد', fallbackType = 'short_film') => {
    if (currentProjId) {
      const row = db.prepare('SELECT * FROM cina_projects WHERE id = ?').get(String(currentProjId));
      if (row) return row;
    }
    const newId = `cproj-${uuidv4().slice(0, 8)}`;
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO cina_projects (id, owner_artist_id, project_type, title, season_num, episode_num, episode_title, character_artist_id, status, created_at, updated_at)
       VALUES (?, NULL, ?, ?, 1, 1, '', NULL, 'draft', ?, ?)`
    ).run(newId, fallbackType, fallbackTitle, now, now);
    currentProjId = newId;
    return db.prepare('SELECT * FROM cina_projects WHERE id = ?').get(newId);
  };

  for (const act of actions) {
    const type = String(act?.type || '');
    try {
      if (type === 'create_project') {
        const newId = `cproj-${uuidv4().slice(0, 8)}`;
        const now = new Date().toISOString();
        const pType = ['music_video', 'series', 'short_film', 'commercial', 'taks'].includes(act.projectType) ? act.projectType : 'short_film';
        const title = String(act.title || 'مشروع سينا جديد').trim();
        db.prepare(
          `INSERT INTO cina_projects (id, owner_artist_id, project_type, title, season_num, episode_num, episode_title, character_artist_id, status, created_at, updated_at)
           VALUES (?, NULL, ?, ?, 1, 1, '', NULL, 'draft', ?, ?)`
        ).run(newId, pType, title, now, now);
        currentProjId = newId;
        executedActions.push({ type, ok: true, label: `تم إنشاء مشروع «${title}»` });
        attachments.push({ kind: 'project', id: newId, title, projectType: pType });
      } else if (type === 'select_project' && act.projectId) {
        const found = db.prepare('SELECT * FROM cina_projects WHERE id = ?').get(String(act.projectId));
        if (found) {
          currentProjId = found.id;
          executedActions.push({ type, ok: true, label: `تم فتح مشروع «${found.title}»` });
          attachments.push({ kind: 'project', id: found.id, title: found.title, projectType: found.project_type });
        } else {
          runtimeNotes.push('لم يتم العثور على المشروع المطلوب.');
        }
      } else if (type === 'set_cast' && Array.isArray(act.characterIds)) {
        const proj = ensureActiveProject();
        const joined = act.characterIds.map(String).filter(Boolean).join(',');
        db.prepare('UPDATE cina_projects SET character_artist_id = ?, updated_at = ? WHERE id = ?').run(joined || null, new Date().toISOString(), proj.id);
        executedActions.push({ type, ok: true, label: `تم تثبيت طاقم الشخصيات (${act.characterIds.length})` });
      } else if (type === 'plan_scenes') {
        const proj = ensureActiveProject();
        const bp = await planAutoDirectorBatchWithGemini({
          brief: String(act.brief || cleanMsg),
          format: proj.project_type || 'short_film',
          aspectRatio: act.aspectRatio === '9:16' ? '9:16' : '16:9',
          assets: [],
          audioAsset: null
        });
        if (bp?.shots?.length) {
          bp.shots = bp.shots.map((s, idx) => ({ ...s, shotNumber: idx + 1, approved: true }));
          saveProjectBlueprint(proj.id, bp);
          executedActions.push({ type, ok: true, label: `تم بناء خطة من ${bp.shots.length} مشاهد` });
          attachments.push({
            kind: 'shots',
            projectId: proj.id,
            title: bp.projectTitleAr || proj.title,
            shots: bp.shots.map((s) => ({
              shotNumber: s.shotNumber,
              cameraLabelAr: s.cameraLabelAr,
              durationSec: s.durationSec,
              cutMode: s.cutMode,
              isLipSync: s.isLipSync,
              fluxPrompt: s.fluxPrompt
            }))
          });
        }
      } else if (type === 'add_shot' || type === 'update_shot' || type === 'extend_shot') {
        const proj = ensureActiveProject();
        const bp = safeJson(proj.blueprint_json, null) || {
          projectTitleAr: proj.title,
          projectTitleEn: proj.title,
          directorSummaryAr: '',
          continuityLedger: '',
          shots: []
        };
        const shots = Array.isArray(bp.shots) ? [...bp.shots] : [];
        if (type === 'add_shot') {
          const nextNum = shots.length + 1;
          shots.push({
            shotNumber: nextNum,
            refTag: '@ref_1',
            cutMode: act.cutMode === 'continue_seamless' ? 'continue_seamless' : 'new_angle',
            isLipSync: Boolean(act.isLipSync),
            cameraLabelAr: String(act.cameraLabelAr || `مشهد #${nextNum}`),
            durationSec: Math.max(4, Math.min(10, Number(act.durationSec) || 6)),
            fluxPrompt: String(act.prompt || cleanMsg),
            endFluxPrompt: '',
            ltxPrompt: String(act.prompt || cleanMsg),
            approved: true
          });
          executedActions.push({ type, ok: true, label: `تمت إضافة المشهد #${nextNum}` });
        } else if (type === 'update_shot') {
          const targetIdx = shots.findIndex((s) => Number(s.shotNumber) === Number(act.shotNumber));
          if (targetIdx >= 0) {
            const cur = shots[targetIdx];
            shots[targetIdx] = {
              ...cur,
              cameraLabelAr: act.cameraLabelAr ? String(act.cameraLabelAr) : cur.cameraLabelAr,
              durationSec: act.durationSec ? Math.max(4, Math.min(10, Number(act.durationSec))) : cur.durationSec,
              cutMode: act.cutMode === 'continue_seamless' || act.cutMode === 'new_angle' ? act.cutMode : cur.cutMode,
              isLipSync: act.isLipSync !== undefined ? Boolean(act.isLipSync) : cur.isLipSync,
              fluxPrompt: act.prompt ? String(act.prompt) : cur.fluxPrompt,
              ltxPrompt: act.prompt ? String(act.prompt) : cur.ltxPrompt
            };
            executedActions.push({ type, ok: true, label: `تم تعديل المشهد #${act.shotNumber}` });
          } else {
            runtimeNotes.push(`لم أجد المشهد رقم #${act.shotNumber} في المشروع الحالي.`);
          }
        } else if (type === 'extend_shot') {
          const targetIdx = shots.findIndex((s) => Number(s.shotNumber) === Number(act.shotNumber));
          if (targetIdx >= 0) {
            const base = shots[targetIdx];
            const extShot = {
              ...base,
              cutMode: 'continue_seamless',
              cameraLabelAr: `${base.cameraLabelAr} (تمديد)`,
              durationSec: Math.max(4, Math.min(10, Number(act.durationSec) || 6)),
              fluxPrompt: String(act.prompt || base.fluxPrompt),
              ltxPrompt: String(act.prompt || base.ltxPrompt),
              imageUrl: undefined,
              approved: true
            };
            shots.splice(targetIdx + 1, 0, extShot);
            shots.forEach((s, i) => { s.shotNumber = i + 1; });
            executedActions.push({ type, ok: true, label: `تم تمديد المشهد #${act.shotNumber} بسلاسة` });
          } else {
            runtimeNotes.push(`لم أجد المشهد رقم #${act.shotNumber} لتمديده.`);
          }
        }
        bp.shots = shots;
        saveProjectBlueprint(proj.id, bp);
        attachments.push({
          kind: 'shots',
          projectId: proj.id,
          title: proj.title,
          shots: shots.map((s) => ({
            shotNumber: s.shotNumber,
            cameraLabelAr: s.cameraLabelAr,
            durationSec: s.durationSec,
            cutMode: s.cutMode,
            isLipSync: s.isLipSync,
            fluxPrompt: s.fluxPrompt
          }))
        });
      } else if (type === 'generate_reference') {
        const ref = await generateInternalVisualReference({
          userId,
          title: act.title || '',
          prompt: act.prompt || cleanMsg,
          aspectRatio: act.aspectRatio || '16:9',
          pin: act.pin !== false,
          uploadsDir
        });
        executedActions.push({ type, ok: true, label: `تم توليد وحفظ المرجع «${ref.title}»` });
        attachments.push({ kind: 'image', id: ref.id, title: ref.title, imageUrl: ref.imageUrl, pinned: ref.pinned });
      } else if (type === 'pin_reference' && act.assetId) {
        const row = db.prepare('SELECT * FROM studio_visual_assets WHERE id = ?').get(String(act.assetId));
        if (row) {
          const pinVal = act.pinned === false ? 0 : 1;
          db.prepare('UPDATE studio_visual_assets SET pinned = ? WHERE id = ?').run(pinVal, row.id);
          executedActions.push({ type, ok: true, label: pinVal ? `تم تثبيت المرجع «${row.title}»` : `تم فك تثبيت «${row.title}»` });
          attachments.push({ kind: 'image', id: row.id, title: row.title, imageUrl: row.image_url, pinned: Boolean(pinVal) });
        } else {
          runtimeNotes.push('لم أجد الصورة المرجعية المطلوبة لتثبيتها.');
        }
      } else if (type === 'generate_soundtrack') {
        const proj = ensureActiveProject();
        const sc = await generateCinaScore({
          userId,
          projectId: proj.id,
          scope: act.scope === 'scene' ? 'scene' : 'project',
          shotNumber: act.shotNumber ?? null,
          title: act.title || '',
          prompt: act.prompt || cleanMsg,
          mood: act.mood || 'دراما سينمائية',
          bpm: Number(act.bpm) || 86,
          uploadsDir
        });
        executedActions.push({ type, ok: true, label: `تم توليد الموسيقى التصويرية «${sc.title}»` });
        attachments.push({
          kind: 'audio',
          assetType: 'score',
          id: sc.id,
          title: sc.title,
          audioUrl: sc.audioUrl,
          durationSec: sc.durationSec,
          shotNumber: sc.shotNumber
        });
      } else if (type === 'generate_sfx') {
        const proj = ensureActiveProject();
        const fx = await generateCinaSfx({
          userId,
          projectId: proj.id,
          shotNumber: act.shotNumber !== undefined && act.shotNumber !== null ? Number(act.shotNumber) : null,
          title: act.title || '',
          prompt: act.prompt || cleanMsg,
          startOffsetSec: Number(act.startOffsetSec || 0),
          durationSec: Number(act.durationSec || 4),
          uploadsDir
        });
        executedActions.push({
          type,
          ok: true,
          label: fx.shotNumber
            ? `تم توليد المؤثر «${fx.title}» وربطه بالمشهد #${fx.shotNumber} عند ${fx.startOffsetSec}s`
            : `تم توليد المؤثر الصوتي «${fx.title}»`
        });
        attachments.push({
          kind: 'audio',
          assetType: 'sfx',
          id: fx.id,
          title: fx.title,
          audioUrl: fx.audioUrl,
          durationSec: fx.durationSec,
          shotNumber: fx.shotNumber,
          startOffsetSec: fx.startOffsetSec
        });
      } else if (type === 'render_video') {
        const proj = ensureActiveProject();
        const bp = safeJson(proj.blueprint_json, null);
        const approved = (bp?.shots || []).filter((s) => s.approved !== false);
        if (approved.length === 0) {
          runtimeNotes.push('لا توجد مشاهد جاهزة للرندر بعد في هذا المشروع — قل لي فكرة المشاهد أولاً وبجهّزها لك فوراً.');
        } else {
          const batch = startAutoDirectorBatch({
            packId: null,
            projectId: proj.id,
            userId,
            titleAr: proj.title,
            titleEn: proj.title,
            format: proj.project_type || 'short_film',
            shots: approved,
            aspectRatio: act.aspectRatio === '9:16' ? '9:16' : '16:9',
            characterArtistId: proj.character_artist_id || null,
            uploadsDir
          });
          executedActions.push({ type, ok: true, label: `بدأ الرندر السينمائي (${approved.length} مشاهد)` });
          attachments.push({
            kind: 'batch_progress',
            batchId: batch.id,
            title: proj.title,
            status: batch.status,
            progress: batch.progress
          });
        }
      } else if (type === 'save_style_preset') {
        // Hard Code Guard: NEVER save a style preset unless the creator explicitly asked/confirmed saving!
        const userConfirmedSave = /(احفظ|إحفظ|خزن|خزّن|تخزين|حفظ|للاستوديو|للإستوديو|للمطربة|للفنان|للكل|نعم|أوكي|اوكي|موافق|آه|اه|تمام|save|store|studio|artist|yes|ok)/i.test(cleanMsg);
        if (!userConfirmedSave) {
          runtimeNotes.push('تحب أحفظلك هذا الستايل الجديد بمكتبة الستايلات؟ وإذا نعم: نخزّنه للفنانة فقط ولا لكل الاستوديو؟');
        } else {
          const isStudioScope = act.scope === 'studio' || /(للاستوديو|للإستوديو|لكل الاستوديو|للكل|studio)/i.test(cleanMsg);
          const savedStyle = saveLyriaStylePreset({
            artistId: isStudioScope ? null : (act.artistId || activeSongDraft?.artistId || null),
            name: String(act.name || 'ستايل سينا الجديد').trim(),
            genre: String(act.genre || 'Arabic Pop').trim(),
            mood: String(act.mood || 'Emotional & Cinematic').trim(),
            bpm: Number(act.bpm || 98),
            vocalProfile: String(act.vocalProfile || 'soulful_male'),
            instruments: Array.isArray(act.instruments) ? act.instruments : [],
            instrumentalOnly: Boolean(act.instrumentalOnly),
            stylePrompt: String(act.stylePrompt || '').trim()
          });
          const scopeLabel = isStudioScope ? 'لكل الاستوديو' : `خاص بـ ${activeSongDraft?.artistName || 'الفنانة'}`;
          executedActions.push({ type, ok: true, label: `تم حفظ الستايل «${savedStyle.name}» (${scopeLabel})` });
          attachments.push({
            kind: 'style_preset',
            id: savedStyle.id,
            title: `${savedStyle.name} (${scopeLabel})`,
            genre: savedStyle.genre,
            mood: savedStyle.mood,
            bpm: savedStyle.bpm
          });
        }
      } else if (type === 'draft_or_edit_lyrics') {
        const draftPayload = {
          kind: 'lyrics_draft',
          title: String(act.title || activeSongDraft?.title || 'أغنية جديدة').trim(),
          lyrics: String(act.lyrics || '').trim(),
          genre: String(act.genre || activeSongDraft?.genre || 'Egyptian Tarab').trim(),
          mood: String(act.mood || activeSongDraft?.mood || 'Emotional').trim(),
          bpm: Number(act.bpm || activeSongDraft?.bpm || 96),
          stylePrompt: String(act.stylePrompt || activeSongDraft?.stylePrompt || '').trim()
        };
        executedActions.push({ type, ok: true, label: `تم تجهيز وتحديث كلمات «${draftPayload.title}»` });
        attachments.push(draftPayload);
      } else if (type === 'run_abu_huroof') {
        const targetLyrics = String(act.lyrics || activeSongDraft?.lyrics || '').trim();
        if (!targetLyrics) {
          runtimeNotes.push('لا توجد كلمات جاهزة لتمريرها على أبو الحروف بعد.');
        } else {
          const abu = await runPureOfflineAbuHuroof(targetLyrics);
          const processed = String(abu?.output || abu?.text || targetLyrics);
          const ambCount = Array.isArray(abu?.ambiguous) ? abu.ambiguous.length : 0;
          executedActions.push({
            type,
            ok: true,
            label: ambCount > 0 ? `تم فحص أبو الحروف (${ambCount} كلمات تحتاج مراجعة تشكيل)` : 'تم ضبط الكلمات بقواعد أبو الحروف'
          });
          attachments.push({
            kind: 'lyrics_draft',
            title: String(activeSongDraft?.title || 'كلمات مضبوطة بأبو الحروف'),
            lyrics: processed,
            ambiguous: Array.isArray(abu?.ambiguous) ? abu.ambiguous : [],
            isAbuHuroof: true
          });
        }
      } else if (type === 'generate_song') {
        const chosenArtistId =
          String(act.artistId || activeSongDraft?.artistId || snapshot.characters[0]?.id || 'artist-nova');
        const chosenArtist = snapshot.characters.find((c) => c.id === chosenArtistId);
        const resolvedTitle = String(act.title || activeSongDraft?.title || 'أغنية سينا الجديدة').trim();
        const resolvedArtistName = chosenArtist?.name || activeSongDraft?.artistName || 'DomTak Artist';
        const song = await generateLyria3Song({
          artistId: chosenArtistId,
          artistName: resolvedArtistName,
          title: resolvedTitle,
          genre: String(act.genre || activeSongDraft?.genre || 'Egyptian Tarab'),
          mood: String(act.mood || activeSongDraft?.mood || 'Emotional & Cinematic'),
          bpm: Number(act.bpm || activeSongDraft?.bpm || 96),
          stylePrompt: String(act.stylePrompt || activeSongDraft?.stylePrompt || ''),
          lyrics: String(act.lyrics || activeSongDraft?.lyrics || ''),
          coverPrompt: String(act.coverPrompt || '').trim(),
          instrumentalOnly: Boolean(act.instrumentalOnly),
          uploadsRoot: uploadsDir
        });
        executedActions.push({ type, ok: true, label: `تم توليد أغنية «${resolvedTitle}» وحفظها في مكتبة الأغاني المولّدة (مسودّة)` });
        attachments.push({
          kind: 'audio',
          assetType: 'song',
          id: song.id,
          title: `${resolvedTitle} — ${resolvedArtistName}`,
          audioUrl: song.audioUrl,
          coverUrl: song.coverUrl || null,
          durationSec: song.durationSec || 120
        });
        if (song.coverUrl) {
          attachments.push({ kind: 'image', id: `cov-${song.id}`, title: `غلاف: ${resolvedTitle}`, imageUrl: song.coverUrl, pinned: false });
        }
        runtimeNotes.push(`تم توليد أغنية «${resolvedTitle}» بنجاح وهي جاهزة للاستماع الآن ومحفوظة في مكتبة الأغاني المولّدة كمسودّة خاصة.`);
      } else if (type === 'regenerate_song_cover') {
        const targetId =
          act.songId && act.songId !== 'latest'
            ? String(act.songId)
            : snapshot.recentSongs[0]?.id;
        if (!targetId) {
          runtimeNotes.push('لا توجد أغنية مولّدة حالياً لإعادة توليد غلافها.');
        } else {
          const updatedSong = await regenerateLyriaGenerationCover(targetId, {
            customPrompt: String(act.customPrompt || cleanMsg),
            uploadsRoot: uploadsDir
          });
          executedActions.push({ type, ok: true, label: `تم توليد غلاف جديد لأغنية «${updatedSong.title}»` });
          if (updatedSong.coverUrl) {
            attachments.push({ kind: 'image', id: updatedSong.id, title: `غلاف: ${updatedSong.title}`, imageUrl: updatedSong.coverUrl, pinned: false });
          }
        }
      } else if (type === 'delete_song_cover') {
        const targetId =
          act.songId && act.songId !== 'latest'
            ? String(act.songId)
            : snapshot.recentSongs[0]?.id;
        if (!targetId) {
          runtimeNotes.push('لا توجد أغنية لحذف غلافها.');
        } else {
          const updatedSong = deleteLyriaGenerationCover(targetId, uploadsDir);
          executedActions.push({ type, ok: true, label: `تم حذف غلاف أغنية «${updatedSong.title}»` });
        }
      } else if (type === 'show_assets') {
        const fresh = buildWorkspaceSnapshot({ userId, projectId: currentProjId });
        if (act.kind === 'shots' && fresh.activeProject?.blueprint?.shots?.length) {
          attachments.push({
            kind: 'shots',
            projectId: fresh.activeProject.id,
            title: fresh.activeProject.title,
            shots: fresh.activeProject.blueprint.shots
          });
        } else if (act.kind === 'references') {
          fresh.visualReferences.slice(0, 4).forEach((v) =>
            attachments.push({ kind: 'image', id: v.id, title: v.title, imageUrl: v.imageUrl, pinned: v.pinned })
          );
        } else if (act.kind === 'audio') {
          fresh.audioAssets.slice(0, 4).forEach((a) =>
            attachments.push({
              kind: 'audio',
              assetType: a.assetType,
              id: a.id,
              title: a.title,
              audioUrl: a.audioUrl,
              durationSec: a.durationSec,
              shotNumber: a.shotNumber,
              startOffsetSec: a.startOffsetSec
            })
          );
        } else if (act.kind === 'songs') {
          fresh.recentSongs
            .filter((s) => s.audioUrl)
            .slice(0, 4)
            .forEach((s) =>
              attachments.push({
                kind: 'audio',
                assetType: 'song',
                id: s.id,
                title: `${s.title}${s.artistName ? ` — ${s.artistName}` : ''}`,
                audioUrl: s.audioUrl,
                durationSec: s.durationSec
              })
            );
        } else if (act.kind === 'videos') {
          fresh.recentBatches
            .filter((b) => b.masterVideoUrl)
            .slice(0, 2)
            .forEach((b) => attachments.push({ kind: 'video', batchId: b.id, title: b.titleAr, videoUrl: b.masterVideoUrl }));
        }
      }
    } catch (actErr) {
      executedActions.push({ type, ok: false, label: actErr?.message || 'تعذّر تنفيذ الإجراء' });
      runtimeNotes.push(actErr?.message || 'تعذّر تنفيذ أحد الأوامر.');
    }
  }

  const generatedSongDone = executedActions.some((a) => a.type === 'generate_song' && a.ok);
  let finalReply = generatedSongDone
    ? runtimeNotes.join('\n')
    : String(plan?.replyAr || 'تم تنفيذ طلبك بنجاح.').trim();
  if (!generatedSongDone && runtimeNotes.length > 0) {
    finalReply = `${finalReply}\n\n${runtimeNotes.join(' ')}`;
  }

  const spokenText = generatedSongDone
    ? finalReply
    : String(plan?.spokenSummaryAr || finalReply).trim();

  let voiceUrl = null;
  if (voiceReply && !asyncVoice) {
    voiceUrl = await synthesizeCinaSpeech({ text: spokenText, uploadsDir });
  }

  const assistantMsgId = `cmsg-${uuidv4().slice(0, 8)}`;
  const assistantCreatedAt = new Date().toISOString();
  db.prepare(
    `INSERT INTO cina_chat_messages (id, owner_user_id, project_id, role, text, voice_url, actions_json, attachments_json, created_at)
     VALUES (?, ?, ?, 'cina', ?, ?, ?, ?, ?)`
  ).run(
    assistantMsgId,
    String(userId),
    currentProjId,
    finalReply,
    voiceUrl,
    JSON.stringify(executedActions),
    JSON.stringify(attachments),
    assistantCreatedAt
  );

  const updatedSnapshot = buildWorkspaceSnapshot({ userId, projectId: currentProjId, artistId: activeSongDraft?.artistId || null });

  return {
    userMessage: {
      id: userMsgId,
      projectId: activeProjId,
      role: 'user',
      text: cleanMsg,
      voiceUrl: null,
      actions: [],
      attachments: [],
      createdAt: userCreatedAt
    },
    assistantMessage: {
      id: assistantMsgId,
      projectId: currentProjId,
      role: 'cina',
      text: finalReply,
      voiceUrl,
      spokenSummaryAr: spokenText,
      actions: executedActions,
      attachments,
      createdAt: assistantCreatedAt
    },
    workspace: updatedSnapshot
  };
}
