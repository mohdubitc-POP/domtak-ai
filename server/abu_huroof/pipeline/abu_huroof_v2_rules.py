"""أبو الحروف v2 — مسودة القواعد (قرارات محمد 15–16 أكتوبر: docs/ABU_HUROOF_RULES_v2_DRAFT_2026-10-15.md). جديد، ما بيلمس pipeline/abu_huroof.
  apply_line(full, text) ← سطر مشكّل كامل (تشكيل جيميناي «full») + النص الأصلي (لـ ة/ظ) ← نفس السطر بالقواعد.
  المبدأ: القواعد بس للأماكن اللي جيميناي فشل فيها؛ الباقي زي ما كتبه.
"""
import re

H = "ً-ْ"; F, D, K, SK, SH = "َ", "ُ", "ِ", "ْ", "ّ"
TAN = "ًٌٍ"
SUN = set("تثدذرزسشصضطظلن")
st = lambda w: re.sub(f"[{H}]", "", w)  # noqa: E731
DAL = ("كذب", "كذاب", "كذا", "خذ", "هذا", "هذه", "ذا", "ذهب", "ذيل", "ذبان", "ذباب", "ذراع", "ذقن", "نذل", "ذبح")
WAW_ROOT = {   # الواو الأصلية وحركتها (محمد)
    "واحد": F, "وئت": F, "وقت": F, "وگع": F, "وجع": F, "وحيد": F, "وحش": F, "وسط": F, "ودع": F, "وداع": F, "ولع": F, "ورا": F,
    "واخد": F, "وعد": F, "ورد": F, "وياك": F, "ويايا": F, "وياه": F, "وياها": F, "ويانا": F, "وياكم": F, "وياكو": F, "وياهم": F,
    "وئف": K, "وقف": K, "واءف": F, "وش": K, "وصل": K, "وگود": D, "وجود": D, "وعود": D,
    # فحص الـ20 أغنية (17 أكتوبر، محمد: «كل اللي بتحكيه صح»): الأشكال اللي فيها ألف بعد الواو ما كانت بتنمسك
    "واحش": F, "وائف": F, "واقف": F, "وطن": F,
    # الجولة التانية (17 أكتوبر)
    "وزن": F, "واجب": F, "واكل": F, "واگب": F, "وليف": F, "ولد": F}
WAW_EXACT = {"وهم": F, "وطن": F, "ويح": F, "واد": F, "واسى": F, "ودوني": F, "وداني": F, "وداه": F, "وديني": F, "ودتني": F,
             "وطني": F, "وطنا": F}   # كلمات كاملة (مش بداية): وَهْم، وَطَن، وَيْح، يا وَاد، وَدُّونِي
