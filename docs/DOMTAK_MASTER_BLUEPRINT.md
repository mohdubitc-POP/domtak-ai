# DomTak.ai (`دُم تَك.ai`) — Master Project Blueprint, Architecture & Workflow

> **Single Source of Truth:** This document preserves the complete vision, live infrastructure, codebase structure, AI Director Brain & Modal GPU workflow, completed milestones, and next steps for **DomTak.ai** so zero context is ever lost across sessions or team handoffs.

---

## 1. Project Vision & Product Ecosystem
**DomTak.ai (`دُم تَك.ai`)** is a global, bilingual (**Arabic 100% `Tajawal`** + **English 100% `Plus Jakarta Sans`**) AI Entertainment, Streaming & Autonomous Creation Platform:
- **Consumer Platform (`/`):**
  - **Default Light Mode** (high-contrast WCAG AA/AAA badges/buttons) + **Dark Mode** toggle.
  - **Music & Car Mode:** Persistent audio player (`HybridPlayer.tsx`) that automatically pauses and dismisses whenever the user enters video-first tabs (`Taks`, `Series`, `Videos`, `AI Originals`).
  - **Full HD Video:** 16:9 hover-preview cards (`VideoCard.tsx`) + dedicated YouTube-style Watch Page + Smart Up Next.
  - **`تَكّات (Taks)` (`TaksFeed.tsx`):** TikTok/Shorts-standard 9:16 vertical feed with mouse-wheel scroll, touch swipe up/down, keyboard `↑/↓`, default `muted` + first-tap unmute, and an invisible **70/20/10 Smart Spacing Behavior Engine**.
  - **AI Series (`SeriesHub.tsx`):** Seasons/Episodes switcher, Continue Watching (`watch_progress`), 2:3 posters.
  - **AI Originals:** Non-music entertainment (`Comedy Sketches`, `AI Documentary`, `AI Short Films`, `Podcast & Talk`, `AI Kids`).
- **Pro Artists & Labels Portal (`/pro` — `CreatorStudio.tsx`):**
  - Analytics, Wallet/Royalties, US ISRC Auto-Generator, Upload & Splits, Series & Taks Publisher (`StudioSeriesTaksManager.tsx`), Roster & Identifai compliance, and the **Universal AI Director Brain (`StudioDirectorBrain.tsx`)**.
- **Advertisers Portal (`/ads` — `AdvertisersPortal.tsx`):**
  - Powered by `adEngine.js` (0 ads for paid users, 60s grace window, 3-track / 6-Tak cap, audio-only ads in Car Mode, FFmpeg `silencedetect` natural cue points).

---

## 2. Live Infrastructure & Accounts (Strict Isolation + Scale-to-Zero)

| Layer | Resource | Configuration / Notes |
|---|---|---|
| **Domain & SSL** | `https://domtak.ai` & `https://www.domtak.ai` | Verified on Google Search Console; Cloud Run mapped; Google-managed SSL active (`HTTP 200`, `SSL=0`). |
| **GitHub Repo** | `https://github.com/mohdubitc-POP/domtak-ai` | Branch `main`. Never push/deploy without explicit user approval. |
| **GCP Project** | `ubitcbro-domtak` (`708797359588`, `us-central1`) | Always pass `--account=ubitcbro@gmail.com` in `gcloud` CLI. |
| **Cloud Run** | Service `domtak` (`us-central1`) | Strictly Scale-to-Zero (`--min-instances=0 --max-instances=3 --cpu=1 --memory=512Mi --cpu-boost`). |
| **Vertex AI (GCP)** | `aiplatform.googleapis.com` enabled on `ubitcbro-domtak` | **Gemini 3 Flash** (`locations/global/publishers/google/models/gemini-3-flash-preview` — `HTTP 200`) + **Lyria-002 Music** (`locations/us-central1/publishers/google/models/lyria-002` — `HTTP 200`). |
| **Cloud Storage** | `gs://ubitcbro-domtak-media` (`us-central1`) | V4 Signed Upload URLs (`server/src/storage.js`). |
| **PostgreSQL** | Isolated DB `domtak` + `domtak_user` | 23 tables (`server/src/schema.postgres.sql`), shared-safe pool (`max: 5`). |
| **Modal GPU Engine** | `domtak-media-engine` (`https://mohdubitc-pop--domtak-media-engine-fastapi-app.us-east.modal.run`) | 100% isolated app (`scaledown_window=60` = `$0` idle). Dedicated output volume `domtak-engine-out`. Strictly `read_only=True` weight mounts (`doemi-models-cache`, `blinkband-images-cache`, `evinti-hf-cache`, `postati-demucs-cache`) — ZERO model re-downloads, ZERO coupling with other apps. |

---

