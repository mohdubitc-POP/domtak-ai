# DomTak.ai — Official Commercial Character Identity LoRA Pipeline (`v3 Master`)

> **100% Commercial Legal Stack (Zero Non-Commercial Models):**
> - Base Character Portrait: **`Qwen/Qwen-Image-2512`** (`Apache 2.0`, cached in Modal `postati-qwen-cache`)
> - 360° Multi-Angle & Multi-Outfit Dataset: **`Qwen/Qwen-Image-Edit-2511`** (`Apache 2.0`, cached in Modal `boostati-hf-cache`)
> - Character Identity LoRA Training: **Official Lightricks `ltx-trainer`** on **`LTX-2.5 22B Dev`** (`Lightricks Commercial`)
> - Fast Production Inference: **`LTX-2.5 22B Pure Distilled` (8-step)** & **`A2VidTwoStage` (Arabic Lip-Sync)** (`Lightricks Commercial`)
> - Storage & Global CDN: **Cloudflare R2** (`media.domtak.ai`, `$0` egress)

---

## 1. End-to-End Architecture

1. **Three Entry Paths for Character Dataset (`CharacterLoraStudio`):**
   - **Path 1 — Pro Multi-Angle Upload (`pro_multi_angle`):** Pro client already has a full character dataset -> uploads **12–20 multi-angle photos** (front, 3/4 left/right, profile, expressions, full body) + optional **2–4 short motion clips (2–3s)** -> skips angle expansion and proceeds directly to motion clips (if needed) & LoRA training.
   - **Path 2 — Single Photo + Mandatory Rules Sheet (`single_photo_expand` — Recommended):** Single photo is NEVER enough for LoRA training -> client accepts our mandatory **Character Quality & IDENTAY.com IP Rules Sheet** and links their **IDENTAY.com Character Certificate ID**, uploads 1 clean front portrait -> DomTak expands it into the full multi-angle character sheet via `Qwen-Image-Edit-2511` for **client review & approval**, then automatically generates **4 short `49-frame` motion video clips** (proven Zaid `v3_master` method) before LoRA training.
   - **Path 3 — Generate Brand-New Character (`generate_new`):** Client describes the new character (age, look, outfit, vibe) -> `Qwen-Image-2512` (`Apache 2.0`) generates the hero & multi-angle character sheet for **client preview & approval**, followed by the same **4 short `49-frame` motion clips** and LoRA training.
2. **360° Multi-Outfit Dataset (`POST /image/qwen-edit`):**
   - Generate **15 identity-locked variations** directly from `Anchor #1`:
     - **9 Close-Ups (`768×768`)**: front smile, 3/4 left, 3/4 right, **true left profile**, **true right profile**, cafe smile, dark studio, balcony daylight, diffused street — each in a **different outfit**.
     - **6 Medium & Full-Body (`1024×576`)**: tailored suit office, crisp white Arabic thobe, camel coat lounge, bomber jacket street, black tuxedo, rooftop smart-casual.
   - **4 Short Motion Clips (`768×448`, `49 frames` = 2s):** gentle head turn, warm smile/nod, forward walking tracking shot, office gesture — teaches temporal facial muscle consistency during motion!
   - **Accessories & Signature Items (Client Choice):** Keep hands bare during LoRA training if the client wants maximum outfit/brand flexibility (and inject specific watches, rings, or brand products per-scene via a **Prop / Product Reference Image**). If a specific watch, ring, or traditional piece is a permanent signature trademark of the character, include it consistently across the training photos so it stays locked in the LoRA weights.
   - **Total Dataset:** **20 items** (16 images + 4 motion videos).
