# DomTak.ai — Auto-Stage AI Director Brain (`v2.0` Production Standard)

> **Purpose:** This document is the permanent, verified **Director Brain Specification** for DomTak.ai's autonomous live-concert & music-video engine (`domtak-media-engine` on Modal + future **Vertex AI / Gemini Director** orchestration).
> When a user gives a casual natural-language request (e.g. *"اعملي حفلة لـ ذا شادو على مسرح دمتك فيها جيتار إلكتروني ودرامز ويحكي مع الجمهور بالفصحى"*), the Director Brain MUST follow every rule below automatically — with zero rookie mistakes.

---

## 1. Foundational ABC & Production Rules (Field-Tested on Modal H100)

### Rule #0 (Foundational ABC) — Persistent World, Location, Character & Hero-Object Reference Registry
Every connected film/series production MUST maintain a **single immutable Visual Reference Registry** before and during generation — NEVER regenerate an already-seen place, person, or hero object from text alone:
1. **Locked Location Registry (`الأماكن`):** Every room/set (floor color & tiles, walls, architecture, lighting, windows) is locked ONCE as a visual reference and passed into **every single shot** inside that location across the entire episode. Floors, walls, and lighting MUST NEVER change between cuts.
2. **Locked Hero-Object Registry (`الأوبجكتس الرئيسية`):** The moment a key story object is first established (glass display vitrine & its velvet stand, coffee cup, pill box, keycard, necklace screen, security monitor), its generated frame is saved as a **Hero-Object Reference** and passed (`image 1 / image 2 / image 3`) into **every subsequent shot** that shows or returns to that object — regardless of camera angle!
3. **Locked Character & Voice Registry (`الشخصيات والأصوات`):** Every character's `1024px` portrait, wardrobe, and voice profile are locked ONCE and carried forward across every scene.
4. **Continuous Connected Scenes:** Never treat consecutive cuts in the same scene as isolated images — every cut inherits the exact visual world, objects, and positions of the previous cut.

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
2. **Per-Scene / Per-Act Wardrobe Lock (`wardrobeByAct`):** Within the SAME continuous scene or direct transition (e.g., rainy street → opening door → stepping onto stage), NEVER change outfit or fabric (matte cloth blazer MUST stay matte cloth blazer, never morphing into leather or a t-shirt). Across **distinct Acts, time-jumps, or contrasting locations** (e.g., night rain vs. sunlit morning meadow), the Director MAY plan intentional, cohesive Act-level wardrobe changes listed explicitly in `wardrobeByAct` — never random accidental swaps mid-scene!
3. **Prop & Detail Persistence:** Props held in hand, accessories, or physical marks stay consistently present across connected shots unless explicitly shown being set down.
4. **Threshold Atmosphere Continuity:** When stepping through a doorway from Scene A (e.g. rainy night) to Scene B (e.g. warm backstage), the visible space through the doorway retains Scene A's atmosphere.
5. **Spatial Blocking & Forward Movement Lock (NEVER Walk Backwards):** When a character enters a doorway or new room, specify camera placement clearly: EITHER **behind the character (over-the-shoulder / rear tracking)** as they push the door open and walk **forward** into the light, OR **inside the room facing the doorway** as they push the door open and walk **forward toward the camera** — NEVER place the room behind the character facing the camera where they appear to back up in reverse!

---

