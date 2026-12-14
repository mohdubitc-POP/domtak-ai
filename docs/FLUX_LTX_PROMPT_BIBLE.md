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

---

## 6. قواعد حماية العينين وثبات الوجه والشعر (Eye & Identity Lock Rules — إلزامية)
1. **السبب التقني لضرب العينين عند سحب الكاميرا (`Pull-Back`) والحل الإلزامي:**
   - في `LTX 2.5 Two-Stage`، المرحلة الأولى تعمل بنصف الدقة ثم `x2 Spatial Upscaler`. على دقة `768×448` تعمل المرحلة الأولى على `384×224` فقط (والـ VAE يضغطها `8×`)، فإذا بعدت الكاميرا يصبح حجم العين أقل من `1px` في الـ latent فتضرب حتماً.
   - **الحل 1 (دقة الإنتاج الدنيا عند سحب الكاميرا):** أي لقطة فيها سحب كاميرا (`Pull-Back`) تُولَّد بدقة لا تقل عن **`1280×704`** (أو `1152×640`) على `H100` بحيث تكون المرحلة الأولى `640×352` (3 أضعاف عدد بكسلات العين) مع سحب تدريجي متحكم به (`chest-up → waist-up`) وليس قفزة لجسم بعيد صغير.
   - **الحل 2 (تثبيت نفس الوجه والشعر والبدلة 100% عبر `FLUX.1-Kontext-dev`):** يُمنع توليد زاوية ثانية لنفس المطرب من نص فقط (`Text-to-Image`). جميع الزوايا المتوسطة والجانبية والـ Pull-Back تُولَّد عبر **`FLUX.1-Kontext-dev`** (Image-to-Image Edit) انطلاقاً من **الصورة المرجعية الأم (`Master Reference Portrait`)** — فيبقى الشعر واللحية والوجه والبدلة مطابقين `100%`.

---

## 7. قواعد سينا الإخراجية المعتمدة (Rules #37–#39 — إلزامية في كل كليب)
1. **Rule #37 — صورة اللبس المرجعية الموحّدة (`Master Outfit Reference` لكل فصل):**
   - يُمنع توليد مشاهد متعددة من صورة وجه بلبس مختلف! يجب أولاً توليد واعتماد **صورة مرجعية واحدة للبس الكامل** (مثلاً: ثوب سعودي بياقة صينية بدون طربوشة + شماغ أحمر وأبيض بمزراب خليجي حاد وطرف مرمي على الكتف + حذاء محدد)، ثم تُولَّد جميع صور المشاهد اللاحقة انطلاقاً من **نفس صورة اللبس المرجعية** لمنع أي تبدّل (مثل تحول الثوب السعودي لإماراتي أو تبدّل لون البنطلون).
2. **Rule #38 — تزامن الصوت (`350–450ms` Onset) وكادر الغناء القريب:**
   - كل لقطة غنائية يجب أن يبدأ فيها الصوت بعد **`350–450ms`** فقط من بداية اللقطة (ممنوع أكثر من ثانية صمت في أول اللقطة لأن ذلك يجمّد الفك والابتسامة!).
   - كل لقطة غنائية يجب أن تكون بكادر **قريب أو متوسط (`Chest-Up` أو `Waist-Up`)** — ممنوع الكادر البعيد (`Full-Body`) أثناء الغناء لضمان دقة الليب سينك والعيون.
3. **Rule #39 — دقة الإكسسوارات والطيّات الثقافية + منع النفي بالبرومبت الإيجابي:**
   - **ممنوع كتابة `NO ...` أو `WITHOUT ...` داخل البرومبت الإيجابي** (لأن موديلات `Qwen/FLUX` تقرأ الكلمة وترسمها — مثل `NO tassel` ترسم خيطاً أسود!). اوصف دائماً ما تريده فقط بشكل إيجابي (`smooth plain white front placket`, `clear uncovered warm hazel eyes`, `smooth flat rounded crown under black double agal`).
4. **Rule #40 — قفل الفم في المشاهد الصامتة (`isLipSync: false`):**
   - أي مشهد موسيقي صامت فيه وجه قريب يُمرّر له ملف صمت رقمي حقيقي (`anullsrc` 48kHz) أو وصف إيجابي `keeping his lips gently closed in a calm smile` لمنع أي حركة شفاه وهمية.