## 3. Repository & Codebase Structure
```text
ai-music-platform/
├── client/src/
│   ├── App.tsx                         # Main app, default Light Mode, auto-dismiss player on video tabs
│   ├── index.css                       # Tajawal / Plus Jakarta Sans + high-contrast Light Mode rules
│   ├── components/
│   │   ├── StudioDirectorBrain.tsx     # Universal 6-format AI Director Brain + Voice-to-Text + Lyria UI
│   │   ├── CreatorStudio.tsx           # /pro portal (Analytics, Wallet, Upload, Series/Taks, AI Director, Roster)
│   │   ├── StudioSeriesTaksManager.tsx # Series/Episodes + Taks publisher
│   │   ├── TaksFeed.tsx                # 9:16 vertical TikTok/Shorts scroll & swipe feed + 70/20/10 engine
│   │   ├── SeriesHub.tsx               # Seasons/Episodes hub + Continue Watching
│   │   ├── HybridPlayer.tsx            # Persistent audio bar + Car Mode + YouTube Watch Page
│   │   ├── VideoCard.tsx               # 16:9 hover-preview video card
│   │   └── AdvertisersPortal.tsx       # /ads portal
├── server/src/
│   ├── index.js                        # Express API + /api/brain/* + /api/engine/* + /api/ads/*
│   ├── vertexBrain.js                  # Vertex AI Gemini 3 Flash (multimodal + Audio-to-Text + chat) + Lyria-002
│   ├── mediaEngine.js                  # Prompt compiler & Modal dispatcher
│   ├── adEngine.js                     # Scene-aware ad policy engine
│   ├── postgres.js / schema.postgres.sql
│   └── storage.js                      # GCS V4 signed URLs
├── modal/
│   └── domtak_media_engine.py          # Isolated Modal GPU workers:
│                                       #   run_demucs_stems (T4: htdemucs + Mel-Band RoFormer Karaoke)
│                                       #   run_flux_image (A100: FLUX.1-dev / FLUX.1-schnell)
│                                       #   run_flux_kontext (A100: FLUX.1-Kontext-dev identity-locked angles)
│                                       #   run_voice_clone_tts (T4: Chatterbox Multilingual Arabic/EN clone)
│                                       #   run_ltx25_video (H100: LTX 2.5 A2VidTwoStage & TI2VidTwoStages)
└── docs/
    ├── DOMTAK_MASTER_BLUEPRINT.md      # THIS FILE (Complete Project & Workflow Reference)
    ├── AUTO_STAGE_DIRECTOR_BRAIN.md    # 10 Production Rules + 6-Format Matrix + Vertex JSON Contract
    ├── FLUX_LTX_PROMPT_BIBLE.md        # Positive-only Flux/Kontext & LTX 2.5 Prompt Engineering Rules
    ├── LIVE_STAGE.md                   # Auto-Stage AI concert architecture
    ├── CONTENT_ECOSYSTEM.md            # Taks, Series, AI Originals architecture
    └── AI_BRAIN_AND_ADS_ENGINE.md      # 70/20/10 Feed + Ad Engine design
```

---

## 4. Complete End-to-End Production Workflow (All 6 Formats)
Works identically for **AI Series**, **Music Videos**, **Taks/Reels 9:16**, **Live Stage Concerts**, **Comedy Sketches**, and **Documentaries**:

```text
[1] Creator picks Format (Series / Music Video / Taks 9:16 / Live Stage / Comedy Sketch / Documentary)
        │
        ▼
[2] Optional Music Generation (Vertex AI Lyria-002) OR Upload Existing Song / Audio
        │
        ▼
[3] Multimodal Input to Gemini 3 Flash Director Brain (/api/brain/direct & /api/brain/transcribe):
    • Listens to song audio directly (extracts lyrics, dialect, mood, instruments, BPM)
    • Transcribes Creator's Voice Note via browser mic (Audio-to-Text in Arabic/English)
    • Reads optional Reference Image & Project Metadata (Series Title, Season, Episode, Characters)
    • If no custom brief given -> automatically proposes 3 tailored creative concepts
    • Walks step-by-step with the creator in interactive chat, updating characters, dialogue & scenes live
        │
        ▼
[4] Approved Director Plan JSON (enforces all 10 rules from AUTO_STAGE_DIRECTOR_BRAIN.md):
    • Positive-only FLUX/Kontext prompts (NO negative words!)
    • Calm relaxed first frames (no hands in pockets, no floating cut-off hands)
    • Minimum 1024x576 (16:9) or 576x1024 (9:16) HD for sharp eyes
    • Zero crowd behind front-facing performers; crowd only in Flying Drone & OTS Reverse shots
    • Long unbroken 8-10s takes (193-241 frames)
    • Audio-synced instruments (guitar.wav -> guitarist A2Vid; drums.wav -> drummer A2Vid; never show silent instrument)
    • Lowered mic on non-vocal OTS shots
    • Authorized dialect-matched Voice Clone (Chatterbox -> 44.1kHz stereo WAV -> LTX 2.5 A2Vid)
        │
        ▼
[5] Parallel GPU Execution on Modal (`domtak-media-engine`, up to 8 H100s in parallel)
    • Demucs + Mel-Band RoFormer Karaoke -> lead_vocal, backing_choir, guitar, drums
    • FLUX.1-dev + FLUX.1-Kontext-dev -> locked character portraits & multi-angle camera pack
    • Chatterbox Multilingual TTS -> authorized artist voice dialogue / crowd intro
    • LTX 2.5 A2VidTwoStage (H100) -> lip-synced vocals, dialogue, synced guitar & drums
    • FFmpeg Auto-Director -> frame-accurate assembly onto master audio + Grand Finale
```

---

## 5. What We Completed & Verified Live
1. **Live Production Site (`https://domtak.ai`):** Default Light Mode, high-contrast badges/buttons, `Tajawal` / `Plus Jakarta Sans`, auto-dismiss player bar on video tabs, TikTok-standard vertical scroll/swipe `Taks`, AI Series Seasons/Episodes, AI Originals, `/pro`, `/ads`.
2. **Independent Modal Media Engine (`domtak-media-engine`):** All 5 GPU workers deployed & live-tested (`FLUX.1-dev`, `FLUX.1-Kontext-dev`, `Demucs + Mel-Band RoFormer Karaoke`, `Chatterbox Multilingual Arabic Voice Clone`, `LTX 2.5 A2VidTwoStage` on H100).
3. **Full End-to-End Video Proofs Produced & Verified:**
   - 47s Live Concert Director's Cut (`1024×576` HD) with live `"يا جمهور دومتك"` intro & unbroken 10s takes.
   - **Full 5:22 Live Concert Film for "The Shadow"** (`36` unique `1024×576` HD shots on 8 parallel H100s): exact character identity via `Kontext`, cloned Classical Arabic (Fusha) voice intro, real `guitar.wav`-synced electric guitarist, real `drums.wav`-synced rock drummer, zero silent-instrument shots, and Grand Finale stadium bow.
4. **Vertex AI Director Brain (`ubitcbro-domtak`):** Enabled `aiplatform.googleapis.com`, verified `gemini-3-flash-preview` (`HTTP 200`) and `lyria-002` (`HTTP 200`), built `vertexBrain.js` + universal 6-format step-by-step `StudioDirectorBrain.tsx` UI, and live-tested on both **The Shadow's song** (auto-heard lyrics, Fusha dialect, instruments, 3 concepts) and **AI Series "ظلال عمّان"** (interactive step-by-step dialogue & scenes).

