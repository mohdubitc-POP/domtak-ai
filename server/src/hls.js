import fs from 'fs';
import path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);

/**
 * Generates a real HLS Adaptive Bitrate (ABR) package from an input video:
 *  - 720p rendition (2400k video + 128k AAC)
 *  - 480p rendition (1000k video + 96k AAC)
 *  - master.m3u8 manifest pointing to both renditions
 * Identical output structure to GCP Transcoder API HLS jobs.
 */
export async function generateHlsAbrPackage(inputVideoPath, hlsOutputDir) {
  const dir720 = path.join(hlsOutputDir, '720p');
  const dir480 = path.join(hlsOutputDir, '480p');
  fs.mkdirSync(dir720, { recursive: true });
  fs.mkdirSync(dir480, { recursive: true });

  // 720p HLS rendition
  await execFileAsync('ffmpeg', [
    '-y',
    '-i', inputVideoPath,
    '-vf', 'scale=-2:720',
    '-c:v', 'libx264',
    '-preset', 'veryfast',
    '-b:v', '2400k',
    '-maxrate', '2600k',
    '-bufsize', '4800k',
    '-c:a', 'aac',
    '-b:a', '128k',
    '-hls_time', '4',
    '-hls_playlist_type', 'vod',
    '-hls_segment_filename', path.join(dir720, 'seg_%03d.ts'),
    path.join(dir720, 'index.m3u8')
  ]);

  // 480p HLS rendition
  await execFileAsync('ffmpeg', [
    '-y',
    '-i', inputVideoPath,
    '-vf', 'scale=-2:480',
    '-c:v', 'libx264',
    '-preset', 'veryfast',
    '-b:v', '1000k',
    '-maxrate', '1150k',
    '-bufsize', '2000k',
    '-c:a', 'aac',
    '-b:a', '96k',
    '-hls_time', '4',
    '-hls_playlist_type', 'vod',
    '-hls_segment_filename', path.join(dir480, 'seg_%03d.ts'),
    path.join(dir480, 'index.m3u8')
  ]);

  const masterManifest = [
    '#EXTM3U',
    '#EXT-X-VERSION:3',
    '#EXT-X-STREAM-INF:BANDWIDTH=2528000,RESOLUTION=1280x720,NAME="720p HD"',
    '720p/index.m3u8',
    '#EXT-X-STREAM-INF:BANDWIDTH=1096000,RESOLUTION=854x480,NAME="480p SD"',
    '480p/index.m3u8',
    ''
  ].join('\n');

  fs.writeFileSync(path.join(hlsOutputDir, 'master.m3u8'), masterManifest, 'utf-8');
}
