# DomTak Content Ecosystem — `Taks (تَكّات)` + Behavior Engine, `AI Series` & `AI Originals`
> **المشروع:** DomTak.ai (دُم تَك.ai)  
> **النطاق:** توسيع دُم تَك من منصة موسيقى وفيديو إلى **منصة ترفيه AI شاملة** عبر 3 أعمدة جديدة:  
> 1. **تَكّات (`Taks`)** — فيديوهات قصيرة عمودية (`9:16`) مع محرك توصية ذكي يعتمد على سلوك المستخدم.  
> 2. **المسلسلات (`AI Series`)** — مسلسلات ومواسم وحلقات بواجهة Netflix/Shahid.  
> 3. **المحتوى غير الغنائي بالـ AI (`AI Originals`)** — أفلام قصيرة، كوميديا، وثائقيات، بودكاست، وأطفال.  
> **القاعدة الهندسية:** صفر سيرفرات إضافية أو كلفة ثابتة (`Scale-to-Zero` + الاعتماد على نفس قاعدة `PostgreSQL` في `ubitcbro-db`).

---

## 1. تَكّات (`Taks`) — الفيديوهات القصيرة (`9:16`) + محرك السلوك الذكي
- **الاسم في الواجهة:** **تَكّات** (عربي) / **`Taks`** (إنجليزي) — مستوحى من اسم المنصة (**دُم** = العمل الطويل، **تَك** = المقطع السريع).
- **الاسم التقني المحايد في الكود والداتابيز:** `short_video` (لتسهيل أي تعديل مستقبلي على التسمية بسطر واحد في `i18n.ts`).
- **التجربة:**
  - عرض عمودي كامل الشاشة (`9:16`) بالسحب للأعلى/الأسفل (`Swipe Feed`) مع تشغيل فوري (`HLS / MP4 Preload`).
  - زر مباشر **"شاهد العمل الكامل"** لربط أي `Tak` بأغنية كاملة، فيديو كليب، حلقة مسلسل، أو حفلة `Live Stage`.

### كيف يعمل محرك التوصية السلوكي (`Behavior-Based Recommendation Engine`)؟
بدون أي سيرفرات ML باهظة — يعمل مباشرة عبر تتبع **الإشارات الضمنية (`Implicit Behavior Signals`)** وتحديث بروفايل اهتمامات المستخدم لحظياً:

#### أ) أوزان إشارات السلوك (`Behavior Signal Weights`):
| السلوك (Event) | الوصف | الوزن (Score) |
| :--- | :--- | :---: |
| **`quick_skip`** | تخطّى المقطع خلال أقل من 2 ثانية | **`-3`** |
| **`dwell_50`** | وقف وشاهد أكثر من 50% من المقطع | **`+2`** |
| **`complete_100`** | شاهد المقطع كاملاً حتى النهاية | **`+4`** |
| **`replay_loop`** | أعاد مشاهدة المقطع أكثر من مرة *(أقوى إشارة)* | **`+6`** |
| **`like` / `save`** | إعجاب أو حفظ في المفضلة | **`+5`** |
| **`share` / `follow`** | مشاركة المقطع أو متابعة الصانع | **`+8`** |

#### ب) آلية الترتيب (على مرحلتين بتكلفة صفر):
1. **المرحلة 1 — `Tag & Category Affinity` (تعمل فوراً من اليوم الأول):**
   - كل `Tak` يحمل: `category`, `mood`, `language`, `tags[]`, `creator_id`.
   - مع كل سحبة، يحدّث النظام جدول `user_interest_weights` للمستخدم (أو للـ `session_id` إذا كان زائراً بدون حساب).
   - الـ API يبني دفعة الـ Feed التالية بقاعدة **80% مشابه لما توقف عنده المستخدم (`Exploitation`) + 20% محتوى جديد للاستكشاف (`Exploration`)** لمنع الملل.
2. **المرحلة 2 — `PostgreSQL pgvector Semantic Feed` (توسّع ذكي داخل نفس السيرفر):**
   - حفظ **Embedding Vector** لكل فيديو قصير (مشتق من العنوان، الوصف، التصنيف، الوسوم، واللغة).
   - حساب **User Taste Vector** كمتوسط مرجّح للمقاطع التي توقف عندها المستخدم.
   - جلب أقرب المقاطع المشابهة عبر **Cosine Similarity** داخل `PostgreSQL` خلال أقل من **15 ملّي ثانية** بدون أي سيرفر AI إضافي.

---

## 2. قسم المسلسلات (`AI Series`)
هيكلية متكاملة على معيار **Netflix / Shahid** لإنتاج وعرض المسلسلات المصنوعة بالـ AI:
- **الهيكل الهرمي للبيانات:**
  - **`series` (المسلسل):** عنوان، وصف، بوستر طولي `2:3`، غلاف عريض `16:9`، التصنيف (`دراما / خيال علمي / كوميديا / أنيميشن / تاريخي`)، اللغة، والشخصيات الافتراضية (`Cast` — قابلة للربط مع `Band Character Vault`).
  - **`seasons` (المواسم):** رقم الموسم، العنوان، سنة الإصدار.
  - **`episodes` (الحلقات):** رقم الحلقة، العنوان، المدة، رابط البث (`HLS ABR`)، حالة النشر (فوري أو مجدول).
