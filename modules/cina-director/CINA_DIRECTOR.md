# CINA Director (`سينا دايركتور` — `المخرج سينا`) — Standalone Portable Module

**CINA Director (`سينا دايركتور`)** is a 100% self-contained, plug-and-play **Multi-Reference Batch Video Production Engine** (Muse / AutoMuse style) built by DomTak.ai and designed so you can copy `modules/cina-director/` into **any other Express + React project** in minutes.

---

## 1. Core Workflow
1. **ZIP / Multi-File Asset Dock (`POST /ingest`):**
   - Upload a `.zip` archive OR drag-and-drop multiple files (reference character/location images `.png/.jpg/.webp`, optional audio `.mp3/.wav`, and optional `prompts.txt` / `script.txt`).
   - Automatically unpacks and indexes every reference image as `@ref_1`, `@ref_2`, `@ref_3`, ...
2. **Visual Director Blueprint (`POST /blueprint`):**
   - Feeds all reference images + `prompts.txt` + brief into **`Gemini 4 Neon` Vision** enforcing all 17 cinema rules (`docs/AUTO_STAGE_DIRECTOR_BRAIN.md`).
   - Outputs an editable shot-by-shot storyboard pairing each shot to its exact `@ref_X` reference image, `FLUX.1-Kontext` keyframe prompt, and `LTX 2.5` motion prompt.
3. **One-Click Parallel Batch Render + Master MP4 Export (`POST /render-batch` & `GET /batch/:batchId`):**
   - Renders ALL shots **simultaneously in parallel** on Modal GPU (`FLUX.1-Kontext` A100 → `Gemini 3.8 Flash Vision` Auto-QC → `LTX 2.5` H100).
   - Stitches completed clips with master audio via **FFmpeg** into a single downloadable **Master HD MP4**.

---

## 2. Portable Files Included
| File | Purpose |
|---|---|
| `modules/cina-director/CINA_DIRECTOR.md` | This standalone architecture & reuse manual |
| `modules/cina-director/server/router.js` | Portable Express Router (`createCinaDirectorRouter`) |
| `modules/cina-director/client/CinaDirector.tsx` | Standalone React UI (`<CinaDirector apiBase="/api/cina-director" lang="ar" />`) |
| `server/src/autoDirectorBatch.js` | Core ZIP unpacker, Vision Blueprint planner, Parallel batch runner & FFmpeg stitcher |
| `server/src/modalBridge.js` | Modal GPU HTTP bridge (`FLUX.1-Kontext` + `LTX 2.5` + Auto-QC) |
| `server/src/vertexBrain.js` | Vertex AI `Gemini 4 Neon` + `Gemini 3.8 Flash` client |
| `docs/AUTO_STAGE_DIRECTOR_BRAIN.md` | 17 Universal Cinema & Typography Director Rules |

---

## 3. Database Tables Used (Zero Hardcoded Prices or Settings)
When mounted in DomTak (or any host app with billing), CINA Director reads dynamically from:
- **`admin_service_pricing`** → `action_type = 'auto_director_batch'` (editable in `/admin`, default `150` credits).
- **`admin_settings`** → `auto_director_require_pro` (`1` = Creator Pro / Studio Label packs only, `0` = open to all).
- **`credit_wallets` & `credit_ledger`** → optional injected hooks (`chargeCredits` / `refundCredits`). Omit them in another project to run standalone with zero billing dependencies!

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
import { createCinaDirectorRouter } from './modules/cina-director/server/router.js';

app.use('/api/cina-director', createCinaDirectorRouter({
  uploadsDir: UPLOADS_DIR,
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
