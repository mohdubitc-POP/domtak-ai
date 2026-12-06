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

## Phase 2 — Production PostgreSQL, Cloud Storage & GCP Launch `[ ]`
- [ ] استبدال محرك التشغيل المحلي بـ **PostgreSQL (`pg` Connection Pool)** على **GCP Cloud SQL**.
- [ ] تفعيل **Signed Upload URLs** للرفع المباشر من المتصفح إلى **GCS / Cloudflare R2** (تخزين دائم + Edge CDN عالمي).
- [ ] ربط **GCP Transcoder API** لمعالجة الفيديوهات الكبيرة تلقائياً إلى `1080p / 720p / 480p / Audio-Only HLS`.
- [ ] ضبط **محرك سياسة الإعلانات (Ad Policy Engine):** تحديد التكرار (Frequency Cap)، قواعد التخطي، والاستهداف الدقيق حسب الدولة والباقة.
- [ ] النشر الفعلي الأول على **GCP Cloud Run** (الدمام `me-central2` أو الدوحة `me-central1` + أوروبا) وربط الدومين `domtak.ai`.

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

## Engineering Log (سجل التحديثات)
- **2026-12-06 (Content Categories & Label Roster Artist Pages):** إضافة تصنيفات المحتوى القياسية (`Music Video / Official Audio / Virtual Live / Beats & Soundtrack / Podcast`) في قاعدة البيانات (`SQLite` + `PostgreSQL`) ونموذج الرفع وصفحات الفنانين، وإضافة بطاقات إدارة صفحات فناني الليبل مع زرين مباشرين (`رفع محتوى للفنان` و`فتح صفحة الفنان`).
- **2026-12-06 (Creator Studio — Analytics, Countries & Wallet):** ترقية استوديو الكرييتور إلى ستاندرد YouTube Studio + Spotify for Artists بـ 4 تبويبات: الإحصائيات (صوت vs فيديو vs وضع السيارة + توزيع الدول + سجل أحدث المستمعين والمشاهدين)، المحفظة والسحب، رفع الإصدارات وتوزيع الحصص، والروستر.
- **2026-12-06 (Global Video vs Audio Card Standard + Auto Background Audio):** تطبيق ستاندرد YouTube لكروت الفيديو (`16:9` + زر Play بالمنتصف + معاينة فيديو صامتة حية عند الـ Hover) وستاندرد Spotify لكروت الصوت (`1:1`)، مع تحويل تلقائي للبث الصوتي فقط عند قفل الشاشة أو الانتقال للخلفية (`visibilitychange`).
- **2026-12-06 (Strict Audio vs Video Separation):** فصل تام بين تجربة الصوت (Spotify) وتجربة الفيديو (YouTube Watch Page تفتح مباشرة من قسم الفيديو بدون زر تبديل عشوائي، مع تحويل تلقائي للصوت في وضع السيارة)، وإزالة الإعلانات العشوائية لحين بناء محرك سياسة الإعلانات بالذكاء الاصطناعي في Phase 2.
- **2026-12-06 (YouTube Watch Standard + Hashtags):** بناء صفحة مشاهدة فيديو بعمودين على المعيار العالمي ليوتيوب (فيديو HLS ABR + هاشتاجات قابلة للضغط + شريط جانبي للفيديوهات المقترحة بنفس الستايل + بقاء الـ Main Header ظاهراً وزر عودة للرئيسية).
- **2026-12-06 (UI/UX Polish):** توحيد الخط العربي/الإنجليزي (`IBM Plex Sans Arabic` + `Plus Jakarta Sans`) على جميع العناصر والـ Drop Menus والـ Selects، توحيد ستايل القوائم المنسدلة الداكنة مع إغلاق تلقائي عند الضغط خارجها، وضبط `RTL/LTR` في تسجيل الدخول والمشغل السفلي.
- **2026-12-06:** إتمام **Phase 1** بالكامل، تجهيز محتوى صوت/فيديو حقيقي بـ HLS ABR، وإنشاء ورفع الريبو الرسمي `mohdubitc-POP/domtak-ai` واعتماد `ROADMAP.md`.
