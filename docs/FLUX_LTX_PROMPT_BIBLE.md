# DomTak Prompt Director — `Flux` & `LTX-2` Master Prompt Engine
> **الدور:** تحويل طلب الفنان البسيط (بالعربي أو الإنجليزي، مثل: *"مغني لابس أبيض على مسرح صحراوي بالليل مع عازف عود"*) تلقائياً إلى **برومتات إخراجية دقيقة** لكل من `Flux` (تثبيت الصور والزوايا) و`LTX-2` (تحريك الفيديو والـ Loops بدون تشويه الوجه).

---

## 1. القواعد الذهبية للمخرج التلقائي (`Prompt Compiler Rules`)

### أ) قواعد `Flux` (تثبيت المسرح والزوايا والشخصيات)
- **ممنوع:** كلمات الحشو العامة (`4k, 8k, masterpiece, ultra realistic, best quality`).
- **الترتيب القياسي:** `[نوع اللقطة والعدسة] + [الشخصية + اللبس الدقيق] + [الوضعية] + [نفس وصف المسرح والإضاءة] + [الأجواء والخامات]`.
- **قاعدة التطابق (`Stage Lock Block`):** يتم توليد فقرة واحدة ثابتة لوصف المسرح والإضاءة (`stageLock`) وتُحقن حرفياً في كل برومت للـ 3 زوايا (الواسعة + المغني + كل عازف بالفرقة) حتى لا تختلف الإضاءة أو الألوان أبداً بين الكاميرات.

### ب) قواعد `LTX-2` (حركة طبيعية 100% بدون تشويه الوجه)
- **فقرة سردية واحدة بالزمن الحاضر (`Single Present-Tense Narrative Paragraph`, 4–6 جمل)** — ممنوع القوائم المفصولة بفواصل.
- **الترتيب:** `حركة الكاميرا` ← `حركة الجسم خطوة بخطوة ببطء وانسيابية` ← `حركة الوجه/الشفايف` ← `حركة الإضاءة والدخان في الخلفية`.
- **للـ Seamless Loops (عازفي الفرقة — `First Frame = Last Frame`):**
  - كاميرا ثابتة تماماً (`locked-off tripod camera`).
  - حركة إيقاعية متكررة ومحدودة (`rhythmic strumming / steady drumming / gentle head nod`) بدون أي تغيير مفاجئ بالوضعية حتى يرجع آخر فريم لأول فريم بنعومة 100%.

---

## 2. قوالب `Stage Lock Blocks` الجاهزة

### 1) مسرح أرينا حديث (`Arena Neon`)
```text
polished black reflective concert stage floor, volumetric violet and cyan spotlights cutting through light atmospheric stage haze, massive curved LED backdrop displaying subtle glowing abstract soundwaves and faint "DOMTAK" branding, warm rim light on stage trusses, dark cheering crowd silhouettes in foreground
```

### 2) مسرح صحراوي ليلي (`Arabian Desert Night`)
```text
open-air luxury desert concert stage under a starry Arabian night sky, warm amber and deep gold uplighting illuminating carved sandstone arches and lantern-lit sand dunes, subtle rising incense haze, intimate seated and standing crowd silhouettes in foreground, warm cinematic rim lighting
```

### 3) مسرح رووف توب / مدينة (`Rooftop Skyline`)
```text
elevated modern rooftop concert deck overlooking a glowing night city skyline with soft bokeh skyscrapers, crisp white and electric blue LED light bars, sleek dark stage platform, gentle night breeze moving clothing slightly
```

---

## 3. قوالب `Flux` الجاهزة (تُحقن فيها المتغيرات تلقائياً)

### أ) صورة الماستر للمسرح (`Master Wide Stage`)
```text
Wide establishing concert photograph shot on ARRI Alexa 35 with a 24mm anamorphic lens. {STAGE_LOCK_BLOCK}. Center stage microphone stand illuminated by a key spotlight. Natural film grain, authentic concert photography, realistic lighting physics, sharp focus.
```