---

## 6. Pending Next Steps (Execute Only on User Approval)
1. Grant `roles/aiplatform.user` to `ubitcbro-domtak` Cloud Run default service account & deploy latest Universal AI Director Brain (`StudioDirectorBrain.tsx` + `vertexBrain.js` + `DOMTAK_MASTER_BLUEPRINT.md`) to GitHub + Cloud Run (`https://domtak.ai`).
2. Wire full async job orchestration between `/api/engine/jobs` (`POST /api/brain/execute`) and `domtak-media-engine` + GCS output streaming so creators watch rendered videos directly inside `/pro`.
3. Move `ubitcbro-domtak` into GCP Org `926560621932` & connect `DATABASE_URL` to isolated `domtak` PostgreSQL DB.
4. US ISRC Manager registration (`isrc@riaa.com`), Stripe billing (Phase 3), Identifai deepfake/voice-consent verification (Phase 4), Mobile/CarPlay apps (Phase 5).

---

## 7. Next Evolution — Full DomTak Creator Studio (`v3.0` Persistent Workspace & Montage Architecture)
Designed so creators can leave and return anytime (`يروح ويرجع`) with dedicated workspaces per format, montage editing, per-scene regeneration, effects, and a transparent Credits economy:
1. **Persistent "My Projects" Vault (`creator_projects` DB):**
   - Every project is saved with its full state (characters, voice clones, audio stems, generated scene clips, montage timeline, and Gemini Director chat history) so creators resume anytime.
2. **Dedicated Studio Mode per Format:**
   - **AI Series Studio:** Series Bible (locked Characters + Voices + Locations) → **Season 1 → Episode 1, Episode 2, Episode 3...** (all episodes automatically inherit locked characters & voices).
   - **Music & Video Clip / Live Studio:** Song Library (Lyria / Upload + Stems) → Beat/Vocal-synced scene timeline.
   - **Short Film & Documentary Studio:** Chapters / Acts → Narration + Cinematic B-Roll.
   - **Taks / Reels 9:16 Quick Studio:** Fast vertical 15–30s hook generator.
3. **Scene-by-Scene Mini-Montage & Per-Scene Regenerate:**
   - Visual timeline strip (`Scene #1 | Scene #2 | Scene #3...`) where the creator can click **any single scene** to:
     - **Regenerate ONLY that scene** (change prompt/angle/seed without re-rendering the whole project!).
     - **Reorder, Trim, Add Transitions & Effects** (Cinematic Color LUTs, Crossfade / Beat-Cut / Flash, Slow-Mo, Auto-Subtitles / Lyrics overlay).
4. **Credits & Monetization Layer (Implemented in Section 9 below):**
   - Creator Credits Wallet (`100 Credits = $1.00 USD`) with live per-action deduction, automatic refunds on failure, and live P&L margin tracking.

---

## 8. Completed Architecture — Smart 2-Model Vertex Brain + Live Modal GPU Bridge + Auto-QC

### 8.1 Smart 2-Model Vertex AI Router (`server/src/vertexBrain.js`)
- **Deep Creative Directing (`ai_series`, `feature_film`, `short_film`, `music_video`, `live_concert`, `documentary`):**
  - Primary: **`global/gemini-4-neon`** (`$3.00/1M` input, `$15.00/1M` output)
  - Automatic `429` / `5xx` Fallback: **`global/gemini-4-argon`** (`HTTP 200` verified)
- **Fast / Low-Cost / Vision / Voice Tasks (`taks_9_16`, `comedy_sketch`, Audio-to-Text, Lyria Enrichment, AI Cover, Single-Scene Regen, Visual Auto-QC):**
  - **`global/gemini-3.8-flash`** (`$0.75/1M` input, `$3.75/1M` output introductory; `HTTP 200` verified)
- **Music Generation:** `us-central1/lyria-002` (`HTTP 200` verified; `lyria-3-pro-preview` also catalog-verified)
- **Director Rules Loaded Live (`rulesLoaded: true`):** `Dockerfile` copies `docs/AUTO_STAGE_DIRECTOR_BRAIN.md` (17 battle-tested universal rules, including FLUX soundstage framing, zero-occlusion typography, lit aluminum box-truss + sweeping beams, single close-up reference crop for crisp eyes, and `44.1kHz stereo WAV` LTX 2.5 audio contract).

### 8.2 Live Modal GPU Bridge & Auto-QC (`server/src/modalBridge.js` + `modal/domtak_media_engine.py`)
- **Modal GPU Engine Endpoints (`https://mohdubitc-pop--domtak-media-engine-fastapi-app.us-east.modal.run`):**
  - `GET /health` — verifies `ltx25Ready`, `fluxKontextReady`, `fluxDevReady`, `demucsReady`, `domtakOutReady`.
  - `POST /upload` — base64 file upload to `/domtak_out/uploads/` (reference portraits, WAV stems).
  - `GET /files/{rel_path}` — streams rendered PNG/MP4/WAV directly over HTTP.
  - `POST /image/kontext` (`run_flux_kontext` on `A100-40GB`) — caches `_KONTEXT_PIPE_CACHE` + `torch.cuda.empty_cache()` (zero OOM on back-to-back calls, ~12–18s warm!).
  - `POST /video` (`run_ltx25_video` on `H100`) — accepts `firstFramePath || imagePath`, `vocalStemPath || audioPath`, `mixAudioPath || fullMusicPath`.
