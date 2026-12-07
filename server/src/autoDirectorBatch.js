import fs from 'fs';
import path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { v4 as uuidv4 } from 'uuid';
import { planAutoDirectorBatchWithGemini } from './vertexBrain.js';
import { MODAL_ENGINE_URL, getRenderJob, startSceneRenderJob } from './modalBridge.js';

const execFileAsync = promisify(execFile);

const autoPacks = new Map();
const autoBatches = new Map();

const IMG_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp']);
const AUDIO_EXTS = new Set(['.mp3', '.wav', '.m4a']);
const TEXT_EXTS = new Set(['.txt', '.md', '.csv', '.json']);

function walkFiles(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.') || entry.name === '__MACOSX') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(full, out);
    else out.push(full);
  }
  return out;
}

/**
 * Unpacks a creator's .zip pack OR multi-file upload into a structured Reference Asset Dock (@ref_1, @ref_2...).
 */
export async function ingestAutoDirectorPack({ files = [], uploadsDir }) {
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
    packDir,
    assets,
    audioAsset,
    promptsText,
    createdAt: new Date().toISOString()
  };
  autoPacks.set(packId, pack);

  return {
    packId,
    assets: assets.map(({ tag, filename, publicUrl }) => ({ tag, filename, publicUrl })),
    audioAsset: audioAsset ? { filename: audioAsset.filename, publicUrl: audioAsset.publicUrl } : null,
    promptsText
  };
}

export function getAutoDirectorPack(packId) {
  return autoPacks.get(packId) || null;
}

/**
 * Generates Page-1 Multi-Reference Visual Blueprint via Gemini 4 Neon Vision.
 */
export async function generateAutoDirectorBlueprint({ packId, brief = '', format = 'music_video', aspectRatio = '16:9', promptsText = '' }) {
  const pack = packId ? autoPacks.get(packId) : null;
  const assets = pack?.assets || [];
  const combinedPrompts = promptsText || pack?.promptsText || '';

  const plan = await planAutoDirectorBatchWithGemini({
    brief,
    promptsText: combinedPrompts,
    format,
    aspectRatio,
    assets
  });

  // Attach public ref preview URL to each shot
  const assetByTag = new Map(assets.map((a) => [a.tag, a]));
  const shots = (plan?.shots || []).map((s, idx) => {
    const matched = assetByTag.get(s.refTag) || assets[idx % Math.max(1, assets.length)] || null;
    return {
      ...s,
      shotNumber: Number(s.shotNumber || idx + 1),
      refTag: matched?.tag || '',
      refPreviewUrl: matched?.publicUrl || ''
    };
  });

  return {
    packId: pack?.packId || null,
    projectTitleAr: plan?.projectTitleAr || 'مشروع مخرج دومتاك الأوتوماتيكي',
    projectTitleEn: plan?.projectTitleEn || 'DomTak Auto-Director Production',
    directorSummaryAr: plan?.directorSummaryAr || '',
    shots
  };
}

/**
 * Dispatches ALL shots in parallel on Modal GPU (FLUX.1-Kontext + Gemini Auto-QC + LTX 2.5 H100),
 * then automatically stitches them with FFmpeg into a single Master HD MP4!
 */
