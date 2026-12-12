import fs from 'fs';
import path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { uploadHlsDirToEdgeStorage } from './storage.js';

const execFileAsync = promisify(execFile);

/**
 * Probes source video resolution, orientation (16:9 vs 9:16), and HDR10 color metadata via ffprobe.
 */
export async function probeVideoMeta(inputVideoPath) {
  try {
    const { stdout } = await execFileAsync('ffprobe', [
      '-v', 'error',
      '-select_streams', 'v:0',
      '-show_entries', 'stream=width,height,color_transfer,color_primaries,pix_fmt',
      '-of', 'json',
      inputVideoPath
    ]);
    const parsed = JSON.parse(stdout || '{}');
    const st = parsed?.streams?.[0] || {};
    const width = Number(st.width || 1280);
    const height = Number(st.height || 720);
    const transfer = String(st.color_transfer || '').toLowerCase();
    const primaries = String(st.color_primaries || '').toLowerCase();
    const pixFmt = String(st.pix_fmt || '').toLowerCase();
    const isHdr = transfer.includes('smpte2084') || transfer.includes('arib-std-b67') || primaries.includes('bt2020') || pixFmt.includes('10le');
    const isVertical = height > width;
    const shortSide = Math.min(width, height);
    return { width, height, shortSide, isVertical, isHdr, transfer, primaries };
  } catch {
    return { width: 1280, height: 720, shortSide: 720, isVertical: false, isHdr: false, transfer: '', primaries: '' };
  }
}

/**
 * Builds an adaptive rendition ladder tailored to the source resolution (never upscales needlessly,
 * preserves 4K & 10-bit HDR10 when present, supports both 16:9 Cinema and 9:16 Vertical Taks).
 */
function buildAbrLadder(meta) {
  const ladder = [];
  const { shortSide, isVertical, isHdr } = meta;

  const makeRes = (targetShort) => {
    if (isVertical) {
      const h = Math.round((targetShort * 16) / 9 / 2) * 2;
      return { w: targetShort, h, scale: `scale=${targetShort}:-2` };
    }
    const w = Math.round((targetShort * 16) / 9 / 2) * 2;
    return { w, h: targetShort, scale: `scale=-2:${targetShort}` };
  };

  if (shortSide >= 1800) {
    const r = makeRes(2160);
    ladder.push({
      id: isHdr ? '2160p_hdr' : '2160p',
      label: isHdr ? '4K UHD HDR10' : '4K UHD',
      ...r,
      vBitrate: isHdr ? '14000k' : '12000k',
      maxRate: isHdr ? '15500k' : '13500k',
      bufSize: '24000k',
      aBitrate: '192k',
      bandwidth: isHdr ? 14200000 : 12200000,
      hdr: isHdr
    });
  }
  if (shortSide >= 1000) {
    const r = makeRes(1080);
    ladder.push({
      id: '1080p',
      label: '1080p Full HD',
      ...r,
      vBitrate: '4500k',
      maxRate: '5000k',
      bufSize: '9000k',
      aBitrate: '160k',
      bandwidth: 4660000,
      hdr: false
    });
  }
  if (shortSide >= 640) {
    const r = makeRes(720);
    ladder.push({
      id: '720p',
      label: '720p HD',
      ...r,
      vBitrate: '2400k',
      maxRate: '2650k',
      bufSize: '4800k',
      aBitrate: '128k',
      bandwidth: 2528000,
      hdr: false
    });
  }
  {
    const r = makeRes(480);
    ladder.push({
      id: '480p',
      label: '480p SD',
      ...r,
      vBitrate: '1100k',
      maxRate: '1250k',
      bufSize: '2200k',
      aBitrate: '96k',
      bandwidth: 1196000,
      hdr: false
    });
  }
  {
    const r = makeRes(360);
    ladder.push({
      id: '360p',
      label: '360p Mobile Saver',
      ...r,
      vBitrate: '600k',
      maxRate: '700k',
      bufSize: '1200k',
      aBitrate: '64k',
      bandwidth: 664000,
      hdr: false
    });
  }
  return ladder;
}