### Rule #19 — Identity Binding, Stage-vs-Story Prop Lock, Lip-Sync Eligibility & Complete Action Arcs
1. **Natural Reference Binding (ZERO `@ref_N` Tokens & ZERO Facial Over-Description):** Image and video generators (`FLUX.2-klein-4B` / `LTX 2.5`) do NOT parse literal `@ref_1` or `@ref_2` tokens. ALWAYS refer to characters using official `FLUX.2-klein` index syntax (`"the exact man from image 1"`, `"the exact woman from image 2"`). **DO NOT over-describe eye color, skin tone, or facial structure in text** — let the balanced `1024px` reference image supply the exact natural face and eyes directly, and reserve the text prompt for **wardrobe, weather/wetness, pose, expression, lighting, and camera**!
2. **Stage vs. Story Prop Separation (ZERO Stray Microphones):** Concert microphones belong **EXCLUSIVELY** on live concert stage shots (`domtak_stage`). In ALL narrative/story scenes (streets, balconies, halls, dawn roads, hills, interiors), keep the character's hands completely free and empty — NEVER leak a microphone into a story scene. On concert stage shots, lock ONE single identical microphone (`matte black handheld dynamic microphone`) across all stage angles.
3. **Lip-Sync Face-Visibility Gate (`isLipSync`):** Set `isLipSync: true` (`a2vid_two_stage`) **ONLY** when the actual singing/speaking character's face and mouth are clearly visible to the camera (Front or 3/4 Close-Up, Medium Close-Up, or Medium Shot). NEVER set `isLipSync: true` on rear-view / back-of-head shots, distant wide landscapes, or solo shots of a non-singing character — set `isLipSync: false` so motion stays 100% cinematic while the full master mix plays cleanly underneath.
4. **Complete Physical Action Arcs in `ltxPrompt`:** Every physical interaction (e.g., pushing open double doors, reaching out, picking up an object) MUST describe the **complete natural motion arc** from initiation → release → follow-through (e.g., *"pushes both heavy doors open, then lowers his hands naturally to his sides and walks forward into the warm dry room"*). NEVER describe a frozen continuous 8-second push or grab that causes limbs to stretch or duplicate.
5. **Exact Millisecond Slot Trimming (`0.000s` Drift):** Every rendered clip MUST be frame-trimmed to its exact planned `durationSec` before final master concatenation so multi-minute music videos maintain `0ms` lip-sync alignment from first beat to last.
6. **Long-Shot Facial Identity Guard:** On distant wide/long shots where a character's face occupies `< 10%` of frame height, NEVER show a tiny front-facing face (which loses facial likeness). Frame wide/long shots as rear-tracking, silhouette, over-the-shoulder, or environmental establishing shots, and reserve front/3-4 recognizable faces for Medium, Medium Close-Up, and Close-Up shots.
7. **Vehicle Forward-Motion Alignment Lock:** In vehicle driving shots (`ltxPrompt`), explicitly lock the vehicle's nose and wheels aligned straight along the road lane moving forward — NEVER drifting sideways/crabbing unnaturally across the road.

---

### Rule #20 — Living-Artwork Loop Anchor & Post-Render Video Logic Critic (`verifyVideoWithGeminiQC`)
1. **Living-Artwork / Motion-Cover Anchor:** When animating a stylized cover/painting with `firstEqualsLast: true`, explicitly anchor the subject and held objects completely still (e.g., *"the character, face, headphones, and cigar remain firmly anchored and steady while ONLY the rising smoke, glowing particles, and floating musical notes drift gently"*) — NEVER leave a held prop unanchored where the video model detaches it mid-loop and snaps it back!
2. **Post-Render Video Logic & Physics Critic (`verifyVideoWithGeminiQC`):** After H100 renders a clip, CINA MUST watch the rendered MP4 via Gemini Vision (`~$0.002/clip`) to inspect **real-world logic, physics, and cinematography** (floating/detaching props, reversed motion, sideways vehicles, morphing hands, frozen frames, premature lip-sync stop). **MANDATORY AUTO-RETRY GATE:** If `passed: false`, CINA MUST NOT stitch or show the broken clip to the creator — it automatically applies `correctedLtxPrompt` and re-renders!
3. **Before → After State-Transition Rule (`LTX 2.5`):** For any reveal or state-change shot (e.g., *elevator doors sliding open*, *curtain parting*, *door unlocking*), `firstFramePath` (`Frame 0`) MUST always be the **BEFORE** state (e.g., *closed doors*) and `lastFramePath` MUST be the **AFTER** state (e.g., *open doors revealing the scene*) — NEVER pass the already-open AFTER state as Frame 0!

---

