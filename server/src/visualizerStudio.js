import fs from 'fs';
import path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { v4 as uuidv4 } from 'uuid';
import { MODAL_ENGINE_URL } from './modalBridge.js';
import {
  COVER_VISUAL_STYLES,
  EQUALIZER_COLORS,
  EQUALIZER_PRESETS,
  getCoverStyleById
} from './coverStylesCatalog.js';

const execFileAsync = promisify(execFile);

/**
 * Generates a custom album/video cover using DomTak's Modal GPU engine,
 * merging the creator's own prompt onto the chosen Visual Theme DNA.
 */
export async function generateStudioCover({
  styleId = 'oil_over_photo_relief',
  userPrompt = '',
  aspectRatio = '16:9',
  reserveEqualizerSpace = true,
  uploadsRoot
}) {
  const style = getCoverStyleById(styleId);
  const cleanUserPrompt =
    String(userPrompt || '').trim() ||
    'A charismatic Arabic music artist performing with an ornate wooden Oud under dramatic cinematic lighting';

  const isSquare = aspectRatio === '1:1';
  const width = isSquare ? 1024 : 1280;
  const height = isSquare ? 1024 : 704;
  const aspectLabel = isSquare ? '1:1 square' : '16:9 widescreen';
  const finalPrompt = style.buildPrompt(cleanUserPrompt, aspectLabel, Boolean(reserveEqualizerSpace));

  const jobId = `dt-cov-${uuidv4().slice(0, 8)}`;
  const seed = Math.floor(10000 + Math.random() * 889999);

  const subRes = await fetch(`${MODAL_ENGINE_URL}/image`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      prompt: finalPrompt,
      width,
      height,
      steps: 4,
      modelVariant: 'klein-4b',
      seed,
      jobId
    })
  });
  if (!subRes.ok) {
    const txt = await subRes.text();
    throw new Error(`Cover engine submit failed (${subRes.status}): ${txt.slice(0, 200)}`);
  }
  const sub = await subRes.json();

  const t0 = Date.now();
  while (Date.now() - t0 < 180_000) {
    await new Promise((r) => setTimeout(r, 2500));
    const jRes = await fetch(`${MODAL_ENGINE_URL}/jobs/${encodeURIComponent(sub.modalCallId)}`);
    if (!jRes.ok) continue;
    const j = await jRes.json();
    if (j.status === 'completed') {
      const rel = String(j.result?.outputPath || '').replace(/^\/domtak_out\//, '');
      const imgRes = await fetch(`${MODAL_ENGINE_URL}/files/${rel}`);
      if (!imgRes.ok) throw new Error('Failed to download generated cover image');
      const buf = Buffer.from(await imgRes.arrayBuffer());

      const coversDir = path.join(uploadsRoot, 'covers');
      fs.mkdirSync(coversDir, { recursive: true });
      const filename = `${jobId}.png`;
      const fullPath = path.join(coversDir, filename);
      fs.writeFileSync(fullPath, buf);

      return {
        ok: true,
        coverUrl: `/uploads/covers/${filename}`,
        localPath: fullPath,
        styleId: style.id,
        aspectRatio,
        width,
        height,
        elapsedSeconds: Math.round((Date.now() - t0) / 1000)
      };
    }
    if (j.status === 'failed') {
      throw new Error(j.error || 'Cover generation failed');
    }
  }
  throw new Error('Cover generation timed out');
}

/**
 * Renders a Full HD 16:9 MP4 video from an Audio file + Cover Image with a live
 * CPU FFmpeg Beat-Synced Audio-Reactive Equalizer ($0.00 GPU cost!).
 */