- **تجربة المشاهد:**
  - كروت بوسترات طولية (`2:3`) وصفحة مسلسل منظّمة بالمواسم والحلقات.
  - شريط **"أكمل المشاهدة (`Continue Watching`)"** يحفظ الثانية الدقيقة لكل مستخدم (`watch_progress_sec`).
  - انتقال تلقائي للحلقة التالية (**`Auto-Next Episode`** بعد 5 ثوانٍ مع زر تخطي المقدمة مستقبلاً).
- **تجربة الصانع / الليبل في `/pro`:**
  - إنشاء مسلسل جديد، إضافة مواسم، رفع الحلقات بالترتيب، وربط كل حلقة بـ `Tak` ترويجي قصير.

---

## 3. قسم المحتوى غير الغنائي بالـ AI (`AI Originals / Non-Music`)
قسم مستقل وواضح عن الأغاني والموسيقى لعدم تشتيت المستمع، ويضم التصنيفات التالية:
- **أفلام قصيرة وسينما (`AI Cinema & Short Films`)**
- **كوميديا وسكيتشات (`AI Comedy & Skits`)**
- **وثائقيات وتاريخ (`AI Documentaries & History`)**
- **بودكاست وحوارات (`AI Podcasts & Talk`)**
- **قصص وأطفال (`AI Kids & Animation`)**
- **تعليم وتقنية (`AI Education & Tech`)**

---

## 4. بوابة الرفع الموحّدة في `/pro` (`Unified Creator Uploader`)
عند رفع أي عمل جديد في بوابة المحترفين وشركات الإنتاج (`/pro`)، يختار الكرييتور نوع العمل بوضوح:
1. **أغنية (`Audio`)** — كفر `1:1` + ملف صوتي (وضع السيارة وسبوتيفاي).
2. **فيديو كليب (`Music Video`)** — `16:9` HLS ABR.
3. **تَكّة قصيرة (`Taks` / `short_video`)** — `9:16` عمودي + وسوم + ربط اختياري بعمل كامل.
4. **حلقة مسلسل (`Series Episode`)** — اختيار المسلسل والموسم ورقم الحلقة.
5. **محتوى غير غنائي (`AI Originals`)** — فيلم قصير / كوميديا / وثائقي / بودكاست / أطفال.
6. **حفلة مباشرة (`Live Stage`)** — بث مباشر عبر `RTMP / WHIP` أو مسرح افتراضي.

---

## 5. الجداول المقترحة في PostgreSQL (`domtak` DB)
- `short_videos` (`id`, `creator_id`, `title`, `caption`, `video_url`, `hls_url`, `poster_url`, `category`, `mood`, `language`, `tags`, `linked_track_id`, `linked_episode_id`, `duration_sec`, `views`, `likes`, `replays`, `created_at`)
- `user_behavior_events` (`id`, `user_id`, `session_id`, `content_type`, `content_id`, `event_type`, `watch_ms`, `duration_ms`, `weight`, `created_at`)
- `user_interest_weights` (`user_key`, `dimension_type`, `dimension_value`, `score`, `updated_at`)
- `series` (`id`, `creator_id`, `title`, `description`, `poster_2x3_url`, `banner_16x9_url`, `genre`, `language`, `status`, `created_at`)
- `seasons` (`id`, `series_id`, `season_number`, `title`, `created_at`)
- `episodes` (`id`, `season_id`, `series_id`, `episode_number`, `title`, `description`, `video_url`, `hls_url`, `thumbnail_url`, `duration_sec`, `published_at`)
- `watch_progress` (`user_key`, `episode_id`, `progress_sec`, `completed`, `updated_at`)

---

## 6. مراحل التنفيذ (Execution Stages)
- **Stage 1 — `Taks (تَكّات)` Feed + Behavior Signal Tracking:** بناء تبويب `تَكّات` العمودي (`9:16`)، تسجيل إشارات السلوك (`quick_skip / dwell_50 / complete_100 / replay_loop / like / share`)، وخوارزمية الترتيب الذكي (`80/20 Affinity Feed`).
- **Stage 2 — `AI Series` (المسلسلات):** جداول `series / seasons / episodes / watch_progress`، واجهة البوسترات الطولية، صفحة المسلسل، **"أكمل المشاهدة"**، و**الانتقال التلقائي للحلقة التالية** + إدارة المسلسلات في `/pro`.
- **Stage 3 — `AI Originals` (المحتوى غير الغنائي):** تبويب وتصنيفات الأفلام القصيرة والكوميديا والوثائقيات والبودكاست والأطفال، وتحديث رافع المحتوى الموحّد في `/pro`.
- **Stage 4 — `pgvector` Semantic Recommendations:** تفعيل متجهات التشابه داخل `PostgreSQL` لرفع دقة توصيات `تَكّات` والمسلسلات والمحتوى غير الغنائي.