3. **LoRA Training (`POST /train/lora` on Modal H100):**
   - Base model: `ltx-2.5-22b-dev-transformer-bf16.safetensors`
   - **Video-Only Target Modules** (leaves `audio_to_video_attn` 100% untouched for Arabic Lip-Sync!):
     - `attn1.to_k`, `attn1.to_q`, `attn1.to_v`, `attn1.to_out.0`
     - `attn2.to_k`, `attn2.to_q`, `attn2.to_v`, `attn2.to_out.0`
     - **`ff.net.0.proj`, `ff.net.2`** *(Critical for locking fine nose/eye geometry in medium & walking shots!)*
   - **Hyperparameters:** `rank = 64`, `alpha = 64`, `steps = 2000`, `learning_rate = 1e-4`, `bf16`, `resolution_buckets = [[768, 768, 1], [1024, 576, 1], [768, 448, 49]]`.
   - **Output:** `/domtak_out/loras/{character_id}.safetensors` (~`624 MB`), permanently registered as the character's **DomTak × IDENTAY.com Digital Passport IP**.
4. **Fast Production Inference (`POST /video` — Pure `LoRA = LoRA`):**
   - **Standard / Commercial Shots (No Dialogue):** `pureDistilled: true` (8-step `ltx_pipelines.distilled`), `loraStrength: 1.0`, `1280×704` (Close-Up) or `1536×832` (Medium/Walking) -> **~35–85s**.
   - **Arabic Dialogue / Commercial Lip-Sync (Rule #35 + Rule #36 — Zero-Luck 2-Step):**
     1. Auto-generate `1344×768` **Closed-Lip Frame 0** from the character's Passport Anchor via `Qwen-Image-Edit-2511` (`Apache 2.0`), passed with **`imageStrength: 0.75`**.
     2. `vocalStemPath` stripped of trailing breath, padded to exact `400ms` onset + `0.35s` tail (stereo `48kHz`), `useDistilledLora: true`, **`loraStrength: 0.65`** *(preserves 100% identity while unlocking jaw & lips for `audio_to_video_attn`!)*, `a2vGuidanceScale: 3.5`, `videoCfgScale: 3.0`, constant camera-to-subject distance (zero head crop), `<= 80` words, **zero mood adjectives**.

---

## 2. Verified Unit Economics (Modal H100)

| Stage | Time | Cost |
|---|---|---|
| 16 Qwen-Image-2512/Edit-2511 Portraits + 4 Motion Clips | ~4 min | ~\$0.25 |
| Master Character LoRA Training (`rank=64`, `2000` steps, mixed Image+Video) | ~25–28 min | ~\$1.70 |
| **Total One-Time Character Lock (Forever)** | **~30 min** | **~\$1.95** |
| Per-Scene Video on `LTX-2.5 Pure Distilled (8-step)` | ~35–85s | ~\$0.05–\$0.10 |

---

## 3. Exact Production UX & Automation Mandates (Founder Locked)
1. **Strict Zaid `v3_master` Order (Never Generate Motion Clips Without a LoRA):**
   - Step 1: Generate/collect 16 clean multi-angle images (`10× 768×768` + `6× 1024×576`) via `Qwen-Image-Edit-2511`.
   - Step 2: User reviews images, clicks **Approve / Start Locking** -> **immediately enters Stage-1 LoRA training on the approved images** (no extra approval friction!).
   - Step 3 (Automated inside the pipeline): Once Stage-1 LoRA (`v2`) finishes, Modal automatically generates the 4 clean `49-frame` (`768×448`) motion clips **using `characterLoraPath: v2` (`loraStrength: 0.95`, `pureDistilled: true`, `The camera holds completely steady.` + `Sound: quiet studio room tone.`)** -> then trains the final `v3_master` LoRA (`16 images + 4 motion clips`).
2. **Always-Visible Live Timer + ETA + Background Freedom:**
   - While training runs in the background on Modal, display a persistent **live elapsed timer + estimated time remaining (~25–30 min)** across reloads so the user can freely leave the page, work on other tasks in DomTak, and come back anytime.
3. **Persistent Character Call Name (`triggerToken`):**
   - Once set (e.g., `zaid1`), the Character Call Name is permanently saved on the artist/character record and always pre-populated — NEVER resets to empty on return.

