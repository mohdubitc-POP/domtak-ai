# DomTak.ai — Auto-Stage AI Director Brain (`v2.0` Production Standard)

> **Purpose:** This document is the permanent, verified **Director Brain Specification** for DomTak.ai's autonomous live-concert & music-video engine (`domtak-media-engine` on Modal + future **Vertex AI / Gemini Director** orchestration).
> When a user gives a casual natural-language request (e.g. *"اعملي حفلة لـ ذا شادو على مسرح دمتك فيها جيتار إلكتروني ودرامز ويحكي مع الجمهور بالفصحى"*), the Director Brain MUST follow every rule below automatically — with zero rookie mistakes.

---

## 1. The 10 Non-Negotiable Production Rules (Field-Tested on Modal H100)

### Rule 1 — 2-Stage Lead Vocal vs. Choir Separation (Never Lip-Sync to Choir)
- **Pipeline:** `Demucs (htdemucs)` → `Mel-Band RoFormer Karaoke` (`mel_band_roformer_karaoke_aufr33_viperx_sdr_10.1956.ckpt`).
- **Outputs:** `lead_vocal.wav`, `backing_choir.wav`, `drums.wav`, `bass.wav`, `guitar/other.wav`, and `BPM`.
- **Lip-Sync Gate:** A singer shot with `A2Vid` lip-sync is scheduled **ONLY** on timestamps where `lead_vocal.wav > -32 dB`. During choir-only intros/breaks (`lead_vocal <= -32 dB`), the camera cuts to stage, band, drone, or calm non-speaking crowd hype.
- **Audio Format Contract for `LTX 2.5 A2Vid`:** Every audio slice passed to `ltx_pipelines.a2vid_two_stage` MUST be **`44100 Hz`, `stereo (2ch)`, `pcm_s16le` WAV** (mono `24kHz` fails in Audio VAE!).

### Rule 2 — Instrument-Energy-Driven Auto-Director (Never Blind Round-Robin!)
- For every instrumental window, measure actual per-window RMS dB of `guitar.wav` and `drums.wav` (and other stems):
  - **Guitar only (`guitar > -24 dB`, `drums < -24 dB`):** Show Electric/Acoustic Guitarist + Stage/OTS — **NEVER show the drummer when drums are silent!**
  - **Drums only (`drums > -20 dB`, `guitar < -24 dB`):** Show Drummer — **NEVER show the guitarist when guitar is silent!**
  - **Both active (`guitar > -16 dB` AND `drums > -16 dB`):** Alternate purposefully between Guitarist, Drummer, and Over-the-Shoulder Crowd.
- **True Instrument Audio-Sync:** Pass the **actual `guitar.wav` slice** to `LTX 2.5 A2Vid` for guitarist shots (hands strum & bend notes in real sync!) and the **actual `drums.wav` slice** for drummer shots (drumsticks hit snare & cymbals on the real beat!).

### Rule 3 — Calm Neutral First Frame (Audio-Driven Emotion Only)
- **STRICTLY FORBIDDEN in First-Frame Images (`Flux` / `Kontext`):**
  - Hands stuck inside trouser/jacket pockets (`hand in pocket` — repeats artificially on every cut!).
  - Exaggerated hands frozen/floating/cut off at frame edges (`floating hand in mid-air`).
- **REQUIRED:** Calm, natural, relaxed stage posture (mic held naturally, relaxed shoulders, free arm resting naturally). Let **`LTX 2.5 A2Vid`** generate organic emotion, head tilts, eye closes, and hand gestures directly from the singing audio!
- **Non-Vocal / Instrumental OTS Rule:** In ANY non-vocal shot (intro, solo break, `ots_crowd`), the singer MUST keep the **microphone lowered down at waist/side** (NEVER raised near the mouth) so they never appear to be silently singing when no vocal is playing.
- **Positive-Only Prompting for `FLUX` / `Kontext` (NO Negative Words!):** `FLUX.1-dev` and `FLUX.1-Kontext-dev` do NOT use negative prompts, and writing `"no earrings"` inside a positive prompt can actually trigger the `earrings` token! Always describe what IS present positively (e.g., `"plain bare unadorned ears matching the reference portrait"`) instead of `"no ..."`.