export async function renderBeatEqualizerVideo({
  audioPath,
  coverPath,
  equalizerStyle = 'bottom_bars',
  equalizerColor = 'cyan',
  uploadsRoot,
  maxDurationSec = null
}) {
  if (!audioPath || !fs.existsSync(audioPath)) {
    throw new Error('Audio file is required to render the visualizer video.');
  }
  if (!coverPath || !fs.existsSync(coverPath)) {
    throw new Error('Cover image is required to render the visualizer video.');
  }

  const colorObj = EQUALIZER_COLORS.find((c) => c.id === equalizerColor) || EQUALIZER_COLORS[0];
  const videoDir = path.join(uploadsRoot, 'video');
  fs.mkdirSync(videoDir, { recursive: true });

  const outName = `viz-${uuidv4().slice(0, 8)}.mp4`;
  const outPath = path.join(videoDir, outName);

  const durationArgs =
    maxDurationSec && Number(maxDurationSec) > 0 ? ['-t', String(Number(maxDurationSec))] : [];

  let filterComplex = '';
  const baseScale =
    '[0:v]scale=1280:720:force_original_aspect_ratio=increase,crop=1280:720,format=rgba[bg]';

  if (equalizerStyle === 'none') {
    filterComplex = `${baseScale};[bg]format=yuv420p[outv]`;
  } else if (equalizerStyle === 'mirror_wave') {
    // Sleek symmetrical glowing waveform dancing along the lower foreground
    filterComplex = [
      baseScale,
      `[1:a]showwaves=s=1120x120:mode=cline:rate=25:scale=sqrt:colors=${colorObj.hex}|${colorObj.secondaryHex},format=rgba,colorkey=0x000000:0.18:0.18[wave]`,
      `[bg][wave]overlay=(W-w)/2:H-h-32:shortest=1,format=yuv420p[outv]`
    ].join(';');
  } else if (equalizerStyle === 'circular_pulse') {
    // Glowing radial beat-reactive soundwave energy centered in lower-center focal spot
    filterComplex = [
      baseScale,
      `[1:a]avectorscope=s=280x280:mode=polar:draw=line:scale=sqrt:rate=25:rc=255:gc=210:bc=255,format=rgba,colorkey=0x000000:0.22:0.2[pulse]`,
      `[bg][pulse]overlay=(W-w)/2:H-h-36:shortest=1,format=yuv420p[outv]`
    ].join(';');
  } else {
    // Default: 'bottom_bars' — Glowing bottom spectrum bars reacting directly to bass & beat
    filterComplex = [
      baseScale,
      `[1:a]showfreqs=s=1080x130:mode=bar:ascale=cbrt:fscale=log:win_size=2048:overlap=0.75:averaging=3:colors=${colorObj.hex}|${colorObj.secondaryHex},format=rgba,colorkey=0x000000:0.15:0.15[bars]`,
      `[bg][bars]overlay=(W-w)/2:H-h-24:shortest=1,format=yuv420p[outv]`
    ].join(';');
  }

  const args = [
    '-y',
    '-loop',
    '1',
    '-framerate',
    '25',
    '-i',
    coverPath,
    '-i',
    audioPath,
    ...durationArgs,
    '-filter_complex',
    filterComplex,
    '-map',
    '[outv]',
    '-map',
    '1:a',
    '-c:v',
    'libx264',
    '-preset',
    'veryfast',
    '-crf',
    '21',
    '-c:a',
    'aac',
    '-b:a',
    '192k',
    '-movflags',
    '+faststart',
    '-shortest',
    outPath
  ];

  const t0 = Date.now();
  await execFileAsync('ffmpeg', args, { maxBuffer: 20 * 1024 * 1024 });
  const stat = fs.statSync(outPath);

  return {
    ok: true,
    videoUrl: `/uploads/video/${outName}`,
    localPath: outPath,
    sizeBytes: stat.size,
    equalizerStyle,
    equalizerColor,
    elapsedSeconds: Math.round((Date.now() - t0) / 1000)
  };
}

export function getStudioCoverCatalogPayload() {
  return {
    styles: COVER_VISUAL_STYLES.map(({ buildPrompt, ...rest }) => rest),
    equalizers: EQUALIZER_PRESETS,
    colors: EQUALIZER_COLORS
  };
}
