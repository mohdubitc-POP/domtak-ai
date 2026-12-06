# DomTak.ai (دُم تَك.ai) — Official Engineering Roadmap

> **القاعدة الذهبية للمشروع:** كل ميزة وتعديل يتم تنفيذه وفق مراحل هذا الملف بالترتيب، ويُحدَّث هنا مع كل Commit على GitHub.

**حالة المراحل:** `[x]` منجز • `[/]` قيد التنفيذ • `[ ]` مخطط

---

## Phase 1 — Core Platform MVP & 3-Portal Architecture `[x]`
- [x] **البوابة 1 — تطبيق المستمعين (Consumer App `/`):**
  - [x] تصميم نظيف (دمج Spotify + YouTube) مع Main Header كامل، خلفية Mosaic، وكروت أغاني 1:1 نظيفة.
  - [x] تعريب 100% شامل (`عربي RTL` / `إنجليزي LTR`) مع لوجو ثنائي (`دُم تَك.ai` / `DomTak.ai`) وخط `IBM Plex Sans Arabic` + `Plus Jakarta Sans`.
  - [x] مشغل هجين (Audio-Only لوضع السيارة Car Mode + Full HD Video مع التبديل من نفس الثانية).
  - [x] قوائم تشغيل (`Playlists`)، متابعة (`Follow`)، إعجابات، تعليقات، وتسجيل خفيف للمستمعين.
  - [x] محتوى تجريبي حقيقي (أغاني كاملة بدون حقوق + فيديوهات HD معالجة بـ HLS).
- [x] **البوابة 2 — بوابة المحترفين وشركات الإنتاج (Pro Portal `/pro`):**
  - [x] تسجيل عالمي منفصل لـ `Pro Artist / AI Persona` و`Record Label`.
  - [x] معايير رفع قياسية: فحص تلقائي لصورة الكفر `1:1` (`1000×1000px+`)، نوع الإصدار (`Single/EP/Album`)، كود `ISRC`، ووسم `Explicit`.
  - [x] توزيع حصص الأرباح الاحترافي (`Royalty Splits` بمجموع 100%)، لوحة أرباح، وطلبات سحب (`Payouts`).
- [x] **البوابة 3 — بوابة المعلنين والـ API (Advertisers Portal `/ads`):**
  - [x] إطلاق حملات إعلانات صوت (للسيارة) وفيديو (Pre-Roll / Mid-Roll) مع رفع ملفات `MP3/MP4`.
  - [x] توليد `API Keys` + Endpoint حي للربط البرمجي (`GET /api/v1/ads/serve`) مع تسجيل Impressions وClicks.
  - [x] تشغيل إعلان Pre-Roll وMid-Roll (عند الثانية 8) للمستمع المجاني، وصفر إعلانات لمشتركي `دُم تَك+`.
- [x] **البنية التحتية الأساسية:**
  - [x] بث تكيفي حقيقي **HLS Adaptive Bitrate (`720p` + `480p` + Car-Mode Audio)** + `hls.js`.
  - [x] جلسات آمنة **Stateless JWT (`HS256`)** + منع تكرار الملفات (`SHA-256`).
  - [x] مخطط **PostgreSQL** الكامل (`server/src/schema.postgres.sql`) + `Dockerfile` + `deploy-gcp.sh`.
  - [x] إنشاء ورفع ريبو GitHub الرسمي: `https://github.com/mohdubitc-POP/domtak-ai`.

---

