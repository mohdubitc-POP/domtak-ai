# DomTak.ai × IDENTAY.com — Mandatory IP Certification, Pre-Upload Protection & Revenue Share Spec

## 1. Core Architectural Rule (IDENTAY.com Is the Sole Smart Referee)
DomTak.ai does **NOT** imitate legacy "Strikes", "Takedowns", or courtroom disputes inside the platform.
Instead, **`IDENTAY.com` is the sole IP referee**, and DomTak.ai enforces its smart decisions automatically using 3 clean, original statuses:
1. **`معتمد من IDENTAY` (`Certified`):** Asset passes `IDENTAY.com` verification and goes live immediately.
2. **`معلّق بقرار IDENTAY` (`Paused by IDENTAY`):** If `IDENTAY.com` flags an IP conflict, DomTak automatically pauses the asset (no strikes/courtroom drama on DomTak; resolved directly on `IDENTAY.com`).
3. **`شراكة عوائد ذكية` (`Smart Split`):** If the verified rights holder on `IDENTAY.com` authorizes revenue sharing (e.g. `50/50`, `20/80`, or `100%`), DomTak's `royalty_splits` engine automatically routes earnings accordingly.

- Every Creator, Studio, Character, Voice, and Release must be certified on **`IDENTAY.com`** (with IDENTAY handling its own verification & certification billing independently).

---

## 2. Mandatory Two-Step Onboarding on `IDENTAY.com`
### Step A — Account Identity Verification (First-Time)
| Account Type | Verification Flow on `IDENTAY.com` | Stored Link in DomTak (`artists`) |
|---|---|---|
| **Standalone Creator / Artist** (`ai_persona` / `solo_creator`) | **Individual Creator KYC**: Government ID + Liveness + Personal Identity Link | `external_identity_id`, `verification_status = 'verified'` |
| **Production Studio / Label** (`ai_label`) | **Commercial Studio KYC**: Commercial Registration (CR) + Authorized Signatory + Studio Roster Rights | `external_identity_id`, `verification_status = 'verified'` |

### Step B — Mandatory Per-Asset Certification
Before **any** asset can be trained as a LoRA or published on DomTak.ai, it MUST be registered on `IDENTAY.com` and carry an **IDENTAY Asset Certificate ID (`identifai_asset_id`)**:
1. **Every Character** (visual identity / portrait / multi-angle dataset / LoRA).
2. **Every Voice** (synthetic or human vocal clone model).
3. **Every Song / Audio / Video Release** (melody, lyrics, audio stem, music video, episode).

---

## 3. Four-Layer Pre-Upload Content Fingerprinting Gate (`IDENTAY.com` Bridge)
Before any upload or LoRA training job is accepted by DomTak.ai, the pre-upload gate checks **4 fingerprint layers** against the `IDENTAY.com` Global Registry:

1. **Audio & Melody Fingerprint (اللحن والصوت):** Detects identical or derivative melodies/instrumentals and cloned voices — blocks unauthorized AI covers or stolen beats before upload completes.
2. **Lyrics Fingerprint (الكلمات):** Detects copied or slightly altered lyrics registered to another creator.
3. **Visual / Character Identity Fingerprint (ملامح وصور الشخصية):** Detects unauthorized use of another creator's certified character face/likeness in images, covers, or videos.
4. **Cryptographic File Hash (`media_sha256`):** Instant exact-file duplicate block (`HTTP 409 Conflict`).

If any layer matches an asset certified to another owner on `IDENTAY.com` without a valid license -> **Upload is blocked immediately (`409 Conflict`)**.

---

## 4. DomTak.ai Official Creator Revenue Share Ladder (`40%` → `50%` → `60%`)
Designed to be **irresistible for AI Creators from Day 1** while keeping **DomTak.ai sustainably profitable (`40%–60%` platform margin, 0% App Store tax)**:

| Tier | Creator Share | DomTak Share | Objective Qualification Criteria |
|---|---|---|---|
| **Tier 1: Verified Creator** | **40%** | **60%** | Account + assets certified on `IDENTAY.com`. **Day-1 Monetization** (zero 1,000-sub / 4,000-hour wall). |
| **Tier 2: Rising Creator** | **50%** | **50%** | Certified Character **LoRA** + **25,000+ monthly plays/views** (or 500+ followers) + consistent publishing + zero IP strikes. |
| **Tier 3: Partner / Pro Studio** | **60%** | **40%** | **150,000+ monthly plays/views**, OR **30-day First-Window Exclusivity** on DomTak, OR verified **Production Studio** (`IDENTAY.com`) with 3+ active artists or an active Series. |

### Day-1 Acquisition Offer («Founding 500 Creators»)
- First **500 `IDENTAY.com`-verified Creators** receive **automatic Tier 2 (`50% / 50%`) for 6 months** + **first Character LoRA training free** (actual Modal cost ~\$1.95) + permanent **Founding Creator** badge.
- Applies across all 4 revenue streams: **Ads + Direct Fan Subscriptions + Fan Tips + Commercial Sync & Character Licensing**.
