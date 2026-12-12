# DomTak.ai — Official Song Cover & Visual Styles Library (مكتبة ستايلات أغلفة الأغاني)

> **Rule / القاعدة الذهبية:**
> كل ستايل بصري ينجح ويتم اعتماده على مولّدنا الخاص (**DomTak Modal Engine**) يُحفظ هنا مع **صورته المرجعية الدائمة** في `docs/style-references/` + **وصفة البرومبت الجاهزة للتكرار** (`Prompt Recipe`) وإعدادات التوليد الدقيقة.

---

## Style #01 — Oil-Over-Photo Sculpted Relief (الرسم الزيتي البارز فوق الصورة الواقعية) ⭐ Approved Signature Style
- **Style ID:** `dt_style_01_oil_over_photo_relief`
- **Reference Image:** `docs/style-references/style_01_oil_over_photo_relief.png`
- **Generated On:** DomTak Modal Engine (`klein-4b`, `1280×704`, `steps: 4`, `seed: 774208`)
- **Visual DNA:**
  - **Faces & Skin:** Smooth, sculpted, hyper-realistic human skin with glossy electric-blue/cobalt rim light & warm amber highlights (zero cartoon distortion on faces).
  - **Clothing & Props:** Thick glossy tactile sculpted oil-paint impasto ridges layered directly over real woven/embroidered textile folds.
  - **Background:** Warm glowing sunset amber-orange gradient melting into a modern collage of overlapping translucent geometric squares (amber, electric-cyan, cobalt-blue, crimson).
  - **Optional Audio Accent:** Subtle soft glowing translucent white-blue audio equalizer bars floating across the bottom edge.
- **Best For:** Arabic Fusion, Afro-Arab, Oud/Oriental Chill, Modern Tarab, Smart TV Album Visualizers, Featured Hero Covers.
- **Reusable Prompt Template:**
  ```text
  Painterly photorealistic 3D-sculpted oil-paint overpainting over editorial studio photography, {ASPECT_RATIO} 4K art. Hybrid technique: smooth glossy hyper-realistic human skin with dramatic electric-blue and warm amber rim lighting, combined with thick tactile sculpted impasto oil-paint relief brushstrokes layered directly over richly patterned fabric clothing. {SUBJECT_AND_POSE_DESCRIPTION}, playing {INSTRUMENT_OR_ACTION}. Background: warm glowing sunset amber-orange gradient fading into a modern abstract geometric collage of varied small and medium overlapping translucent squares in amber, orange, electric-cyan, cobalt-blue, and crimson. Subtle soft glowing white-blue translucent audio equalizer bars floating horizontally near the lower foreground. High-contrast cinematic studio glow, glossy oil-over-photo relief finish, zero text, no letters, no watermark.
  ```

---

## Style #02 — Afrofuturist Editorial Hyper-Realism over Geometric Mosaic (واقعية سينمائية فائقة فوق خلفية هندسية)
- **Style ID:** `dt_style_02_afrofuturist_hyperreal_mosaic`
- **Reference Image:** `docs/style-references/style_02_afrofuturist_hyperreal_mosaic.png`
- **Generated On:** DomTak Modal Engine (`klein-4b`, `1280×704`, `steps: 4`, `seed: 991420`)
- **Visual DNA:**
  - **Faces & Wardrobe:** Clean 85mm commercial studio photography — razor-sharp human pores, real woven fabric threads, glossy metallic accessories, neon-tinted reflective eyewear.
  - **Background:** Bold flat-modern vibrant color-block geometric mosaic (warm amber-orange to electric-cyan/cobalt blue).
- **Best For:** Pop, Khaliji Modern, Electronic/Synthwave, Artist Portraits, YouTube/DomTak Video Thumbnails, Editorial Spotlights.
- **Reusable Prompt Template:**
  ```text
  Hyper-realistic editorial studio photograph with Afrofuturist surreal color grading and stylized graphic mosaic backdrop, {ASPECT_RATIO} 8K commercial art photography. {SUBJECT_AND_POSE_DESCRIPTION}, smooth sculpted skin with dramatic cool electric-blue key light and warm orange rim light, hyper-detailed woven embroidered attire with tactile fabric threads and metallic studio accessories. Background ONLY: a bold flat-modern abstract geometric mosaic of glowing amber-orange, warm sunset-gold, electric-cyan, and deep blue overlapping squares. Subtle translucent white-and-cyan glowing audio equalizer bars along the bottom edge. Photorealistic human faces, crisp 85mm cinema lens clarity, ultra-saturated orange and cyan contrast, zero text, no letters, no watermark.
  ```

---

## Style #03 — Bold Pop-Art Color-Block Impasto (بوب آرت جريء بضربات ريشة بارزة)
- **Style ID:** `dt_style_03_bold_popart_impasto`
- **Reference Image:** `docs/style-references/style_03_bold_popart_impasto.png`
- **Generated On:** DomTak Modal Engine (`klein-4b`, `1280×704`, `steps: 4`, `seed: 202612`)
- **Visual DNA:**
  - **Full Frame:** Rich painterly oil-and-acrylic impasto brushstrokes across both characters and large vibrant geometric color blocks, hyper-saturated complementary palette.
- **Best For:** Indie, Festival Posters, Funk/Jazz Fusion, Energetic Taks 9:16 Covers, Playlist Art.
- **Reusable Prompt Template:**
  ```text
  Ultra-vibrant {ASPECT_RATIO} digital impasto pop-art painting in bold cyber-traditional fusion style. {SUBJECT_AND_POSE_DESCRIPTION}. Background: bold modern geometric mosaic of overlapping warm amber-orange, sunset-gold, electric-cyan, cobalt-blue, and crimson squares. Subtle glowing white-and-cyan audio equalizer bars across the lower foreground. Rich oil-and-digital impasto brushstrokes, hyper-saturated complementary orange and turquoise colors, dramatic rim lighting, museum-grade 4K art, zero text, no watermark.
  ```

---

## Recommended Aspect Ratios on DomTak Modal Engine
- **Video / Smart TV Widescreen Cover (16:9):** `width: 1280`, `height: 704`
- **Audio / Album / Playlist Square Cover (1:1):** `width: 1024`, `height: 1024`
- **Taks Vertical Cover (9:16):** `width: 704`, `height: 1280`

## Motion Visualizer & Beat-Synced Equalizer Rule (`$0.00` CPU FFmpeg / FFT)
- When generating a cover specifically for **DomTak Motion Visualizer** (turning an Audio track into an HD Video with a live beat-reactive equalizer), **omit static baked-in equalizer bars** from the image prompt (`clean lower foreground, no static waveform`) so DomTak's real-time beat-synced equalizer renders cleanly on top:
  1. `None` — غلاف نظيف بدون إيكولايزر
  2. `Bottom Beat Bars` — أعمدة طيف متوهجة بالأسفل تتحرك على الإيقاع والبيس
  3. `Circular Bass Pulse` — حلقة دائرية تنبض مع كل ضربة إيقاع
  4. `Minimal Mirror Wave` — موجة صوتية متماثلة أنيقة