### Rule #21 — 3-Layer Hollywood Sound Design (Dialogue + Native Foley SFX + Adaptive Cinema Score)
Every narrative drama, series, film, or trailer directed by CINA MUST mix **3 distinct audio layers** (never dry silence!):
1. **Layer 1 — Dialogue (`-14 LUFS`, crisp foreground):** Per-character locked voices (`Gemini TTS` / `Chatterbox`) synced via `LTX 2.5 A2Vid`.
2. **Synchronized Scripted Foley & SFX (`-20 LUFS`):** Read EVERY scripted sound cue in the screenplay (`صوت المحرك والباب، مطر بعيد`, `طنين مصعد خافت`, `تشويش لاسلكي`, `صوت ملف ورقي`, `ارتطام الكوب`, `خطوات على الرخام`) and render/preserve **`LTX 2.5`'s native generated Foley audio** + layered ambient rain/room tone — NEVER overwrite native event SFX with flat silence or synthetic noise, and NEVER let key story props (like the spilled coffee cup) vanish mid-shot!
3. **Layer 3 — Adaptive Scene Underscore (`Vertex Lyria-002`, `-24 dB` with Auto-Ducking):** CINA automatically composes a matching emotional underscore theme per scene (e.g., restrained crime-thriller cello/piano pulse for suspense, warm strings for reunion) and ducks it smoothly underneath dialogue via FFmpeg `sidechaincompress` so voices remain 100% intelligible while the scene breathes like real cinema!
4. **Per-Line Voice Acting Director & Voice-First Duration Lock:** NEVER use a flat generic voice template! For EVERY individual dialogue line, CINA writes a **concise English acting direction prefix** (`Say in a hushed, stunned, shocked low voice: «...»`) so `gemini-2.5-flash-preview-tts` NEVER accidentally reads long Arabic instructions out loud! ALWAYS verify `rawDur` matches the spoken word count and size the cut to fit 100% of the spoken words — NEVER clip a syllable!


### Rule #22 — Strict Solo vs Group Reference & Prompt Lock (ZERO Random Extras)
- **Solo Close-Up / Medium Shots (`char != null && !isGroup`):** NEVER name or mention a second character in the FLUX prompt (e.g., never write *"confronting the security officer"* or *"looking at Nabeel"* when only 1 character ref is passed — FLUX.2-klein will hallucinate a random stranger!). Always write `"ONLY the exact person from image 1 is in frame, looking off-camera, NO other people in frame"`.
- **Group Shots (`isGroup = true`):** Always anchor `image 1` to the locked group composition reference (e.g., `group_elevator_cover.png`) so background cast, positions, and wardrobe never vanish or swap.

### Rule #23 — Proven LTX 2.5 Dialogue Lip-Sync Formula (`7/10+`, `0ms` Offset)
- `LTX 2.5 A2Vid` achieves crisp `0ms` lip-sync natively (proven on Dima `7/10`, Raed `7/10`, Samir V2 `7/10`, and Al-Khayal) when ALL 5 laws are obeyed:
  1. **Clear Resonant TTS Voice (NEVER Whisper/Quiet!):** Prompt Gemini TTS with `"Say in a clear, resonant, emotionally [sad/urgent] voice at natural speaking volume"` — NEVER `"quiet, low"` (whispery audio causes LTX 2.5 to freeze the mouth shut!).
  2. **Tight Chest-Up Close-Up + Slightly Parted Lips in Keyframe:** Give the face max latent pixel area (`Tight chest-up 50mm close-up`, 3/4 view, warm light on face/mouth, slightly parted lips ready to speak).
  3. **Active Speaking LTX Prompt (ZERO Freezing Words!):** NEVER use `stunned`, `shocked`, `motionless`, `frozen`, `quiet`, or `somber` as the main action! Use `"speaks clearly and expressively in Arabic with active, continuous, accurate lip-sync matching every word of the audio from start to finish"` and put sadness in the eyes/brow (`heavy sorrowful eyes, furrowed brow of grief`).
  4. **Keep Native `LTX` Audio Lock (`mixAudioPath: null` on Modal):** Never overwrite `a2vid_two_stage`'s native synced output with a separate `mixAudioPath` during dialogue generation.
  5. **Posture & Camera-Height Continuity Lock:** If a character is kneeling on the floor in the group shot (e.g. Ruba), their close-up MUST explicitly lock `KNEELING LOW ON HER KNEES` at floor-level camera height so they never suddenly stand up!

### Rule #24 — Natural Crying & Emotion Without Painted Tear Lines or Red Marks
- For crying / grief close-ups, prompt **"glossy watery eyes, quiet heartbreak, completely clean natural skin"** — NEVER write *"tears running down cheek"* (paints fake white streaks) and NEVER write *"red eyes"* (FLUX paints red blood/makeup under the eyes!).

### Rule #25 — Single Continuous Door/Transition Shots & Crisp Prop Inserts
- **Door / Action Transitions:** NEVER pass a mismatched wide `lastFrame` (causes doors to close twice!) and NEVER split an open-group shot and a closing-door shot into two consecutive cuts starting from the same still (causes a visible jump/repeat). Combine them into **ONE continuous shot** where the doors slide shut ONCE cleanly.
- **Static Prop Inserts (e.g., Spilled Coffee Cup):** Keep crisp at **`1.5–1.8 seconds`** (never a 3-second static hold) and anchor strictly to the exact interior floor/location reference so the prop never teleports outside.