- **Server Bridge & Proxy Routes (`server/src/index.js`):**
  - `GET /api/modal/health` — live Modal engine check.
  - `GET /^\/api\/modal\/files\/(.+)$/` — Express 5 safe regex proxy streaming Modal outputs directly into Studio UI & live platform.
  - `POST /api/studio/projects/:id/scenes/:sceneNum/render` (`mode: 'keyframe' | 'video'`) — starts async Modal job (`startSceneRenderJob()`), runs **`verifyImageWithGeminiQC()`** (`Gemini 3.8 Flash Vision`, `~$0.001`) on FLUX keyframes (auto-retrying once with a new seed if text/logo misspells!), then renders `LTX 2.5` HD video and persists `renderedImageUrl` & `renderedVideoUrl` to `creator_projects.plan_json`.
  - `GET /api/studio/render-jobs/:jobId` & `GET /api/studio/projects/:id/render-jobs` — live progress polling.
- **Proven Cost Benchmark (8-second 16:9 HD Concert Shot — The Shadow):**
  - **DomTak Modal Engine (`FLUX.1-Kontext` + `LTX 2.5 H100` `1280×704` + Real Lip-Sync):** `~$0.11–$0.17` (`~$3.10–$4.10` for full 5:22 concert).
  - **Google Vertex (`Nano Banana 2` 2K + `Veo 3.1 Standard` 1080p Video-Only, no WAV lip-sync):** `$1.7017` (`~$68.06` for full 5:22).

---

## 9. Credits Wallet, Auth Welcome Credits & Creator KYC Verification

### 9.1 Database Tables (`server/src/schema.sql` & `server/src/schema.postgres.sql` — 27 Tables Total)
- **Table 25 (`credit_wallets`):** `user_id`, `balance_credits`, `lifetime_purchased_credits`, `lifetime_spent_credits`, `tier`, `updated_at`.
- **Table 26 (`credit_ledger`):** `id`, `user_id`, `project_id`, `action_type`, `credits_delta`, `balance_after`, `estimated_api_cost_usd`, `provider`, `note`, `created_at` (tracks real API/GPU cost per call for live P&L margin!).
- **Table 27 (`kyc_verifications`):** `id`, `user_id`, `full_legal_name`, `country`, `id_document_type`, `id_document_last4`, `id_front_url`, `selfie_url`, `voice_consent_signed`, `voice_consent_phrase`, `status` (`pending_review | approved | rejected`), `reviewer_note`, `submitted_at`, `reviewed_at`.

### 9.2 Official Credit Pricing (`100 Credits = $1.00 USD`, `server/src/creditsKyc.js`)
- **New Account Welcome Bonus (`/api/auth/register`):** `200 Credits` (`$2.00` value) via `ensureWallet(userId, 200)`.
- **Top-Up Packs:** `pack_starter` (`1,000 cr = $9.99`), `pack_creator` (`3,500 cr = $29.99`), `pack_studio` (`10,000 cr = $79.99`).
- **Per-Action Credit Deduction (with automatic `refundCredits()` on failure):**
  - `director_plan` (`Gemini 4 Neon`): **10 credits** (`est. cost $0.10`)
  - `ai_cover` (`Gemini 3.8 Flash`): **15 credits** (`est. cost $0.015`)
  - `scene_regen`: **5 credits** (`est. cost $0.005`)
  - `flux_keyframe` (`Modal A100` + `Auto-QC`): **10 credits** (`est. cost $0.015`)
  - `ltx25_video` (`Modal H100` 8–10s HD + Lip-Sync): **30 credits** (`est. cost $0.095`)
  - `lyria_song` (`Vertex Lyria`): **50 credits** (`est. cost $0.08`)

### 9.3 Backend Functions & API Endpoints (`server/src/creditsKyc.js` + `server/src/index.js`)
- **Functions:** `ensureWallet()`, `chargeCredits()`, `refundCredits()`, `topupCredits()`, `getWalletSummary()`, `getAdminMarginReport()`.
- **Routes:**
  - `GET /api/credits/wallet` — live balance, packs, pricing, recent ledger, KYC status.
  - `POST /api/credits/topup` — top-up credits pack (ready for Stripe Checkout hook).
  - `GET /api/credits/admin-margin` — live gross revenue vs real GPU/API cost vs net profit & margin %.
  - `GET /api/kyc/status` — user's KYC status & submissions.
  - `POST /api/kyc/submit` — multipart ID front + live selfie + legal name + signed voice/likeness consent.
  - `POST /api/kyc/:id/review` — admin approve/reject KYC & update `users.verification_status`.

### 9.4 Frontend Studio UI (`client/src/components/`)
- **`CreatorStudio.tsx`:** Defaults directly to the **`ai_director` (`استوديو الإنتاج AI`)** tab as Tab #1 when opening Creator Studio.
- **`StudioDirectorBrain.tsx`:** Persistent Draft/Published projects library, 8 formats, Series Episodes manager, Gemini 4 Neon Director chat + voice mic, per-scene **`صورة FLUX`** & **`ريندر H100`** buttons with live progress bar, `✓ Auto-QC` badge, inline image & HD video previews, one-click Publish, and live **Credits Wallet & KYC** pills in the header.
- **`CreditsKycPanel.tsx`:** Bilingual modal with Credits Wallet (balance, dynamic packs, promo code input, pricing table, transaction ledger) & Creator KYC tab (ID + selfie upload, voice consent, custom `DomTakSelect`, live status, admin quick-approve).

---

## 10. Zero-Hardcoding Policy, Dynamic Admin Tables (`/admin`), Custom Menus & Email OTP Auto-Login
- **Strict Zero-Hardcoding Rule:** Zero hardcoded secrets, passwords, credit prices, pack prices, or discount codes in runtime code — everything is stored in database tables (`31` tables total) or environment variables.
- **Dynamic Admin Tables (`server/src/schema.sql` & `schema.postgres.sql`):**
  - **Table 28 (`admin_credit_packs`):** Dynamic credit packs (`name_ar`, `name_en`, `credits`, `price_usd`, `badge_ar/en`, `is_popular`, `is_active`, `sort_order`).
  - **Table 29 (`admin_service_pricing`):** Dynamic per-service credit price + real API/GPU cost USD + provider + active toggle.
  - **Table 30 (`admin_discounts`):** Dynamic promo/discount codes (`code`, `discount_percent`, `bonus_credits`, `max_uses`, `used_count`, `is_active`, `expires_at`).
  - **Table 31 (`email_verifications`):** Random 6-digit email OTP verification codes (`crypto.randomInt(100000, 999999)`, 15-min expiry).