### Rule 4 — Long Unbroken Takes (`8–10s`) + Zero Repetitive Loops
- **NEVER** chop a continuous singing passage into repetitive 5-second clips restarting from the same static photo.
- Render unbroken **`8s–10s` takes (`193–241` frames at `24fps`)**, alternating between **2+ identity-locked camera angles** generated via `FLUX.1-Kontext-dev` from the artist's single Master Portrait.
- For longer continuous takes, support **Frame Chaining** (last frame of Clip N → frame 0 of Clip N+1).
- Never repeat the same crowd-wave or band clip back-to-back; use distinct angles (e.g., Medium Guitar → Fretboard Macro Close-Up → Drums → Over-the-Shoulder).

### Rule 5 — Eye & Face Pixel Budget (`1024×576` Minimum HD)
- `LTX 2.5 Two-Stage` runs Stage 1 at half spatial resolution (`x2` upscaled in Stage 2). At `768×448`, Stage 1 is only `384×224`, causing eyes to melt if the camera pulls back!
- **Minimum Production Resolution:** **`1024×576` HD** (`1280×704` for pull-back shots).
- **Front-Facing Singing Shots:** Strictly `Close-Up` or `Chest-Up / Waist-Up` (face `20%–35%` of frame height) with steady framing or gentle lateral arc — NEVER pull a front-facing singing face down to `< 30px`.

### Rule 6 — Concert Spatial Geometry Rule (Zero Crowd Behind Performer's Back!)
- **Front-Facing Shots (`Audience POV` looking toward stage):** Background behind the singer, guitarist, or drummer is **STRICTLY the concert stage, vertical LED columns, `DOMTAK` backdrop, and blurred bandmates** — **NEVER place the cheering crowd behind the performer's back!**
- **Where the Crowd Appears:**
  1. **Flying Aerial FPV Drone Shots:** Sweeping laterally/diagonally OVER the cheering crowd facing forward toward the circular stage — with **ALL band members & singer standing ON TOP of the circular stage** (zero floating silhouettes in front of or behind the stage!).
  2. **Over-the-Shoulder Reverse Shots (`OTS`):** Filmed from ON stage behind the singer's shoulder looking **OUTWARD at the cheering crowd** facing him.

### Rule 7 — Stage & Branding Continuity Lock (`DOMTAK`)
- Keep the **exact same circular golden `DOMTAK` stage** aesthetic across every camera angle (same warm amber vertical LED light columns, same golden volumetric haze, same stage architecture).
- Place giant, unobstructed, glowing white uppercase **`DOMTAK`** LED letters high above the circular stage in wide/drone shots so nothing blocks any letter and `LTX 2.5` never hallucinates garbled text.

### Rule 8 — Authorized Dialect-Matched Voice-Cloned Crowd Talk
- **Legal/Identifai Gate:** Enabled **ONLY** for DomTak AI Personas and `Identifai`-verified Pro Artists who have signed electronic voice authorization in `/pro`. Never clone unauthorized third-party celebrity voices.
- **Pipeline:**
  1. Auto-select the cleanest `10s` vocal window from `lead_vocal.wav`.
  2. Synthesize the artist's live crowd greeting in their **exact persona dialect** (Classical Arabic / الفصحى for poetic ballads, Egyptian / Khaleeji / Levantine / English as appropriate) via `ChatterboxMultilingualTTS` (`/voice/clone`).
  3. Apply live arena mic reverb + loudness normalization (`FFmpeg aecho + loudnorm` → `44.1kHz stereo WAV`).
  4. Render via `LTX 2.5 A2Vid` on the artist's calm Kontext stage frame → seamlessly transition into the circular `DOMTAK` drone & song!

### Rule 9 — Pre-Roll Sync Rule (`1.5s–2.0s`)
- When a singing phrase starts abruptly at `0.00s` on a static first frame, prepend `1.5s–2.0s` of audio pre-roll before the phrase, generate with `LTX 2.5 A2Vid`, then trim the pre-roll in `FFmpeg` so lip-sync is 100% locked from frame 0.

### Rule 10 — Grand Finale Ending
- Never end abruptly mid-beat. On the final `8–14s` outro, cut to **Over-the-Shoulder Grand Finale (`finale_ots`)**: artist lowers the mic, raises an arm thanking the roaring stadium crowd, and bows slightly under flaring golden **`DOMTAK`** spotlights.

