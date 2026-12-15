import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import { Storage } from '@google-cloud/storage';
import { getDecryptedSecret } from './secretsSettings.js';

let gcsClient = null;

function getGcsClient() {
  if (!gcsClient) {
    gcsClient = new Storage();
  }
  return gcsClient;
}

function readConfig(key) {
  return String(process.env[key] || getDecryptedSecret(key) || '').trim();
}

export function getR2Config() {
  const accountId = readConfig('R2_ACCOUNT_ID');
  const bucketName = readConfig('R2_BUCKET_NAME');
  const accessKeyId = readConfig('R2_ACCESS_KEY_ID');
  const secretAccessKey = readConfig('R2_SECRET_ACCESS_KEY');
  const cdnBaseUrl = readConfig('CDN_BASE_URL').replace(/\/+$/, '');
  const enabled = Boolean(accountId && bucketName && accessKeyId && secretAccessKey);
  return { enabled, accountId, bucketName, accessKeyId, secretAccessKey, cdnBaseUrl };
}

function hmacSha256(key, msg) {
  return crypto.createHmac('sha256', key).update(msg).digest();
}

function sha256Hex(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function guessContentType(filePath) {
  const ext = path.extname(filePath || '').toLowerCase();
  const map = {
    '.mp4': 'video/mp4',
    '.m3u8': 'application/vnd.apple.mpegurl',
    '.ts': 'video/mp2t',
    '.mp3': 'audio/mpeg',
    '.wav': 'audio/wav',
    '.m4a': 'audio/mp4',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.pdf': 'application/pdf'
  };
  return map[ext] || 'application/octet-stream';
}

function edgeCacheControlForKey(objectKey) {
  const ext = path.extname(objectKey || '').toLowerCase();
  if (ext === '.m3u8') return 'public, max-age=60, s-maxage=300, stale-while-revalidate=600';
  return 'public, max-age=31536000, immutable';
}

/**
 * Pure-Node AWS SigV4 PutObject to Cloudflare R2 (Zero extra npm deps, $0.00 Egress across 330+ Global Edges).
 */
export async function uploadBufferToR2({ buffer, objectKey, contentType = 'application/octet-stream' }) {
  const cfg = getR2Config();
  if (!cfg.enabled) return null;

  const cleanKey = String(objectKey || '').replace(/^\/+/, '');
  const host = `${cfg.accountId}.r2.cloudflarestorage.com`;
  const encodedPath = `/${cfg.bucketName}/${cleanKey.split('/').map(encodeURIComponent).join('/')}`;
  const url = `https://${host}${encodedPath}`;

  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const region = 'auto';
  const service = 's3';
  const payloadHash = sha256Hex(buffer);
  const cacheControl = edgeCacheControlForKey(cleanKey);

  const canonicalHeaders =
    `cache-control:${cacheControl}\n` +
    `content-type:${contentType}\n` +
    `host:${host}\n` +
    `x-amz-content-sha256:${payloadHash}\n` +
    `x-amz-date:${amzDate}\n`;
  const signedHeaders = 'cache-control;content-type;host;x-amz-content-sha256;x-amz-date';

  const canonicalRequest = ['PUT', encodedPath, '', canonicalHeaders, signedHeaders, payloadHash].join('\n');
  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
  const stringToSign = ['AWS4-HMAC-SHA256', amzDate, credentialScope, sha256Hex(canonicalRequest)].join('\n');

  const kDate = hmacSha256(`AWS4${cfg.secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, region);
  const kService = hmacSha256(kRegion, service);
  const kSigning = hmacSha256(kService, 'aws4_request');
  const signature = crypto.createHmac('sha256', kSigning).update(stringToSign).digest('hex');

  const authorization = `AWS4-HMAC-SHA256 Credential=${cfg.accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const resp = await fetch(url, {
    method: 'PUT',
    headers: {
      'Cache-Control': cacheControl,
      'Content-Type': contentType,
      'x-amz-content-sha256': payloadHash,
      'x-amz-date': amzDate,
      Authorization: authorization
    },
    body: buffer
  });

  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    throw new Error(`Cloudflare R2 upload failed (${resp.status}): ${errText.slice(0, 240)}`);
  }

  return cfg.cdnBaseUrl ? `${cfg.cdnBaseUrl}/${cleanKey}` : url;
}

export async function uploadFileToR2(localFilePath, objectKey, contentType) {
  if (!localFilePath || !fs.existsSync(localFilePath)) return null;
  const buffer = fs.readFileSync(localFilePath);
  return uploadBufferToR2({
    buffer,
    objectKey,
    contentType: contentType || guessContentType(localFilePath)
  });
}

/**
 * Uploads an entire HLS directory (master.m3u8 + variant playlists + .ts segments) to Cloudflare R2
 * so viewers worldwide stream directly from their nearest Cloudflare Edge (330+ cities, $0 Egress).
 */
export async function uploadHlsDirToEdgeStorage(localDir, remotePrefix) {
  const cfg = getR2Config();
  if (!cfg.enabled || !localDir || !fs.existsSync(localDir)) return null;

  const cleanPrefix = String(remotePrefix || '').replace(/^\/+|\/+$/g, '');
  const walk = (dir, out = []) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full, out);
      else out.push(full);
    }
    return out;
  };

  const files = walk(localDir);
  let masterUrl = null;
  for (const abs of files) {
    const rel = path.relative(localDir, abs).split(path.sep).join('/');
    const key = `${cleanPrefix}/${rel}`;
    const url = await uploadFileToR2(abs, key, guessContentType(abs));
    if (rel === 'master.m3u8') masterUrl = url;
  }
  return masterUrl;
}