- **Dynamic Admin CRUD APIs (`server/src/index.js`):**
  - `GET /api/admin/config`, `POST/DELETE /api/admin/packs`, `POST/DELETE /api/admin/services`, `POST/DELETE /api/admin/discounts`, `GET /api/credits/promo/:code`.
- **Admin Dashboard UI (`client/src/components/AdminDashboard.tsx` at `/admin`):**
  - 5 table-driven tabs: **Credit Packs**, **Service Pricing (with live Margin %)**, **Discounts & Promo Codes**, **KYC Review Queue**, and **Live P&L Margin & Ledger**.
- **Custom Styled Menus (`client/src/components/DomTakSelect.tsx`):**
  - Custom glassmorphic DomTak dropdown component replacing native browser `<select>` elements across Auth, Credits/KYC, and Admin panels.
- **Consumer Signup with Confirm Password + 6-Digit Email OTP Auto-Login (`ConsumerAuthModal.tsx` + `/api/auth/verify-email` + `/api/auth/resend-code`):**
  - Users enter Password + Confirm Password → receive 6-digit OTP code → enter code once → **auto-logged-in immediately** with JWT token & 200 starter credits (no re-entering email/password!).
- **Universal Platform Positioning (`App.tsx`):** Updated hero copy across Arabic & English to reflect **ALL virtual creators** (AI Series, Films, Music, Videos, Taks & Live Shows — not singing-only!).

---

## 11. Next Security & US-Company Financial Architecture (Planned & Approved Direction)

### 11.1 Account Settings & Mandatory 2FA (Creators, Studios & Payouts)
- **Self-Service Password Management:** Every user can change their password anytime from Account Settings (requires Current Password + New Password + Confirm New Password; invalidates old sessions if desired).
- **Mandatory Two-Step Verification (2FA) for Creators, Labels & Studios** (required before wallet withdrawals, bank changes, or publishing monetized releases):
  1. **Google Authenticator / TOTP (RFC 6238):** Zero-cost, works worldwide, QR code setup + 8 one-time recovery codes.
  2. **Mobile Phone Verification (WhatsApp OTP / SMS):** Verified phone number via **Meta WhatsApp Business Cloud API** (ultra-low cost in MENA) or **Twilio Verify** fallback.

### 11.2 Official US Company Payments & Global Payouts Architecture
1. **Incoming Payments (Listeners, Creators Buying Credits, Advertisers):**
   - **Stripe Checkout & Stripe Billing:** Credit/Debit Cards, Apple Pay, Google Pay for instant Credits & Subscriptions.
   - **Advertisers (`/ads`):** Stripe Invoicing + ACH Direct Debit / Wire Transfer for agency & brand ad budgets (pre-funded Ad Wallet before campaigns serve impressions), plus automated **Stripe Tax**.
2. **Outgoing Global Payouts (Paying Creators & Studios Legally from a US LLC / C-Corp):**
   - **Tier 1 Countries (US, EU, UK, UAE, etc.):** **Stripe Connect Express** (instant local bank payouts + automated KYC + automated W-9/1099-NEC).
   - **Global & MENA Creators (Jordan, Egypt, KSA, Morocco, etc.):** **Tipalti** or **Payoneer Enterprise** or **Wise Business API** (supports 190+ countries in local currency via IBAN/SWIFT/local rails with automated **W-8BEN / W-8BEN-E** collection & OFAC sanctions screening).
3. **Compliance & Payout Safety Gates:**
   - Payouts unlock ONLY after: **Email Verified + KYC Approved + 2FA Enabled (TOTP or WhatsApp) + Tax Form Signed (W-9 for US / W-8BEN for non-US)** + **14-day anti-fraud clearing hold** on ad/tip revenue.
4. **Bank Account / IBAN Ownership Verification (Already Have Stripe + Wise Business!):**
   - **Rule:** Zero third-party bank accounts — `account_holder_name` MUST strictly match the verified KYC Legal Name (or verified Studio/Label entity name).
   - **Local Rails (US ACH / EU SEPA / UK Faster Payments / Stripe Connect / Wise local):** **Micro-Deposit Verification** (send 2 random cent amounts like `$0.17` & `$0.43` or a `DOMTAK-XXXXXX` memo code; creator confirms exact amounts inside DomTak before bank is marked `verified`).
   - **SWIFT / MENA IBANs (Jordan, Egypt, KSA, etc. where wire fees make micro-deposits expensive):** Creator uploads official **Bank IBAN Certificate / Statement PDF** from their banking app → **`Gemini 3.8 Flash Vision`** auto-verifies that the Legal Name + IBAN match their approved KYC ID → Admin 1-click approves!
5. **Deployment Discipline:** Always batch changes locally and deploy ONLY once an entire milestone batch is finished and explicitly approved by the user.

---

## 12. Enterprise Secrets Vault & Dynamic Integrations Architecture (Batch 2 Spec)
- **Zero Plaintext Secrets in Code, GitHub, or Frontend:**
  - All third-party API keys are entered via **Admin Dashboard → Integrations & Secrets** and stored **AES-256-GCM encrypted** in `admin_secrets` (using `DOMTAK_MASTER_KEY` mounted from **Google Cloud Secret Manager**) with optional direct sync to **GCP Secret Manager** (`secretmanager.googleapis.com` on `ubitcbro-domtak`).
  - Once saved, the API **never** returns raw secret values to the browser — only masked status (`sk_live_••••9x2A`, `Configured ✅`) + live "Test Connection" button.
