/**
 * Cloud Storage / Global Edge CDN Abstraction for DomTak.ai
 * - Local Dev: serves from Express /api/stream/*
 * - GCP Production: set CDN_BASE_URL (Cloudflare R2 / Bunny CDN / Google Cloud Storage)
 */
export function resolvePublicMediaUrl(localRoutePath) {
  const cdnBase = process.env.CDN_BASE_URL?.replace(/\/+$/, '');
  if (!cdnBase) return localRoutePath;
  // Maps /api/stream/hls/... -> https://cdn.domtak.ai/hls/...
  const cleanKey = localRoutePath.replace(/^\/api\/stream\//, '');
  return `${cdnBase}/${cleanKey}`;
}

export function getStorageStatus() {
  return {
    provider: process.env.STORAGE_PROVIDER || 'local-disk',
    cdnBaseUrl: process.env.CDN_BASE_URL || null,
    gcsBucket: process.env.GCS_BUCKET_NAME || null,
    r2Bucket: process.env.R2_BUCKET_NAME || null
  };
}
