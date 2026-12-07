# CINA Director v2.0 (`سينا دايركتور` — `المخرج سينا`) — Standalone Portable Module

**CINA Director (`سينا دايركتور`)** is a 100% self-contained, plug-and-play **Multi-Reference Batch Video Production Engine** (for AI Music Videos, Series, Films, and Commercials) built by DomTak.ai and designed so you can copy `modules/cina-director/` into **any other Express + React project** in minutes.

---

## 1. Core Workflow (v2.0 — Zero-Drift Sync + First/Last Frame + DB Persistence)
1. **ZIP / Multi-File Asset Dock (`POST /ingest`):**
   - Upload a `.zip` archive OR drag-and-drop multiple files (reference character/location images `.png/.jpg/.webp`, optional audio `.mp3/.wav/.m4a`, and optional `prompts.txt` / `script.txt`).
   - Automatically unpacks, indexes every reference image as `@ref_1`, `@ref_2`, `@ref_3`, ..., and persists the pack in **`cina_packs`**.
2. **Visual Director Blueprint (`POST /blueprint`):**
   - Feeds all reference images + `prompts.txt` + brief into **`Gemini 4 Neon` Vision** enforcing all 17 universal cinema rules (`docs/AUTO_STAGE_DIRECTOR_BRAIN.md`) PLUS optional project-specific rules (`customRulesPath` / `customRulesText`).
   - Outputs an editable shot-by-shot storyboard with:
     - Exact `@ref_X` character/location pairing (`FLUX.1-Kontext` identity lock).
     - Exact cumulative audio timeline (`audioStartSec`, `durationSec`: `0–8s`, `8–16s`, `16–24s`...).
     - **Start Frame Prompt (`fluxPrompt`)** + optional **End Frame Prompt (`endFluxPrompt`)** for smooth Start→End transitions.
     - Unbroken **`LTX 2.5` motion prompt (`ltxPrompt`)**.
3. **One-Click Parallel Batch Render + Per-Shot Audio Sync + Master MP4 Export (`POST /render-batch`, `GET /batches/:batchId`, `GET /history`):**
   - Slices the master audio track (`.mp3`, `.m4a`, or `.wav`) via **FFmpeg** into exact per-shot `48kHz PCM WAV` windows (`shot_N_audio.wav`) so **every shot lip-syncs and beat-locks to its exact second of the song/dialogue**.
   - Renders ALL shots **simultaneously in parallel** on Modal GPU (`FLUX.1-Kontext` Start Frame → `Gemini 3.8 Flash Vision` Auto-QC → optional `FLUX.1-Kontext` End Frame → `LTX 2.5` H100 with `firstFramePath` + `lastFramePath` + `vocalStemPath`).
   - Persists live progress, shot URLs, and final Master HD MP4 URL into **`cina_batches`** so nothing is lost across restarts.
   - Stitches completed clips with master audio via **FFmpeg** into a single downloadable **Master HD MP4**.

---

## 2. Portable Files Included
| File | Purpose |
|---|---|
| `modules/cina-director/CINA_DIRECTOR.md` | This standalone architecture & reuse manual |
| `modules/cina-director/server/router.js` | Zero-external-import Express Router (`createCinaDirectorRouter`) |
| `modules/cina-director/client/CinaDirector.tsx` | Standalone React UI (`<CinaDirector apiBase="/api/cina-director" lang="ar" />`) |
| `server/src/autoDirectorBatch.js` | Core ZIP unpacker, DB persistence, FFmpeg per-shot WAV slicer, Vision planner & parallel batch stitcher |
| `server/src/modalBridge.js` | Modal GPU HTTP bridge (`FLUX.1-Kontext` Start+End Frame + `LTX 2.5` + Auto-QC) |
| `server/src/vertexBrain.js` | Vertex AI `Gemini 4 Neon` + `Gemini 3.8 Flash` client |
| `docs/AUTO_STAGE_DIRECTOR_BRAIN.md` | 17 Universal Cinema & Typography Director Rules |

---

## 3. Database Tables Used (Zero Hardcoded Prices or Settings)
- **`cina_packs`** → Persistent reference packs (`id`, `user_id`, `pack_dir`, `assets_json`, `audio_asset_json`, `prompts_text`, `created_at`).
- **`cina_batches`** → Persistent batch runs & history (`id`, `pack_id`, `user_id`, `title_ar`, `title_en`, `format`, `aspect_ratio`, `status`, `stage`, `progress`, `shots_json`, `master_video_url`, `error`, `started_at`, `finished_at`).
- Optional billing/tier tables when mounted in DomTak (omit hooks in another project to run standalone):
  - **`admin_service_pricing`** → `action_type = 'auto_director_batch'` (editable in `/admin`, default `150` credits).
  - **`admin_settings`** → `auto_director_require_pro` (`1` = Creator Pro / Studio Label packs only, `0` = open to all).
  - **`credit_wallets` & `credit_ledger`** → optional injected hooks (`chargeCredits` / `refundCredits`).

---

## 4. Environment Variables
```env
GCP_PROJECT_ID=ubitcbro-domtak
VERTEX_GEMINI_LOCATION=global
VERTEX_GEMINI_PRO_MODEL=gemini-4-neon
VERTEX_GEMINI_FLASH_MODEL=gemini-3.8-flash
MODAL_ENGINE_URL=https://mohdubitc-pop--domtak-media-engine-fastapi-app.us-east.modal.run
DOMTAK_ENGINE_SECRET=optional-bearer-secret
```

---

## 5. Drop-In Mount (Any Express + React Project)

### Backend:
```js
import express from 'express';
import multer from 'multer';
import { createCinaDirectorRouter } from './modules/cina-director/server/router.js';

app.use('/api/cina-director', createCinaDirectorRouter({
  express,
  multer,
  uploadsDir: UPLOADS_DIR,
  // Optional project-specific rules markdown file (e.g. kids/car/drum rules):
  customRulesPath: '/path/to/YOUR_PROJECT_RULES.md',
  // Optional billing/auth hooks (omit to run standalone):
  getAuthUser,
  getWalletSummary,
  getSettingsMap,
  chargeCredits,
  refundCredits
}));
```

### Frontend:
```tsx
import { CinaDirector } from './components/CinaDirector';

<CinaDirector lang="ar" apiBase="/api/cina-director" />
```
