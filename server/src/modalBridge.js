import fs from 'fs';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import { verifyImageWithGeminiQC } from './vertexBrain.js';

export const MODAL_ENGINE_URL =
  (process.env.MODAL_ENGINE_URL || 'https://mohdubitc-pop--domtak-media-engine-fastapi-app.us-east.modal.run').replace(/\/+$/, '');

const MODAL_SECRET = process.env.DOMTAK_ENGINE_SECRET || '';

// Live in-memory render job tracker (polled by Creator Studio v3.0 UI)
const renderJobs = new Map();

function modalHeaders(extra = {}) {
  const headers = { 'Content-Type': 'application/json', ...extra };
  if (MODAL_SECRET) headers.Authorization = `Bearer ${MODAL_SECRET}`;
  return headers;
}

async function modalFetchJson(endpoint, method = 'GET', payload = null) {
  const res = await fetch(`${MODAL_ENGINE_URL}${endpoint}`, {
    method,
    headers: modalHeaders(),
    body: payload ? JSON.stringify(payload) : undefined
  });
  if (!res.ok) {
    const txt = await res.text();
    throw new Error(`Modal ${method} ${endpoint} failed (${res.status}): ${txt.slice(0, 300)}`);
  }
  return res.json();
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function pollModalCall(callId, onTick, maxWaitMs = 420_000) {
  const t0 = Date.now();
  while (Date.now() - t0 < maxWaitMs) {
    await sleep(4000);
    const data = await modalFetchJson(`/jobs/${encodeURIComponent(callId)}`, 'GET');
    const elapsedSec = Math.round((Date.now() - t0) / 1000);
    if (onTick) onTick(elapsedSec, data.status);
    if (data.status === 'completed') {
      return { result: data.result, elapsedSeconds: elapsedSec };
    }
    if (data.status === 'failed') {
      throw new Error(data.error || 'Modal GPU job failed');
    }
  }
  throw new Error('Modal GPU job timed out');
}

export function getModalHealth() {
  return modalFetchJson('/health', 'GET');
}

export function getRenderJob(jobId) {
  return renderJobs.get(jobId) || null;
}

export function listProjectRenderJobs(projectId) {
  return Array.from(renderJobs.values())
    .filter((j) => j.projectId === projectId)
    .sort((a, b) => b.startedAt - a.startedAt);
}

/**
 * Uploads a local file or base64 data URI to Modal's /domtak_out/uploads volume.
 */
export async function uploadAssetToModal({ localFilePath, dataBase64, filename }) {
  let b64 = dataBase64 || '';
  let name = filename || 'asset.bin';
  if (!b64 && localFilePath && fs.existsSync(localFilePath)) {
    b64 = fs.readFileSync(localFilePath).toString('base64');
    name = path.basename(localFilePath);
  }
  if (!b64) throw new Error('No file data provided for Modal upload');
  return modalFetchJson('/upload', 'POST', { filename: name, dataBase64: b64 });
}

/**
 * Extracts quoted on-screen text (e.g. "DOMTAK") from a FLUX prompt for automatic OCR QC.
 */
function extractQuotedText(prompt = '') {
  const m = String(prompt).match(/"([A-Za-z0-9\u0600-\u06FF\s._-]{2,24})"/);
  return m ? m[1].trim() : '';
}

function framesForSeconds(sec = 8, fps = 24) {
  const clamped = Math.max(4, Math.min(10, Number(sec) || 8));
  const raw = Math.ceil(clamped * fps) + 1;
  const k = Math.ceil((raw - 1) / 8);
  return k * 8 + 1;
}

/**
 * Generates a Multi-Reference Continuity-Locked FLUX.2-klein-4B keyframe + Gemini 3.8 Flash Continuity/Blocking Auto-QC.
 * - Chains `[refModalPath, prevShotModalImagePath]` so Shot N literally sees Shot N-1's wardrobe fabric & wet/dry hair!
 * - Auto-retries once with Gemini's `correctedFluxPrompt` if continuity, spatial blocking, or text fails QC.
 */
export async function generateCheckedKeyframe({
  projectId,
  sceneNum,
  fluxPrompt,
  ltxPrompt = '',
  continuityLedger = '',
  aspectRatio = '16:9',
  refImageLocalPath = null,
  refImageBase64 = null,
  existingRefModalPath = null,
  prevShotModalImagePath = null,
  onProgress = null
}) {
  const isVertical = aspectRatio === '9:16';
  const imgW = isVertical ? 704 : 1280;
  const imgH = isVertical ? 1280 : 704;
  const jobTag = `kf-${uuidv4().slice(0, 8)}`;

  let refModalPath = existingRefModalPath || null;
  if (!refModalPath && (refImageLocalPath || refImageBase64)) {
    onProgress?.('uploading_ref', 'جاري رفع صورة الشخصية المرجعية إلى Modal...', 15);
    const up = await uploadAssetToModal({
      localFilePath: refImageLocalPath,
      dataBase64: refImageBase64,
      filename: `ref_${projectId}_${sceneNum}.png`
    });
    refModalPath = up.path;
  }

  // Fetch previous shot image bytes once for Visual Continuity QC comparison
  let prevImageBase64 = '';
  if (prevShotModalImagePath) {
    try {
      const prevRel = String(prevShotModalImagePath).replace(/^\/domtak_out\//, '');
      const prevResp = await fetch(`${MODAL_ENGINE_URL}/files/${prevRel}`);
      if (prevResp.ok) {
        prevImageBase64 = Buffer.from(await prevResp.arrayBuffer()).toString('base64');
      }
    } catch {
      // non-fatal
    }
  }

  // Resolve ground-truth character reference base64 so Gemini QC compares face & eye-color side-by-side!
  let resolvedRefBase64 = refImageBase64 || '';
  if (!resolvedRefBase64 && refImageLocalPath && fs.existsSync(refImageLocalPath)) {
    try {
      resolvedRefBase64 = fs.readFileSync(refImageLocalPath).toString('base64');
    } catch {
      // non-fatal
    }
  } else if (!resolvedRefBase64 && refModalPath) {
    try {
      const refRel = String(refModalPath).replace(/^\/domtak_out\//, '');
      const refResp = await fetch(`${MODAL_ENGINE_URL}/files/${refRel}`);
      if (refResp.ok) resolvedRefBase64 = Buffer.from(await refResp.arrayBuffer()).toString('base64');
    } catch {
      // non-fatal
    }
  }

  const imagePaths = [refModalPath, prevShotModalImagePath].filter(Boolean);
  const expectedText = extractQuotedText(fluxPrompt || ltxPrompt);
  let currentPrompt = fluxPrompt || ltxPrompt;
  let attempts = 0;
  let modalImagePath = null;
  let imageUrl = null;
  let finalQc = null;

  while (attempts < 3) {
    attempts += 1;
    onProgress?.(
      attempts === 1 ? 'generating_keyframe' : 'retrying_keyframe_qc',
      attempts === 1
        ? `جاري توليد صورة المشهد #${sceneNum} على FLUX.2-klein-4B (مع ربط الاستمرارية)...`
        : `مراقب الهوية والاستمرارية Auto-QC رفض الصورة (محاولة ${attempts}/3) — جاري إعادة التوليد تلقائياً...`,
      attempts === 1 ? 30 : 42
    );

    const seed = Math.floor(1000 + Math.random() * 89999);
    const submit = imagePaths.length > 0
      ? await modalFetchJson('/image/klein', 'POST', {
          prompt: currentPrompt,
          imagePath: imagePaths[0],
          imagePaths,
          width: imgW,
          height: imgH,
          steps: 4,
          guidance: 1.0,
          seed,
          jobId: `${jobTag}-${attempts}`
        })
      : await modalFetchJson('/image', 'POST', {
          prompt: currentPrompt,
          width: imgW,
          height: imgH,
          steps: 4,
          modelVariant: 'klein-4b',
          seed,
          jobId: `${jobTag}-${attempts}`
        });

    const { result, elapsedSeconds } = await pollModalCall(submit.modalCallId);
    const relPath = String(result.outputPath || '').replace(/^\/domtak_out\//, '');
    modalImagePath = result.outputPath;
    imageUrl = `/api/modal/files/${relPath}`;

    try {
      onProgress?.('auto_qc', 'فحص الهوية ولون العيون والاستمرارية البصرية (Gemini 3.8 Flash Vision)...', 48);
      const imgResp = await fetch(`${MODAL_ENGINE_URL}/files/${relPath}`);
      if (imgResp.ok) {
        const buf = Buffer.from(await imgResp.arrayBuffer());
        finalQc = await verifyImageWithGeminiQC({
          imageBase64: buf.toString('base64'),
          refImageBase64: resolvedRefBase64,
          prevImageBase64,
          mimeType: 'image/png',
          expectedText,
          ltxPrompt,
          fluxPrompt: currentPrompt,
          continuityLedger
        });
        finalQc = { ...finalQc, attempts, elapsedSeconds };
        if (finalQc?.passed !== false) break;
        if (finalQc?.correctedFluxPrompt && String(finalQc.correctedFluxPrompt).trim().length > 25) {
          currentPrompt = String(finalQc.correctedFluxPrompt).trim();
        }
      } else {
        break;
      }
    } catch (qcErr) {
      console.warn(`[Auto-QC] Scene #${sceneNum} QC check error:`, qcErr?.message);
      break;
    }
  }

  return {
    modalImagePath,
    imageUrl,
    refModalPath,
    usedPrompt: currentPrompt,
    qc: finalQc
  };
}

/**
 * Starts an async Modal GPU render job for a single Studio scene:
 * - mode === 'keyframe': FLUX.1-Kontext (or FLUX.1-dev) + Gemini 3.8 Flash Vision Auto-QC (1 auto-retry on text typo)
 * - mode === 'video': ensures keyframe exists, then renders LTX 2.5 H100 HD video (with optional audio lip-sync)
 * Calls `onComplete({ imageUrl, videoUrl, modalImagePath, modalVideoPath, qc })` so server persists into DB!
 */
export function startSceneRenderJob({
  projectId,
  sceneNum,
  mode = 'video',
  fluxPrompt,
  endFluxPrompt = '',
  ltxPrompt,
  aspectRatio = '16:9',
  durationSeconds = 8,
  refImageLocalPath = null,
  refImageBase64 = null,
  prevShotModalImagePath = null,
  continuityLedger = '',
  existingModalImagePath = null,
  existingModalLastImagePath = null,
  audioLocalPath = null,
  loraPath = null,
  loraStrength = 0.65,
  onComplete
}) {
  const jobId = `rnd-${uuidv4().slice(0, 8)}`;
  const isVertical = aspectRatio === '9:16';
  const imgW = isVertical ? 704 : 1280;
  const imgH = isVertical ? 1280 : 704;
  const vidW = isVertical ? 704 : 1280;
  const vidH = isVertical ? 1280 : 704;

  const job = {
    id: jobId,
    projectId,
    sceneNum: Number(sceneNum),
    mode,
    status: 'running',
    stage: 'preparing',
    stageLabelAr: 'جاري تجهيز الملفات وإرسالها لمحرّك Modal GPU...',
    progress: 10,
    elapsedSeconds: 0,
    imageUrl: null,
    endImageUrl: null,
    videoUrl: null,
    modalImagePath: existingModalImagePath || null,
    modalLastImagePath: existingModalLastImagePath || null,
    modalVideoPath: null,
    qc: null,
    error: null,
    startedAt: Date.now(),
    finishedAt: null
  };
  renderJobs.set(jobId, job);

  (async () => {
    try {
      // 1 & 2) Generate Multi-Ref Continuity-Locked FLUX.2-klein-4B Keyframe + Visual Continuity Auto-QC
      let refModalPath = null;
      if (mode === 'keyframe' || !job.modalImagePath) {
        const kf = await generateCheckedKeyframe({
          projectId,
          sceneNum,
          fluxPrompt: fluxPrompt || ltxPrompt,
          ltxPrompt: ltxPrompt || fluxPrompt,
          continuityLedger,
          aspectRatio,
          refImageLocalPath,
          refImageBase64,
          prevShotModalImagePath,
          onProgress: (stage, labelAr, pct) => {
            job.stage = stage;
            job.stageLabelAr = labelAr;
            job.progress = pct;
          }
        });
        refModalPath = kf.refModalPath;
        job.modalImagePath = kf.modalImagePath;
        job.imageUrl = kf.imageUrl;
        job.qc = kf.qc;
        if (!job.modalImagePath) throw new Error('FLUX.2-klein-4B keyframe generation failed');
      }

      // 2b) Optional End Frame (Last Keyframe) — ONLY for silent non-lip-sync shots so audio-driven singing never freezes or jump-cuts!
      if (mode === 'video' && !audioLocalPath && !job.modalLastImagePath && String(endFluxPrompt || '').trim()) {
        try {
          job.stage = 'generating_end_keyframe';
          job.stageLabelAr = 'جاري توليد صورة النهاية (End Frame) على FLUX.1-Kontext...';
          job.progress = 54;
          const endRefPath = refModalPath || job.modalImagePath;
          const endSeed = Math.floor(1000 + Math.random() * 89999);
          const endSubmit = endRefPath
            ? await modalFetchJson('/image/kontext', 'POST', {
                prompt: String(endFluxPrompt).trim(),
                imagePath: endRefPath,
                width: imgW,
                height: imgH,
                steps: 22,
                guidance: 2.5,
                seed: endSeed,
                jobId: `${jobId}-end`
              })
            : await modalFetchJson('/image', 'POST', {
                prompt: String(endFluxPrompt).trim(),
                width: imgW,
                height: imgH,
                steps: 20,
                modelVariant: 'dev',
                seed: endSeed,
                jobId: `${jobId}-end`
              });
          const { result: endRes } = await pollModalCall(endSubmit.modalCallId, (sec) => {
            job.elapsedSeconds = sec;
          });
          if (endRes?.outputPath) {
            const endRel = String(endRes.outputPath).replace(/^\/domtak_out\//, '');
            job.modalLastImagePath = endRes.outputPath;
            job.endImageUrl = `/api/modal/files/${endRel}`;
          }
        } catch (endErr) {
          // Non-fatal: fall back cleanly to first-frame-only video
          console.warn(`[ModalBridge] End frame skipped for ${jobId}:`, endErr?.message);
        }
      }

      // 3) Render LTX 2.5 H100 HD Video (if mode === 'video')
      if (mode === 'video') {
        let audioModalPath = null;
        if (audioLocalPath && fs.existsSync(audioLocalPath) && audioLocalPath.toLowerCase().endsWith('.wav')) {
          const upAud = await uploadAssetToModal({
            localFilePath: audioLocalPath,
            filename: `aud_${projectId}_${sceneNum}.wav`
          });
          audioModalPath = upAud.path;
        }

        job.stage = 'rendering_video';
        job.stageLabelAr = 'جاري ريندر الفيديو HD على كرت H100 (LTX 2.5)...';
        job.progress = 62;

        const vidSubmit = await modalFetchJson('/video', 'POST', {
          prompt: ltxPrompt || fluxPrompt,
          firstFramePath: job.modalImagePath,
          lastFramePath: job.modalLastImagePath || undefined,
          vocalStemPath: audioModalPath,
          mixAudioPath: audioModalPath,
          ...(loraPath ? { loraPath, loraStrength } : {}),
          width: vidW,
          height: vidH,
          numFrames: framesForSeconds(durationSeconds, 24),
          useDistilledLora: true,
          steps: 20,
          jobId: `${jobId}-ltx`
        });

        const { result: vidRes, elapsedSeconds: vidSec } = await pollModalCall(vidSubmit.modalCallId, (sec) => {
          job.elapsedSeconds = sec;
          job.progress = Math.min(95, 62 + Math.round(sec / 4));
        });

        const relVid = String(vidRes.outputPath || '').replace(/^\/domtak_out\//, '');
        job.modalVideoPath = vidRes.outputPath;
        job.videoUrl = `/api/modal/files/${relVid}`;
        job.elapsedSeconds = vidSec;
      }

      job.status = 'completed';
      job.stage = 'completed';
      job.stageLabelAr = mode === 'video' ? 'تم ريندر الفيديو HD بنجاح!' : 'تم توليد الصورة وفحصها بنجاح!';
      job.progress = 100;
      job.finishedAt = Date.now();

      if (onComplete) {
        await onComplete({
          imageUrl: job.imageUrl,
          videoUrl: job.videoUrl,
          modalImagePath: job.modalImagePath,
          modalVideoPath: job.modalVideoPath,
          qc: job.qc
        });
      }
    } catch (err) {
      job.status = 'failed';
      job.stage = 'failed';
      job.stageLabelAr = `تعذّر الريندر: ${err.message}`;
      job.error = err.message;
      job.finishedAt = Date.now();
    }
  })();

  return job;
}