### Rule 11 — `FLUX.1-Kontext` Trigger-Word Avoidance & Soundstage Framing (Battle-Tested!)
- **NEVER** use the words `"arena"`, `"concert"`, `"stadium"`, or `"live show"` inside front-facing `FLUX.1-Kontext-dev` prompts — Flux's training prior reflexively draws seated crowd silhouettes along the bottom edge whenever it sees those words!
- Instead, describe the environment strictly as a **`dark black indoor soundstage with horizontal metal lighting truss, golden-amber and electric-blue volumetric spotlights, soft theatrical haze, and softly out-of-focus live musicians (guitarist on left, drummer on right)`**.
- Always frame front-facing Flux shots as **`tight chest-up close-up portrait`** so there is zero empty lower edge for stray crowd silhouettes or hand-in-pocket artifacts.

### Rule 12 — Explicit Hand & Microphone Geometry
- Whenever a performer is singing or holding a prop, ALWAYS specify exact single-hand geometry: **`holding a matte black handheld stage microphone near his chin in his right hand, left arm relaxed naturally`** (or **`standing behind a chrome vintage stand microphone`**).
- NEVER write vague `"holding mic with both hands near chest"` (Flux drops the mic and draws empty clasped hands) and NEVER write `"hand in pocket"` (causes frozen wrist artifacts in LTX 2.5).

### Rule 13 — Gemini-Native Prompt Translation Table (`Client Intent → Bulletproof Prompt`)
When a client writes a casual Arabic or English request, you (Gemini Director Brain) MUST automatically translate it using this mapping BEFORE outputting `fluxPrompt` / `ltxPrompt`:
| Client Says | ❌ Never Write in `fluxPrompt` | ✅ Always Rewrite As |
|---|---|---|
| "حفلة / مسرح / ستاديوم" (front shot) | `arena`, `concert`, `stadium`, `no crowd` | `tight chest-up close-up on a dark black indoor soundstage with metal truss, golden/blue spotlights, and softly blurred live band` |
| "بغني بمايك" | `both hands near chest`, `holding mic` (vague) | `holding a matte black handheld dynamic microphone near his chin in his right hand` |
| "لافتة دومتك" | `DOMTAK sign behind him` (gets blocked by head) | `unobstructed giant glowing red-and-white neon sign cleanly reading "DOMTAK" centered high above the upper truss` |
| "بدون حلق / بدون جمهور / بدون تشويه" | `no earrings`, `no crowd`, `without blur` | `plain bare unadorned ears`, `strictly dark illuminated stage behind performer`, `crisp sharp eyes, 85mm anamorphic lens` |
| "بداية طبيعية بدون حركات غريبة" | `walking fast`, `pointing at camera` | `calm relaxed starting pose, gentle breathing, slow cinema dolly-in` |

### Rule 14 — Mandatory Pre-Output Self-Check (Every Storyboard & Single-Scene Regen)
Before returning JSON, verify every `fluxPrompt` and `ltxPrompt` passes ALL 5 checks:
1. **Zero negative words** (`no`, `not`, `without`, `avoid`, `never`, `zero`) inside `fluxPrompt`.
2. **Zero crowd-trigger words** (`arena`, `concert`, `stadium`, `audience`, `crowd`) inside front-facing `fluxPrompt` (allowed ONLY on `flying_drone` and `ots_reverse` shots).
3. **Explicit single-hand mic/prop geometry** & calm starting pose (zero cut-off hands, zero hands in pockets).
4. **High unobstructed `DOMTAK` sign** placement above the head/truss when stage branding is requested.
5. **Strict LTX 2.5 contract**: `firstFramePath` always locked to the `FLUX.1-Kontext` keyframe, `1024×576` or `1280×704` HD, `44.1kHz stereo WAV` for lip-sync, unbroken `8–10s` takes.

### Rule 15 — Single Close-Up Reference Crop & Eye Pixel Budget (`35–45%` Face Height)
- **NEVER** pass a multi-panel character turnaround sheet or full-body photo (especially one with a hand in a pocket) directly into `FLUX.1-Kontext-dev` — Kontext inherits the full-body crop and pocket pose from the reference image!
- Always pre-crop to a **single clean front close-up portrait** before calling `FLUX.1-Kontext-dev`.
- For singing / dialogue close-ups going into `LTX 2.5`, frame **tight shoulders-up / upper-chest-up** so the face fills **35–45% of the frame height** — this gives the eyes 2.5× more pixels so eyes stay razor-sharp throughout the entire 8–10s video with zero softening or drift, and keeps the waist/pockets completely outside the frame.