- **Dynamic Integrations Managed in Admin:**
  1. **Stripe:** `STRIPE_PUBLISHABLE_KEY`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_MODE` (`sandbox`/`live`).
  2. **Company WhatsApp OTP Utility:** `WHATSAPP_OTP_API_URL`, `WHATSAPP_OTP_API_KEY`, `WHATSAPP_OTP_SENDER` (connects directly to owner's existing company WhatsApp OTP utility).
  3. **Wise Business Payouts:** `WISE_API_TOKEN`, `WISE_PROFILE_ID`.
  4. **Email SMTP (Email OTP):** `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`.
  5. **Dynamic Platform Settings (`admin_settings` table):** `welcome_credits`, `kyc_trigger_usd`, `min_payout_usd`, `payout_hold_days`, `require_2fa_for_payouts`.
- **Batch 2 Completed & Deployed (`36` DB Tables Total):**
  1. **Tables 32–36:** `admin_secrets` (AES-256-GCM encrypted vault), `admin_settings` (dynamic taxes/fees/thresholds), `user_security_2fa` (WhatsApp/Email OTP 2FA), `creator_payout_profiles` (W-8BEN/W-9 + IBAN/SWIFT + Gemini Vision certificate match), `admin_team_roles` (RBAC team permissions).
  2. **Backend (`server/src/secretsSettings.js` + `server/src/index.js`):** `encryptSecret()`, `decryptSecret()`, `saveAdminSecret()`, `listMaskedSecrets()`, `listAdminSettings()`, `updateAdminSetting()`, `sendCompanyWhatsAppOtp()`, `computeCreatorMonthlyStatement()`; routes `/api/admin/secrets`, `/api/admin/settings`, `/api/admin/bank-profiles/:userId/review`, `/api/admin/team`, `/api/admin/users/:userId/credits`, `/api/auth/change-password`, `/api/auth/2fa/*`, `/api/creator/payout-summary`, `/api/creator/tax-form`, `/api/creator/bank-account`.
  3. **Frontend (`AdminDashboard.tsx` + `CreatorFinanceSecurityHub.tsx`):** Encrypted Secrets Vault tab, Dynamic Tax/Fee/Threshold Settings tab, Bank IBAN review table, Team RBAC & Users Credit Control tab, Creator Monthly Earnings Statement (with Top Countries, US Tax 0% vs 30%, Transfer Fees, Net Payout), Electronic W-8BEN/W-9 signing, IBAN Certificate upload, Change Password, and Company WhatsApp/Email 2FA!
- **Batch 3 Completed & Deployed (`domtak-00012-hqt`, `39` DB Tables Total — Self-Evolving Behavior & Targeted Ad Brain):**
  1. **Tables 37–39:** `user_audience_profiles` (implicit & optional explicit age band, gender, country, top 6 weighted interests, watch seconds, fast skips), `ad_campaign_targeting` (interest chips, age bands, gender, placement, CTA labels, daily per-user cap), `ad_impression_log` (impression/click/skip/hide anti-fatigue log).
  2. **Dynamic Anti-Annoyance Ad Policy (`admin_settings`):** `ad_grace_window_sec` (60s), `ad_gap_taks` (6), `ad_gap_tracks` (4), `ad_max_same_per_day` (2), `ad_min_cooldown_min` (45m), `ad_min_relevance_score` (20/100) — all editable live in `/admin`!
  3. **Self-Evolving Behavior & Targeted Ad Brain (`server/src/behaviorAdBrain.js` + `vertexBrain.js`):** 12-interest bilingual taxonomy (`Cooking`, `Music`, `Drama`, `Comedy`, `Tech`, `Sports`, `Fashion`, `Travel`, `Gaming`, `Business`, `Documentary`, `Family`), real-time signal weighting (`watch_complete +5`, `rewatch +8`, `like +4`, `follow +6`, `open_full +10`, `fast_skip -4`, `not_interested -12`), **14-day exponential Time-Decay**, **Collaborative Filtering ("Users Like You")**, 80/20 discovery ranking (`rankItemsForUser`), **Gemini 3.8 Flash AI Audience Persona Brain** (`evolveUserPersonaWithAI` → infers age band, lifestyle segments, high-intent ad categories & fatigue risk), and Relevance-Scored Anti-Fatigue Ad Auction (`selectTargetedAd`).
  4. **APIs (`server/src/index.js`):** `GET /api/behavior/taxonomy`, `GET/POST /api/behavior/profile`, `POST /api/behavior/signal`, `POST /api/behavior/ai-persona`, `GET /api/behavior/insights`, `POST /api/ads/targeted-decision`, `POST /api/ads/interaction`.
  5. **Frontend (`AdvertisersPortal.tsx` + `TaksFeed.tsx`):** Full Interest/Age/Gender/Country/Placement/Cap campaign builder on `/ads` using `DomTakSelect` + live behavioral signal emission & non-intrusive skippable/hideable targeted ad card inside `TaksFeed.tsx`.
- **Batch 4 Built Locally (Portable Standalone Module + Light Mode UI Fixes — Ready for Deploy Approval):**
  1. **Portable Standalone Module: `CINA Director` (`سينا دايركتور` — `المخرج سينا`):**
     - Self-contained directory `modules/cina-director/` (`CINA_DIRECTOR.md`, `server/router.js`, `client/CinaDirector.tsx`) + core engine `server/src/autoDirectorBatch.js` — drop-in portable to ANY other Express + React project in 3 lines!
     - Mounted at `/api/cina-director` and its own Studio tab **`سينا دايركتور — المخرج سينا`**.
     - Supports `.zip` pack upload OR multi-file drag-and-drop → Reference Asset Dock (`@ref_1..N`) → `Gemini 4 Neon` Vision Shot Blueprint → 1-Click Parallel Modal GPU Batch Render (`FLUX.1-Kontext` + `Gemini 3.8 Flash Vision` Auto-QC + `LTX 2.5 H100`) → automatic **FFmpeg Master HD MP4** export!
     - Dynamic pricing (`admin_service_pricing.auto_director_batch` = `150` credits) + dynamic tier gate (`admin_settings.auto_director_require_pro` for Creator Pro & Studio Label packs).
  2. **Light Mode UI Fixes:** High-contrast `DomTakSelect` dropdown in Light Mode (`client/src/index.css` & `DomTakSelect.tsx`) + visible `Sign In` toggle link in `ConsumerAuthModal.tsx`.
- **Batch 5 Completed & Deployed (`domtak-00018-wnm`, `41` DB Tables Total — Production PostgreSQL + Global Cloudflare Edge + Apache 2.0 FLUX.2-klein-4B + Embedded Stripe Elements):**
  1. **Permanent PostgreSQL 18 Database (`41` Tables Live):**
     - Isolated database `domtak` + isolated user `domtak_user` on shared org server `ubitcbro-web:us-central1:ubitcbro-db` (ZERO changes to server specs, ZERO Load Balancer, ZERO extra DB server cost).
     - `ubitcbro-domtak` moved into Organization `926560621932`; `domtak-api@ubitcbro-domtak.iam.gserviceaccount.com` granted `roles/cloudsql.client` on `ubitcbro-web`.
     - Transparent write-through persistence & startup hydration in `server/src/postgres.js` + `server/src/db.js` + `server/src/schema.postgres.sql` (`41` tables including `cina_packs` and `cina_batches`).
     - Permanent `DOMTAK_MASTER_KEY` configured on Cloud Run so AES-256-GCM encrypted secrets in `admin_secrets` persist across all restarts/redeploys.
  2. **Global Edge CDN & Zero-Egress Media Storage (Cloudflare + R2):**
     - **Cloudflare Account Login / Email:** `ubitcbro@gmail.com` (Google SSO)
     - **Cloudflare Account ID:** `d2a40444433d2c5095a81be0e6af008e`
     - **Cloudflare Zone (`domtak.ai`):** Active • Zone ID `660809bb254663ca56beb8428e14be79` • SSL/TLS: `Full` • Proxied (330+ Global Edges)
     - **Cloudflare Nameservers (configured at GoDaddy):** `sureena.ns.cloudflare.com`, `vick.ns.cloudflare.com`
     - **Cloudflare R2 Bucket:** `domtak-media` (Standard, Automatic / WEUR) • Custom Domain: `https://media.domtak.ai` (`Active`, Proxied)
     - **R2 API Token Name:** `domtak-media-edge` (Object Read & Write scoped to `domtak-media`, encrypted in `/admin` `admin_secrets` vault — never stored in Git)
     - **Edge Cache Headers (`server/src/index.js` + `server/src/storage.js`):** `/assets/*` & R2 media (`max-age=31536000, immutable`), public catalog APIs (`CDN-Cache-Control: public, max-age=60, stale-while-revalidate=300`), private/admin routes (`private, no-store`).
  3. **100% Commercially Licensed GPU Pipeline (`modal/domtak_media_engine.py` + `CINA Director v2.0`):**
     - Replaced non-commercial `FLUX.1-dev` / `FLUX.1-Kontext-dev` with **100% Apache 2.0 `black-forest-labs/FLUX.2-klein-4B`** (cached in `boostati-hf-cache`, running on **Modal L4 GPU** at ~\$0.01/image cold / ~\$0.001 warm, supporting 1–4 reference images).
     - Upgraded `run_ltx25_video` (H100) to support optional **`lastFramePath`** (First + Last Frame conditioning) alongside `firstFramePath` + `vocalStemPath` (per-shot FFmpeg `48kHz PCM WAV` audio slicer in `server/src/autoDirectorBatch.js`).
     - Optimized CINA Director storyboard planner (`server/src/vertexBrain.js`) from `gemini-4-neon` (~4 min) to **`gemini-4-hydrogen` (~19.8s)** with automatic fallback to **`gemini-3.8-flash` (~19.2s)**.
  4. **Embedded Stripe Elements + Auto-Renew Webhook (`server/src/stripePayments.js` + `client/src/components/StripePaymentModal.tsx`):**
     - In-app payment modal styled natively in DomTak's Dark/Light theme (3D Secure bank OTP pop-up inside modal, zero card data touches DomTak servers, reads keys dynamically from encrypted `/admin` vault).
     - Works 100% without Webhook for instant purchases (`POST /api/stripe/create-payment-intent` + `POST /api/stripe/confirm-payment`) AND includes `POST /api/stripe/webhook` (HMAC-SHA256 verified) for optional monthly Auto-Renew subscriptions (`invoice.paid`).

---

## Live Production Accounts & Pricing Ledger (Zero-Idle Cost Architecture)

| Service | Account / Resource | Idle Cost (No Traffic) | Pay-As-You-Go Usage Pricing |
|---|---|---|---|
| **Cloudflare DNS & Global Edge (330+ Cities)** | `ubitcbro@gmail.com` • Account `d2a40444433d2c5095a81be0e6af008e` • Zone `domtak.ai` (Free Plan) | **\$0.00 / mo** | **\$0.00** (Global Edge Cache, SSL, DDoS included free) |
| **Cloudflare R2 Media Storage (`media.domtak.ai`)** | Bucket `domtak-media` • Token `domtak-media-edge` (in `/admin` vault) | **\$0.00 / mo** (first 10 GB free) | **\$0.00 Bandwidth / Egress forever** • Storage: **\$0.015 / GB / mo** (after 10 GB) • Class A (writes): 1M free, then **\$4.50 / 1M** • Class B (reads): 10M free, then **\$0.36 / 1M** |
| **Cloudflare Stream Live (Future Live Concerts)** | Same Cloudflare account (`ubitcbro@gmail.com`) | **\$0.00 / mo** | **\$1.00 / 1,000 minutes** delivered live • **\$5.00 / 1,000 minutes** stored recordings |
| **Google Cloud Run (`domtak.ai`)** | `ubitcbro@gmail.com` • Project `ubitcbro-domtak` (`us-central1`, `min=0, max=3, 1 vCPU, 512Mi`) | **\$0.00 / mo** (Scale-to-Zero) | Free tier (~2M req/mo), then per-millisecond CPU/RAM only during active requests |
| **Google Cloud SQL (`domtak` DB)** | Shared org server `ubitcbro-web:us-central1:ubitcbro-db` (`POSTGRES_18`, user `domtak_user`) | **\$0.00 extra** | **\$0.00 extra** (existing org server, untouched) |
| **Google Cloud Storage Backup** | Bucket `gs://ubitcbro-domtak-media` (`ubitcbro-domtak`) | **\$0.00 / mo** (empty/minimal) | **\$0.020 / GB / mo** (used only as fallback if R2 disabled) |
| **Modal GPU Engine (`domtak-media-engine`)** | `mohdubitc-pop` (`scaledown_window=60`) | **\$0.00 / mo** (Scale-to-Zero) | `FLUX.2-klein-4B` (L4, Apache 2.0): **~\$0.001–\$0.01 / image** • `LTX 2.5` (H100, 8s HD Lip-Sync): **~\$0.11–\$0.14 / shot** |
| **Google Vertex AI (`Gemini 4 / 3.8 Flash`)** | `ubitcbro-domtak` (`global`) | **\$0.00 / mo** | **~\$0.001–\$0.01** per storyboard plan or Vision Auto-QC check |
| **GoDaddy Registrar (`domtak.ai`)** | `domtak.ai` → NS: `sureena.ns.cloudflare.com`, `vick.ns.cloudflare.com` | Annual domain renewal only | No DNS fees |

- **Remaining Pre-Launch Step:**
  - Lock `/admin` & `/api/admin/*` with **First Super-Admin Bootstrap + JWT RBAC + WhatsApp/Email 2FA Gate** (currently kept open per owner's instruction while configuring keys & pricing).











---

## 9. DomTak Motion Visualizer & Visual Style Studio (Economy Tier — `~$0.10/song`)
A high-margin, instant creator product alongside the Pro 39-shot CINA Director Music Video tier:
1. **Curated Visual Style Presets (DB-driven via `/admin`):**
   - Arabic Pop-Art Acrylic, Sci-Fi Cyberpunk Neon, 35mm Hollywood Neo-Noir, Oriental Fine Oil Painting, 3D Stylized Animation, Dreamy Anime, Monochrome Luxury Editorial, Golden Desert Surrealism (+ custom Style Transfer via `image 1` / `image 2`).
2. **Creator Custom Add-ons:** User chooses style + custom prompt + optional visual effects (floating musical notes, curling smoke, stardust, rain, artist face lock).
3. **Seamless 8s Motion Loop (`LTX 2.5`, `firstEqualsLast: true`):** Single `$0.08` GPU loop stretched seamlessly across the full 3–5 minute song on CPU (`$0.00` extra GPU), or optional 3-Act 3-loop pack (`$0.24`).
4. **Beat-Synced Audio-Reactive Equalizer Options (Creator-selectable, `$0.00` CPU FFmpeg / FFT):**
   - `None` (Clean Artwork)
   - `Bottom Beat Bars` (Glowing spectrum bars reacting directly to real-time bass/beat frequencies)
   - `Circular Bass Pulse` (Radial ring pulsing on every kick/beat)
   - `Minimal Mirror Wave` (Sleek symmetrical waveform matching track energy)
5. **Smart 3-Step Creator Wizard UX:**
   - **Step 1 (Style & Prompt):** Upload audio / pick duration + select Style Preset + write custom prompt/elements -> Generate instant preview cover (`$0.005`, ~4s).
   - **Step 2 (Approve & Choose Mode):** Creator inspects & approves the cover (or re-rolls), then picks **Static Cover + Beat Equalizer** (`$0.00` GPU, ~5s) OR **Seamless Animated Motion Cover + Beat Equalizer** (`$0.08` GPU, ~45s) + chooses Equalizer style (`None` / `Bottom Beat Bars` / `Circular Bass Pulse` / `Minimal Mirror Wave`).
   - **Step 3 (Instant Publish):** Auto-renders Full HD 1080p + HLS ABR + DomTak Outro directly to Cloudflare Global Edge (`media.domtak.ai`).


---

## 10. Per-Project Full Asset Retention & Storage-Tier Auto-Cleanup (Muse-Style Editing)
Every CINA Director project archives ALL intermediate and final assets on Cloudflare R2 (`media.domtak.ai/cina/<projectId>/`):
- Uploaded references (`refs/`), Director script JSON (`plan.json`), audio stems (`stems/`), individual approved keyframes (`keyframes/shot_XX.png`), individual rendered clips (`shots/shot_XX.mp4`), and Final Master MP4 + HLS ABR (`master.mp4`, `hls/master.m3u8`).
- **Retention & Auto-Expiry Policy (100% DB-driven via `/admin` plan tiers):**
  - While active + during the plan's **Edit Window** (e.g., `7 days` Starter / `30 days` Pro / `90 days` Studio), ALL individual shots & keyframes remain instantly available so the creator can re-roll or edit **any single shot** and re-stitch in `0.2s`.
  - After the Edit Window expires (or when approaching the client's storage quota), raw intermediate clips/keyframes are automatically pruned while the **Final Master MP4 + HLS** remains preserved within the client's permanent storage capacity.

---

## 11. CINA Conversational Voice-First Director (`الباقة المميزة` — Chat + Audio-to-Text Workspace)
An interactive, voice-enabled Director Chat experience inside DomTak.ai (mirroring real director-to-client collaboration):
- **Voice-to-Text (`transcribeVoiceBrief` in `vertexBrain.js`) + Text Chat:** Creators speak naturally in Arabic dialects or English directly to **CINA (`سينا`)** to brainstorm concepts, change scripts, request Act-level wardrobe changes (`wardrobeByAct`), or critique any specific shot (*"أعد لي شوت #05 بزاوية 3/4"*).
- **Live Visual Cards Inside Chat:** CINA outputs storyboard cards, numbered keyframe approval grids, single-shot previews, and final HLS/MP4 players directly inline in the chat thread.
- **Autonomous Visual Critic (`Ref-vs-Frame Identity & Continuity QC`):** CINA proactively inspects EVERY generated frame against the original character reference + previous shot (catching face/eye drift, baldness, wet/dry hair flips, backwards walking, stray microphones, deformed hands, or offensive finger gestures) and auto-fixes or flags issues directly to the creator in chat before spending H100 video credits.
