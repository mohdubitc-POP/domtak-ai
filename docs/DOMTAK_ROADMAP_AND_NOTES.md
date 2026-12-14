# DomTak.ai — Product Roadmap & Architecture Notes

> Living document capturing key product decisions, storage economics, and upcoming workflows requested by the founder.

---

## 1. AI-Generated Songs: Draft Vault, Storage Economics & Multi-Destination Workflow

### Core Reality
Creators rarely settle on the first AI generation — they will iterate 2, 3, 4+ times until they hit the exact song they love. Rejected/experimental takes must **never** clutter the public catalog, consume ISRC codes, or force manual download/re-upload.

### Storage Strategy: Cloudflare R2 vs. GCP Cloud Storage
| Metric | Cloudflare R2 (Recommended) | GCP Cloud Storage |
| :--- | :--- | :--- |
| **Storage Cost** | ~\$0.015 / GB / month | ~\$0.020 / GB / month |
| **Egress / Streaming Bandwidth** | **\$0.00 (Zero Egress Fees)** | ~\$0.12 / GB |
| **Auto-Cleanup for Rejected Takes** | R2 Lifecycle Rule (e.g., auto-expire unapproved drafts after 30 days) | Lifecycle rule available |
| **Verdict** | **Best choice for DomTak** — huge savings when creators preview takes and listeners stream masters | Keep GCP for Vertex AI / Cloud Run compute only |

### Two-Tier Bucket Architecture (Production)
1. **`domtak-drafts` (R2 Bucket — 30-day auto-cleanup on unpinned takes):**
   - Stores every raw generated song take (`lyria_song_generations`, `status = 'draft'`).
   - Creator can **Listen**, **Favorite / Pin** (exempt from 30-day cleanup), or **Delete**.
2. **`domtak-masters` (R2 Bucket — Permanent):**
   - Triggered the moment the creator **Approves** a take and sends it into any production/publishing workflow.

### Full-Freedom Workflow for Approved Library Songs (Zero Re-Upload!)
Once the creator picks the take they love from their Artist's Generated Library, it behaves **100% like an uploaded master** — with direct 1-click routing to EVERY destination:
1. **Publish as Single / Video:**
   - Pre-fills the Release form (no manual file upload needed).
   - Creator can add a **Smart Cover** + optional **Beat-Synced Equalizer Video**, choose whether to assign an **ISRC** (optional), run **IDENTAY** ownership certification, and publish (starts Private until checks pass).
2. **Add to an Album / EP (`MultiTrackAlbumBuilder`):**
   - Each track row in the Album Builder supports **either** uploading a local audio file **or** picking an approved song directly from the artist's Generated Library.
   - Inherits the Album's unified ISRC policy & cover art.
3. **Send Directly to CINA Director (Music Video / Tak):**
   - 1-click button on any generated song: **"إنتاج فيديو كليب في سينا"** -> pre-loads the song directly into `CinaDirector` Audio Dock so the creator can immediately direct a full Music Video or 9:16 Tak synced to it.

---

## 2. DomTak Car Audio App (CarPlay & Android Auto)
- **Goal:** Dedicated audio-only driving app (similar to SoundCloud / Spotify car experience — zero video distractions while driving).
- **Accounts:** Already have active Apple Developer Account & Google Play Developer Account under the parent company (`UBITC Bro LLC`).
- **UX Priority:** Ultra-clean, large touch targets, instant playback of audio-only streams (including auto-extracted Car Mode audio from Music Videos), voice search, and playlist continuity.

---

## 3. Production Certified KYC / KYB Provider (Zero ID Storage Liability)
- **Legal Principle:** DomTak.ai must **NEVER** retain copies of government IDs or biometric selfies on our own servers (GDPR / CCPA / Data Breach shield).
- **Current Local Behavior:** Smart live camera face detection + oval framing check, plus automatic immediate `fs.unlinkSync` purge of ID/selfie files upon verification review.
- **Production Integration (Before Public Scale):** Connect **Stripe Identity** (~\$1.50/verification, already in our Stripe stack) or **Sumsub** (supports both Creator KYC + Record Label KYB with 3D biometric liveness & document OCR). DomTak receives ONLY the webhook `{ verified: true, sessionId }` — zero raw ID photos ever touch DomTak servers.

---