NOT_ROOT = {"وعدى", "وعدا", "وطنش", "وطنشت", "وطنشني", "وطنشتني"}   # و + عدّى (مش «وعد»)
WORDS = {"بينا": "بِينَّا", "بس": "بَسّ", "بئى": "بَئَى", "من": "مِن", "هوا": "هَوَا", "عليك": "عَلِيك", "عليكي": "عَلِيكِي", "عليه": "عَلِيه", "كأني": "كَإِنِّي", "كإني": "كَإِنِّي", "ف": "فِ", "لئاك": "لُئَاك", "ولئاك": "وِلُئَاك",
         "بلئاك": "بِلُئَاك", "بلئاه": "بِلُئَاه", "فگأة": "فَگْأَا", "فجأة": "فَگْأَا", "وفگأة": "وِفَگْأَا", "وفجأة": "وِفَگْأَا", "وانا": "وَانَا", "وأنا": "وَانَا", "أنا": "أَنَا",
         "گدا": "گِدّا", "جدا": "گِدّا", "لكن": "لَاكِن", "الي": "اِللِّي", "طب": "طَب", "عيني": "عِينِي", "الليل": "اِللِّيل", "منه": "مِنُّو", "عنه": "عَنُّو", "منك": "مِنَّك", "له": "لُو", "وله": "وِلُو", "ثم": "سُمَّا", "عند": "عَنْد", "عندك": "عَنْدَك", "عندي": "عَنْدِي", "عندنا": "عَنْدِنَا", "ياللي": "يَاللِّي", "يالي": "يَاللِّي",
         # فحص الـ20 أغنية (17 أكتوبر، محمد «كل اللي بتحكيه صح»): كلمات القاموس الغلط
         "أعلم": "أَعْلَم", "بتمناها": "بَتْمَنَّاهَا", "منين": "مِنِين", "لعبتي": "لِعْبِتِي", "بتجري": "بِتِگْرِي", "بتجذبني": "بِتِگْزِبْنِي", "بتجرى": "بِتِگْرِي", "وبيبهرونك": "وِبِيبْهَرُونَك",
         "أهو": "أَهُو", "اهو": "أَهُو", "حقك": "حَئَّك", "حقي": "حَئِّي", "حقه": "حَئُّو", "حقها": "حَئَّهَا", "حقنا": "حَئِّنَا", "حلف": "حِلِف", "أوقات": "أَوْئَات", "أهل": "أَهْل", "وأهل": "وِأَهْل", "رقم": "رَقَم", "رأم": "رَقَم", "رئم": "رَقَم",   # 24 أكتوبر محمد: «رقم» بالقاف الحقيقية (رقم واحد)
         "قلتهم": "ئُلِّتْهُم", "وأوقات": "وِأَوْئَات", "وأقولك": "وَاؤُلَّك", "واقولك": "وَاؤُلَّك",
         # حكم Claude من فحص الـ60 (16 أكتوبر، محمد: «إنت اللي تقارن»): الصوت صح والكاتب غلط
         "عيوني": "عُيُونِي", "عيونها": "عُيُونْهَا",   # عيونك/عيونه ← من الصوت بالسطر (مذكر/مؤنث، فحص الـ20)
         "أقولك": "أَؤُلَّك", "أقولها": "أَؤُلْهَا", "أقوله": "أَؤُلُّو",
         "قالك": "ئَلَّك", "قالتلي": "ئَلِتْلِي", "تقولي": "تِئُولِّي", "صحابي": "صِحَابِي", "الأول": "اِلْأَوِّل", "مطمن": "مِطَمِّن",
         "بقينا": "بَئِينَا", "دلع": "دَلَع", "قولي": "ئُولِّي", "بعيد": "بِعِيد", "واقفة": "وَاءْفَا"}   # له ← لُو (محمد، 16 أكتوبر)   # گِدّا بلا تنوين (محمد)؛ دَايْمًا وطَبْعًا بتنوين
ALA = {"عليك", "عليكي", "عليه", "عليها", "علينا", "عليهم", "عليكم", "عليكو", "عليا"}   # عَلَي… (محمد: ما في كسرة على اللام)
ALA_K = {"عليك", "عليكي", "عليه", "عليها", "علينا", "عليهم", "عليكم", "عليكو"}   # 8 نوفمبر محمد: «كلهم بالكسرة ما عدا عليا» ← عَلِيك، عَلِيه، عَلِينَا… · عليا (فوق مني) ← عَلَيَّا: فتحة على اللام، والياء شدة وفتحة
# 8 نوفمبر محمد: كأني ← كَإِنِّي (بالمصري؛ الفصحى كَأَنِّي، والكاتب لسا ما بيعرف الأغنية الفصحى) · «ف» لحالها حرف جر ← فِ
PHRASES = {"له إكفيا": "لُئَاك", "وئال حاگة": "وأئل حاگة"}
PAIRS = {("طيبة", "قلبك"): "طِيبِت", ("طيبة", "قلبي"): "طِيبِت", ("طيبة", "قلبه"): "طِيبِت", ("طيبة", "قلبها"): "طِيبِت"}   # الكلمة الأولى بعبارة (التانية بتمشي عادي): طِيبِت ئَلْبَك
KEEP = {"ده", "دي", "كده", "إيه", "ليه", "الله", "والله"}
LONG = "اوىي"


def chars(w):
    return re.findall(f"[^{H}][{H}]*", w)


SHORT_ROOT_TAIL = {"", "ه", "ك", "كي", "يا", "نا", "هم", "كم", "كو", "ها"}   # ورا/وش: بس مع ضمير (وَرَاه، وِشَّك) — مش وراحوا


import json as _json, os as _os
_NI = _os.path.join(_os.path.dirname(_os.path.abspath(__file__)), "..", "state", "ah_v2", "idafa", "out.json")
NOT_IDAFA = set(_json.load(open(_NI)).get("not_idafa", {})) if _os.path.exists(_NI) else set()   # (17 أكتوبر) ة + ال مش إضافة: ثانية الغفير، الجزمة الباتا — حكم Claude


def _kn(w, tail=False):
    w = st(w)
    for x, y in (("ث", "س"), ("ج", "گ"), ("ذ", "ز"), ("ظ", "ز"), ("ق", "ء")):
        w = w.replace(x, y)
    w = re.sub("[أإآئؤ]", "ء", w)
    return re.sub("[ةتاه]$", "", w) if tail else w


_NIK = {(_kn(k.split()[0], True), _kn(k.split()[1])) for k in NOT_IDAFA if len(k.split()) == 2}