### Rule #26 — Unified Episode Audio Bus & Zero-Cut Continuous Score (`assembleSeamlessScene`)
- **NEVER concatenate separately-encoded AAC clips with `-c copy`** and **NEVER leave competing per-cut `LTX 2.5` background synth drones** on non-dialogue atmospheric shots (they cause audible music cuts/clicks at every shot boundary!).
- **Locked Episode-Wide Audio Levels (Identical Across Every Scene):**
  - **Dialogue (`الحوار`):** `-16 LUFS` (`volume=1.0`, crisp 60ms edge fades).
  - **Scripted Key SFX (e.g., green alarm LED click, door thud):** `-18 LUFS` (`volume=0.55`, clearly above underscore).
  - **Continuous Underscore (`Vertex Lyria-002`):** **LOCKED at `volume=0.22`** continuously across every scene (`amix=normalize=0` + `alimiter=limit=0.95`), with exact mute windows where the script specifies silence (`لا موسيقى`).

### Rule #27 — Stage 1 First-Time-Right Compiler + Stage 2 Targeted Checklist QC
- **Stage 1 (`server/src/cinaSeriesPipeline.js`):** Compiles all rules above BEFORE GPU rendering so **90%+ of shots pass on Try 1** without wasting retries.
- **Stage 2 (`verifyVideoWithGeminiQC` in `server/src/vertexBrain.js`):** Runs explicit story-derived `checklist[]` assertions (`lip movement`, `monitor stays off`, `single door close`, `prop location`) as an automated **1-in-10 safety net** with targeted retry ONLY if a check fails.


### Rule #28 — Object & Set-Piece Multi-Angle Continuity (`Cut N` → Any Push-In, Reverse Angle, or Return Shot)
- Whenever ANY subsequent shot (`Cut N+1` or later in the episode) pushes in on, orbits, reverses angle on, or returns to a hero object, display case, prop, or set piece already established in `Cut N`, **ALWAYS pass `Cut N`'s established frame as `image 1`** (never regenerate the object from scratch from a generic ref!). This guarantees the exact same object geometry, interior details, materials, and lighting appear from the new angle with 100% continuity!


### Rule #29 — Locked-Background Camera Rule & Short-Line Cut Timing (ZERO Hallucinated Sets)
- **NO Unseen-Background Camera Pans on `LTX 2.5`:** Because `LTX 2.5` only sees `firstFrame` (NOT the location reference), NEVER prompt a wide `Camera Pan` or `180° turn` that reveals unseen background space — `LTX 2.5` will hallucinate a different set/vitrine! Keep the camera locked/gentle on the established `firstFrame` background while the actor turns their head/shoulders or raises a prop (e.g., radio).
- **Short-Line Cut Timing:** When a spoken line finishes in `1.5–2.0s` (e.g., *«أين القلادة؟»*), NEVER leave `2.0s` of dead air at the end of the cut (which causes the actor to awkwardly turn/walk away before the other character answers!). Size or trim the cut right after the line (`rawDur + 0.5s`) so the edit snaps crisply to the reaction/reply!


### Rule #30 — Hollywood Dialogue Camera Strategy (Script-First + 180° Axis & Eyeline Lock)
- **Sacred Directing Blueprint Contract (`ورقة الإخراج هي العقد الإلزامي`):**
  1. If the client specifies blocking, posture (`kneeling / seated / standing`), wardrobe, emotion, pacing, or camera angles in the script -> **translate them 100% literally** into the Directing Blueprint with ZERO unapproved improvisation.
  2. If the client leaves details unspecified -> CINA Director proposes the complete Directing Blueprint (`posture`, `wardrobe`, `cameraHeight`, `eyeline`, `emotion`, `voicePacing`, `duration`) for **client approval BEFORE spending a single GPU cent**.
  3. Once approved, EVERY cut MUST strictly enforce every field of the Directing Blueprint (e.g., if `posture="kneeling"` and `emotion="crying"`, the compiler MUST inject low-angle kneeling geometry and visible grief — NEVER improvise a standing or calm shot!).