## Phase 2 — Production PostgreSQL, Cloud Storage & GCP Launch `[/]`
- [x] إنشاء مشروع GCP مستقل باسم **`ubitcbro-domtak`** + Storage Bucket **`gs://ubitcbro-domtak-media`** في `us-central1`.
- [x] إنشاء قاعدة بيانات معزولة **`domtak`** + مستخدم **`domtak_user`** على `ubitcbro-db` (بدون أي تعديل على مواصفات السيرفر أو قواعد البيانات الأخرى).
- [x] النشر الفعلي الأول على **GCP Cloud Run** (`us-central1`, Scale-to-Zero `--min-instances=0`, `512Mi`, `1 vCPU`): `https://domtak-708797359588.us-central1.run.app`.
- [ ] نقل مشروع `ubitcbro-domtak` تحت Organization `926560621932` (بصلاحية Org Admin) لربط Cloud SQL Unix Socket مع قاعدة `domtak` في PostgreSQL.
- [ ] تفعيل **Signed Upload URLs** للرفع المباشر إلى `gs://ubitcbro-domtak-media` + **GCP Transcoder API**.
- [ ] بناء **محرك سياسة الإعلانات بالذكاء الاصطناعي (AI Ad Policy Engine)**.
- [ ] التسجيل الرسمي كـ **US ISRC Manager** عبر **US ISRC Agency / RIAA (`isrc@riaa.com` / `usisrc.org`)** للشركة الأمريكية، ثم ربط `ISRC_COUNTRY_CODE=US` و `ISRC_REGISTRANT_CODE` في متغيرات السيرفر لتوليد أرقام ISRC رسمية عالمياً (`ISO 3901`) تلقائياً لكل إصدار.
- [x] ربط الدومين الرسمي `domtak.ai` و `www.domtak.ai` مباشرة على Cloud Run مع شهادة HTTPS SSL مجانية (صفر كلفة إضافية).

---

## Phase 3 — Live Payments & Creator Payouts (Stripe) `[ ]`
- [ ] ربط **Stripe Checkout + Webhooks** لاشتراكات `دُم تَك+ صوت ($2.99)` و`دُم تَك+ فيديو كامل ($4.99)`.
- [ ] تفعيل الدفع الحقيقي لـ **دعم الفنانين (Tips 90%)** و**التراخيص التجارية (Sync Licenses 85%)**.
- [ ] ربط **Stripe Connect** للتحقق التلقائي (`KYC/AML`) وتحويل أرباح الفنانين وشركات الإنتاج تلقائياً (Zero-Employee Payouts).

---

## Phase 4 — Identifai Partner Integration (Verification & Content Safety) `[ ]`
- [ ] ربط **Identifai API & Webhooks** مع `DomTak.ai` (استخدام أدوات Identifai الخاصة بفحص المحتوى والهوية).
- [ ] مزامنة شارات التوثيق تلقائياً: `Original AI Persona` • `Authorized Digital Twin (مع موافقة خطية)` • `Human Artist` • `Verified Label`.
- [ ] تفعيل وسم الشفافية الأوروبي التلقائي (**EU AI Act Art. 50 / C2PA Metadata**).

---

## Phase 5 — Native Mobile App (iOS / Android) + CarPlay & Android Auto `[ ]`
- [ ] بناء تطبيق الموبايل (**Flutter / React Native**) كـ **Reader App** (الاشتراكات عبر الويب لتجنب عمولة 30%).
- [ ] تكامل أصلي مع **Apple CarPlay** و**Android Auto** (بث مسار الصوت فقط + تحميل أوفلاين).

---

## Phase 6 — DomTak Live Stage (Virtual Live Concerts & Band Character Vault) `[ ]`
> **التوثيق التقني الكامل:** [docs/LIVE_STAGE.md](./docs/LIVE_STAGE.md)
- [ ] **Stage 1 — Live Foundation (`Live` vs `Record`):** دعم الحفلات المباشرة والمسجّلة، شات مباشر، هدايا ودعم حي (`Live Tips`)، تصويت الجمهور (`Live Poll`)، تذاكر VIP، وتوليد `RTMP / WHIP Stream Keys` مع تحويل تلقائي للـ Record (VOD) وتكلفة صفر وقت السكون (`Cloudflare Stream Live / GCP Live Stream API`).
- [ ] **Stage 2 — `Band Character Vault` & `Stem-Driven Sync`:** خزنة تثبيت شخصيات الفنان والفرقة (`.VRM/.GLB/MetaHuman` + `Identity-Locked Neural Avatars` + ربط IP مع Identifai)، وفصل المسارات (`Vocals / Drums / Band`) للتحكم اللحظي بالـ Lip-Sync والـ Beat-Sync والإضاءة.
- [ ] **Stage 3 — `DomTak Web Stage` + `Live Director Console`:** مسرح 3D جاهز داخل المتصفح (رندر على جهاز الكرييتور = صفر كلفة GPU) مع لوحة إخراج حية (`PERFORMING` / `CROWD BREAK` / `SING-ALONG` / `NEXT TRACK` + مايك تحويل صوت AI فوري + ردود AI بضغطة زر).
- [ ] **Stage 4 — `DomTak Pro Bridge` (Unreal / Unity / OBS SDK):** جسر WebSocket رسمي للاستوديوهات والليبلز لربط مسارح `Unreal MetaHuman` مباشرة مع تفاعل الجمهور على دُم تَك.