def not_idafa(t1, t2):
    return bool(t1 and t2) and (_kn(t1, True), _kn(t2)) in _NIK


_TP = _os.path.join(_os.path.dirname(_os.path.abspath(__file__)), "..", "state", "ah_v2", "idafa", "taa_pairs_v1.json")
_TPD = _json.load(open(_TP)) if _os.path.exists(_TP) else {}   # (3 نوفمبر) ة + كلمة بلا «ال»: حكم المعنى وأذن محمد
TAA_TA, TAA_ALEF = set(_TPD.get("ta", [])), set(_TPD.get("alef", []))


_WV = _os.path.join(_os.path.dirname(_os.path.abspath(__file__)), "..", "state", "ah_v2", "wa_hamza_out.json")
WA_VERB1 = set(_json.load(open(_WV)).get("verb1", [])) if _os.path.exists(_WV) else {"وأنا"}   # (17 أكتوبر) و + أ ← وَا بس لأنا وأفعال المتكلم (وَاحْلِف)؛ الأسماء بهمزتها (وِأَهْل) — محمد


def alef_silent(ch, b, tb=""):
    """(17 أكتوبر، محمد: «بتنشال بس إذا ما بتنلفظ») العلامة: النص الأصلي — ألف بلا همزة (انت، اتفقنا، ابن) ← ما بتنلفظ؛
    بهمزة (أنا، إني، أضحك، أحبك) ← بتنلفظ والهمزة بتضل. بلا نص ← الشدة/السكون. (قبل:) شرط محمد (16 أكتوبر): الألف ما بتنلفظ ← الحرف اللي بعدها عليه شدة أو سكون (انْت، انِّي، اتَّفَئْنَا، اضْحَك)، أو «ال» التعريف (اللِّي، الدُّنْيَا).
    إذا الحرف اللي بعدها عليه حركة (أَنَا) ← الألف بتنلفظ والهمزة بتضل."""
    if b.startswith("ال") and tb[:1] not in ("أ", "إ", "آ"):
        return True
    if tb[:1] in ("أ", "إ", "آ"):
        return False
    if tb[:1] == "ا":
        return True
    return len(ch) > 1 and (SH in ch[1][1:] or SK in ch[1][1:])


def alef_restore(ch, tb):
    """الشرط مش متحقق والألف انشالت همزتها ← رجّع حرف النص الأصلي (أ/إ) بحركته."""
    if tb[:1] in ("أ", "إ") and ch and ch[0] == "ا":
        ch[0] = tb[0] + (F if tb[0] == "أ" else K)
    return ch


_RV = _os.path.join(_os.path.dirname(_os.path.abspath(__file__)), "..", "state", "ah_v2", "dict_reviewed_v1.json")
REV_WAW = {}   # (17 أكتوبر) الكلمات اللي مراجعة القاموس صلّحت واوها: حركة الواو حسب المراجعة (وِقْتِل عطف، وَاسْعَا أصلية)
if _os.path.exists(_RV):
    for _w, _f in _json.load(open(_RV)).get("fix", {}).items():
        _c = chars(_f)
        if _c and _c[0][0] == "و" and len(_c) > 1:
            _v = "".join(m for m in _c[0][1:] if m in (F, K, D))
            if _v:
                REV_WAW[st(_f)] = _v; REV_WAW[_w] = _v


def base_root(b):
    if b in NOT_ROOT:
        return None
    if b in WAW_EXACT:
        return b
    for r in sorted(WAW_ROOT, key=len, reverse=True):
        if r and b.startswith(r):
            if r in ("ورا", "وش") and b[len(r):] not in SHORT_ROOT_TAIL:
                continue
            return r
    return None