export function startAutoDirectorBatch({ packId, shots = [], aspectRatio = '16:9', uploadsDir, onBatchFailed }) {
  const pack = packId ? autoPacks.get(packId) : null;
  const batchId = `adb-${uuidv4().slice(0, 8)}`;
  const assetByTag = new Map((pack?.assets || []).map((a) => [a.tag, a]));

  const batch = {
    id: batchId,
    packId: packId || null,
    status: 'running',
    stage: 'rendering_shots',
    stageLabelAr: `جاري توليد ${shots.length} مشاهد بالتوازي على Modal GPU...`,
    progress: 10,
    shots: shots.map((s) => ({
      shotNumber: Number(s.shotNumber),
      cameraLabelAr: s.cameraLabelAr || `Shot #${s.shotNumber}`,
      refTag: s.refTag || '',
      jobId: null,
      status: 'queued',
      progress: 0,
      imageUrl: null,
      videoUrl: null,
      error: null
    })),
    masterVideoUrl: null,
    error: null,
    startedAt: Date.now(),
    finishedAt: null
  };
  autoBatches.set(batchId, batch);

  // Launch all shot jobs in parallel
  shots.forEach((s, idx) => {
    const refAsset = assetByTag.get(s.refTag) || null;
    const job = startSceneRenderJob({
      projectId: batchId,
      sceneNum: Number(s.shotNumber || idx + 1),
      mode: 'video',
      fluxPrompt: s.fluxPrompt || s.ltxPrompt,
      ltxPrompt: s.ltxPrompt || s.fluxPrompt,
      aspectRatio,
      durationSeconds: Number(s.durationSec || 8),
      refImageLocalPath: refAsset?.localPath || null,
      audioLocalPath: pack?.audioAsset?.localPath || null
    });
    batch.shots[idx].jobId = job.id;
    batch.shots[idx].status = 'running';
  });

  // Monitor parallel completion & stitch Master MP4 via FFmpeg
  (async () => {
    try {
      while (true) {
        await new Promise((r) => setTimeout(r, 4000));
        let doneCount = 0;
        let failedCount = 0;
        let totalPct = 0;

        for (const sh of batch.shots) {
          const j = sh.jobId ? getRenderJob(sh.jobId) : null;
          if (!j) continue;
          sh.status = j.status;
          sh.progress = j.progress || 0;
          sh.imageUrl = j.imageUrl || sh.imageUrl;
          sh.videoUrl = j.videoUrl || sh.videoUrl;
          sh.error = j.error || null;
          totalPct += sh.progress;
          if (j.status === 'completed') doneCount += 1;
          if (j.status === 'failed') failedCount += 1;
        }

        batch.progress = Math.min(88, Math.round(totalPct / Math.max(1, batch.shots.length)));
        batch.stageLabelAr = `تم إنجاز ${doneCount} / ${batch.shots.length} مشاهد على Modal H100...`;

        if (doneCount + failedCount >= batch.shots.length) break;
      }

      const completedShots = batch.shots.filter((s) => s.status === 'completed' && s.videoUrl);
      if (completedShots.length === 0) {
        throw new Error('All parallel GPU shots failed to render.');
      }

      // Stitch completed shots into a single Master HD MP4 using FFmpeg
      batch.stage = 'stitching_master';
      batch.stageLabelAr = 'جاري تجميع كل المشاهد بملف Master HD MP4 نهائي عبر FFmpeg...';
      batch.progress = 92;

      const outDir = path.join(uploadsDir, 'autodirector', batchId);
      fs.mkdirSync(outDir, { recursive: true });
      const listLines = [];

      for (const sh of completedShots) {
        const rel = sh.videoUrl.replace(/^\/api\/modal\/files\//, '');
        const resp = await fetch(`${MODAL_ENGINE_URL}/files/${rel}`);
        if (!resp.ok) continue;
        const localClip = path.join(outDir, `shot_${sh.shotNumber}.mp4`);
        fs.writeFileSync(localClip, Buffer.from(await resp.arrayBuffer()));
        listLines.push(`file '${localClip.replace(/'/g, "'\\''")}'`);
      }

      const concatTxt = path.join(outDir, 'concat.txt');
      fs.writeFileSync(concatTxt, listLines.join('\n'));
      const rawMaster = path.join(outDir, 'master_raw.mp4');
      const finalMaster = path.join(outDir, `DOMTAK_AUTO_DIRECTOR_${batchId}.mp4`);

      await execFileAsync('ffmpeg', [
        '-y',
        '-f', 'concat',
        '-safe', '0',
        '-i', concatTxt,
        '-c:v', 'libx264', '-crf', '19', '-pix_fmt', 'yuv420p',
        '-c:a', 'aac', '-b:a', '192k',
        rawMaster
      ]);

      if (pack?.audioAsset?.localPath && fs.existsSync(pack.audioAsset.localPath)) {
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

      batch.masterVideoUrl = `/uploads/autodirector/${batchId}/${path.basename(finalMaster)}`;
      batch.status = 'completed';
      batch.stage = 'completed';
      batch.stageLabelAr = 'تم إنتاج وتجميع الفيديو النهائي (Master HD MP4) بنجاح! 🎬';
      batch.progress = 100;
      batch.finishedAt = Date.now();
    } catch (err) {
      batch.status = 'failed';
      batch.stage = 'failed';
      batch.stageLabelAr = `تعذّر تجميع الباتش: ${err.message}`;
      batch.error = err.message;
      batch.finishedAt = Date.now();
      if (onBatchFailed) onBatchFailed(err);
    }
  })();

  return batch;
}

export function getAutoDirectorBatch(batchId) {
  return autoBatches.get(batchId) || null;
}
