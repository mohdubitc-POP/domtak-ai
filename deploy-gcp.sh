#!/usr/bin/env bash
set -euo pipefail

# DomTak.ai — One-Command GCP Cloud Run Deployment Script
# Recommended regions: me-central2 (Dammam), me-central1 (Doha), europe-west1, us-central1

PROJECT_ID="${GCP_PROJECT_ID:-your-gcp-project-id}"
REGION="${GCP_REGION:-me-central2}"
SERVICE_NAME="domtak-platform"
IMAGE="gcr.io/${PROJECT_ID}/${SERVICE_NAME}:latest"

echo "🚀 Building & Deploying DomTak.ai to GCP Cloud Run (${REGION})..."

gcloud config set project "${PROJECT_ID}"

# 1. Build multi-stage Docker container (React SPA + Node API + FFmpeg)
gcloud builds submit --tag "${IMAGE}" .

# 2. Deploy to Cloud Run (auto-scales from 0 to 100 instances)
gcloud run deploy "${SERVICE_NAME}" \
  --image "${IMAGE}" \
  --region "${REGION}" \
  --platform managed \
  --allow-unauthenticated \
  --memory 2Gi \
  --cpu 2 \
  --timeout 300 \
  --set-env-vars "NODE_ENV=production"

echo "✅ DomTak.ai deployed! Next: attach Cloud SQL PostgreSQL & secrets in Cloud Run console."