def fix_word(w, t, i, words, ttxt):
    """w: الكلمة المشكّلة · t: نفس الكلمة بالنص الأصلي (أو None) · i: مكانها بالسطر."""
    w = w.replace("ٲ", "أ").replace("ٳ", "إ").replace("ٱ", "ا").replace("ک", "ك").replace("ی", "ي").replace("پ", "ب")
    w = re.sub("[\u0591-\u05C7]", "", w)   # (17 أكتوبر، محمد «ok») حروف غريبة من جيميناي (فارسية/حركات عبرية) ← عربي.replace("ک", "ك").replace("ی", "ي")
    w = re.sub("[\u0591-\u05C7]", "", w)   # حروف غريبة من جيميناي (فارسية/حركات عبرية) ← عربي
    b = st(w)
    tws = ttxt.split() if ttxt else []
    if t and i + 1 < len(tws) and (st(t), st(tws[i + 1])) in PAIRS:   # عبارات بكلمتين (طيبة قلبك ← طِيبِت ئَلْبَك) — محمد
        return PAIRS[(st(t), st(tws[i + 1]))]
    if t and st(t) in WORDS:   # الكلمات الثابتة حسب الكلمة الأصلية (ثم ← سُمَّا)
        return WORDS[st(t)]
    if b in KEEP or b.lstrip("و") in KEEP:   # ما بتنلمس، بس آخر حرف بلا تشكيل (دَه، كِدَه، لِيه)
        c2 = chars(w)
        return "".join(c2[:-1]) + c2[-1][0] + (SH if SH in c2[-1] else "") if len(c2) > 1 else w
    if b in WORDS:
        return WORDS[b]
    ch = chars(w)
    if not ch:
        return w
    # ذ ← ز إلا الدال · ظ من النص الأصلي بترجع
    if "ذ" in b:
        stem = re.sub("^(و|ف|ب|ل|ك)?(ال)?", "", b)
        to = "د" if any(stem.startswith(d) for d in DAL) else "ز"
        ch = [to + c[1:] if c[0] == "ذ" else c for c in ch]
    if t and "ظ" in t and len(st(t)) == len(b):
        ch = [("ظ" + c[1:]) if (c[0] in "زض" and st(t)[k] == "ظ") else c for k, c in enumerate(ch)]
    tb = st(t) if t else ""
    # همزة القاف على كرسيها حسب الحركة قبلها: كسرة ← ئ · ضمة ← ؤ (بعد الفتحة زي ما هي) (يِئُول، تِئَرَّب، مِئَدَّر، فُؤْت)
    if tb and len(tb) == len(ch):
        for k in range(1, len(ch)):
            if tb[k] == "ق" and ch[k][0] in "أئؤء":
                pm = ch[k - 1][1:]
                own = ch[k][1:]
                seat = "ئ" if (K in pm or K in own) else "ؤ" if D in pm else ch[k][0]   # الكسرة بتغلب (قبلها أو عليها)؛ بعد الفتحة زي ما هي (بَئَابِل)
                ch[k] = seat + ch[k][1:]
    if b in ALA and len(ch) > 2:
        ch[1] = "ل" + (K if b in ALA_K else F)
    # القاف بأول الكلمة (أو بعد و/ب/ف/ل/ال) ← ئ + حركتها (قرار 4 أكتوبر): ؤُلْت/أَبْل ← ئُلْت/ئَبْل
    if tb and len(tb) == len(ch):
        for k in range(len(ch)):
            pre = tb[:k]
            if tb[k] == "ق" and ch[k][0] in "أؤء" and (k == 0 or pre in ("و", "ب", "ف", "ل", "ال", "وال", "بال")):
                ch[k] = "ئ" + ch[k][1:]
    if tb.startswith("ق") and ch[0][0] in "أؤء":   # القاف بأول الكلمة ← ئ حتى لو طول الشكل مختلف (ئَبْلَاك)
        ch[0] = "ئ" + ch[0][1:]
    if tb and len(tb) == len(ch):   # ه بالنص صارت ح (هتزول ← حَتْزُول) ← ه
        ch = [("ه" + c[1:]) if (c[0] == "ح" and tb[k] == "ه") else c for k, c in enumerate(ch)]
    if tb[:2] in ("أل", "إل") and b.startswith("ال"):   # مش «ال» تعريف: أَلْف، أَلَم، أَلْوَان
        ch[0] = tb[0] + (ch[0][1:] or F)
    # الهاء الأصلية: إذا النص آخره ه (مش ة) والشكل آخره ا ← ه (گُوَّه)
    if tb.endswith("ه") and len(ch) > 1 and ch[-1][0] == "ا" and len(tb) == len(ch):
        ch[-1] = "ه"
    # عيلة «صدق» بالسين (محمد): صَدَّأْنِي ← سَدَّأْنِي (بس مش «صدفة»)
    if re.search("صا?د+[قئأء]", b):
        ch = [("س" + c[1:]) if c[0] == "ص" else c for c in ch]
    # «اتضايقت» وعيلتها: ضَايِئ (كسرة على الياء، الهمزة على ياء)
    if re.search("ضاي[أئق]", b):
        for k in range(len(ch) - 1):
            if ch[k][0] == "ي" and k > 0 and ch[k - 1][0] == "ا" and ch[k + 1][0] in "أئق":
                ch[k] = "ي" + K; ch[k + 1] = "ئ" + ch[k + 1][1:]
    # التاء المربوطة ← ا (إلا فَگْأَة) · الضمير ـُه ← ـُو
    tb = st(t) if t else ""
    nxt_b = st(words[i + 1]) if i + 1 < len(words) else ""
    idafa = (len(ch) > 1 and not b.startswith("ال") and nxt_b.startswith("ال") and b not in KEEP and nxt_b not in ("اللي", "الي")
             and not re.match("^(ال|وال|بال|فال|كال|لل|ولل)", tb or b)
             and not (t and i + 1 < len(tws) and not_idafa(t, tws[i + 1]))
             and (ch[-1][0] == "ة" or (ch[-1][0] == "ه" and tb.endswith("ة"))))
    if idafa:   # الإضافة (قرار 5 أكتوبر): رِيحَة البَحر ← رِيحِت البَحر
        ch[-2] = ch[-2][0] + "".join(m for m in ch[-2][1:] if m == SH) + K; ch[-1] = "ت"
    elif len(ch) > 1 and (ch[-1][0] == "ة" or (ch[-1][0] == "ه" and tb.endswith("ة"))):
        if ch[-2][0] == "ا":   # حياة ← حَيَا (مش حَيَاَا)
            ch = ch[:-1]; ch[-1] = "ا"
        else:
            ch[-2] = ch[-2][0] + "".join(m for m in ch[-2][1:] if m == SH) + F; ch[-1] = "ا"
    elif len(ch) > 2 and ch[-1][0] == "ه" and D in ch[-2][1:] and b not in KEEP:
        ch[-1] = "و"
    if tb.endswith("اه") and len(ch) >= 3 and ch[-1][0] == "و" and ch[-2][0] == "ه" and ch[-3][0] == "ا":
        ch = ch[:-1]; ch[-1] = "ه"
    if tb.endswith(("وق", "يق")) and len(ch) > 1 and ch[-1][0] in "ؤئأء" and ch[-2][0] not in "وي":
        ch[-1] = tb[-2]; ch.append("ء")
    # الواو بأول الكلمة (ووه/واو صوت ترديد ← ما بنلمسه)
    if ch[0][0] == "و" and len(b) > 2 and b not in ("ووه", "واو", "ووو", "وووه"):
        if b.startswith("ولا") and len(b) <= 3:
            ch[0] = "و" + F
        else:
            if (tb in REV_WAW or b in REV_WAW):   # مراجعة القاموس قرّرت
                ch[0] = "و" + REV_WAW.get(tb, REV_WAW.get(b))
                r = "__rev__"
            else:
                r = base_root(b)
            if r is None and tb.startswith("و"):   # الجذر من النص الأصلي كمان (وقتنا، واقفين) — الحروف بالشكل ممكن تكون اتغيّرت
                r = base_root(tb)
            if r is None:
                r = base_root("".join(c[0] for c in ch))
            if r is not None and tb.startswith(("واق", "واءف")) and len(ch) > 2 and ch[1][0] in "أئء":   # وأفين ← وَائْفِين
                ch[1:2] = ["ا", "ئ" + SK]
            if r == "__rev__":
                pass
            elif r is not None and (WAW_EXACT.get(r) or WAW_ROOT.get(r)):
                ch[0] = "و" + (WAW_EXACT.get(r) or WAW_ROOT[r])
                if SK in ch[1][1:] and ch[1][0] == "ا":   # وَاءْفِين مش وَاْ…
                    ch[1] = "ا"
            elif (len(ch) > 2 and tb.startswith("وأ") and tb in WA_VERB1 and ch[1][0] in "اأ"
                  and not (K in ch[1][1:] or D in ch[1][1:])):   # و + أَ (أنا/أحلف/أتمنى) ← وَا بلا همزة، زي «وَانَا» (محمد 17 أكتوبر)
                ch[0] = "و" + F; ch[1] = "ا"
            else:
                ch[0] = "و" + K
                r2 = base_root(b[1:]) if len(b) > 3 and b[1] == "و" else None
                if r2 is not None and len(ch) > 1:
                    ch[1] = "و" + (WAW_EXACT.get(r2) or WAW_ROOT[r2])
    # أول حرف: ممنوع سكون · بعد «ما» بلا تشكيل
    prev = st(words[i - 1]) if i > 0 else ""
    if (prev and prev[-1] in "اى" and len(ch) > 1 and ch[0][0] in "اإأ" and not prev.endswith("وا")
            and (not tb or tb[0] in "اأإآ") and alef_silent(ch, b, tb)):   # الكلمة اللي قبل آخرها ا/ى ← الألف بلا همزة ولا حركة (مَا انْت، يَا انْتِي، احْنَا اتَّفَئْنَا، عَلَى اللِّي) — محمد
        ch[0] = "ا"
    elif SK in ch[0][1:] and len(ch) > 1 and prev == "ما":   # بس لما أول حرف كان عليه سكون: بعد «ما» بيضل فاضي (مَا يدُئِّش)
        ch[0] = ch[0][0] + "".join(m for m in ch[0][1:] if m == SH)
    elif SK in ch[0][1:] and len(ch) > 1:
        ch[0] = ch[0][0] + (F if (ch[0][0] == "ب" and b[1:2] == "ئ") else K)
    # ال التعريف
    if b.startswith("ال") and len(ch) > 2 and b not in KEEP and tb[:2] not in ("أل", "إل"):
        nxt = ch[2][0]; sun = nxt in SUN or SH in ch[2][1:]
        if i == 0:
            ch[0] = "ا" + K; ch[1] = "ل" if sun else "ل" + SK
        else:
            ch[0] = "ا"
            if sun:
                ch[1] = "ل"
            # 25 أكتوبر: «الّ» القمرية بعد حرف مد انشالت (قاعدة ملغية 16 أكتوبر ~~عَلَى الّحُبّ~~ ← القمرية زي جيميناي)
    # آخر حرف: بلا تشكيل (الشدة بتضل)، إلا كسرة المؤنث ـتِ
    if len(ch) > 1:
        last = ch[-1]; marks = last[1:]
        ch[-1] = last[0] + (SH if SH in marks else "")   # دايماً بلا تشكيل، حتى المؤنث (محمد: «خليها حسب الجملة»، القارئ بيتعلّم من الصوت)
    # الكلمة الأصلية آخرها ألف ← الألف بتضل (قالوا ← ئَالُوا مش ئَالُو، إنتا ← إِنْتَا). بيفرّق الجمع ـُوا عن الضمير ـُو.
    if tb.endswith("ا") and ch and ch[-1][0] != "ا":
        if tb.endswith("وا") and ch[-1][0] == "و":
            ch.append("ا")
        elif not tb.endswith("وا"):
            ch[-1] = ch[-1][0] + "".join(m for m in ch[-1][1:] if m == SH) + F; ch.append("ا")
    # ج ← گ دايماً (قرار محمد؛ قاموس جيميناي ساب ج: وَجَعْنِي، يِجْمَع)
    ch = [("گ" + c[1:]) if c[0] == "ج" else c for c in ch]
    # القاف بآخر الكلمة ← ء دايماً (قرار 4 أكتوبر: مِشْتَاء، أَفُوء، فَرْء)
    if tb and len(tb) == len(ch) and tb.endswith("ق") and ch[-1][0] in "أئؤء":
        ch[-1] = "ء" + "".join(m for m in ch[-1][1:] if m == SH)
    if tb and len(tb) == len(ch):   # گ مكان ك بالأصل (كَلْب، دِيك، مَكَّار)
        ch = [("ك" + c[1:]) if (c[0] == "گ" and tb[k] == "ك") else c for k, c in enumerate(ch)]
    for k, c in enumerate(ch):   # ق ما تحوّلت ← همزة (أول الكلمة ئ، آخرها ء، بالنص حسب الحركة)
        if c[0] == "ق":
            pm = ch[k - 1][1:] if k else ""
            seat = ("ء" if k == len(ch) - 1 else "ئ" if (k == 0 or K in pm or K in c[1:] or (k == 1 and ch[0][0] in "وبفل"))
                    else "ؤ" if D in pm else "أ")
            ch[k] = seat + c[1:]
    ch = [c[0] + "".join(m for j, m in enumerate(c[1:]) if m not in c[1:j + 1]) for c in ch]   # حركتين متل بعض ← وحدة
    for k in range(1, len(ch)):   # سكون على حرف مد بعد حركته (سِمِيْن ← سِمِين)
        if ch[k][1:] == SK and ((ch[k][0] == "ي" and K in ch[k - 1][1:]) or (ch[k][0] == "و" and D in ch[k - 1][1:])):
            ch[k] = ch[k][0]
    # مش بلا ضمة
    out = "".join(ch)
    if st(out) == "مش":
        out = out.replace("م" + D, "م" + K)
    return out