1. **180° Eyeline Lock:** When Character A speaks to Character B, lock Character A looking **frame-right** and Character B looking **frame-left** (or over-the-shoulder with the listener's blurred shoulder in foreground). NEVER have both speakers looking the same direction!
2. **Hold Position During Dialogue:** When Character A finishes asking a question (e.g., *"أين القلادة؟"*), Character A **stays in position holding their gaze** on Character B while the edit cuts cleanly to Camera B on Character B's reaction/reply — NEVER walk away mid-conversation!
3. **3D Spatial Geometry Lock (NEVER Put the Same Object Behind BOTH Speakers!):** Map the 3D room before generating keyframes. If Character A looks AT a hero object (e.g., Raed enters from the archway looking AT the empty glass vitrine) and Character B stands BESIDE that hero object facing Character A, the archway/wall MUST be behind Character A and the hero object MUST appear ONLY beside/behind Character B — NEVER behind both!
4. **Seating/Blocking Map Lock (Group Scenes like Boardroom / Elevator):** Establish exact fixed positions ONCE (e.g., Nabeel at head of table, Samir left, Dima right, Ruba near Nabeel, Raed by wall screen/door) and enforce those exact eyelines across every consecutive scene in that room.


### Rule #31 — Zero Same-Character Jump-Cuts (Merge Consecutive Same-Subject Beats)
- NEVER cut directly from Character A to a separately generated clip of Character A back-to-back (causes subtle face/lighting/ear-piece shifts!).
- Whenever two consecutive script beats stay on the **same character** (e.g., *"Raed asks a question"* followed immediately by *"Close-up on Raed processing in silence"*), **MERGE them into ONE continuous `6–8s` shot** (speaking → slow tense push-in on the exact same face & locked Hero-Object background with ZERO cut!).


### Rule #32 — Single-Session Per-Character Emotional TTS (`Gemini TTS` Voice-Timbre Lock)
- **Problem:** Calling `gemini-2.5-flash-preview-tts` in separate stateless requests for each line causes subtle pitch/timbre/dialect drift across scenes even when using the same `voiceName` (e.g., `Charon` sounding slightly different in Scene 05 vs Scene 01).
- **Mandatory Solution:** Generate **all lines for a single character across the episode in ONE continuous `Single-Session` Gemini TTS request** with per-line emotional acting cues and explicit silence pauses between lines (`... [2s pause] ...`), then split cleanly into individual WAV files via `ffmpeg silencedetect`. This locks 100% identical vocal cords & Arabic dialect while preserving distinct per-line emotions & pacing!


### Rule #33 — ZERO `atempo` Time-Stretching on LTX 2.5 Dialogue WAVs
- **NEVER apply FFmpeg `atempo` (`> 1.0`) to any dialogue WAV fed into `LTX 2.5 A2Vid`!** Time-stretching creates metallic phase-vocoder artifacts ("نغمشة") and smears consonant transients, breaking lip-sync even when the actor's gestures and reactions are right.
- Always keep dialogue audio at **`tempo = 1.00` RAW** (natural unstretched speech generated at a crisp natural pace so the full line fits comfortably inside `<= 8.0s` without cutting the scene or distorting the voice!).


### Rule #34 — Arabic Dialogue on `LTX 2.5 A2Vid` (Optimal MCU Framing, Active Prompting & Cinematic Cutaways)
- **Active Speaking Prompts ONLY:** NEVER use damping words (`Locked`, `calmly`, `resting`, `still`) in dialogue prompts — they suppress jaw/lip articulation. Always use active speaking verbs + natural gesture phrasing (e.g., `Measured authoritative medium close-up... speaks firmly and evenly in Arabic`).
- **Balanced LTX-2.5 Guidance Lock:** Pass explicit `--seed`, keep `videoCfgScale = 3.0` (locks camera against unwanted zoom drift), `a2vGuidanceScale = 3.0–4.0`, and `+0.25s` Audio VAE WAV tail (prevents end-of-clip static snow).
- **Medium Close-Up (`MCU`) + Reaction Cutaways for Fast Arabic Dialogue:** Because `LTX 2.5 A2Vid` tracks vowel rhythm better than rapid Arabic consonant clusters, prefer **Medium Close-Ups with natural hand/body energy** (never extreme 50% mouth close-ups on fast Arabic lines, which magnify micro-viseme misses). For long (`> 6s`) or dense Arabic monologues, cut naturally to a **listener Reaction Shot** or **Over-the-Shoulder (`OTS`)** mid-speech like real Hollywood cinema.
- **Mandatory Director Video Inspection:** NEVER rely solely on automated QC scores (`syncRating`) — the Director MUST visually watch and hear every rendered dialogue clip before presenting it.


### Rule #35 — Battle-Tested 100% LTX 2.5 Dialogue Lip-Sync Prompt Recipe (`<= 80` Words, ZERO Mood Words!)
Proven 100% lip-sync formula for EVERY on-camera dialogue shot in `LTX 2.5 A2Vid`:
1. **First-Frame Image (`Flux`):** `Medium close-up at eye level`, face turned toward camera (only slightly angled — never steep 3/4 profile), **`his/her lips closed`** (NOT `"lips parted"`!), clean explicit hand geometry, `1344×768` (`16:9`).
2. **LTX 2.5 Video Prompt (`<= 80` words, ZERO mood adjectives like `thriller`, `authoritative`, `tense`, `calmly`, and ZERO quoted dialogue text):**
   - Camera lock: `Medium close-up. The camera holds steady.`
   - Positive speaker lock: `This is active, on-camera speaking in his/her own voice.` + `He/She is the only person speaking.`
   - Steady head toward camera: `The [character] keeps his/her head steady toward the camera.`
   - Explicit physical mouth/jaw mechanics: `His/Her mouth articulates every spoken syllable; his/her jaw moves naturally and his/her lips open, close and change shape with the audible speech.`
   - Clean cinema ending (no smile, no freeze): `After the final word his/her lips close and he/she holds his/her gaze.`
   - Mandatory LTX audio tag: `Sound: quiet room hum.`
3. **Engine Parameters & 24fps Verification Gate:** `1344×768` HD Medium Close-Up (head down to chest — never overly tight 70% head crop!) on H100, locked RAW voice (`tempo=1.00`, **exact `400ms` measured onset** — never double-delayed!), **`imageStrength = 0.75`** (unlocks closed-lip Frame 0 immediately at `400ms` while keeping 100% identity!), `videoCfgScale = 3.0`, `a2vGuidanceScale = 3.5`. ALWAYS run a `24fps` frame-by-frame audio-vs-mouth onset check (`mouth_onset - audio_onset <= 120ms`) before presenting!

### Rule #36 — Character LoRA + Walking & Talking Arabic Lip-Sync (Battle-Tested & LOCKED!)
When combining a trained **`LTX-2.5` Character LoRA (`rank=64`, `attn1+attn2+ff.net`)** with **`A2V` Arabic Lip-Sync** (zero luck, 100% deterministic):
1. **Mandatory 2-Step Closed-Lip Frame 0 (Eliminates 50/50 Onset Luck):** NEVER run pure Text-to-Video `A2V` (`firstFramePath: null`) for dialogue! Always auto-generate a `1344×768` **Closed-Lip Frame 0** (`lips completely closed`) from the character's Passport Anchor via **`Qwen-Image-Edit-2511` (`Apache 2.0`)**, and pass it with **`imageStrength = 0.75`** so `f00..f08` stay closed and the mouth snaps open on the exact `400ms` audio onset (`f10`).
2. **LoRA Strength Split (CRITICAL):** NEVER run a closed-mouth/smiling Character LoRA at `loraStrength = 1.0` during `A2V` dialogue — it clamps the jaw! Use **`loraStrength = 0.65`** for dialogue/Lip-Sync shots (preserves 100% face identity while freeing the jaw & lips for `audio_to_video_attn`), and **`loraStrength = 1.0`** for silent/B-roll/walking shots.
3. **Constant Camera-to-Subject Distance (`1344×768` HD):** In walking-and-talking shots, always enforce **`constant fixed distance between camera and subject (do NOT let the subject walk closer into the lens or crop the top of his/her head)`**, paired with Rule #35's exact physical mouth/jaw clauses, `a2vGuidanceScale = 3.5`, `videoCfgScale = 3.0`, and **stereo `48kHz` WAV** (`-ac 2 -ar 48000`).
4. **Clean Speech Ending (Zero Post-Speech Mouth Twitch):** Strip leading & trailing silence/breath (`silenceremove=start_periods=1:start_threshold=-40dB:detection=peak,areverse,silenceremove=start_periods=1:start_threshold=-38dB:detection=peak,areverse`), pad exact `400ms` onset, and end cleanly at **`speech_end + 0.35s`**.