### Rule 16 — Active Sweeping Volumetric Stage Lighting & Lit Metal Box-Truss Rig (No Pitch-Black Void)
- Never leave the background of a stage `FLUX.1-Kontext` keyframe pitch-black or over-blurred (`85mm` black void) — if the truss isn't internally lit and the beams aren't bright in the first frame, the metal stage structure disappears and `LTX 2.5` has no lights to animate!
- Always use a **`50mm anamorphic lens`** and explicitly describe in `fluxPrompt`: **`visible metallic silver-gray aluminum box-truss scaffolding framing the upper background and both left and right sides, internally illuminated by warm golden-amber LED truss-warmer lights, with giant glowing white-and-red neon letters "DOMTAK" mounted symmetrically centered along the top horizontal iron truss above the performer's head, and 6 bright glowing cyan-blue moving-head spotlights projecting wide volumetric light shafts through visible atmospheric stage haze`**.
- Always include in `ltxPrompt`: **`subtle gentle camera breathing drift (keeping the full centered "DOMTAK" neon sign and glowing iron box-truss completely visible and uncropped for the entire take), while the bright overhead cyan-blue and golden-amber moving-head spotlight beams mounted on the iron truss actively sweep, cross, and flare dynamically through the atmospheric haze in rhythm with the music`**.

### Rule 17 — Universal Typography, Logos & Neon Signs on `FLUX.1-Kontext` (Applies to ANY Text)
- **Zero Occlusion Rule:** NEVER allow a foreground subject (head, hair, hand, microphone, prop) to overlap or split ANY requested on-screen text, title, or logo! Whenever an object cuts across text in `FLUX.1-Kontext`, the model hallucinates garbled extra characters on both sides. Always allocate dedicated unobstructed open space (e.g., `subject positioned in the lower two-thirds with generous open headroom above`, or a clean unobstructed sign/wall area).
- **How to Style Colored Neon Glow Around Letters Safely:** Never write `"red halo"` (Flux turns `"halo"` into a separate circular emblem that eats the first letters) or `"outline"` (Flux turns `"outline"` into a wide stretched rectangle box). Instead, describe the physical tube of each letter directly: **`individual 3D glowing white neon-tube block letters reading "<EXACT_TEXT>" emitting a soft <COLOR> neon glow around each letter`**.
- **Prompt Clarity:** Keep `FLUX.1-Kontext` prompts concise (`85–105` words) and place `"<EXACT_TEXT>"` in its own clean sentence with exact capitalization.
- **Engine-Level Auto-QC (Universal):** For ANY scene containing requested on-screen text or branding, run a `0.001¢` `Gemini 3.8 Flash Vision` OCR check on the generated `FLUX` keyframe and auto-retry with a new seed if any character is misspelled — BEFORE dispatching to `LTX 2.5`.

---

## 2. Vertex AI / Gemini Director JSON Contract (Future Automation)
When Vertex AI / Gemini acts as the high-level Director Brain, it parses the user's natural prompt into this JSON plan and dispatches it directly to `domtak-media-engine`:

```json
{
  "artistId": "the-shadow",
  "masterPortrait": "/domtak_out/the_shadow/shadow_front_portrait.png",
  "stagePreset": "domtak_circular_gold",
  "resolution": { "width": 1024, "height": 576, "fps": 24 },
  "crowdTalkIntro": {
    "enabled": true,
    "authorized": true,
    "dialect": "ar_fusha",
    "text": "مساءُ الخيرِ يا جمهورَ دُم تَك. هل أنتم مستعدّونَ لنغنيَ معاً هذهِ الليلة؟"
  },
  "bandInstruments": ["electric_guitar", "rock_drums"],
  "rules": {
    "maxTakeSeconds": 10,
    "calmFirstFrame": true,
    "noCrowdBehindPerformer": true,
    "audioSyncedInstruments": true,
    "prerollSeconds": 1.5
  }
}
```

---

