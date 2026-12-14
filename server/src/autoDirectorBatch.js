import fs from 'fs';
import path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { v4 as uuidv4 } from 'uuid';
import { db } from './db.js';
import { planAutoDirectorBatchWithGemini } from './vertexBrain.js';
import { MODAL_ENGINE_URL, generateCheckedKeyframe, getRenderJob, startSceneRenderJob, uploadAssetToModal } from './modalBridge.js';
import { uploadToEdgeStorage } from './storage.js';
import { transcodeAndPublishHlsToEdge } from './hls.js';

const execFileAsync = promisify(execFile);

const autoPacks = new Map();
const autoBatches = new Map();

const IMG_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp']);
const AUDIO_EXTS = new Set(['.mp3', '.wav', '.m4a']);
const TEXT_EXTS = new Set(['.txt', '.md', '.csv', '.json']);

function safeJsonParse(raw, fallback) {
  try {
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function walkFiles(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.') || entry.name === '__MACOSX') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(full, out);
    else out.push(full);
  }
  return out;
}

function persistPack(pack) {
  try {
    db.prepare(
      `INSERT OR REPLACE INTO cina_packs (id, user_id, pack_dir, assets_json, audio_asset_json, prompts_text, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(
      pack.packId,
      pack.userId || 'demo-creator',
      pack.packDir,
      JSON.stringify(pack.assets || []),
      pack.audioAsset ? JSON.stringify(pack.audioAsset) : null,
      pack.promptsText || '',
      pack.createdAt
    );
  } catch (err) {
    console.warn('[CINA] Failed to persist pack to DB:', err?.message);
  }
}

function persistBatch(batch) {
  try {
    db.prepare(
      `INSERT OR REPLACE INTO cina_batches (
        id, pack_id, user_id, title_ar, title_en, format, aspect_ratio,
        status, stage, stage_label_ar, progress, shots_json,
        master_video_url, error, started_at, finished_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      batch.id,
      batch.packId || null,
      batch.userId || 'demo-creator',
      batch.titleAr || '',
      batch.titleEn || '',
      batch.format || 'music_video',
      batch.aspectRatio || '16:9',
      batch.status || 'running',
      batch.stage || 'rendering_shots',
      batch.stageLabelAr || '',
      Number(batch.progress || 0),
      JSON.stringify(batch.shots || []),
      batch.masterVideoUrl || null,
      batch.error || null,
      Number(batch.startedAt || Date.now()),
      batch.finishedAt ? Number(batch.finishedAt) : null,
      new Date().toISOString()
    );
  } catch (err) {
    console.warn('[CINA] Failed to persist batch to DB:', err?.message);
  }
}

/**
 * Slices an exact per-shot audio window (startSec -> startSec + durationSec)
 * and normalizes MP3 / M4A / WAV into clean 48kHz PCM WAV for frame-accurate LTX 2.5 lip-sync & beat-lock.
 */
export async function sliceAudioForShot({ audioPath, startSec = 0, durationSec = 8, outPath, normalizeForLipSync = false }) {
  if (!audioPath || !fs.existsSync(audioPath)) return null;
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  const safeStart = Math.max(0, Number(startSec) || 0);
  const safeDur = Math.max(2, Math.min(12, Number(durationSec) || 8));
  const args = [
    '-y',
    '-ss', String(safeStart),
    '-t', String(safeDur),
    '-i', audioPath,
    '-vn'
  ];
  if (normalizeForLipSync) {
    // Rule #41: Light noise gate + -14 LUFS normalization keeps syllable valleys razor-sharp for LTX-2.5 A2VidTwoStage!
    args.push('-af', 'agate=threshold=0.018:ratio=4:attack=10:release=80,loudnorm=I=-14:TP=-1.5:LRA=11');
  }
  args.push('-acodec', 'pcm_s16le', '-ar', '48000', '-ac', '2', outPath);
  await execFileAsync('ffmpeg', args);
  return fs.existsSync(outPath) ? outPath : null;
}

/**
 * Unpacks a creator's .zip pack OR multi-file upload into a persistent Reference Asset Dock (@ref_1, @ref_2...).
 */
export async function ingestAutoDirectorPack({ files = [], uploadsDir, userId = 'demo-creator' }) {
  const packId = `adp-${uuidv4().slice(0, 8)}`;
  const packDir = path.join(uploadsDir, 'autodirector', packId);
  fs.mkdirSync(packDir, { recursive: true });

  for (const f of files) {
    const ext = path.extname(f.originalname || '').toLowerCase();
    const safeName = path.basename(f.originalname || `file-${uuidv4().slice(0, 6)}${ext}`).replace(/[^a-zA-Z0-9._-]/g, '_');
    const savedPath = path.join(packDir, safeName);
    fs.writeFileSync(savedPath, f.buffer);

    if (ext === '.zip') {
      const extractDir = path.join(packDir, 'extracted');
      fs.mkdirSync(extractDir, { recursive: true });
      try {
        await execFileAsync('unzip', ['-o', savedPath, '-d', extractDir]);
      } catch (err) {
        throw new Error(`Failed to unpack ZIP file: ${err?.message || 'unzip error'}`);
      }
      fs.unlinkSync(savedPath);
    }
  }

  const allFiles = walkFiles(packDir).sort();
  const assets = [];
  let audioAsset = null;
  let promptsText = '';

  let refIdx = 1;
  for (const absPath of allFiles) {
    const ext = path.extname(absPath).toLowerCase();
    const relFromUploads = path.relative(uploadsDir, absPath).split(path.sep).join('/');
    const publicUrl = `/uploads/${relFromUploads}`;
    const filename = path.basename(absPath);

    if (IMG_EXTS.has(ext)) {
      assets.push({
        tag: `@ref_${refIdx}`,
        filename,
        publicUrl,
        localPath: absPath
      });
      refIdx += 1;
    } else if (AUDIO_EXTS.has(ext) && !audioAsset) {
      audioAsset = { filename, publicUrl, localPath: absPath };
    } else if (TEXT_EXTS.has(ext) && !promptsText) {
      try {
        promptsText = fs.readFileSync(absPath, 'utf-8').slice(0, 8000);
      } catch {
        // ignore unreadable text file
      }
    }
  }

  const pack = {
    packId,
    userId,
    packDir,
    assets,
    audioAsset,
    promptsText,
    createdAt: new Date().toISOString()
  };
  autoPacks.set(packId, pack);
  persistPack(pack);

  return {
    packId,
    assets: assets.map(({ tag, filename, publicUrl }) => ({ tag, filename, publicUrl })),
    audioAsset: audioAsset ? { filename: audioAsset.filename, publicUrl: audioAsset.publicUrl } : null,
    promptsText
  };
}

export function getAutoDirectorPack(packId) {
  if (!packId) return null;
  if (autoPacks.has(packId)) return autoPacks.get(packId);
  try {
    const row = db.prepare('SELECT * FROM cina_packs WHERE id = ?').get(packId);
    if (!row) return null;
    const hydrated = {
      packId: row.id,
      userId: row.user_id,
      packDir: row.pack_dir,
      assets: safeJsonParse(row.assets_json, []),
      audioAsset: safeJsonParse(row.audio_asset_json, null),
      promptsText: row.prompts_text || '',
      createdAt: row.created_at
    };
    autoPacks.set(packId, hydrated);
    return hydrated;
  } catch {
    return null;
  }
}

export function listAutoDirectorHistory(userId = null, limit = 12) {
  try {
    const packsRows = userId
      ? db.prepare('SELECT * FROM cina_packs WHERE user_id = ? ORDER BY created_at DESC LIMIT ?').all(userId, limit)
      : db.prepare('SELECT * FROM cina_packs ORDER BY created_at DESC LIMIT ?').all(limit);
    const batchesRows = userId
      ? db.prepare('SELECT * FROM cina_batches WHERE user_id = ? ORDER BY started_at DESC LIMIT ?').all(userId, limit)
      : db.prepare('SELECT * FROM cina_batches ORDER BY started_at DESC LIMIT ?').all(limit);

    return {
      packs: packsRows.map((r) => ({
        packId: r.id,
        assets: safeJsonParse(r.assets_json, []).map(({ tag, filename, publicUrl }) => ({ tag, filename, publicUrl })),
        audioAsset: safeJsonParse(r.audio_asset_json, null),
        promptsText: r.prompts_text || '',
        createdAt: r.created_at
      })),
      batches: batchesRows.map((r) => ({
        id: r.id,
        packId: r.pack_id,
        titleAr: r.title_ar,
        titleEn: r.title_en,
        format: r.format,
        aspectRatio: r.aspect_ratio,
        status: r.status,
        stage: r.stage,
        stageLabelAr: r.stage_label_ar,
        progress: r.progress,
        shots: safeJsonParse(r.shots_json, []),
        masterVideoUrl: r.master_video_url,
        error: r.error,
        startedAt: r.started_at,
        finishedAt: r.finished_at
      }))
    };
  } catch {
    return { packs: [], batches: [] };
  }
}

/**
 * Generates Page-1 Multi-Reference Visual Blueprint via Gemini 4 Neon Vision.
 * Supports optional custom domain rules (customRulesPath / customRulesText) + cumulative audio timeline + optional End Frame.
 */
export async function generateAutoDirectorBlueprint({
  packId,
  brief = '',
  format = 'music_video',
  aspectRatio = '16:9',
  promptsText = '',
  customRulesPath = '',
  customRulesText = ''
}) {
  const pack = packId ? getAutoDirectorPack(packId) : null;
  const assets = pack?.assets || [];
  const combinedPrompts = promptsText || pack?.promptsText || '';

  let mergedCustomRules = String(customRulesText || '').trim();
  if (customRulesPath && fs.existsSync(customRulesPath)) {
    try {
      const fromFile = fs.readFileSync(customRulesPath, 'utf-8').trim();
      mergedCustomRules = mergedCustomRules ? `${fromFile}\n\n${mergedCustomRules}` : fromFile;
    } catch {
      // ignore unreadable custom rules file
    }
  }

  const plan = await planAutoDirectorBatchWithGemini({
    brief,
    promptsText: combinedPrompts,
    format,
    aspectRatio,
    assets,
    audioAsset: pack?.audioAsset || null,
    customRulesText: mergedCustomRules
  });

  // Rule #19 Deterministic Sanitizer: map @ref_N -> official FLUX.2-klein "image N" syntax, block stray mics on non-stage shots, and gate rear-view lip-sync
  const cleanPromptTokens = (txt = '', isStage = false) => {
    let out = String(txt || '')
      .replace(/@ref_1\b/gi, 'the exact subject from image 1')
      .replace(/@ref_2\b/gi, 'the exact subject from image 2')
      .replace(/@ref_(\d+)\b/gi, 'the exact subject from image $1');
    if (!isStage) {
      out = out
        .replace(/\b(?:holding|gripping|singing into|clutching|carrying)\s+(?:a\s+)?(?:matte\s+black\s+)?(?:handheld\s+)?(?:dynamic\s+|vintage\s+|wireless\s+|cordless\s+)?(?:stage\s+)?microphone\b/gi, 'with natural empty hands')
        .replace(/\b(?:into|near|towards?)\s+(?:a\s+|the\s+)?(?:matte\s+black\s+)?(?:handheld\s+)?(?:dynamic\s+|vintage\s+)?microphone\b/gi, 'passionately into the air')
        .replace(/\b(?:handheld\s+|dynamic\s+|stage\s+)?microphone\b/gi, '');
    }
    return out.replace(/\s{2,}/g, ' ').trim();
  };

  // Attach public ref preview URL + exact cumulative audio timeline + cutMode + isLipSync to each shot
  const assetByTag = new Map(assets.map((a) => [a.tag, a]));
  let cursorSec = 0;
  const shots = (plan?.shots || []).map((s, idx) => {
    const matched = assetByTag.get(s.refTag) || assets[idx % Math.max(1, assets.length)] || null;
    const durationSec = Math.max(4, Math.min(10, Number(s.durationSec || 6)));
    const audioStartSec = Number.isFinite(Number(s.audioStartSec)) ? Math.max(0, Number(s.audioStartSec)) : cursorSec;
    cursorSec = audioStartSec + durationSec;
    const cutMode = idx > 0 && s.cutMode === 'continue_seamless' ? 'continue_seamless' : 'new_angle';
    const loc = String(s.sceneLocation || '').toLowerCase();
    const combinedRaw = `${s.fluxPrompt || ''} ${s.ltxPrompt || ''} ${s.cameraLabelAr || ''}`.toLowerCase();
    const isStageShot = loc.includes('stage') || /\b(domtak\s+stage|concert\s+stage|truss|stage\s+lights|spotlights\s+sweeping)\b/i.test(combinedRaw);
    const isRearView = /\b(rear\s+tracking|from\s+behind|behind\s+him|behind\s+her|back\s+to\s+camera|walking\s+away)\b/i.test(combinedRaw);
    const isLipSync = Boolean(s.isLipSync) && !isRearView;
    const fluxPrompt = cleanPromptTokens(s.fluxPrompt, isStageShot);
    const endFluxPrompt = isLipSync ? '' : cleanPromptTokens(s.endFluxPrompt || '', isStageShot);
    const ltxPrompt = cleanPromptTokens(s.ltxPrompt, isStageShot);
    return {
      ...s,
      shotNumber: Number(s.shotNumber || idx + 1),
      cutMode,
      isLipSync,
      durationSec,
      audioStartSec,
      fluxPrompt,
      endFluxPrompt,
      ltxPrompt,
      refTag: matched?.tag || '',
      refPreviewUrl: matched?.publicUrl || ''
    };
  });

  return {
    packId: pack?.packId || null,
    projectTitleAr: plan?.projectTitleAr || 'مشروع سينا دايركتور — المخرج سينا',
    projectTitleEn: plan?.projectTitleEn || 'CINA Director Production',
    directorSummaryAr: plan?.directorSummaryAr || '',
    continuityLedger: plan?.continuityLedger || '',
    shots
  };
}

/**
 * STAGE 3 (Visual Storyboard Approval BEFORE Video Render — pennies per shot!):
 * Generates all shot keyframes sequentially using Multi-Ref Visual Chaining
 * (`[@ref_X, previousShotKeyFrame]`) + Gemini 3.8 Flash Visual Continuity & Blocking Auto-QC
 * so the creator inspects and approves EVERY shot before spending H100 video credits!
 */
function resolveLockedCharacterContext(characterArtistId) {
  if (!characterArtistId) return null;
  try {
    const artist = db.prepare('SELECT id, name, lora_path, voice_capsule_path, voice_ref_modal_path FROM artists WHERE id = ?').get(String(characterArtistId));
    if (!artist) return null;
    const latestJob = db
      .prepare('SELECT trigger_token, angle_sheet_json FROM character_lora_jobs WHERE artist_id = ? ORDER BY updated_at DESC LIMIT 1')
      .get(artist.id);
    const triggerWord = String(latestJob?.trigger_token || '').trim();
    let refModalPath = null;
    try {
      const angles = latestJob?.angle_sheet_json ? JSON.parse(latestJob.angle_sheet_json) : [];
      const preferred =
        angles.find((a) => (a.id === 'front' || a.key === 'front') && a.modalPath) ||
        angles.find((a) => a.approved && a.modalPath) ||
        angles.find((a) => a.modalPath);
      if (preferred?.modalPath) refModalPath = preferred.modalPath;
    } catch {
      // ignore
    }
    return {
      artistId: artist.id,
      name: artist.name,
      triggerWord,
      loraPath: artist.lora_path || null,
      refModalPath
    };
  } catch {
    return null;
  }
}

function injectCharacterTrigger(prompt, triggerWord) {
  const clean = String(prompt || '').trim();
  if (!triggerWord) return clean;
  if (clean.toLowerCase().includes(triggerWord.toLowerCase())) return clean;
  return `${triggerWord}, ${clean}`;
}

export async function generateCinaStoryboardFrames({
  packId,
  shots = [],
  continuityLedger = '',
  aspectRatio = '16:9',
  characterArtistId = null
}) {
  const pack = packId ? getAutoDirectorPack(packId) : null;
  const charCtx = resolveLockedCharacterContext(characterArtistId);
  const assetByTag = new Map((pack?.assets || []).map((a) => [a.tag, a]));
  const uploadedRefCache = new Map();
  const previewId = `prv-${uuidv4().slice(0, 8)}`;

  let prevModalImagePath = null;
  const enrichedShots = [];

  for (let idx = 0; idx < shots.length; idx += 1) {
    const s = shots[idx];
    const refAsset = assetByTag.get(s.refTag) || null;
    let refModalPath = s.refTag && uploadedRefCache.has(s.refTag) ? uploadedRefCache.get(s.refTag) : null;
    if (!refModalPath && !refAsset?.localPath && charCtx?.refModalPath) {
      refModalPath = charCtx.refModalPath;
    }

    const kf = await generateCheckedKeyframe({
      projectId: previewId,
      sceneNum: Number(s.shotNumber || idx + 1),
      fluxPrompt: injectCharacterTrigger(s.fluxPrompt || s.ltxPrompt, charCtx?.triggerWord),
      ltxPrompt: injectCharacterTrigger(s.ltxPrompt || s.fluxPrompt, charCtx?.triggerWord),
      continuityLedger,
      aspectRatio,
      refImageLocalPath: refModalPath ? null : (refAsset?.localPath || null),
      existingRefModalPath: refModalPath,
      prevShotModalImagePath: prevModalImagePath
    });

    if (s.refTag && kf.refModalPath) uploadedRefCache.set(s.refTag, kf.refModalPath);
    prevModalImagePath = kf.modalImagePath || prevModalImagePath;

    enrichedShots.push({
      ...s,
      fluxPrompt: kf.usedPrompt || s.fluxPrompt,
      imageUrl: kf.imageUrl,
      modalImagePath: kf.modalImagePath,
      qc: kf.qc
    });
  }

  return { previewId, shots: enrichedShots };
}

/**
 * Re-rolls a single shot keyframe in Stage 3 while preserving continuity from the previous shot.
 */
export async function regenerateSingleCinaFrame({
  packId,
  shot,
  prevShotModalImagePath = null,
  continuityLedger = '',
  aspectRatio = '16:9',
  characterArtistId = null
}) {
  const pack = packId ? getAutoDirectorPack(packId) : null;
  const charCtx = resolveLockedCharacterContext(characterArtistId);
  const assetByTag = new Map((pack?.assets || []).map((a) => [a.tag, a]));
  const refAsset = assetByTag.get(shot?.refTag) || null;

  const kf = await generateCheckedKeyframe({
    projectId: `rr-${uuidv4().slice(0, 6)}`,
    sceneNum: Number(shot?.shotNumber || 1),
    fluxPrompt: injectCharacterTrigger(shot?.fluxPrompt || shot?.ltxPrompt, charCtx?.triggerWord),
    ltxPrompt: injectCharacterTrigger(shot?.ltxPrompt || shot?.fluxPrompt, charCtx?.triggerWord),
    continuityLedger,
    aspectRatio,
    refImageLocalPath: refAsset?.localPath || null,
    existingRefModalPath: refAsset?.localPath ? null : (charCtx?.refModalPath || null),
    prevShotModalImagePath
  });

  return {
    ...shot,
    fluxPrompt: kf.usedPrompt || shot?.fluxPrompt,
    imageUrl: kf.imageUrl,
    modalImagePath: kf.modalImagePath,
    qc: kf.qc
  };
}

/**
 * Dispatches ALL shots in parallel on Modal GPU (FLUX.1-Kontext Start+Optional End Frame + Gemini Auto-QC
 * + Per-Shot FFmpeg Audio-Sliced LTX 2.5 H100), then stitches them with FFmpeg into a single Master HD MP4!
 */
export function startAutoDirectorBatch({
  packId,
  userId = 'demo-creator',
  titleAr = '',
  titleEn = '',
  format = 'music_video',
  shots = [],
  aspectRatio = '16:9',
  characterArtistId = null,
  uploadsDir,
  onBatchFailed
}) {
  const pack = packId ? getAutoDirectorPack(packId) : null;
  const charCtx = resolveLockedCharacterContext(characterArtistId);
  const batchId = `adb-${uuidv4().slice(0, 8)}`;
  const assetByTag = new Map((pack?.assets || []).map((a) => [a.tag, a]));

  let cursorSec = 0;
  const normalizedShots = shots.map((s, idx) => {
    const durationSec = Math.max(4, Math.min(10, Number(s.durationSec || 6)));
    const audioStartSec = Number.isFinite(Number(s.audioStartSec)) ? Math.max(0, Number(s.audioStartSec)) : cursorSec;
    cursorSec = audioStartSec + durationSec;
    const cutMode = idx > 0 && s.cutMode === 'continue_seamless' ? 'continue_seamless' : 'new_angle';
    const isLipSync = s.isLipSync !== undefined ? Boolean(s.isLipSync) : format === 'music_video' || format === 'live_concert';
    return {
      ...s,
      shotNumber: Number(s.shotNumber || idx + 1),
      cutMode,
      isLipSync,
      durationSec,
      audioStartSec,
      endFluxPrompt: isLipSync ? '' : String(s.endFluxPrompt || '').trim()
    };
  });

  const batch = {
    id: batchId,
    packId: packId || null,
    userId,
    titleAr: titleAr || 'إنتاج سينا دايركتور',
    titleEn: titleEn || 'CINA Director Production',
    format,
    aspectRatio,
    status: 'running',
    stage: 'slicing_audio',
    stageLabelAr: `جاري تجهيز وتقطيع الصوت لكل لقطة (${normalizedShots.length} مشاهد)...`,
    progress: 8,
    shots: normalizedShots.map((s) => ({
      shotNumber: s.shotNumber,
      cameraLabelAr: s.cameraLabelAr || `Shot #${s.shotNumber}`,
      refTag: s.refTag || '',
      cutMode: s.cutMode,
      isLipSync: s.isLipSync,
      audioStartSec: s.audioStartSec,
      durationSec: s.durationSec,
      hasEndFrame: Boolean(s.endFluxPrompt),
      jobId: null,
      status: 'queued',
      progress: 0,
      imageUrl: null,
      endImageUrl: null,
      videoUrl: null,
      error: null
    })),
    masterVideoUrl: null,
    error: null,
    startedAt: Date.now(),
    finishedAt: null
  };
  autoBatches.set(batchId, batch);
  persistBatch(batch);

  // Async pipeline: 1) Slice exact WAV audio per shot -> 2) Parallel Modal GPU jobs -> 3) FFmpeg Master Stitch
  (async () => {
    try {
      const outDir = path.join(uploadsDir, 'autodirector', batchId);
      fs.mkdirSync(outDir, { recursive: true });

      const hasAudio = Boolean(pack?.audioAsset?.localPath && fs.existsSync(pack.audioAsset.localPath));

      // 1) Prepare exact per-shot WAV slices (works for MP3, M4A, WAV — zero lip-sync drift!)
      const slicedAudioPaths = [];
      for (let idx = 0; idx < normalizedShots.length; idx += 1) {
        const s = normalizedShots[idx];
        let shotWavPath = null;
        if (hasAudio) {
          const outWav = path.join(outDir, `shot_${s.shotNumber}_audio.wav`);
          try {
            shotWavPath = await sliceAudioForShot({
              audioPath: pack.audioAsset.localPath,
              startSec: s.audioStartSec,
              durationSec: s.durationSec,
              outPath: outWav,
              normalizeForLipSync: Boolean(s.isLipSync)
            });
          } catch (sliceErr) {
            console.warn(`[CINA] Audio slice failed for shot #${s.shotNumber}:`, sliceErr?.message);
          }
        }
        slicedAudioPaths.push(shotWavPath);
      }

      // 2) Group shots into continuous chains:
      //    - Every `new_angle` starts a chain that runs IN PARALLEL with other chains.
      //    - Any `continue_seamless` waits for its predecessor, extracts its exact last frame via FFmpeg,
      //      uploads it to Modal, and continues pixel-for-pixel with ZERO jump-cut!
      batch.stage = 'rendering_shots';
      batch.stageLabelAr = `جاري إخراج وتوليد ${normalizedShots.length} مشاهد على Modal H100 (مع تواصل الفريمات وقفل الصوت)...`;
      batch.progress = 14;
      persistBatch(batch);

      const chains = [];
      normalizedShots.forEach((s, idx) => {
        if (s.cutMode === 'continue_seamless' && chains.length > 0) {
          chains[chains.length - 1].push({ s, idx });
        } else {
          chains.push([{ s, idx }]);
        }
      });

      const waitForJob = async (jobId, shotIdx) => {
        while (true) {
          await new Promise((r) => setTimeout(r, 4000));
          const j = getRenderJob(jobId);
          if (!j) continue;
          const sh = batch.shots[shotIdx];
          sh.status = j.status;
          sh.progress = j.progress || 0;
          sh.imageUrl = j.imageUrl || sh.imageUrl;
          sh.endImageUrl = j.endImageUrl || sh.endImageUrl;
          sh.videoUrl = j.videoUrl || sh.videoUrl;
          sh.error = j.error || null;

          const doneCount = batch.shots.filter((x) => x.status === 'completed').length;
          const totalPct = batch.shots.reduce((acc, x) => acc + (x.progress || 0), 0);
          batch.progress = Math.min(88, Math.round(totalPct / Math.max(1, batch.shots.length)));
          batch.stageLabelAr = `تم إنجاز ${doneCount} / ${batch.shots.length} مشاهد على Modal H100...`;
          persistBatch(batch);

          if (j.status === 'completed' || j.status === 'failed') return j;
        }
      };

      const runChain = async (chain) => {
        let chainedModalImagePath = null;
        for (let step = 0; step < chain.length; step += 1) {
          const { s, idx } = chain[step];
          const refAsset = assetByTag.get(s.refTag) || null;
          // Prefer client-approved Stage-3 keyframe if present (zero surprises!), or chained last-frame!
          const preApprovedModalPath = chainedModalImagePath || s.modalImagePath || null;
          const prevVisualModalPath = idx > 0 ? (normalizedShots[idx - 1]?.modalImagePath || null) : null;
          const job = startSceneRenderJob({
            projectId: batchId,
            sceneNum: s.shotNumber,
            mode: 'video',
            fluxPrompt: injectCharacterTrigger(s.fluxPrompt || s.ltxPrompt, charCtx?.triggerWord),
            endFluxPrompt: s.isLipSync ? '' : injectCharacterTrigger(s.endFluxPrompt || '', charCtx?.triggerWord),
            ltxPrompt: injectCharacterTrigger(s.ltxPrompt || s.fluxPrompt, charCtx?.triggerWord),
            aspectRatio,
            durationSeconds: s.durationSec,
            refImageLocalPath: preApprovedModalPath ? null : (refAsset?.localPath || null),
            prevShotModalImagePath: preApprovedModalPath ? null : (prevVisualModalPath || charCtx?.refModalPath || null),
            existingModalImagePath: preApprovedModalPath,
            audioLocalPath: s.isLipSync ? (slicedAudioPaths[idx] || null) : null,
            loraPath: charCtx?.loraPath || null,
            loraStrength: 0.65
          });
          batch.shots[idx].jobId = job.id;
          batch.shots[idx].status = 'running';
          persistBatch(batch);

          const finished = await waitForJob(job.id, idx);
          chainedModalImagePath = null;

          // If next shot in this chain is `continue_seamless`, extract exact last frame of this video!
          if (step + 1 < chain.length && finished?.status === 'completed' && finished?.videoUrl) {
            try {
              const rel = finished.videoUrl.replace(/^\/api\/modal\/files\//, '');
              const resp = await fetch(`${MODAL_ENGINE_URL}/files/${rel}`);
              if (resp.ok) {
                const prevClip = path.join(outDir, `chain_prev_${s.shotNumber}.mp4`);
                const lastFramePng = path.join(outDir, `chain_last_${s.shotNumber}.png`);
                fs.writeFileSync(prevClip, Buffer.from(await resp.arrayBuffer()));
                await execFileAsync('ffmpeg', [
                  '-y', '-sseof', '-0.12', '-i', prevClip, '-frames:v', '1', lastFramePng
                ]);
                if (fs.existsSync(lastFramePng)) {
                  const up = await uploadAssetToModal({
                    localFilePath: lastFramePng,
                    filename: `chain_${batchId}_${s.shotNumber}.png`
                  });
                  chainedModalImagePath = up.path;
                }
              }
            } catch (chainErr) {
              console.warn(`[CINA] Frame-chaining fallback after shot #${s.shotNumber}:`, chainErr?.message);
            }
          }
        }
      };

      await Promise.all(chains.map((ch) => runChain(ch)));

      const completedShots = batch.shots.filter((s) => s.status === 'completed' && s.videoUrl);
      if (completedShots.length === 0) {
        throw new Error('All parallel GPU shots failed to render.');
      }

      // 4) Stitch completed shots into a single Master HD MP4 using FFmpeg
      batch.stage = 'stitching_master';
      batch.stageLabelAr = 'جاري المونتاج النهائي وتصدير الفيديو عالي الدقة...';
      batch.progress = 92;
      persistBatch(batch);

      const listLines = [];
      for (const sh of completedShots) {
        const rel = sh.videoUrl.replace(/^\/api\/modal\/files\//, '');
        const resp = await fetch(`${MODAL_ENGINE_URL}/files/${rel}`);
        if (!resp.ok) continue;
        const rawClip = path.join(outDir, `shot_${sh.shotNumber}_raw.mp4`);
        const exactClip = path.join(outDir, `shot_${sh.shotNumber}.mp4`);
        fs.writeFileSync(rawClip, Buffer.from(await resp.arrayBuffer()));

        // Rule #19.5: Exact millisecond slot trimming at 24fps -> ZERO cumulative A/V drift across full-length songs!
        const exactDur = Math.max(2, Number(sh.durationSec || 6)).toFixed(4);
        await execFileAsync('ffmpeg', [
          '-y', '-i', rawClip,
          '-t', exactDur,
          '-r', '24',
          '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '18', '-pix_fmt', 'yuv420p',
          '-c:a', 'aac', '-b:a', '192k',
          exactClip
        ]);
        listLines.push(`file '${exactClip.replace(/'/g, "'\\''")}'`);

        // Muse-style per-shot archival to Cloudflare R2 so creators can inspect or re-roll any single shot!
        try {
          const shotEdgeUrl = await uploadToEdgeStorage(
            exactClip,
            `cina/${batchId}/shots/shot_${String(sh.shotNumber).padStart(2, '0')}.mp4`,
            'video/mp4'
          );
          if (shotEdgeUrl) sh.edgeVideoUrl = shotEdgeUrl;
        } catch {
          // non-fatal
        }
      }

      const concatTxt = path.join(outDir, 'concat.txt');
      fs.writeFileSync(concatTxt, listLines.join('\n'));
      const rawMaster = path.join(outDir, 'master_raw.mp4');
      const finalMaster = path.join(outDir, `CINA_DIRECTOR_${batchId}.mp4`);

      await execFileAsync('ffmpeg', [
        '-y',
        '-f', 'concat',
        '-safe', '0',
        '-i', concatTxt,
        '-c:v', 'copy',
        '-c:a', 'aac', '-b:a', '192k',
        rawMaster
      ]);

      if (hasAudio) {
        await execFileAsync('ffmpeg', [
          '-y',
          '-i', rawMaster,
          '-i', pack.audioAsset.localPath,
          '-map', '0:v:0', '-map', '1:a:0',
          '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k',
          '-shortest',
          finalMaster
        ]);
      } else {
        fs.renameSync(rawMaster, finalMaster);
      }

      let finalMasterUrl = `/uploads/autodirector/${batchId}/${path.basename(finalMaster)}`;
      try {
        const edgeUrl = await uploadToEdgeStorage(
          finalMaster,
          `cina/${batchId}/${path.basename(finalMaster)}`,
          'video/mp4'
        );
        if (edgeUrl) finalMasterUrl = edgeUrl;
      } catch (edgeErr) {
        console.warn('[CINA] Edge upload skipped (using local URL):', edgeErr?.message);
      }

      batch.masterVideoUrl = finalMasterUrl;
      batch.hlsMasterUrl = null;
      batch.status = 'completed';
      batch.stage = 'completed';
      batch.stageLabelAr = 'تم إنتاج وتصدير الفيديو النهائي بنجاح! 🎬';
      batch.progress = 100;
      batch.finishedAt = Date.now();
      persistBatch(batch);

      // Background CPU HLS ABR transcode -> Cloudflare R2 (non-blocking so user gets Master MP4 instantly!)
      const hlsOutDir = path.join(outDir, 'hls');
      transcodeAndPublishHlsToEdge(finalMaster, hlsOutDir, `cina-${batchId}`)
        .then((hlsRes) => {
          batch.hlsMasterUrl = hlsRes.hlsUrl;
          persistBatch(batch);
        })
        .catch((hlsErr) => {
          console.warn(`[CINA] Background HLS ABR transcode skipped for ${batchId}:`, hlsErr?.message);
        });
    } catch (err) {
      batch.status = 'failed';
      batch.stage = 'failed';
      batch.stageLabelAr = `تعذّر تجميع الباتش: ${err.message}`;
      batch.error = err.message;
      batch.finishedAt = Date.now();
      persistBatch(batch);
      if (onBatchFailed) onBatchFailed(err);
    }
  })();

  return batch;
}

export function getAutoDirectorBatch(batchId) {
  if (!batchId) return null;
  if (autoBatches.has(batchId)) return autoBatches.get(batchId);
  try {
    const row = db.prepare('SELECT * FROM cina_batches WHERE id = ?').get(batchId);
    if (!row) return null;
    const hydrated = {
      id: row.id,
      packId: row.pack_id,
      userId: row.user_id,
      titleAr: row.title_ar,
      titleEn: row.title_en,
      format: row.format,
      aspectRatio: row.aspect_ratio,
      status: row.status,
      stage: row.stage,
      stageLabelAr: row.stage_label_ar,
      progress: row.progress,
      shots: safeJsonParse(row.shots_json, []),
      masterVideoUrl: row.master_video_url,
      error: row.error,
      startedAt: row.started_at,
      finishedAt: row.finished_at
    };
    autoBatches.set(batchId, hydrated);
    return hydrated;
  } catch {
    return null;
  }
}