/**
 * Cloud Storage / Global Edge CDN Abstraction for DomTak.ai
 * Priority 1: Cloudflare R2 (`media.domtak.ai` — 330+ Global Edges, $0 Egress)
 * Priority 2: Google Cloud Storage (`ubitcbro-domtak-media`)
 * Priority 3: Local disk fallback
 */
export function resolvePublicMediaUrl(localRoutePath) {
  const cdnBase = readConfig('CDN_BASE_URL').replace(/\/+$/, '');
  if (cdnBase) {
    const cleanKey = localRoutePath.replace(/^\/api\/stream\//, '').replace(/^\/uploads\//, '');
    return `${cdnBase}/${cleanKey}`;
  }
  const bucket = process.env.GCS_BUCKET_NAME;
  if (bucket && localRoutePath.startsWith('gs://')) {
    return `https://storage.googleapis.com/${localRoutePath.slice(5)}`;
  }
  return localRoutePath;
}

export async function uploadToEdgeStorage(localFilePath, objectKey, contentType) {
  const ct = contentType || guessContentType(localFilePath);
  const r2 = getR2Config();
  if (r2.enabled) {
    try {
      const r2Url = await uploadFileToR2(localFilePath, objectKey, ct);
      if (r2Url) return r2Url;
    } catch (err) {
      console.warn('[EdgeStorage] Cloudflare R2 upload failed, falling back to GCS:', err?.message);
    }
  }
  const gcsUrl = await uploadLocalFileToGcs(localFilePath, objectKey, ct);
  return gcsUrl || null;
}

/**
 * Generates a 15-minute V4 Signed PUT URL directly to `gs://ubitcbro-domtak-media`
 * so large Full HD videos upload straight from browser -> cloud without using Cloud Run RAM.
 */
export async function createSignedUploadUrl({ folder = 'uploads', filename = 'media.mp4', contentType = 'video/mp4' }) {
  const bucketName = process.env.GCS_BUCKET_NAME;
  const safeExt = path.extname(filename || '').replace(/[^a-zA-Z0-9.]/g, '') || '.bin';
  const objectKey = `${folder}/${Date.now()}-${uuidv4().slice(0, 8)}${safeExt}`;

  if (!bucketName) {
    return {
      mode: 'local-multipart',
      uploadUrl: '/api/tracks',
      objectKey,
      publicUrl: `/api/stream/${objectKey}`,
      note: 'GCS_BUCKET_NAME not configured — using local server upload.'
    };
  }

  const bucket = getGcsClient().bucket(bucketName);
  const file = bucket.file(objectKey);
  const [signedUrl] = await file.getSignedUrl({
    version: 'v4',
    action: 'write',
    expires: Date.now() + 15 * 60 * 1000,
    contentType
  });

  const cdnBase = readConfig('CDN_BASE_URL').replace(/\/+$/, '');
  const publicUrl = cdnBase ? `${cdnBase}/${objectKey}` : `https://storage.googleapis.com/${bucketName}/${objectKey}`;

  return {
    mode: 'gcs-signed-v4',
    bucket: bucketName,
    objectKey,
    uploadUrl: signedUrl,
    publicUrl,
    expiresInSec: 900
  };
}

export async function uploadLocalFileToGcs(localFilePath, objectKey, contentType) {
  const bucketName = process.env.GCS_BUCKET_NAME;
  if (!bucketName) return null;

  const bucket = getGcsClient().bucket(bucketName);
  await bucket.upload(localFilePath, {
    destination: objectKey,
    metadata: {
      ...(contentType ? { contentType } : {}),
      cacheControl: edgeCacheControlForKey(objectKey)
    }
  });

  const cdnBase = readConfig('CDN_BASE_URL').replace(/\/+$/, '');
  return cdnBase ? `${cdnBase}/${objectKey}` : `https://storage.googleapis.com/${bucketName}/${objectKey}`;
}

export function getStorageStatus() {
  const r2 = getR2Config();
  return {
    provider: r2.enabled
      ? 'cloudflare-r2-global-edge'
      : process.env.GCS_BUCKET_NAME
        ? 'gcp-cloud-storage'
        : process.env.STORAGE_PROVIDER || 'local-disk',
    globalEdgeEnabled: r2.enabled,
    cdnBaseUrl: r2.cdnBaseUrl || null,
    r2Bucket: r2.bucketName || null,
    gcsBucket: process.env.GCS_BUCKET_NAME || null
  };
}

/**
 * Express middleware mounted right after `app.use('/uploads', express.static(UPLOADS_DIR))`.
 * On Cloud Run (ephemeral disk), if a requested `/uploads/<path>` file is not on local disk,
 * transparently streams it from `gs://<GCS_BUCKET_NAME>/uploads/<path>` with HTTP Range support
 * so audio/video scrubbing and cover images work identically on localhost and GCP.
 */
export async function streamGcsUploadFallback(req, res, next) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return next();
  const bucketName = String(process.env.GCS_BUCKET_NAME || '').trim();
  if (!bucketName) return next();

  const relPath = decodeURIComponent(String(req.path || '')).replace(/^\/+/, '');
  if (!relPath || relPath.includes('..')) return next();

  const objectKey = `uploads/${relPath}`;
  try {
    const file = getGcsClient().bucket(bucketName).file(objectKey);
    const [exists] = await file.exists();
    if (!exists) return next();

    const [meta] = await file.getMetadata();
    const totalSize = Number(meta?.size || 0);
    const contentType = meta?.contentType || guessContentType(relPath);
    res.setHeader('Content-Type', contentType);
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', edgeCacheControlForKey(objectKey));

    if (req.method === 'HEAD') {
      if (totalSize > 0) res.setHeader('Content-Length', String(totalSize));
      return res.status(200).end();
    }

    const rangeHeader = req.headers.range;
    if (rangeHeader && totalSize > 0) {
      const m = /^bytes=(\d*)-(\d*)$/.exec(String(rangeHeader).trim());
      if (m) {
        const start = m[1] ? Number(m[1]) : 0;
        const end = m[2] ? Math.min(Number(m[2]), totalSize - 1) : totalSize - 1;
        if (start >= 0 && start <= end && end < totalSize) {
          res.status(206);
          res.setHeader('Content-Range', `bytes ${start}-${end}/${totalSize}`);
          res.setHeader('Content-Length', String(end - start + 1));
          const stream = file.createReadStream({ start, end });
          stream.on('error', () => { if (!res.headersSent) res.status(500).end(); });
          return stream.pipe(res);
        }
      }
    }

    if (totalSize > 0) res.setHeader('Content-Length', String(totalSize));
    const stream = file.createReadStream();
    stream.on('error', () => { if (!res.headersSent) res.status(500).end(); });
    return stream.pipe(res);
  } catch (err) {
    console.warn('[GCS /uploads fallback warning]:', err?.message || err);
    return next();
  }
}