---

## Phase 7 — Content Ecosystem: `Taks (تَكّات)` + Behavior Engine, `AI Series` & `AI Originals` `[ ]`
> **التوثيق التقني الكامل:** [docs/CONTENT_ECOSYSTEM.md](./docs/CONTENT_ECOSYSTEM.md)
- [ ] **Stage 1 — `Taks (تَكّات)` (`9:16` Vertical Feed + Behavior Engine):** مشغّل مقاطع قصيرة عمودية + تتبع إشارات السلوك (`quick_skip / dwell_50 / complete_100 / replay_loop / like / share`) + خوارزمية توصية فورية (`80% مشابه لاهتمامك + 20% استكشاف`) + زر "شاهد العمل الكامل".
- [ ] **Stage 2 — `AI Series` (المسلسلات):** هيكلية `Series → Seasons → Episodes`، بوسترات طولية `2:3`، شريط "أكمل المشاهدة (`Continue Watching`)"، انتقال تلقائي للحلقة التالية، وإدارة المسلسلات في `/pro`.
- [ ] **Stage 3 — `AI Originals` (المحتوى غير الغنائي بالـ AI):** قسم مستقل للأفلام القصيرة، الكوميديا، الوثائقيات، البودكاست، وقصص الأطفال مع بوابة رفع موحّدة في `/pro`.
- [ ] **Stage 4 — `pgvector` Semantic Feed:** ترقية محرك توصيات `تَكّات` والمسلسلات بمتجهات التشابه داخل نفس `PostgreSQL` (`< 15ms` وصفر سيرفرات إضافية).

---

## Engineering Log (سجل التحديثات)
- **2026-12-06 (v2 Release — Tajawal, Dark/Light Mode, Taks, AI Series, AI Originals, AI Ad Engine & GCS/Postgres Ready):**
  - توحيد خط المنصة بالكامل على **تجوال (`Tajawal`)** بمقاسات مكبّرة مريحة للعربي و**`Plus Jakarta Sans`** للإنجليزي، وإضافة **الوضع الليلي والنهاري (`Dark / Light Mode`)**.
  - إطلاق قسم **`تَكّات (Taks)`** العمودي (`9:16`) مع العقل الذكي الخفي (`70/20/10 Smart Spacing`)، وقسم **`مسلسلات (AI Series)`** بمواسم متعددة (`Season 1 / 2`) و**"أكمل المشاهدة"**، وقسم **`عروض AI` غير الغنائية** (`Comedy Sketches` / `AI Documentary` / `Short Films` / `Podcasts`) + لوحة إدارتها الكاملة في `/pro`.
  - بناء **محرك الإعلانات الذكي (`adEngine.js`)** (فترة سماح 60 ثانية، تردد محترم، إعلانات صوتية فقط لوضع السيارة، وكشف نقاط انتقال المشاهد عبر FFmpeg) + محرك **المقترحات الذكية (`Up Next`)**.
  - تجهيز طبقة **PostgreSQL الآمنة (`postgres.js`, `max: 5`)** + **GCS V4 Signed Upload URLs (`storage.js`)** + عدّاد **`ISRC`** المربوط بالـ `ENV`، وتوثيق `docs/LIVE_STAGE.md` و`docs/CONTENT_ECOSYSTEM.md` و`docs/AI_BRAIN_AND_ADS_ENGINE.md`.