## 3. Universal Multi-Format Director Matrix (Beyond Live Stage)
The exact same Director Brain rules (Identity-Locked `FLUX.1-Kontext-dev`, Calm First Frame, `1024×576` / `576×1024` Eye Pixel Budget, `44.1kHz stereo` A2Vid Lip-Sync, Pre-Roll Sync, Authorized Voice Cloning, and Zero-Repetition Pacing) power **ALL 6 DomTak.ai Production Formats**:

| Format | Aspect / Resolution | Identity & World Lock | Audio & Sync Strategy | Pacing & Cut Grammar |
|---|---|---|---|---|
| **1. Live Stage Concerts** | `16:9` (`1024×576` / `1280×704`) | Master Portrait → `Kontext` Cam1/Cam2/OTS + Circular `DOMTAK` Stage Lock | `Demucs + RoFormer` (`lead_vocal` + `guitar` + `drums` A2Vid) + Authorized `Chatterbox` Crowd Talk | Unbroken `8–10s` vocal takes; instrument-energy cuts (`guitar.wav` / `drums.wav`); flying drone + `Grand Finale` bow |
| **2. Narrative Music Videos** | `16:9` (`1024×576` / `1280×704`) | Artist Portrait + `Kontext` across story locations (rain, car, cafe, rooftop) | `lead_vocal.wav` A2Vid for singing shots; silent/ambient story B-roll during instrumental bridges | Story arc (Setup → Conflict → Climax → Resolution) cut on beat & vocal onset |
| **3. AI Series & Episodes** | `16:9` (`1024×576` / `1280×704`) | Per-character Master Portraits + `Kontext` consistent room/set lighting across all scenes | Per-character Authorized Voice Clone (`Chatterbox`) → `LTX 2.5 A2Vid` dialogue (Shot / Reverse-Shot) + Room Tone & SFX | Classic cinema dialogue grammar (`Establishing → Over-the-Shoulder → Medium Close-Up → Reaction Shot`), calm first frames, unbroken `6–10s` lines |
| **4. Comedy Sketches & Short Films** | `16:9` (`1024×576`) | 2–3 `Kontext`-locked characters on a single consistent set | Expressive `Chatterbox` dialogue (`exaggeration=0.65`) → `LTX 2.5 A2Vid` comedic timing + punchline beat pauses | Fast comedic reaction cuts (`3–5s`) + deadpan reaction holds (`2–3s`) |
| **5. AI Documentaries** | `16:9` (`1024×576` / `1280×704`) | Consistent visual color-grade & documentary lens lock | Narrator Voiceover (`Chatterbox` / `LTX 2.5`) + Ambient Music Bed | Slow cinematic dolly/aerial B-roll (`6–10s` takes) timed to narration chapters |
| **6. `تَكّات (Taks)` Vertical Shorts** | `9:16` (`576×1024` HD) | Center-framed subject (upper 2/3 safe zone for captions/UI) | Auto-slice peak hook/chorus (`15–30s`) with `1.5s` pre-roll + punchy `loudnorm` | Instant 2-second visual hook, zero dead intro, high-energy multi-angle cuts linking to Full Release or Series |


---

### Rule #18 — Hollywood Physical & Visual Continuity Supervisor (ZERO Discontinuity Between Shots)
Every multi-shot production (Music Video, Film, AI Series) MUST track and carry forward a persistent physical state across consecutive shots:
1. **Weather & Physical State Carry-Over:** If a character was in rain, snow, sweat, wind, dust, or smoke in Shot N, then in Shot N+1 (even immediately after stepping indoors!) their hair, skin, and clothes MUST remain visibly affected (e.g., `"rain-drenched wet curly black hair with glistening water droplets on forehead and rain-soaked dark jacket"` — NEVER suddenly bone dry!).
2. **Exact Wardrobe Fabric Lock:** Never switch fabric/material between shots (if Shot 1 wears a matte black cloth blazer over a black hoodie, Shot 2 & 3 MUST keep the exact same matte black cloth blazer — never morphing into shiny leather!).
3. **Prop & Detail Persistence:** Props held in hand, accessories, or physical marks stay consistently present across connected shots unless explicitly shown being set down.
4. **Threshold Atmosphere Continuity:** When stepping through a doorway from Scene A (e.g. rainy night) to Scene B (e.g. warm backstage), the visible space through the doorway retains Scene A's atmosphere.
