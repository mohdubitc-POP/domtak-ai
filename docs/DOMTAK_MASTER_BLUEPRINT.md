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
4. **Credits & Monetization Layer (TBD Pricing):**
   - Creator Credits Wallet integrated with Stripe — transparent credit cost per Song (`Lyria`), per Scene (`LTX 2.5 HD`), per Single-Scene Regenerate, and per Master Export.