### ب) الفريم الأول للمغني بلبس الحفلة (`Singer First-Frame`)
```text
Medium close-up concert photograph shot on 50mm f/1.8 lens. {TRIGGER_WORD}, wearing {OUTFIT_DESCRIPTION}, standing at center stage holding a wireless handheld microphone near their mouth, charismatic natural expression. Behind them: {STAGE_LOCK_BLOCK}. Natural skin texture, realistic light sheen under stage spots, crisp rim light on hair and shoulders.
```

### ج) عازف الفرقة (`Backing Band Member` — Oud / Guitar / Drums / Keys)
```text
Medium concert photograph shot on 85mm f/2.0 lens. A stylish {INSTRUMENT_ROLE} musician wearing {BAND_OUTFIT}, positioned on the {STAGE_SIDE} side of the stage, hands naturally positioned on the {INSTRUMENT}. Same environment: {STAGE_LOCK_BLOCK}. Consistent color temperature and authentic live concert photography.
```

---

## 4. قوالب `LTX-2` الجاهزة (فقرة سردية واحدة بالزمن الحاضر)

### أ) المغني يمشي يمين/شمال ويغني (`Singer Walking & Singing` — مع `Vocal Stem`)
```text
A smooth handheld medium tracking shot follows {TRIGGER_WORD}, wearing {OUTFIT_DESCRIPTION}, as they sing expressively into a wireless microphone on stage. Starting slightly {START_SIDE} of center, the singer takes two slow, natural steps toward the {END_SIDE} while keeping natural eye contact with the audience and gesturing gently with their free hand in rhythm with the vocal melody. Their lips, jaw, and facial expressions move naturally in sync with the singing. In the background, {STAGE_LOCK_BLOCK} shifts subtly with slow sweeping spotlight beams and rising haze. Steady camera motion, natural fabric physics, consistent facial likeness throughout.
```

### ب) وقفة التفاعل والكلام مع الجمهور (`Crowd Break / Live Talk`)
```text
A gentle dolly-in medium close-up captures {TRIGGER_WORD}, wearing {OUTFIT_DESCRIPTION}, walking calmly to center stage and pausing with a warm, genuine smile toward the crowd. They lower the microphone briefly to acknowledge the cheering audience, then raise it smoothly to speak directly to fans with natural head nods and expressive eyebrows. Behind them, {STAGE_LOCK_BLOCK} glows softly with warm ambient spotlights and subtle floating haze. Natural micro-expressions, steady framing, consistent facial identity.
```

### ج) حلقة عزف الفرقة بدون قطشة (`Band Seamless Loop` — `First Frame = Last Frame`)
```text
A locked-off tripod medium shot captures the {INSTRUMENT_ROLE} musician performing steadily on stage. Their hands move in a smooth, rhythmic, repeating playing motion on the {INSTRUMENT} while their shoulders and head sway gently in time with the beat. In the background, {STAGE_LOCK_BLOCK} shimmers softly with subtle light beams through haze, with zero sudden camera movement or drastic posture shifts, returning seamlessly to the starting pose.
```

---

## 5. مثال التحويل التلقائي (من جملة بسيطة → إخراج كامل)
- **مدخل الفنان البسيط:** *"مغني لابس أبيض على مسرح صحراوي بالليل، يغني بإحساس مع عازف عود."*
- **المخرج التلقائي يختار تلقائياً:**
  - `STAGE_LOCK_BLOCK` ← `Arabian Desert Night`
  - `OUTFIT_DESCRIPTION` ← `a modern ivory tailored linen jacket over a crisp white shirt`
  - `INSTRUMENT_ROLE` ← `Arabic oud player`
  - ويولّد برومتات `Flux` + `LTX-2` المتطابقة 100% بدون ما الفنان يكتب حرف برومت واحد!