5. **Rule #41 — حماية الليب سينك من التصفيق وجدار الصوت (`Noise-Gated -14 LUFS` + منع `clapping`):**
   - **ممنوع الجمع بين `clapping` (التصفيق) أو الابتسامة العريضة وبين لقطة الغناء (`isLipSync: true`)** لأن التصفيق يجمّد الفك على ابتسامة ثابتة. التصفيق للخلفية أو اللقطات الصامتة فقط.
   - قبل إرسال أي `vocalStem` لـ `LTX-2.5`، يُمرَّر على **Noise Gate خفيف (`agate`) + `loudnorm -14 LUFS`** على `leadVocal` الصافي للحفاظ على فواصل صمت واضحة بين كل كلمة ومقطع!
6. **Rule #42 — ثبات الإيدين (`Bare Unadorned Hands`) والكوريوجرافي المحدد:**
   - صورة اللبس المرجعية تكون **`Waist-Up`** لتثبيت شكل الإيدين (`bare unadorned hands` لمنع ظهور خواتم أو ساعات عشوائية بين اللقطات).
   - في لقطات الرقص والأداء، نحدد **رقصة وحركة إيدين واضحة ومحددة + تعابير وجه وابتسامات حيوية** بدل الأوصاف العامة المتكررة.
   - **الحل 3 (حماية العينين بعد التوليد — `CodeFormer` / `FaceDetailer` Pass):** لأي لقطة `Pull-Back` أو `Medium-Wide` فيها وجه ظاهر، يمر الفيديو بعد `LTX 2.5` على فلتر **`CodeFormer` (`fidelity=0.75`)** لتثبيت حدة العينين وتطابق الملامح إطاراً بإطار بدون ذوبان.
   - **الحل 4 (`Artist LoRA`):** للفنانين المعتمدين في DomTak Pro، تدريب **`LTX-dev Visual Character LoRA`** (~1,500 خطوة) يضمن ثبات الهوية عبر كامل الحفلة.
2. **قاعدة المسرح الواسع جداً (`Full Arena Wide Shot`):**
   - عندما تكون الكاميرا على بُعد عشرات الأمتار (مسرح كامل + آلاف الجمهور)، يُصوَّر المطرب **من الخلف (`Back-View`) أو كـ `Rim-Lit Silhouette`**، ونضع كلمة **`DOMTAK`** واضحة عالية فوق المسرح بدون أي عائق أمامها.
3. **قاعدة الـ Pre-Roll للسينك (`1.5s–2.0s`):**
   - إدخال `1.5–2.0` ثانية صوت قبل بداية الجملة الغنائية ثم قصها بـ `FFmpeg` ليكون الـ Lip-Sync مشدوداً من الإطار الأول.
4. **قاعدة اتجاه المسرح والجمهور (Concert Spatial Geometry Rule — ممنوع الجمهور خلف ظهر المطرب!):**
   - **في اللقطات الأمامية للمطرب (`Front-Facing Close-Up / Medium`):** الخلفية تكون حصراً **المسرح، أعمدة الإضاءة، الفرقة الموسيقية، وشاشة `DOMTAK`** — ويُمنع منعاً باتاً وضع الجمهور خلف ظهر المطرب! (الجمهور يكون أمام الكاميرا أو رؤوسه في أسفل المقدمة فقط `foreground` موجّهة نحو المطرب).
   - **في اللقطات العكسية نحو الجمهور (`Reverse / Over-the-Shoulder`):** الكاميرا تكون خلف/بجانب المطرب وهو يغني **موجّهاً وجهه نحو الجمهور** الموجود أمامه.
5. **قاعدة هدوء الفريم الأول وانفعالات المولّد (Calm First-Frame & Audio-Driven Emotion Rule):**
   - في صورة الفريم الأول (`Flux` / `Kontext`)، تكون وقفة المطرب **هادئة وطبيعية** (لا إيد بالجيبة، ولا إيد مرفوعة ومتجمدة بالهواء!)؛ لأن الانفعالات الحقيقية وحركة الإيدين والوجه والجسد تأتي بشكل طبيعي ومنسجم من **مولّد الفيديو (`LTX 2.5 A2Vid`)** نفسه استجابةً لصوت الغناء!
   - وتُستخدم **لقطات طويلة متصلة (`8–10` ثوانٍ)** أو ربط آخر فريم بأول فريم (`Frame Chaining`) بدلاً من التقطيع المكرر كل 5 ثوانٍ، مع تقطيع ذكي على **الآلة التي تعزف فعلياً** (جيتار، طبلة، درون) بدون تكرار.