def apply_line(full, text=""):
    """سطر مشكّل كامل ← القواعد. text: النص الأصلي بنفس عدد الكلمات (لـ ة/ظ)."""
    words = full.split(); tw0 = text.split()
    for a, b in PHRASES.items():   # عبارة = كلمات ورا بعض (بلا تشكيل) ← كتابة وحدة
        n = len(a.split())
        for k in range(len(words) - n + 1):
            if " ".join(st(x) for x in words[k:k + n]) == a:
                words[k:k + n] = [b] + [""] * (n - 1)
                if len(tw0) == len(full.split()):
                    tw0[k:k + n] = [b] + [""] * (n - 1)
        words = [w for w in words if w]; tw0 = [w for w in tw0 if w]
    text = " ".join(tw0); tw = text.split() if text and len(text.split()) == len(words) else [None] * len(words)
    import unicodedata
    out = [fix_word(w, tw[i], i, words, text) for i, w in enumerate(words)]
    return unicodedata.normalize("NFC", " ".join(allah_pass(position_pass(out, tw))))   # ترتيب الحركات ثابت


NOWASL = {"إنت", "انت", "أنت"}   # إِنْت السَّبَب (مش إِنْتِ: بتصير مؤنث)


def position_pass(out, tw):
    """قواعد مكان الكلمة بالجملة، على كل كلمة (حتى الثابتة من WORDS): الإضافة · الألف بعد ا/ى · «ال» · كسرة الوصل."""
    n = len(out)
    for i in range(n):
        ch = chars(out[i])
        if not ch:
            continue
        b = st(out[i]); tb = st(tw[i]) if tw[i] else ""
        prev = st(out[i - 1]) if i > 0 else ""
        nxt = st(out[i + 1]) if i + 1 < n else ""
        # الإضافة: النص آخره ة + الجاية بـ«ال» ← ـِت (رِيحِت الْبَحْر، حَاگِت الْحُبّ)، حتى لو القاموس كان حوّلها ا
        art = re.match("^(ال|وال|بال|فال|كال|لل|ولل|م ال)", tb or b)
        pair = f"{tw[i]} {tw[i + 1]}" if tw[i] and i + 1 < n and tw[i + 1] else ""
        ni = bool(tw[i] and i + 1 < n and tw[i + 1] and (not_idafa(tw[i], tw[i + 1]) or pair in TAA_ALEF))
        art = art or ni
        if (tb.endswith("ة") and nxt.startswith("ال") and nxt not in ("اللي", "الي") and not art and len(ch) > 1 and b not in KEEP
                and ch[-1][0] == "ت"):
            idafa = True
        elif tb.endswith("ة") and nxt.startswith("ال") and nxt not in ("اللي", "الي") and not art and len(ch) > 1 and b not in KEEP and ch[-1][0] in "اةه" and tb not in WORDS:
            ch[-2] = ch[-2][0] + "".join(m for m in ch[-2][1:] if m == SH) + K; ch[-1] = "ت"; idafa = True
        elif pair in TAA_TA and tb.endswith("ة") and len(ch) > 1 and ch[-1][0] in "اةهت":   # (3 نوفمبر) لَهْفِت قَلْبِي
            ch[-2] = ch[-2][0] + "".join(m for m in ch[-2][1:] if m == SH) + K; ch[-1] = "ت"; idafa = True
        else:
            idafa = False
            if ch[-1][0] == "ت" and tb.endswith("ة") and (art or nxt in ("اللي", "الي")) and len(ch) > 1:   # إضافة غلط من fix_word ← ا
                ch[-2] = ch[-2][0] + "".join(m for m in ch[-2][1:] if m == SH) + (F if ch[-2][0] != "ا" else "")
                ch[-1] = "ا" if ch[-2][0] != "ا" else ch[-1]
                if ch[-2][0] == "ا":
                    ch = ch[:-1]
        # الكلمة اللي قبل آخرها ا/ى ← الألف بأول الكلمة بلا همزة ولا حركة
        if (prev and prev[-1] in "اى" and len(ch) > 1 and ch[0][0] in "اإأ" and not prev.endswith("وا")
                and (not tb or tb[0] in "اأإآ") and alef_silent(ch, b, tb)):
            ch[0] = "ا"
        elif prev and prev[-1] in "اى" and len(ch) > 1 and tb[:1] in ("أ", "إ") and not alef_silent(ch, b, tb):
            ch = alef_restore(ch, tb)   # شرط محمد: الألف بتنلفظ ← الهمزة بترجع (أَحْيَانًا أَنَا)
        # «ال»: أول السطر ← كسرة على الألف · نص الجملة ← الألف فاضية؛ شمسية اللام فاضية؛ قمرية بعد حرف علّة ← شدة على اللام
        if b.startswith("ال") and len(ch) > 2 and b not in KEEP and not (tb[:2] in ("أل", "إل")):
            sun = ch[2][0] in SUN or SH in ch[2][1:]
            if i == 0:
                ch[0] = "ا" + K; ch[1] = "ل" if sun else "ل" + SK
            else:
                ch[0] = "ا"
                if sun:
                    ch[1] = "ل"
                else:   # 25 أكتوبر: القمرية دايماً «الْ» (كان: بعد حرف مد «الّ» — قاعدة ملغية 16 أكتوبر)
                    ch[1] = "ل" + SK   # قمرية بعد حرف ساكن ← الْ (مش شدة من المرّة الأولى)
        m = re.match("^(و|ب|ف|ك)?(ال)|^(و)?(لل)", b)
        if m and tb[:2] not in ("أل", "إل") and b not in KEEP and b not in ("اللي", "الي", "الله"):
            li = (m.end() - 1)   # مكان اللام
            if li + 1 < len(ch) and ch[li][0] == "ل" and ch[li + 1][0] in SUN:
                ch[li] = "ل"
                if SH not in ch[li + 1][1:]:
                    ch[li + 1] = ch[li + 1][0] + SH + "".join(x for x in ch[li + 1][1:] if x != SK)
        # كسرة الوصل: الجاية بـ«ال» وآخر الحرف ساكن (مش ا/و/ي/ى/ه) ← كسرة (يَا ابْنِ الْحَلَال، مِنِ النَّاس، كُلِّ اللِّي) — محمد
        if (nxt.startswith("ال") and len(ch) > 1 and (ch[-1][0] not in "اويىهةك" or (ch[-1][0] in "وي" and SH in ch[-1][1:])) and b not in NOWASL
                and not (b[:1] in "وف" and b[1:] in NOWASL) and not idafa
                and not (ch[-1][0] == "ء" and (tb.endswith("ء") or not tb))   # همزة أصلية بتضل بلا حركة: مَا شَاء اللَّه، مَسَاء الْخِير (محمد 17 أكتوبر). القاف اللي صارت ء بتاخد الكسرة: فُوءِ السَّحَاب
                and not re.search("[A-Za-z]", out[i])):   # مش كاف الضمير (عُيُونَك بتصير مؤنث) ولا تاء الإضافة
            ch[-1] = ch[-1][0] + (SH if SH in ch[-1] else "") + K
        out[i] = "".join(ch)
    # «على / ع» قبل «ال» ← كلمة وحدة «عَال…» (محمد، 16 أكتوبر): عَالْأَيَّام، عَالْبُعْد، عَالدُّنْيَا. وقبل كلمة عادية بتضل عَلَى.
    res, i = [], 0
    while i < n:
        b = st(out[i]); nb = st(out[i + 1]) if i + 1 < n else ""
        if b in ("على", "ع", "وعلى", "وع") and nb.startswith("ال") and len(nb) > 2:
            res.append(("وِ" if b.startswith("و") else "") + ala(out[i + 1][out[i + 1].index("ل"):] if "ل" in out[i + 1] else out[i + 1])); i += 2; continue
        tbi = st(tw[i]) if i < len(tw) and tw[i] else ""
        if ((b.startswith("عال") or tbi.startswith("عال")) and len(b) > 3 and "ل" in out[i]
                and not re.match("^(عالم|عالمي|عالمنا|عالمك|عالية|عالي|عاليا|عالق)", tbi or b)):   # عالحاجات حتى لو القاموس كتبها عَلْحَاگَات
            res.append(ala(out[i][out[i].index("ل"):])); i += 1; continue
        res.append(out[i]); i += 1
    return res