/**
 * Generates a Broadcast-Grade HLS Adaptive Bitrate (ABR) package on GCP CPU (zero GPU cost):
 *  - Auto-selects 4K HDR10 / 1080p / 720p / 480p / 360p renditions based on source
 *  - 4-second HLS segments optimized for Cloudflare 330+ Global Edge caching
 */
export async function generateHlsAbrPackage(inputVideoPath, hlsOutputDir) {
  fs.mkdirSync(hlsOutputDir, { recursive: true });
  const meta = await probeVideoMeta(inputVideoPath);
  const ladder = buildAbrLadder(meta);

  const manifestLines = ['#EXTM3U', '#EXT-X-VERSION:3'];

  for (const r of ladder) {
    const rDir = path.join(hlsOutputDir, r.id);
    fs.mkdirSync(rDir, { recursive: true });

    const args = ['-y', '-i', inputVideoPath, '-vf', r.scale];
    if (r.hdr) {
      // 10-bit HEVC HDR10 (BT.2020 / PQ) for 4K HDR displays
      args.push(
        '-c:v', 'libx265',
        '-preset', 'veryfast',
        '-pix_fmt', 'yuv420p10le',
        '-color_primaries', 'bt2020',
        '-color_trc', 'smpte2084',
        '-colorspace', 'bt2020nc',
        '-tag:v', 'hvc1'
      );
    } else {
      args.push('-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-profile:v', 'main');
    }

    args.push(
      '-threads', '2',
      '-b:v', r.vBitrate,
      '-maxrate', r.maxRate,
      '-bufsize', r.bufSize,
      '-g', '96',
      '-keyint_min', '48',
      '-c:a', 'aac',
      '-b:a', r.aBitrate,
      '-ac', '2',
      '-hls_time', '4',
      '-hls_playlist_type', 'vod',
      '-hls_segment_filename', path.join(rDir, 'seg_%03d.ts'),
      path.join(rDir, 'index.m3u8')
    );

    await execFileAsync('ffmpeg', args);

    const videoRange = r.hdr ? ',VIDEO-RANGE=PQ' : ',VIDEO-RANGE=SDR';
    manifestLines.push(
      `#EXT-X-STREAM-INF:BANDWIDTH=${r.bandwidth},RESOLUTION=${r.w}x${r.h}${videoRange},NAME="${r.label}"`,
      `${r.id}/index.m3u8`
    );
  }

  manifestLines.push('');
  fs.writeFileSync(path.join(hlsOutputDir, 'master.m3u8'), manifestLines.join('\n'), 'utf-8');

  return {
    meta,
    renditions: ladder.map((r) => ({ id: r.id, label: r.label, width: r.w, height: r.h, hdr: r.hdr })),
    masterPath: path.join(hlsOutputDir, 'master.m3u8')
  };
}

/**
 * Full GCP CPU Transcode -> Cloudflare R2 Global Edge Publish (`https://media.domtak.ai/hls/<slug>/master.m3u8`).
 */
export async function transcodeAndPublishHlsToEdge(inputVideoPath, hlsOutputDir, slug) {
  const result = await generateHlsAbrPackage(inputVideoPath, hlsOutputDir);
  let hlsUrl = `/api/stream/hls/${slug}/master.m3u8`;
  let edgePublished = false;

  try {
    const edgeMasterUrl = await uploadHlsDirToEdgeStorage(hlsOutputDir, `hls/${slug}`);
    if (edgeMasterUrl) {
      hlsUrl = edgeMasterUrl;
      edgePublished = true;
    }
  } catch (err) {
    console.warn(`[HLS Edge Publish] Cloudflare R2 upload skipped for ${slug}:`, err?.message);
  }

  return {
    ...result,
    hlsUrl,
    edgePublished
  };
}
