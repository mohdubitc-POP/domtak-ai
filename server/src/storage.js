import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import { Storage } from '@google-cloud/storage';

let gcsClient = null;

function getGcsClient() {
  if (!gcsClient) {
    gcsClient = new Storage();
  }
  return gcsClient;
}

/**
 * Cloud Storage / Global Edge CDN Abstraction for DomTak.ai
 * - Local Dev: serves from Express /api/stream/*
 * - GCP Production: uses GCS_BUCKET_NAME (`ubitcbro-domtak-media`) + optional CDN_BASE_URL
 */
export function resolvePublicMediaUrl(localRoutePath) {
  const cdnBase = process.env.CDN_BASE_URL?.replace(/\/+$/, '');
  if (cdnBase) {
    const cleanKey = localRoutePath.replace(/^\/api\/stream\//, '');
    return `${cdnBase}/${cleanKey}`;
  }
  const bucket = process.env.GCS_BUCKET_NAME;
  if (bucket && localRoutePath.startsWith('gs://')) {
    return `https://storage.googleapis.com/${localRoutePath.slice(5)}`;
  }
  return localRoutePath;
}

/**
 * Generates a 15-minute V4 Signed PUT URL directly to `gs://ubitcbro-domtak-media`
 * so large Full HD videos upload straight from browser -> GCS without using Cloud Run RAM.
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

  const publicUrl = process.env.CDN_BASE_URL
    ? `${process.env.CDN_BASE_URL.replace(/\/+$/, '')}/${objectKey}`
    : `https://storage.googleapis.com/${bucketName}/${objectKey}`;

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
    metadata: contentType ? { contentType } : undefined
  });

  return process.env.CDN_BASE_URL
    ? `${process.env.CDN_BASE_URL.replace(/\/+$/, '')}/${objectKey}`
    : `https://storage.googleapis.com/${bucketName}/${objectKey}`;
}

export function getStorageStatus() {
  return {
    provider: process.env.GCS_BUCKET_NAME ? 'gcp-cloud-storage' : process.env.STORAGE_PROVIDER || 'local-disk',
    cdnBaseUrl: process.env.CDN_BASE_URL || null,
    gcsBucket: process.env.GCS_BUCKET_NAME || null,
    r2Bucket: process.env.R2_BUCKET_NAME || null
  };
}