def ala(rest):
    """rest = الكلمة من اللام وطالع (لْأَيَّام / لدُّنْيَا) ← عَال… : قمرية سكون على اللام، شمسية اللام فاضية والشدة على اللي بعدها."""
    ch = chars(rest)
    if len(ch) < 2:
        return "عَا" + rest
    sun = ch[1][0] in SUN or SH in ch[1][1:]
    ch[0] = "ل" if sun else "ل" + SK
    return "عَا" + "".join(ch)


# «الله» و«إيه» (محمد، 17 أكتوبر: «الله ما بتنحكاش إذا بتحكيها زي هيك… بدها تفكير» ← ok): مش بلا تشكيل.
#   أول السطر اَللَّه (فتحة، مش اِ) · نص الجملة اللَّه · عَاللَّه · وَاللَّه · بِاللَّه · إِيه. آخر حرف بلا حركة زي القاعدة.
ALLAH = {"والله": "وَاللَّه", "بالله": "بِاللَّه", "عالله": "عَاللَّه", "ايه": "إِيه", "إيه": "إِيه"}


def allah_pass(out):
    res = []
    for i, w in enumerate(out):
        b = st(w)
        if b == "الله":
            res.append("اَللَّه" if i == 0 else "اللَّه")
        elif b in ALLAH:
            res.append(ALLAH[b])
        else:
            res.append(w)
    return res