## 4. IDENTAY.com Dual Role & "First Characters Free" Partnership
- **Role 1 — Mandatory Background Screening (On Every Upload):** Every uploaded song/video starts `private` and is screened automatically against IDENTAY + audio fingerprinting to block stolen/existing catalog uploads.
- **Role 2 — Optional Creator IP Protection (Value-Add Benefit):** Beside optional ISRC, creators can optionally certify their songs & AI characters on IDENTAY.com so they stay protected from theft/unauthorized distribution on other platforms.
- **Launch Offer Ready:** First few AI characters for new creators/studios will be **FREE** via our IDENTAY partnership — keep hooks & UI messaging ready to activate as soon as the live IDENTAY API key is connected.

---

## 5. Immediate Return to GCP Cloud (`ubitcbro-domtak`) Checklist
- **Current Temporary Mode:** While GCP project `ubitcbro-domtak` is suspended, the Character Identity Pipeline (`CharacterLoraStudio`) runs directly from `localhost:4000 -> Modal GPU` with zero Gemini/Vertex calls.
- **Strict Role Separation Rule (Founder Mandate):**
  - **`IDENTAY.com` = The ONLY Identity, Consent & Ethics Gatekeeper** (platform's own legal & ethical verification).
  - **Director Brain (`Gemini` or `Claude` API) = Text-Only Director/Scriptwriter (`@ref_1`)** — NEVER receives real person names, NEVER inspects/polices face photos ("لا يتدخل ولا يشغّل كاشف صور").
  - **Modal GPU (`Qwen` / `FLUX` / `LTX-2.5` + optional `Qwen2.5-VL` open-source QC) + Human Creator Approve/Redo UI = Visual Execution & Quality Control.**
- **The Moment GCP Is Restored:**
  1. Re-enable `Gemini / Claude` strictly as the **Text-Only CINA Director Brain** (storyboard, camera angles, timing, lyrics on anonymous `@ref_1` tokens — zero face photos sent to external LLM APIs).
  2. Switch local `/uploads/lora/` asset storage to **Cloudflare R2 (`domtak-drafts` / `domtak-masters`)** + **GCP Cloud Run** production deployment (same Modal GPU backend URL, zero code rewrite needed since `MODAL_ENGINE_URL` and `uploadAssetToModal` are already decoupled).
  3. Untrack `server/data/.domtak_local_master_key` before any GitHub push / Cloud Run build.

---

## 6. Character Voice Locking Pipeline (3–5 Minute Audio Upload — Dual Engine)
When a creator/studio uploads **3–5 minutes of clean voice audio** for a character (with IDENTAY ownership/consent check), DomTak locks the voice in **two complementary engines** saved directly on the character profile in the database:
1. **Acting / Dialogue / Series Voice (100% Self-Hosted Modal TTS — NO ElevenLabs!):**
   - **Rule:** Do NOT rely on ElevenLabs (third-party voice policing can block IDENTAY-authorized celebrity/broadcaster voices).
   - Pipeline cleans the uploaded audio (or unlocks an **IDENTAY Voice Capsule** in RAM only) -> runs 100% on **our own Modal GPU** (`Chatterbox Multilingual TTS` live today; upgradable to Arabic-strong open-weights like `Qwen3-TTS` / `CosyVoice 2` / `F5-TTS-Arabic`).
   - Used in **CINA Director (Series / Movies / Narration)** to generate character dialogue lines automatically synced to `LTX-2.5` lip-sync video.
2. **Singing & Speech-to-Speech Voice Capsule (`RVC-v2 48kHz` MIT on Modal — ALREADY PROVEN!):**
   - **Existing Verified Modal Volume:** `evinti-melodic-maps-v1` (mounted read-only at `/maps`).
   - **Capsule Path Standard:** `/maps/v2_ckpts/{character}_rvc48k_1500s.pt` (e.g. `/maps/v2_ckpts/mohammad_rvc48k_1500s.pt` — RVC-v2 48kHz MIT, 1,500 steps).
   - **Dual Use on DomTak:**
     1. **Singing:** Separate `lead_vocal` via Demucs -> convert ONLY `lead_vocal` through the character's `.pt` capsule -> remix onto original instrumental -> preserves 100% of Arabic Maqam, melody & dialect in the character's exact voice -> send to CINA Director (`LTX-2.5`) for lip-sync music video.
     2. **Acting / Dialogue (`Voice-to-Voice`):** Director or voice actor speaks the line live into the mic in the exact Arabic dialect & acting emotion -> convert through the character's `.pt` capsule -> clean with CINA Rule #41 (`agate + -14 LUFS`) -> send to `LTX-2.5` with the character's locked face LoRA.
   - **Governance:** Every `.pt` capsule is linked to the character's `IDENTAY.com` ID & C2PA stamp; only authorized owners or licensed buyers can invoke it.

---

## 7. Studio & Creator Persistent Credits Pill -> Direct Credits Ledger (In/Out)
- **Placement:** Always visible in the **top-right header** for both **Studio** and **Creator** dashboards.
- **Click Action:** Clicking the balance pill navigates **directly to the Credits Account Statement (`كشف حساب الكريدت`)** showing every **Input (شحن / تحويل من الأرباح)** and **Output (خصم على الخدمات)** clearly with timestamps and running balance.

---

## 8. Character Sandbox vs. CINA Production Hierarchy (Anti-Clutter UX Rule)
- **Strict Sandbox Isolation:** All test audio/video takes created inside **Character Identity (`هوية الشخصية`)** stay isolated in the character's local sandbox vault (with inline rename + delete) and **NEVER** clutter CINA Director's project library — unless the creator explicitly clicks **«ترحيل إلى سينا» (`Promote to CINA`)** on a specific take.
- **Smart Hierarchical Project Organization inside CINA Director:**
  - **Series (`مسلسل`):** `Series` -> `Season` -> `Episode 1`, `Episode 2`, ... (each episode holds its own scenes, dialogue tracks, and cast cleanly with zero cross-episode clutter).
  - **Music Video (`فيديو كليب`):** `Album / Single` -> `Music Video Scenes`.
  - **Short Film / Ad / Tak (`فيلم / إعلان / تاك`):** `Project Folder` -> `Scenes`.
  - Selecting a locked character (`zaid1`) in any CINA project automatically attaches their locked visual identity + locked voice profile without dumping sandbox test clips into the project.

---

## 9. Multi-Device Product Strategy (Mobile Web + Native Audio App + Smart TV OTT)
- **Mobile & Foldable Web Responsive (LIVE PRIORITY):**
  - Full Creator Studio, Character Identity, and CINA Director workflows MUST be 100% usable directly from mobile web browsers on **iPhone, Android, and Foldable phones** (both folded cover screens `~340px` and unfolded inner displays `~700px–880px`), with zero horizontal overflow, touch-friendly targets, safe-area support, and non-zooming inputs.
- **Native Mobile App (iOS & Android — Future Phase):**
  - **Audio-Only Experience (`الصوت فقط لا غير`):** Focused purely on music & audio streaming (similar to Spotify/SoundCloud + CarPlay/Android Auto) with zero video clutter.
- **Smart TV App (Apple TV / Android TV / Samsung / LG — Future Phase):**
  - **OTT Video Platform:** Dedicated big-screen streaming experience for AI Series, Music Videos, Short Films, and Live Concerts.

---

## 10. Global-Standard Creator vs. Studio Page Architecture & Auto-Graduation Rule
- **Solo Creator (`Creator`):**
  - Has **1 unified public page** with full production freedom (lock characters via IDENTAY, produce songs & full albums, assign optional ISRC, direct videos/series).
  - Locked characters/personas appear cleanly inside a **Characters / Cast** section on the creator's page.
  - **Smart Auto-Graduation:** When a solo creator's character reaches a defined popularity threshold (plays/followers milestone), DomTak **automatically unlocks a dedicated standalone Artist Page** for that character (linked to the creator).
- **Studio / Record Label (`Studio`, e.g., `Kawalees Studios`):**
  - Single Studio workspace (never multiple labels per studio) with **dedicated standalone Artist Pages** for its entire roster from Day 1, plus centralized analytics, team management, and revenue roll-up.
- **Global-Standard Public Page UX (YouTube Channel + Spotify Artist Standard — for BOTH Creators & Studios):**
  - **Top Hero:** Banner, avatar, IDENTAY verified badge, followers, Play Latest/Popular, Follow button.
  - **Unified Tabs + In-Page Search (`🔍`):**
    1. `الرئيسية` (`Home`) — Vertical curated **Sections** from top to bottom (Featured Release -> Top Songs -> Albums -> Videos & Series -> Characters/Artists).
    2. `الأغاني` (`Tracks`)
    3. `الألبومات` (`Albums`)
    4. `الفيديوهات والمسلسلات` (`Videos & Series`)
    5. `الشخصيات / الفنانون` (`Artists / Cast`)
    6. `حول` (`About`)
  - Instant in-page search bar filters songs, albums, episodes, and characters directly on that page.





