import fs from 'fs';
import path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { v4 as uuidv4 } from 'uuid';
import { db } from './db.js';
import { callVertexGemini, planAutoDirectorBatchWithGemini } from './vertexBrain.js';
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
 * Measures mean volume (dB) of a sliced Lead Vocal WAV using offline FFmpeg `volumedetect` (~50ms).
 * Returns true if actual lead singing/speech is present (mean_volume > -38 dB), false if instrumental silence.
 */
async function hasActiveVocalsInWav(wavPath) {
  if (!wavPath || !fs.existsSync(wavPath)) return false;
  try {
    const { stderr } = await execFileAsync('ffmpeg', [
      '-i', wavPath,
      '-af', 'volumedetect',
      '-f', 'null',
      '-'
    ]);
    const m = String(stderr || '').match(/mean_volume:\s*([-\d.]+)\s*dB/i);
    if (!m) return true;
    const meanDb = parseFloat(m[1]);
    return Number.isFinite(meanDb) && meanDb > -38;
  } catch {
    return true;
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
 * Smart Vocal-Pause Timeline Cutter ($0.00, ~0.3s offline FFmpeg `silencedetect`):
 * Analyzes the separated Lead Vocals (or full song) to detect real singing phrases vs
 * instrumental pauses/breaks, then aligns every shot cut to a real vocal pause boundary
 * (4.5s–10s per shot) so no singing word is ever cut mid-syllable!
 */
export async function analyzeVocalPauseTimeline(
  audioPath,
  { clipDurationMode = '30s', clipStartSec = 0, minShotSec = 4.5, maxShotSec = 9.5 } = {}
) {
  if (!audioPath || !fs.existsSync(audioPath)) return null;

  let totalAudioSec = 0;
  try {
    const { stdout } = await execFileAsync(
      'ffprobe',
      ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', audioPath],
      { timeout: 10000 }
    );
    totalAudioSec = Math.max(0, parseFloat(String(stdout || '').trim()) || 0);
  } catch {
    return null;
  }
  if (totalAudioSec < 4) return null;

  const startSec = Math.max(0, Math.min(Math.max(0, totalAudioSec - 5), Number(clipStartSec) || 0));
  const remaining = Math.max(4, totalAudioSec - startSec);
  const targetWindowSec =
    clipDurationMode === 'full'
      ? remaining
      : clipDurationMode === '60s'
        ? Math.min(60, remaining)
        : Math.min(30, remaining);

  const runSilenceDetect = async (noiseDb, minDur) => {
    const { stderr } = await execFileAsync(
      'ffmpeg',
      [
        '-ss',
        String(startSec.toFixed(3)),
        '-t',
        String(targetWindowSec.toFixed(3)),
        '-i',
        audioPath,
        '-af',
        `silencedetect=noise=${noiseDb}dB:d=${minDur}`,
        '-f',
        'null',
        '-'
      ],
      { timeout: 15000 }
    );
    const silences = [];
    let curStart = null;
    for (const line of String(stderr || '').split(/\r?\n/)) {
      const mStart = line.match(/silence_start:\s*([0-9.]+)/);
      if (mStart) curStart = parseFloat(mStart[1]);
      const mEnd = line.match(/silence_end:\s*([0-9.]+)/);
      if (mEnd && curStart !== null) {
        silences.push({ start: curStart, end: parseFloat(mEnd[1]) });
        curStart = null;
      }
    }
    if (curStart !== null) {
      silences.push({ start: curStart, end: targetWindowSec });
    }
    return silences;
  };

  let primarySilences = [];
  let breathSilences = [];
  try {
    primarySilences = await runSilenceDetect(-30, 0.45);
    breathSilences = await runSilenceDetect(-24, 0.18);
  } catch {
    return null;
  }

  const rawRegions = [];
  let cursor = 0;
  for (const s of primarySilences) {
    const st = Math.max(cursor, Math.min(targetWindowSec, s.start));
    const en = Math.max(st, Math.min(targetWindowSec, s.end));
    if (st - cursor > 0.15) {
      rawRegions.push({ start: cursor, end: st, isVocal: true });
    }
    if (en - st > 0.15) {
      rawRegions.push({ start: st, end: en, isVocal: false });
    }
    cursor = en;
  }
  if (targetWindowSec - cursor > 0.15) {
    rawRegions.push({ start: cursor, end: targetWindowSec, isVocal: true });
  }
  if (rawRegions.length === 0) {
    rawRegions.push({ start: 0, end: targetWindowSec, isVocal: true });
  }

  const breathMidpoints = breathSilences
    .map((b) => (b.start + b.end) / 2)
    .filter((t) => Number.isFinite(t));

  const splitLongRegion = (reg) => {
    const out = [];
    let s = reg.start;
    while (reg.end - s > maxShotSec + 0.5) {
      const ideal = s + 7.2;
      const minCut = s + minShotSec;
      const maxCut = Math.min(reg.end - 3.5, s + maxShotSec);
      const candidates = breathMidpoints.filter((t) => t >= minCut && t <= maxCut);
      let cut = ideal;
      if (candidates.length > 0) {
        cut = candidates.reduce((best, c) => (Math.abs(c - ideal) < Math.abs(best - ideal) ? c : best), candidates[0]);
      } else {
        const rem = reg.end - s;
        const count = Math.ceil(rem / maxShotSec);
        cut = s + rem / count;
      }
      out.push({ start: s, end: cut, isVocal: reg.isVocal });
      s = cut;
    }
    if (reg.end - s > 0.2) {
      out.push({ start: s, end: reg.end, isVocal: reg.isVocal });
    }
    return out;
  };

  const merged = [];
  for (const reg of rawRegions) {
    const dur = reg.end - reg.start;
    if (merged.length === 0) {
      merged.push({ ...reg });
      continue;
    }
    const prev = merged[merged.length - 1];
    const prevDur = prev.end - prev.start;
    if (prev.isVocal === reg.isVocal && prevDur + dur <= maxShotSec) {
      prev.end = reg.end;
    } else if (dur < 3.6 && prevDur + dur <= maxShotSec + 1.0) {
      prev.end = reg.end;
      prev.isVocal = prev.isVocal || reg.isVocal;
    } else if (prevDur < 3.6 && prevDur + dur <= maxShotSec + 1.0) {
      prev.end = reg.end;
      prev.isVocal = prev.isVocal || reg.isVocal;
    } else {
      merged.push({ ...reg });
    }
  }

  const finalSegs = [];
  for (const m of merged) {
    const parts = m.end - m.start > maxShotSec + 0.5 ? splitLongRegion(m) : [m];
    for (const p of parts) {
      if (finalSegs.length > 0 && p.end - p.start < 3.5) {
        const last = finalSegs[finalSegs.length - 1];
        if (last.end - last.start + (p.end - p.start) <= 10.5) {
          last.end = p.end;
          last.isVocal = last.isVocal || p.isVocal;
          continue;
        }
      }
      finalSegs.push(p);
    }
  }

  const cuts = finalSegs.map((seg, idx) => {
    const relStart = Number(seg.start.toFixed(2));
    const dur = Number(Math.max(3.5, Math.min(10, seg.end - seg.start)).toFixed(2));
    return {
      shotNumber: idx + 1,
      audioStartSec: Number((startSec + relStart).toFixed(2)),
      durationSec: dur,
      isLipSync: Boolean(seg.isVocal),
      segmentType: seg.isVocal
        ? idx === finalSegs.length - 1
          ? 'vocal_outro'
          : 'vocal_phrase'
        : idx === 0
          ? 'instrumental_intro'
          : 'instrumental_break'
    };
  });

  return {
    totalAudioSec: Number(totalAudioSec.toFixed(2)),
    startSec: Number(startSec.toFixed(2)),
    windowDurationSec: Number(targetWindowSec.toFixed(2)),
    clipDurationMode,
    cuts
  };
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

/**
 * Attaches split Vocals (for ultra-accurate lip-sync) and/or Instrumental (for final HD video master)
 * to an existing or newly created CINA pack. When both stems are present, automatically mixes them
 * offline via FFmpeg into a clean master_mix.wav for the final stitch!
 */
export async function attachCinaAudioStems({
  packId = null,
  vocalsFile = null,
  instrumentalFile = null,
  uploadsDir,
  userId = 'demo-creator'
}) {
  let pack = packId ? getAutoDirectorPack(packId) : null;
  if (!pack) {
    const newPackId = `pack-${uuidv4().slice(0, 8)}`;
    const packDir = path.join(uploadsDir, 'autodirector', newPackId);
    fs.mkdirSync(packDir, { recursive: true });
    pack = {
      packId: newPackId,
      userId,
      packDir,
      assets: [],
      audioAsset: null,
      promptsText: '',
      createdAt: new Date().toISOString()
    };
  }
  fs.mkdirSync(pack.packDir, { recursive: true });

  const prev = pack.audioAsset || {};
  let vocalsLocalPath = prev.vocalsLocalPath || null;
  let vocalsPublicUrl = prev.vocalsPublicUrl || null;
  let vocalsFilename = prev.vocalsFilename || null;
  let instrumentalLocalPath = prev.instrumentalLocalPath || null;
  let instrumentalPublicUrl = prev.instrumentalPublicUrl || null;
  let instrumentalFilename = prev.instrumentalFilename || null;

  if (vocalsFile?.buffer) {
    const ext = (path.extname(vocalsFile.originalname || '.wav') || '.wav').toLowerCase();
    const fname = `stem_vocals_${Date.now()}${ext}`;
    const dest = path.join(pack.packDir, fname);
    fs.writeFileSync(dest, vocalsFile.buffer);
    vocalsLocalPath = dest;
    vocalsPublicUrl = `/uploads/autodirector/${pack.packId}/${fname}`;
    vocalsFilename = vocalsFile.originalname || fname;
  }

  if (instrumentalFile?.buffer) {
    const ext = (path.extname(instrumentalFile.originalname || '.wav') || '.wav').toLowerCase();
    const fname = `stem_instrumental_${Date.now()}${ext}`;
    const dest = path.join(pack.packDir, fname);
    fs.writeFileSync(dest, instrumentalFile.buffer);
    instrumentalLocalPath = dest;
    instrumentalPublicUrl = `/uploads/autodirector/${pack.packId}/${fname}`;
    instrumentalFilename = instrumentalFile.originalname || fname;
  }

  let masterLocalPath = prev.localPath || vocalsLocalPath || instrumentalLocalPath;
  let masterPublicUrl = prev.publicUrl || vocalsPublicUrl || instrumentalPublicUrl;
  let masterFilename = prev.filename || vocalsFilename || instrumentalFilename;

  if (vocalsLocalPath && instrumentalLocalPath && fs.existsSync(vocalsLocalPath) && fs.existsSync(instrumentalLocalPath)) {
    const mixName = `master_mix_${Date.now()}.wav`;
    const mixDest = path.join(pack.packDir, mixName);
    await execFileAsync('ffmpeg', [
      '-y',
      '-i', vocalsLocalPath,
      '-i', instrumentalLocalPath,
      '-filter_complex', 'amix=inputs=2:duration=longest:dropout_transition=0:normalize=0',
      '-ar', '48000',
      '-ac', '2',
      mixDest
    ]);
    masterLocalPath = mixDest;
    masterPublicUrl = `/uploads/autodirector/${pack.packId}/${mixName}`;
    masterFilename = `Master Mix (${vocalsFilename} + ${instrumentalFilename})`;
  }

  pack.audioAsset = {
    filename: masterFilename,
    publicUrl: masterPublicUrl,
    localPath: masterLocalPath,
    vocalsFilename,
    vocalsPublicUrl,
    vocalsLocalPath,
    instrumentalFilename,
    instrumentalPublicUrl,
    instrumentalLocalPath
  };
  autoPacks.set(pack.packId, pack);
  persistPack(pack);

  return {
    packId: pack.packId,
    audioAsset: {
      filename: masterFilename,
      publicUrl: masterPublicUrl,
      vocalsFilename,
      vocalsPublicUrl,
      instrumentalFilename,
      instrumentalPublicUrl
    }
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
  customRulesText = '',
  characterArtistId = null,
  clipDurationMode = '30s',
  clipStartSec = 0
}) {
  const pack = packId ? getAutoDirectorPack(packId) : null;
  const charCtx = resolveLockedCharacterContext(characterArtistId);
  const assets = [...(pack?.assets || [])];
  // Universal Locked-Character Awareness: if ANY locked character is selected and no manual ref image was uploaded,
  // expose `@ref_1` to CINA's brain so it knows to preserve the exact locked character face & outfit from image 1!
  if (charCtx?.refModalPath && assets.length === 0) {
    assets.push({
      tag: '@ref_1',
      filename: 'Locked Solo Character Portrait — preserve the exact single performer, exact gender, exact face, hair, and outfit verbatim from image 1 (solo subject alone in frame)',
      publicUrl: `/api/modal/files/${String(charCtx.refModalPath).replace(/^\/domtak_out\//, '')}`
    });
  }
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

  // Locked-Character Actor Identity Card (Vision-extracted once & cached) + Flexible Wardrobe Rule (universal for ALL trained characters!)
  if (charCtx?.refModalPath) {
    const identityCard = await ensureCharacterIdentityCard(charCtx);
    const briefLower = String(brief || '').toLowerCase();
    const userRequestedRedShemagh = /(أحمر|احمر|شماغ أحمر|شماغ احمر|\bred\b|\bcrimson\b|\bcheckered\b)/i.test(briefLower);
    const charWardrobeRule = [
      'MANDATORY LOCKED ACTOR IDENTITY & FLEXIBLE WARDROBE RULE:',
      'Image 1 is this trained actor\'s reference portrait.',
      identityCard ? `ACTOR IDENTITY CARD (extracted directly from image 1):\n${identityCard}` : '',
      '1. CORE FACE IS 100% IMMUTABLE: NEVER alter the actor\'s face structure, eyes, nose, jawline, skin tone, age, or beard across any shot.',
      '2. DEFAULT STYLING & EYEWEAR: Keep the actor\'s default headwear, glasses/eyewear, and outfit from image 1 verbatim UNLESS the user explicitly requested a change in the brief (e.g. a black suit, sunglasses, no glasses, red shemagh, casual jacket).',
      '3. NEVER invent a different headwear color (such as "red-and-white shemagh") when the user only said "Saudi thobe" or did not explicitly request that color.',
      '4. When the user DOES explicitly request a new outfit, headwear, expression, or eyewear, change ONLY that requested item while explicitly locking the actor\'s exact face from image 1.'
    ]
      .filter(Boolean)
      .join('\n');
    mergedCustomRules = mergedCustomRules ? `${mergedCustomRules}\n\n${charWardrobeRule}` : charWardrobeRule;
    charCtx._allowRedShemagh = userRequestedRedShemagh;
  }

  // Smart Vocal-Pause Timeline Analysis (cuts strictly on real singing pauses so no word is ever cut mid-syllable!)
  const vocalAnalysisPath = pack?.audioAsset?.vocalsPath || pack?.audioAsset?.localPath || null;
  const vocalTimeline =
    format === 'music_video' && vocalAnalysisPath
      ? await analyzeVocalPauseTimeline(vocalAnalysisPath, { clipDurationMode, clipStartSec })
      : null;

  if (vocalTimeline?.cuts?.length) {
    const cutLines = vocalTimeline.cuts
      .map(
        (c) =>
          `- Shot #${c.shotNumber}: start=${c.audioStartSec}s, duration=${c.durationSec}s, mode=${
            c.isLipSync ? 'SINGING (isLipSync: true — close/medium front or 3/4 face)' : 'INSTRUMENTAL/PAUSE (isLipSync: false — cinematic wide/scenic/B-roll, lips closed)'
          }`
      )
      .join('\n');
    const smartRule = [
      `MANDATORY SMART VOCAL-PAUSE TIMELINE (${vocalTimeline.cuts.length} EXACT SHOTS, total ${vocalTimeline.windowDurationSec}s out of ${vocalTimeline.totalAudioSec}s song):`,
      'Every cut below was mathematically aligned to the real vocal pauses in the separated Lead Vocal stem so NO sung word is cut mid-phrase.',
      'You MUST output EXACTLY these shots with the EXACT shotNumber, audioStartSec, durationSec, and isLipSync values below:',
      cutLines
    ].join('\n');
    mergedCustomRules = mergedCustomRules ? `${mergedCustomRules}\n\n${smartRule}` : smartRule;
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

  // Rule #19 Deterministic Sanitizer: map @ref_N -> official FLUX.2-klein "image N" syntax, block stray mics on non-stage shots, preserve locked character headwear/colors, and gate rear-view lip-sync
  const cleanPromptTokens = (txt = '', isStage = false) => {
    let out = String(txt || '')
      .replace(/@ref_1\b/gi, 'the exact subject from image 1')
      .replace(/@ref_2\b/gi, 'the exact subject from image 2')
      .replace(/@ref_(\d+)\b/gi, 'the exact subject from image $1');
    if (charCtx?.refModalPath && !charCtx._allowRedShemagh) {
      out = out.replace(
        /\b(?:classic\s+|traditional\s+|crisp\s+|folded\s+|patterned\s+)?(?:red-and-white|red\s+and\s+white|crimson-and-white|crimson\s+and\s+white)\s+(?:checkered\s+|patterned\s+)?(?:shemagh|ghutra|headscarf)\b/gi,
        'identical headwear from image 1'
      );
    }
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
  const smartCuts = vocalTimeline?.cuts || [];
  let cursorSec = 0;
  const shots = (plan?.shots || []).map((s, idx) => {
    const matched = assetByTag.get(s.refTag) || assets[idx % Math.max(1, assets.length)] || null;
    const smartCut = smartCuts[idx] || null;
    const durationSec = smartCut ? smartCut.durationSec : Math.max(4, Math.min(10, Number(s.durationSec || 6)));
    const audioStartSec = smartCut
      ? smartCut.audioStartSec
      : Number.isFinite(Number(s.audioStartSec))
        ? Math.max(0, Number(s.audioStartSec))
        : cursorSec;
    cursorSec = audioStartSec + durationSec;
    const cutMode = idx > 0 && s.cutMode === 'continue_seamless' ? 'continue_seamless' : 'new_angle';
    const loc = String(s.sceneLocation || '').toLowerCase();
    const combinedRaw = `${s.fluxPrompt || ''} ${s.ltxPrompt || ''} ${s.cameraLabelAr || ''}`.toLowerCase();
    const isStageShot = loc.includes('stage') || /\b(domtak\s+stage|concert\s+stage|truss|stage\s+lights|spotlights\s+sweeping)\b/i.test(combinedRaw);
    const isRearView = /\b(rear\s+tracking|from\s+behind|behind\s+him|behind\s+her|back\s+to\s+camera|walking\s+away)\b/i.test(combinedRaw);
    const isLipSync = smartCut ? Boolean(smartCut.isLipSync) && !isRearView : Boolean(s.isLipSync) && !isRearView;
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
      segmentType: smartCut?.segmentType || (isLipSync ? 'vocal_phrase' : 'instrumental_break'),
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
    audioTimelineSummary: vocalTimeline
      ? {
          totalAudioSec: vocalTimeline.totalAudioSec,
          windowDurationSec: vocalTimeline.windowDurationSec,
          clipDurationMode: vocalTimeline.clipDurationMode,
          cutCount: vocalTimeline.cuts.length
        }
      : null,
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
    // Support comma-separated multi-cast IDs by resolving the primary locked character
    const primaryId = String(characterArtistId).split(',').map((s) => s.trim()).filter(Boolean)[0];
    if (!primaryId) return null;
    const artist = db.prepare('SELECT id, name, lora_path, voice_capsule_path, voice_ref_modal_path FROM artists WHERE id = ?').get(primaryId);
    if (!artist) return null;
    const latestJob = db
      .prepare('SELECT id, trigger_token, prompt, angle_sheet_json FROM character_lora_jobs WHERE artist_id = ? ORDER BY updated_at DESC LIMIT 1')
      .get(artist.id);
    const triggerWord = String(latestJob?.trigger_token || '').trim();
    let refModalPath = null;
    const anglePaths = {
      front: null,
      threeQuarterL: null,
      threeQuarterR: null,
      profile: null,
      speaking: null,
      fullBody: null
    };
    try {
      const angles = latestJob?.angle_sheet_json ? JSON.parse(latestJob.angle_sheet_json) : [];
      for (const a of angles) {
        const mp = String(a?.modalPath || '').trim();
        if (!mp) continue;
        const keyHint = `${a.id || ''} ${a.key || ''} ${a.angle || ''} ${mp}`.toLowerCase();
        if (keyHint.includes('three_quarter_l')) anglePaths.threeQuarterL = mp;
        else if (keyHint.includes('three_quarter_r')) anglePaths.threeQuarterR = mp;
        else if (keyHint.includes('profile')) anglePaths.profile = mp;
        else if (keyHint.includes('full_body') || keyHint.includes('fullbody')) anglePaths.fullBody = mp;
        else if (keyHint.includes('speaking')) anglePaths.speaking = mp;
        else if (keyHint.includes('front')) anglePaths.front = mp;
      }
      refModalPath =
        anglePaths.front ||
        angles.find((a) => a.approved && a.modalPath)?.modalPath ||
        angles.find((a) => a.modalPath)?.modalPath ||
        null;
    } catch {
      // ignore
    }
    return {
      artistId: artist.id,
      name: artist.name,
      jobId: latestJob?.id || null,
      triggerWord,
      identityCard: String(latestJob?.prompt || '').trim(),
      loraPath: artist.lora_path || null,
      refModalPath,
      anglePaths
    };
  } catch {
    return null;
  }
}

/**
 * Smart 6-Angle Picker: selects the closest trained angle from the actor's 6-angle sheet
 * for `image 1` based on the shot's camera framing — uses ZERO extra reference slots!
 */
export function pickBestAngleModalPathForShot(charCtx, shot) {
  if (!charCtx?.refModalPath) return null;
  const ap = charCtx.anglePaths || {};
  const txt = `${shot?.cameraLabelAr || ''} ${shot?.fluxPrompt || ''} ${shot?.ltxPrompt || ''}`.toLowerCase();
  if (/\b(full[- ]?body|wide\s+(?:tracking|establishing|shot)|walking\s+alongside|standing\s+proudly|panoramic)\b|جسم كامل|لقطة واسعة|تتبعية واسعة/.test(txt)) {
    return ap.fullBody || ap.threeQuarterL || charCtx.refModalPath;
  }
  if (/\b(side[- ]?profile|profile\s+shot|side\s+view)\b|جانبية/.test(txt)) {
    return ap.profile || ap.threeQuarterL || charCtx.refModalPath;
  }
  if (/\b(three[- ]?quarter|3\/4|45[- ]?degree|angled\s+slightly)\b|زاوية 45|ثلاث أرباع/.test(txt)) {
    return ap.threeQuarterL || ap.threeQuarterR || charCtx.refModalPath;
  }
  return ap.front || charCtx.refModalPath;
}

/**
 * Extracts a concise 2-layer Actor Identity Card (CORE FACE vs DEFAULT STYLING) once via
 * Gemini 3.8 Flash Vision from the character's front portrait and caches it in `character_lora_jobs.prompt`.
 */
export async function ensureCharacterIdentityCard(charCtx) {
  if (!charCtx?.refModalPath) return '';
  if (charCtx.identityCard && charCtx.identityCard.length >= 30) {
    return charCtx.identityCard;
  }
  try {
    const rel = String(charCtx.refModalPath).replace(/^\/domtak_out\//, '');
    const modalHeaders = {};
    if (process.env.MODAL_ENGINE_API_KEY) modalHeaders['x-domtak-key'] = process.env.MODAL_ENGINE_API_KEY;
    const imgRes = await fetch(`${MODAL_ENGINE_URL}/files/${rel}`, { headers: modalHeaders, signal: AbortSignal.timeout(15000) });
    if (!imgRes.ok) return '';
    const imgB64 = Buffer.from(await imgRes.arrayBuffer()).toString('base64');
    const mimeType = imgRes.headers.get('content-type') || 'image/png';

    let token = '';
    if (process.env.K_SERVICE || process.env.GOOGLE_CLOUD_PROJECT) {
      try {
        const mRes = await fetch(
          'http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token',
          { headers: { 'Metadata-Flavor': 'Google' }, signal: AbortSignal.timeout(1500) }
        );
        if (mRes.ok) token = (await mRes.json())?.access_token || '';
      } catch {}
    }
    if (!token) {
      const { stdout } = await execFileAsync('gcloud', ['auth', 'print-access-token'], { timeout: 6000 });
      token = String(stdout || '').trim();
    }
    if (!token) return '';

    const gcpProject = process.env.GCP_PROJECT_ID || 'ubitcbro-domtak';
    const geminiModel = process.env.VERTEX_GEMINI_FLASH_MODEL || 'gemini-3.8-flash';
    const vRes = await fetch(
      `https://aiplatform.googleapis.com/v1/projects/${gcpProject}/locations/global/publishers/google/models/${geminiModel}:generateContent`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              role: 'user',
              parts: [
                { inlineData: { mimeType, data: imgB64 } },
                {
                  text: [
                    'Analyze this trained actor portrait and return a concise 2-line Identity Card in plain English (max 60 words total):',
                    'CORE FACE: <gender, approximate age, ethnicity, face shape, eyes, eyebrows, nose, beard/facial hair, hair if visible, skin tone>',
                    'DEFAULT STYLING: <exact eyewear/glasses if worn, exact headwear & color if worn (e.g. crisp pure white ghutra with black agal — NEVER call a white ghutra red!), exact default outfit & color>'
                  ].join('\n')
                }
              ]
            }
          ],
          generationConfig: { temperature: 0.1, maxOutputTokens: 160, thinkingConfig: { thinkingBudget: 0 } }
        }),
        signal: AbortSignal.timeout(15000)
      }
    );
    if (!vRes.ok) return '';
    const vData = await vRes.json().catch(() => ({}));
    const card = String(vData?.candidates?.[0]?.content?.parts?.[0]?.text || '').trim();
    if (card.length >= 25) {
      charCtx.identityCard = card;
      if (charCtx.jobId) {
        try {
          db.prepare('UPDATE character_lora_jobs SET prompt = ?, updated_at = ? WHERE id = ?').run(
            card,
            new Date().toISOString(),
            charCtx.jobId
          );
        } catch {}
      }
      return card;
    }
  } catch (err) {
    console.warn('[ActorIdentityCard] Vision extraction skipped:', err?.message);
  }
  return '';
}

/**
 * Rule #1 (Calm Closed-Mouth First Frame):
 * Strips "singing / open mouth / mid-song" from the STILL Start Keyframe (`fluxPrompt` ONLY)
 * so Frame 0 starts naturally calm with lips gently closed — never gaping open waiting to speak.
 * Does NOT touch `ltxPrompt` or the audio lip-sync pipeline!
 */
function enforceCalmClosedMouthStartFrame(fluxPrompt = '') {
  let clean = String(fluxPrompt || '').trim();
  if (!clean) return clean;
  clean = clean
    .replace(/\b(?:passionately\s+|expressively\s+|emotionally\s+)?(?:singing|mid-song|open\s+mouth|mouth\s+open|mouth\s+wide\s+open|shouting|belting)\b/gi, 'poised calmly')
    .replace(/\s{2,}/g, ' ')
    .trim();
  if (!/lips\s+gently\s+closed/i.test(clean)) {
    clean = `${clean.replace(/[.,;\s]+$/, '')}, with lips gently closed in a calm natural expression.`;
  }
  return clean;
}

function injectCharacterTrigger(prompt, triggerWord) {
  const clean = String(prompt || '').trim();
  if (!triggerWord) return clean;
  if (clean.toLowerCase().includes(triggerWord.toLowerCase())) return clean;
  return `${triggerWord}, ${clean}`;
}

/**
 * Universal Real-Landmark Reference Resolver ($0.00):
 * Detects if the shots/brief mention a real iconic landmark (e.g. Kingdom Centre Riyadh, Burj Khalifa, Petra, Pyramids, Eiffel Tower...),
 * fetches its official Wikipedia lead photo once, and uploads it to Modal as `image 2` so FLUX.2-klein renders the REAL landmark!
 */
async function resolveLandmarkModalPath(combinedText = '', uploadsDir) {
  const clean = String(combinedText || '').trim();
  if (!clean) return null;
  try {
    const res = await callVertexGemini({
      model: process.env.VERTEX_GEMINI_FLASH_MODEL || 'gemini-3.8-flash',
      location: 'global',
      systemInstruction:
        'If this film brief/prompt explicitly requests a specific real-world famous architectural landmark or monument (e.g. Kingdom Centre in Riyadh, Burj Khalifa, Petra, Great Pyramid of Giza, Eiffel Tower, Burj Al Arab, Al-Faisaliah Center), return ONLY its exact English Wikipedia article title (with underscores, e.g. "Kingdom_Centre", "Burj_Khalifa", "Petra"). If no specific real landmark is requested, return "NONE". Return plain text only.',
      parts: [{ text: clean.slice(0, 1200) }],
      responseMimeType: 'text/plain',
      temperature: 0.0,
      thinkingBudget: 0
    });
    const wikiTitle = String(res || '').trim().replace(/^["'`]|["'`]$/g, '').replace(/\s+/g, '_');
    if (!wikiTitle || wikiTitle.toUpperCase() === 'NONE' || wikiTitle.length > 80) return null;

    const summaryResp = await fetch(
      `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(wikiTitle)}`,
      { headers: { 'User-Agent': 'DomTakStudio/1.0 (https://domtak.ai)' }, signal: AbortSignal.timeout(8000) }
    );
    if (!summaryResp.ok) return null;
    const summary = await summaryResp.json().catch(() => ({}));
    const imgUrl = summary?.originalimage?.source || summary?.thumbnail?.source || '';
    if (!imgUrl) return null;

    const imgResp = await fetch(imgUrl, {
      headers: { 'User-Agent': 'DomTakStudio/1.0 (https://domtak.ai)' },
      signal: AbortSignal.timeout(12000)
    });
    if (!imgResp.ok) return null;
    const buf = Buffer.from(await imgResp.arrayBuffer());
    if (buf.length < 4096) return null;

    const lmDir = path.join(uploadsDir, 'landmarks');
    fs.mkdirSync(lmDir, { recursive: true });
    const safeName = `${wikiTitle.replace(/[^a-zA-Z0-9_-]/g, '_')}.jpg`;
    const localPath = path.join(lmDir, safeName);
    fs.writeFileSync(localPath, buf);

    const up = await uploadAssetToModal({ localFilePath: localPath, filename: safeName });
    console.log(`[CINA] Auto-resolved real landmark reference (${wikiTitle}) -> ${up.path}`);
    return up.path || null;
  } catch (err) {
    console.warn('[CINA] Landmark auto-ref skipped:', err?.message);
    return null;
  }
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
      refModalPath = pickBestAngleModalPathForShot(charCtx, s) || charCtx.refModalPath;
    }

    const kf = await generateCheckedKeyframe({
      projectId: previewId,
      sceneNum: Number(s.shotNumber || idx + 1),
      fluxPrompt: enforceCalmClosedMouthStartFrame(injectCharacterTrigger(s.fluxPrompt || s.ltxPrompt, charCtx?.triggerWord)),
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
    existingRefModalPath: refAsset?.localPath ? null : (pickBestAngleModalPathForShot(charCtx, shot) || charCtx?.refModalPath || null),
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
  projectId = null,
  userId = 'demo-creator',
  titleAr = '',
  titleEn = '',
  format = 'music_video',
  shots = [],
  aspectRatio = '16:9',
  characterArtistId = null,
  scoreAudioId = null,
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

      // 1) Prepare exact per-shot WAV slices + Offline FFmpeg Lead-Vocal Energy Detection!
      //    When the creator uploaded separated Lead Vocals (`vocalsLocalPath`), ALWAYS slice from Lead Vocals
      //    and measure dB energy per shot so lip-sync is 100% deterministic (ZERO chorus bleeding, ZERO foreign songs!).
      const hasSeparatedVocals = Boolean(pack?.audioAsset?.vocalsLocalPath && fs.existsSync(pack.audioAsset.vocalsLocalPath));
      const slicedAudioPaths = [];
      const shotHasActiveVocal = [];
      for (let idx = 0; idx < normalizedShots.length; idx += 1) {
        const s = normalizedShots[idx];
        let shotWavPath = null;
        let activeVocal = Boolean(s.isLipSync);
        if (hasAudio) {
          const outWav = path.join(outDir, `shot_${s.shotNumber}_audio.wav`);
          try {
            const lipSyncSource = hasSeparatedVocals ? pack.audioAsset.vocalsLocalPath : pack.audioAsset.localPath;
            shotWavPath = await sliceAudioForShot({
              audioPath: lipSyncSource,
              startSec: s.audioStartSec,
              durationSec: s.durationSec,
              outPath: outWav,
              normalizeForLipSync: true
            });
            if (hasSeparatedVocals && shotWavPath) {
              activeVocal = await hasActiveVocalsInWav(shotWavPath);
              s.isLipSync = activeVocal;
              if (batch.shots[idx]) batch.shots[idx].isLipSync = activeVocal;
            }
          } catch (sliceErr) {
            console.warn(`[CINA] Audio slice failed for shot #${s.shotNumber}:`, sliceErr?.message);
          }
        }
        slicedAudioPaths.push(shotWavPath);
        shotHasActiveVocal.push(activeVocal);
      }

      // 1b) Auto-resolve real-world landmark photo (`image 2`) if shots mention an iconic monument (e.g. Kingdom Tower Riyadh)
      const combinedShotText = `${titleAr || ''} ${titleEn || ''} ${normalizedShots.map((s) => `${s.cameraLabelAr || ''} ${s.fluxPrompt || ''}`).join(' ')}`;
      const landmarkModalPath = await resolveLandmarkModalPath(combinedShotText, uploadsDir);

      // 2) Group shots into continuous chains:
      //    - Every `new_angle` starts a chain that runs IN PARALLEL with other chains.
      //    - Any `continue_seamless` waits for its predecessor, extracts its exact last frame via FFmpeg,
      //      uploads it to Modal, and continues pixel-for-pixel with ZERO jump-cut!
      batch.stage = 'rendering_shots';
      batch.stageLabelAr = `جاري إخراج وتصوير ${normalizedShots.length} مشاهد متزامنة مع الصوت...`;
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
          batch.stageLabelAr = `تم إنجاز ${doneCount} / ${batch.shots.length} مشاهد...`;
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
          const isMusicFormat = format === 'music_video' || format === 'live_concert';
          const isRealVocalShot = Boolean(shotHasActiveVocal[idx]);
          // Deterministic Lip-Sync Rule:
          // - If separated Lead Vocals are active in this shot (mean_volume > -38 dB), send ONLY the Lead Vocal WAV slice!
          // - If separated Lead Vocals are silent in this shot (instrumental break), send NO vocal audio & lock lips closed!
          // - If no separated vocals were uploaded in a music_video, send the song slice so LTX never hallucinates foreign songs.
          const effectiveAudioPath = hasSeparatedVocals
            ? (isRealVocalShot ? (slicedAudioPaths[idx] || null) : null)
            : ((s.isLipSync || isMusicFormat) && slicedAudioPaths[idx] ? slicedAudioPaths[idx] : null);
          const effectiveImage2 = preApprovedModalPath
            ? null
            : (landmarkModalPath || prevVisualModalPath || null);
          const lockedFluxPrompt = enforceCalmClosedMouthStartFrame(
            injectCharacterTrigger(
              charCtx?.refModalPath
                ? landmarkModalPath
                  ? `the exact single person from image 1 alone in frame, with the exact iconic landmark architecture from image 2 clearly visible in the background, ${s.fluxPrompt || s.ltxPrompt}`
                  : `the exact single person from image 1 alone in frame, ${s.fluxPrompt || s.ltxPrompt}`
                : (s.fluxPrompt || s.ltxPrompt),
              charCtx?.triggerWord
            )
          );
          const lockedLtxPrompt = injectCharacterTrigger(
            !effectiveAudioPath
              ? `${s.ltxPrompt || s.fluxPrompt}. Silent atmospheric cinematic shot with lips gently closed, calm breathing, zero speech, zero singing.`
              : (s.ltxPrompt || s.fluxPrompt),
            charCtx?.triggerWord
          );
          const job = startSceneRenderJob({
            projectId: batchId,
            sceneNum: s.shotNumber,
            mode: 'video',
            fluxPrompt: lockedFluxPrompt,
            endFluxPrompt: effectiveAudioPath ? '' : injectCharacterTrigger(s.endFluxPrompt || '', charCtx?.triggerWord),
            ltxPrompt: lockedLtxPrompt,
            aspectRatio,
            durationSeconds: s.durationSec,
            refImageLocalPath: preApprovedModalPath ? null : (refAsset?.localPath || null),
            existingRefModalPath: preApprovedModalPath ? null : (refAsset?.localPath ? null : (charCtx?.refModalPath || null)),
            prevShotModalImagePath: effectiveImage2,
            existingModalImagePath: preApprovedModalPath,
            audioLocalPath: effectiveAudioPath,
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

      // 3-Track Cinema Audio Mixer (Track 1: Main Song/Vocals + Track 2: Film/Series Soundtrack + Track 3: Per-Shot SFX)
      const audioInputs = []; // { path, delayMs, volume, loop }
      const mainAudioPath = hasAudio && pack?.audioAsset?.localPath && fs.existsSync(pack.audioAsset.localPath)
        ? pack.audioAsset.localPath
        : null;
      if (mainAudioPath) {
        audioInputs.push({ path: mainAudioPath, delayMs: 0, volume: 1.0, loop: false });
      }

      // Resolve project-level Soundtrack (Score) if selected or attached to projectId
      let scoreRow = null;
      try {
        if (scoreAudioId) {
          scoreRow = db.prepare('SELECT * FROM studio_audio_assets WHERE id = ?').get(String(scoreAudioId));
        } else if (projectId) {
          scoreRow = db
            .prepare("SELECT * FROM studio_audio_assets WHERE project_id = ? AND asset_type = 'score' AND scope = 'project' ORDER BY pinned DESC, created_at DESC LIMIT 1")
            .get(String(projectId));
        }
      } catch {
        // non-fatal
      }
      if (scoreRow?.local_path && fs.existsSync(scoreRow.local_path)) {
        const scoreVol = mainAudioPath ? Math.min(0.35, Number(scoreRow.volume ?? 0.32)) : Math.max(0.25, Number(scoreRow.volume ?? 0.75));
        audioInputs.push({ path: scoreRow.local_path, delayMs: 0, volume: scoreVol, loop: true });
      }

      // Resolve per-shot SFX & scene-level scores (from shot.sfxCues OR DB studio_audio_assets for this project)
      let dbSceneAudio = [];
      try {
        if (projectId) {
          dbSceneAudio = db
            .prepare("SELECT * FROM studio_audio_assets WHERE project_id = ? AND shot_number IS NOT NULL")
            .all(String(projectId));
        }
      } catch {
        // non-fatal
      }
      let shotStartCursorSec = 0;
      const seenSfxPaths = new Set();
      for (const sh of completedShots) {
        const inlineCues = Array.isArray(sh.sfxCues) ? sh.sfxCues : [];
        for (const cue of inlineCues) {
          const lp = cue?.localPath || (cue?.audioUrl ? path.join(uploadsDir, String(cue.audioUrl).replace(/^\/uploads\//, '')) : '');
          if (lp && fs.existsSync(lp)) {
            const delayMs = Math.max(0, Math.round((shotStartCursorSec + Number(cue.startOffsetSec || 0)) * 1000));
            const key = `${lp}@${delayMs}`;
            if (!seenSfxPaths.has(key)) {
              seenSfxPaths.add(key);
              audioInputs.push({ path: lp, delayMs, volume: Math.max(0.1, Math.min(1.5, Number(cue.volume ?? 0.85))), loop: false });
            }
          }
        }
        const matchedDb = dbSceneAudio.filter((r) => Number(r.shot_number) === Number(sh.shotNumber));
        for (const r of matchedDb) {
          if (r.local_path && fs.existsSync(r.local_path)) {
            const delayMs = Math.max(0, Math.round((shotStartCursorSec + Number(r.start_offset_sec || 0)) * 1000));
            const key = `${r.local_path}@${delayMs}`;
            if (!seenSfxPaths.has(key)) {
              seenSfxPaths.add(key);
              audioInputs.push({ path: r.local_path, delayMs, volume: Math.max(0.1, Math.min(1.5, Number(r.volume ?? 0.85))), loop: false });
            }
          }
        }
        shotStartCursorSec += Math.max(2, Number(sh.durationSec || 6));
      }

      if (audioInputs.length === 1 && audioInputs[0].delayMs === 0 && !audioInputs[0].loop && audioInputs[0].volume === 1.0) {
        await execFileAsync('ffmpeg', [
          '-y',
          '-i', rawMaster,
          '-i', audioInputs[0].path,
          '-map', '0:v:0', '-map', '1:a:0',
          '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k',
          '-shortest',
          finalMaster
        ]);
      } else if (audioInputs.length >= 1) {
        const ffArgs = ['-y', '-i', rawMaster];
        const filterParts = [];
        const mixLabels = [];
        audioInputs.forEach((inp, idx) => {
          if (inp.loop) ffArgs.push('-stream_loop', '-1');
          ffArgs.push('-i', inp.path);
          const inIdx = idx + 1;
          const label = `a${idx}`;
          const chain = [];
          if (inp.delayMs > 0) chain.push(`adelay=${inp.delayMs}|${inp.delayMs}`);
          chain.push(`volume=${inp.volume.toFixed(2)}`);
          filterParts.push(`[${inIdx}:a]${chain.join(',')}[${label}]`);
          mixLabels.push(`[${label}]`);
        });
        if (mixLabels.length === 1) {
          filterParts.push(`${mixLabels[0]}anull[aout]`);
        } else {
          filterParts.push(`${mixLabels.join('')}amix=inputs=${mixLabels.length}:duration=longest:dropout_transition=2:normalize=0[aout]`);
        }
        ffArgs.push(
          '-filter_complex', filterParts.join(';'),
          '-map', '0:v:0',
          '-map', '[aout]',
          '-c:v', 'copy',
          '-c:a', 'aac', '-b:a', '192k',
          '-shortest',
          finalMaster
        );
        await execFileAsync('ffmpeg', ffArgs);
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
