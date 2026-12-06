# DomTak.ai (دُم تَك.ai) — Global AI & Music Streaming Platform

**DomTak.ai** is a hybrid **Audio-First (Car Mode) + Full HD Adaptive Video (HLS)** streaming platform built for AI Personas, Human Artists, Record Labels, Listeners, and Programmatic Advertisers — engineered for **GCP Cloud Run + PostgreSQL + Global Edge CDN**.

## Key Architecture
- **3 Separated Portals (100% Arabic RTL & English LTR):**
  1. **Consumer App (`/`):** Clean Spotify/YouTube-style discovery, Mobile/Laptop/Car Mode (Audio-Only streaming saving ~95% bandwidth), Playlists, Follows, Comments, and `DomTak+` plans (`$2.99` Audio / `$4.99` Full HD).
  2. **Pro Artists & Record Labels Portal (`/pro`):** Global onboarding (Artist / AI Persona / Digital Twin / Record Label), 1:1 Cover Art Standards (`1000×1000px+`), Multi-Party Royalty Splits (`100%`), Roster Management, Fan-Powered Royalties, Commercial Sync Licensing, and Payouts.
  3. **Advertisers Portal & Programmatic Ad API (`/ads`):** Launch Audio (Car Mode) & Video Pre-Roll/Mid-Roll campaigns, generate `dt_ad_live_...` API keys, and serve live targeted ads via `GET /api/v1/ads/serve`.
- **Real HLS Adaptive Bitrate (`720p` + `480p` + Car-Mode Audio):** Powered by FFmpeg locally and structured for **GCP Transcoder API** in production, played via `hls.js`.
- **Zero-Employee Automation & Partner Ready:** Stateless JWT (`HS256`), SHA-256 duplicate media blocker, 48-hour DMCA/Takedown triage, and clean partner adapter ready for **Identifai**.

## Quick Local Run
```bash
# 1. Build frontend
cd client && npm install && npm run build

# 2. Start API & Streaming Server (serves SPA on http://localhost:4000)
cd ../server && npm install && npm start
```

## Deploy to GCP Cloud Run
```bash
export GCP_PROJECT_ID=your-project-id
export GCP_REGION=me-central2
chmod +x deploy-gcp.sh && ./deploy-gcp.sh
```
See `server/src/schema.postgres.sql` for the production PostgreSQL schema and `.env.example` for production environment variables.