- **2026-12-06 (Content Ecosystem Docs — Taks, AI Series & AI Originals — Local Only):** اعتماد اسم **`تَكّات (Taks)`** للفيديوهات القصيرة وتوثيق المعمارية التقنية الكاملة لمحرك التوصية السلوكي (`Behavior Engine` + `pgvector`) وقسم المسلسلات (`AI Series`) والمحتوى غير الغنائي (`AI Originals`) في `docs/CONTENT_ECOSYSTEM.md` وإضافتها كـ **Phase 7** في `ROADMAP.md`.
- **2026-12-06 (Live Stage Architecture Docs + Tajawal Font Unification — Local Only):** اعتماد وتوثيق المعمارية التقنية الكاملة لنظام **DomTak Live Stage** في `docs/LIVE_STAGE.md` وإضافتها كـ **Phase 6** في `ROADMAP.md`؛ وتوحيد خط المنصة بالكامل على **تجوال (`Tajawal`)** للعربي و**`Plus Jakarta Sans`** للإنجليزي على جميع العناصر والأيقونات والأزرار (مبني محلياً فقط بانتظار إذن النشر).
- **2026-12-06 (GCP Cloud Run Live Launch):** إنشاء مشروع `ubitcbro-domtak` + Bucket `ubitcbro-domtak-media` + قاعدة `domtak` المعزولة على `ubitcbro-db`، ونشر خدمة `domtak` على Cloud Run (`us-central1`, Scale-to-Zero `min=0, max=3, 512Mi`) على الرابط المباشر `https://domtak-708797359588.us-central1.run.app`.
- **2026-12-06 (Content Categories & Label Roster Artist Pages):** إضافة تصنيفات المحتوى القياسية (`Music Video / Official Audio / Virtual Live / Beats & Soundtrack / Podcast`) في قاعدة البيانات (`SQLite` + `PostgreSQL`) ونموذج الرفع وصفحات الفنانين، وإضافة بطاقات إدارة صفحات فناني الليبل مع زرين مباشرين (`رفع محتوى للفنان` و`فتح صفحة الفنان`).
- **2026-12-06 (Creator Studio — Analytics, Countries & Wallet):** ترقية استوديو الكرييتور إلى ستاندرد YouTube Studio + Spotify for Artists بـ 4 تبويبات: الإحصائيات (صوت vs فيديو vs وضع السيارة + توزيع الدول + سجل أحدث المستمعين والمشاهدين)، المحفظة والسحب، رفع الإصدارات وتوزيع الحصص، والروستر.
- **2026-12-06 (Global Video vs Audio Card Standard + Auto Background Audio):** تطبيق ستاندرد YouTube لكروت الفيديو (`16:9` + زر Play بالمنتصف + معاينة فيديو صامتة حية عند الـ Hover) وستاندرد Spotify لكروت الصوت (`1:1`)، مع تحويل تلقائي للبث الصوتي فقط عند قفل الشاشة أو الانتقال للخلفية (`visibilitychange`).
- **2026-12-06 (Strict Audio vs Video Separation):** فصل تام بين تجربة الصوت (Spotify) وتجربة الفيديو (YouTube Watch Page تفتح مباشرة من قسم الفيديو بدون زر تبديل عشوائي، مع تحويل تلقائي للصوت في وضع السيارة)، وإزالة الإعلانات العشوائية لحين بناء محرك سياسة الإعلانات بالذكاء الاصطناعي في Phase 2.
- **2026-12-06 (YouTube Watch Standard + Hashtags):** بناء صفحة مشاهدة فيديو بعمودين على المعيار العالمي ليوتيوب (فيديو HLS ABR + هاشتاجات قابلة للضغط + شريط جانبي للفيديوهات المقترحة بنفس الستايل + بقاء الـ Main Header ظاهراً وزر عودة للرئيسية).
- **2026-12-06 (UI/UX Polish):** توحيد الخط العربي/الإنجليزي (`IBM Plex Sans Arabic` + `Plus Jakarta Sans`) على جميع العناصر والـ Drop Menus والـ Selects، توحيد ستايل القوائم المنسدلة الداكنة مع إغلاق تلقائي عند الضغط خارجها، وضبط `RTL/LTR` في تسجيل الدخول والمشغل السفلي.
- **2026-12-06:** إتمام **Phase 1** بالكامل، تجهيز محتوى صوت/فيديو حقيقي بـ HLS ABR، وإنشاء ورفع الريبو الرسمي `mohdubitc-POP/domtak-ai` واعتماد `ROADMAP.md`.
