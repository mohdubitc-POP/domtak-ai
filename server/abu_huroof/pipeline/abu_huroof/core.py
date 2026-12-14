"""أبو الحروف: القلب. كل قاعدة حروف بالمشروع لازم تكون هون، بمكان واحد.

مصادر الكتابة (بالترتيب):
  1. القاموس   state/abu_huroof/<لهجة>/dict.json      ← من أغانينا اللي اتشكّلت (build.py)
  2. القواعد   RULES[<لهجة>]                            ← للكلمة اللي مش بالقاموس
  3. محمد      state/abu_huroof/<لهجة>/word_fixes.json  ← قراراته (عبارات + كلمات كاملة)، بتغلب على الكل
  4. الغنا     word_fixes.json["sing"] ← كتابة الغنا بالتوليد بس (ة←ـَا، إِلْلِيلَا، ئُولِّي، إِنْتَ…) — 5 أكتوبر
بلا إنترنت، بلا Gemini، على الجهاز.
"""
import json, re, unicodedata
from functools import lru_cache
from pathlib import Path

STUDIO = Path(__file__).resolve().parents[2]
DATA = STUDIO / "state/abu_huroof"
MARKS_RE = re.compile(r"[ً-ْٰ]")
nfc = lambda s: unicodedata.normalize("NFC", s)  # noqa: E731  ترتيب الحركات (شدة/ضمة) بيختلف بين الملفات


def strip_marks(s):
    return MARKS_RE.sub("", s).replace("ـ", "")


def norm(w):
    """مفتاح مقارنة: بلا حركات، الألفات وحدة، ة=ه، ى=ي، بلا ترقيم."""
    w = strip_marks(nfc(w))
    w = re.sub("[إأآٱ]", "ا", w).replace("ة", "ه").replace("ى", "ي")
    return re.sub(r"[^ء-يگ]", "", w)


# ───────── قواعد الحروف لكل لهجة (قرارات محمد، 30 سبتمبر – 4 أكتوبر) ─────────
PREFIX = re.compile(r"^(و|ف)?(ب|ل|ك|ه|ح)?(ال|ل)?$")


def _eg_word(w, qaf=None):
    """مصري لكلمة مش بالقاموس (بلا تشكيل لأنه ما في مصدر للحركة):
    ق ← همزة: بأول الكلمة (أو بعد و/ف/ب/ل/ك/ه/ح/ال) ئ، بالنص أ، بالآخر ء · ج ← گ · ث ← س."""
    out = []
    for i, ch in enumerate(w):
        if ch == "ق":
            q = qaf or {}
            if i == 0 or PREFIX.match(w[:i]):
                out.append("ئ")
            elif i == len(w) - 1:   # بالآخر دايماً ء (قرار محمد 4 أكتوبر: فرق ← فرء، الشرق ← الشرء)
                out.append("ء")
            elif i == 1 and w[0] in "أاإ" and w[i + 1] != "و":   # أنا + فعل: أقرب ← أأرب، أقدر ← أأدر (زي الداتا)
                out.append("أ")
            else:                   # بالنص: حسب الحرفين اللي حواليه، وإلا الحرف اللي قبل، وإلا الأكتر
                out.append(q.get("mid2", {}).get(w[i - 1] + w[i + 1]) or q.get("mid1", {}).get(w[i - 1]) or q.get("mid", "أ"))
        elif ch == "ج":
            out.append("گ")
        elif ch == "ث":
            out.append("س")
        else:
            out.append(ch)
    return "".join(out)


RULES = {"eg": {"word": _eg_word, "letters": {"ث": "س", "ɡ": "گ"}}}   # ɡ = g لاتيني بالغلط جوّا كلمة عربية (يِيɡِي)


@lru_cache(maxsize=None)
def load(dialect="eg"):
    d = DATA / dialect
    js = lambda p: json.loads(p.read_text()) if p.exists() else {}  # noqa: E731
    fx = js(d / "word_fixes.json")
    dj = js(d / "dict.json")
    return {"dict": dj.get("words", {}), "qaf": dj.get("qaf", {}),
            "phrases": fx.get("phrases", {}),
            "tokens": {nfc(k): v for k, v in fx.get("tokens", {}).items()},
            "standard": fx.get("standard", {}), "fx_rules": fx.get("rules", {}), "sing": fx.get("sing", {}),
            "rules": RULES[dialect]}


def apply_fixes(tk, plain, dialect="eg"):
    """قواعد اللهجة + كلمات محمد على سطر (النسخة المشكّلة + بلا تشكيل بنفس الطريقة). بتنستعمل بالتدريب بعد Gemini، وبالتوليد."""
    L = load(dialect)
    for old, new in L["phrases"].items():   # عبارات (البني آدمين ← اِلْبَنِيآدْمِين)
        tk = tk.replace(old, new); plain = plain.replace(strip_marks(old), strip_marks(new))
    for a, b in L["rules"]["letters"].items():   # حروف (ث ← س)
        tk = tk.replace(a, b); plain = plain.replace(a, b)
    tw, pw = tk.split(" "), plain.split(" ")
    for i, w in enumerate(tw):   # كلمات كاملة (شُؤْء ← شُوءْ، تِلَايء ← تِلَائِي…)
        if nfc(w) in L["tokens"]:
            new = L["tokens"][nfc(w)]
            if len(tw) == len(pw) and strip_marks(w) == strip_marks(pw[i]):
                pw[i] = strip_marks(new)
            tw[i] = new
    # كتابة وحدة لكل كلمة (صفحة «قرارات الكتابة المصرية») + واو العطف وِ
    known = lambda k: k in L["standard"] or k in L["dict"]  # noqa: E731
    for i, w in enumerate(tw):
        new = w
        k = norm(w)
        if k in L["standard"]:
            new = L["standard"][k]
        elif L["fx_rules"].get("waw_kasra") and k.startswith("و") and len(k) > 2 and known(k[1:]) and k not in L["fx_rules"].get("waw_except", []):   # ولا = وَلَا، والله = وَاللَّه (نطقها فتحة)
            rest = re.sub(r"^و[\u064B-\u0652]*", "", nfc(w))
            rest = L["standard"].get(norm(rest), rest)
            new = "وِ" + rest
        if new != w:
            tw[i] = new
            if len(tw) == len(pw):
                pw[i] = strip_marks(new)
    return " ".join(tw), " ".join(pw)


SUN = set("\u062a\u062b\u062f\u0630\u0631\u0632\u0633\u0634\u0635\u0636\u0637\u0638\u0644\u0646")
TAA_RE = re.compile("([^\\s\u064B-\u0652])([\u064B-\u0652]*)\u0629")


def sing_word(w, dialect="eg"):
    """كتابة الغنا (5 أكتوبر، أذن محمد): كلمات محمد (لِيلَا، إِلْلِيلَا، ئُولِّي، إِنْتَ…) + أي ة ← ـَا. بالتوليد بس."""
    S = load(dialect)["sing"]
    if not S:
        return w
    new = S.get("words", {}).get(norm(w))
    if new:
        return new
    if S.get("article_il") and w.startswith("\u0627\u0644") and nfc(w) not in [nfc(x) for x in S.get("article_keep", [])] and len(norm(w)) > 3:
        rest = re.sub("^\u0627[\u064B-\u0652]*\u0644[\u064B-\u0652]*", "", nfc(w))   # الشمس ← إِشَّمْس، البحر ← إِلْبَحْر (محمد: إِلْحُبْ، إِدُّنْيَا، إِلْلِيلَا)
        first = rest[:1]
        if first and first in SUN and first != "\u0644":
            tail = rest[1:]
            lead = re.match("[\u064B-\u0652]*", tail).group(0)
            w = "\u0625\u0650" + first + ("" if "\u0651" in lead else "\u0651") + tail
        else:
            w = "\u0625\u0650\u0644\u0652" + rest
    if S.get("taa_alef"):
        w = TAA_RE.sub(lambda m: m.group(1) if m.group(1) == "\u0627" else m.group(1) + ("\u0651" if "\u0651" in m.group(2) else "") + "\u064e\u0627", nfc(w))   # فرشاة ← فرشا (مش فرشاَا)
    for ch in S.get("final_sukun", []):   # محمد 5 أكتوبر: «الراء آخر حرف سكون عليها» (إِلْبَحْرْ، صغيرْ) — إلا إذا عليها شدة
        m = re.search(ch + "([\u064B-\u0652]*)$", nfc(w))
        if m and "\u0651" not in m.group(1):
            w = nfc(w)[:m.start()] + ch + "\u0652"
    for ch in S.get("final_sukun_bare", []):   # محمد 5 أكتوبر: «كُنت… سكون على التاء» — بس التاء اللي ما عليها حركة (إِنْتَ، ريحِت، إنتِ ما بتتغيّر)
        m = re.search(ch + "([\u064B-\u0652]*)$", nfc(w))
        if m and not re.search("[\u064B-\u0651]", m.group(1)):
            w = nfc(w)[:m.start()] + ch + "\u0652"
    if S.get("fatha_ha_alef") and re.search("\u064e\u0647$", nfc(w)) and nfc(w) not in [nfc(x) for x in S.get("fatha_ha_keep", [])]:
        w = re.sub("\u064e\u0647$", "\u064e\u0627", nfc(w))   # الساعَه ← الساعَا (زي لِسَّه ← لِسَّا)
    return w


MARK = "[\u064B-\u0652]"


def clean_user(w):
    """تشكيل كاتب الأغنية بعد تنظيف (6 أكتوبر): بلا مدّ مكرّر (عتااب)، بلا حركة على الألف/الواو/الياء الممدودة، حركة وحدة لكل حرف (+ شدة)."""
    w = nfc(w)
    w = re.sub("([\u0627])" + MARK + "+", "\\1", w)                       # فَاااكِر، وَلاّا… الألف بلا حركة
    w = re.sub("([\u0623\u0625\u0622])(" + MARK + "*)\u0651", "\\1\\2", w)   # إتأَّخَّر ← بلا شدة على الهمزة
    w = re.sub("\u0627{2,}", "\u0627", w)
    out, i = [], 0
    while i < len(w):
        ch = w[i]; out.append(ch); i += 1
        marks = ""
        while i < len(w) and re.match(MARK, w[i]):
            marks += w[i]; i += 1
        sh = "\u0651" if "\u0651" in marks else ""
        vow = [m for m in marks if m != "\u0651"]
        out.append(sh + (vow[-1] if vow else ""))
    return "".join(out)


def skeleton(w):
    return re.sub(MARK, "", nfc(w))


def honor_user(user, out):
    """لو كاتب الأغنية حط شدة القاموس ما فيه (غَيَّر مقابل غِير، بَدِّل، طَوِّلنا) ← منكتب الكلمة بشدّته. بس لما الحروف نفسها."""
    if "\u0651" not in user:
        return out
    u = clean_user(user)
    base = re.sub(MARK, "", u); lets = [i for i, ch in enumerate(u) if not re.match(MARK, ch)]
    first = 2 if base.startswith("\u0627\u0644") else 0
    for j, li in enumerate(lets):   # شدة الكاتب على أول حرف بعد «ال» أو آخر حرف ← غلط كتابة غالباً (البُّعدِّ) ← ما منعتمدها
        nxt = u[li + 1:lets[j + 1]] if j + 1 < len(lets) else u[li + 1:]
        if "\u0651" in nxt and (j == first or j == len(lets) - 1):
            return out
    if skeleton(u).replace("\u0642", "\u0626").replace("\u062c", "\u06af") == skeleton(out) and u.count("\u0651") > nfc(out).count("\u0651"):
        return u.replace("\u0642", "\u0626").replace("\u062c", "\u06af")
    return out


AR = "\u0621-\u064a\u064b-\u0652\u0670\u06af"   # حروف + حركات + گ
PUNCT_RE = re.compile(f"^([^{AR}]*)(.*?)([^{AR}]*)$")   # ترقيم لازق بالكلمة (فرق… ، الشرق،) بينشال وبيرجع بعدين
SEATS = "أإئؤءى"


def qaf_end(src, out):
    """الكلمة الأصلية آخرها ق ← آخر حرف بالكتابة ء (حتى لو القاموس كاتبها أ/ئ/ى: فرَأْ ← فرَءْ، أَتْعَلَّى ← أَتْعَلَّء)."""
    if not norm(src).endswith("ق"):
        return out
    for j in range(len(out) - 1, -1, -1):
        if not MARKS_RE.match(out[j]):
            return out[:j] + "ء" + out[j + 1:] if out[j] in SEATS else out
    return out


def convert(text, dialect="eg"):
    """كلام عادي (زي ما الناس بتكتب: ق، ج، ث) ← كتابة المحرك. بيرجّع {"tk", "plain", "words": [...]} لكل سطر."""
    L = load(dialect); out = []
    for line in text.split("\n"):
        s = line.strip()
        if not s or re.fullmatch(r"\[.*\]", s):   # سطر فاضي أو تاغ ([Verse]، [Intro - oud]) بيضل زي ما هو
            out.append({"src": line, "tk": s, "plain": s, "words": []}); continue
        tw, words, punct = [], [], []
        s2 = re.sub("\u0627{2,}", "\u0627", re.sub("\u0627[\u064B-\u0652]+", "\u0627", s))   # 6 أكتوبر: عتااابنا، وَلاّا ← عتابنا، وَلا
        for old, new in L["phrases"].items():
            if old in s2:
                s2 = s2.replace(old, new)
        for raw in s2.split():
            lead, w, trail = PUNCT_RE.match(raw).groups()
            if norm(w) == "ف":   # «فِ غيابنا» = في
                w = "فِي"
            punct.append((lead, trail))
            if not w:   # ترقيم لحاله (… أو -)
                w = raw; punct[-1] = ("", "")
            k = norm(w)
            e = L["dict"].get(k)
            pre = ""
            if not e and L["dict"].get("ال" + k):   # نفس الكلمة بالقاموس بـ«ال» قدّامها (فرق ← الفرق = الْفَرْءْ ← فَرْءْ). مش تقسيم: الكلمة نفسها
                b = re.sub(r"^ا[\u064B-\u0652]*ل[\u064B-\u0652]*", "", L["dict"]["ال" + k]["best"])
                e = {"best": b, "n": L["dict"]["ال" + k]["n"]}
            # بلا تقسيم حروف (قرار محمد 4 أكتوبر): كلمة مش بالقاموس ← القواعد بس
            if e:
                b = honor_user(w, qaf_end(w, pre + e["best"]))   # 6 أكتوبر: شدة الكاتب بتغلب لو القاموس بلاها (غَيَّر ≠ غِير)
                tw.append(b); words.append({"word": w, "out": b, "from": "قاموس" + (" (+" + pre + ")" if pre else ""), "seen": e["n"]})
            else:
                r = L["rules"]["word"](strip_marks(w), L["qaf"])
                if re.search(MARK, w) and skeleton(clean_user(w)).replace("\u0642", "\u0626").replace("\u062c", "\u06af") == skeleton(r):
                    r = clean_user(w).replace("\u0642", "\u0626").replace("\u062c", "\u06af")   # 6 أكتوبر: كلمة جديدة والكاتب مشكّلها ← تشكيله (منظّف)
                tw.append(r); words.append({"word": w, "out": r, "from": "قواعد", "seen": 0})
        tk, plain = apply_fixes(" ".join(tw), strip_marks(" ".join(tw)), dialect)
        tw2 = tk.split(" "); idafa = set()
        if L["sing"].get("idafa_it"):   # الإضافة (محمد 5 أكتوبر): ريحة البحر ← ريحِت إِلْبَحْر — الأولى بلا «ال» وآخرها ة/ـَه، والتانية بـ«ال»
            for i in range(len(tw2) - 1):
                a, b = nfc(tw2[i]), norm(tw2[i + 1])
                if not norm(a).startswith("ال") and b.startswith("ال") and re.search("(\u0629|\u064e\u0647)[\u064B-\u0652]*$", a):
                    tw2[i] = re.sub("[\u064B-\u0652]*(\u0629|\u0647)[\u064B-\u0652]*$", "\u0650\u062a", a); idafa.add(i)
        tk = " ".join(x if i in idafa else sing_word(x, dialect) for i, x in enumerate(tw2))   # 5 أكتوبر: كتابة الغنا (بالتوليد بس)
        plain = strip_marks(tk)
        nt, npl = tk.split(" "), plain.split(" ")
        if len(nt) == len(punct):   # الترقيم يرجع مكانه
            tk = " ".join(a + x + b for (a, b), x in zip(punct, nt))
            plain = " ".join(a + x + b for (a, b), x in zip(punct, npl)) if len(npl) == len(punct) else plain
        if len(nt) == len(words):
            for wd, a in zip(words, nt):
                if a != wd["out"]:
                    wd["out"], wd["from"] = a, "محمد"
        else:   # عبارة محمد دمجت كلمتين (البني آدمين ← اِلْبَنِيآدْمِين)
            for wd in words:
                if wd["out"] not in nt:
                    wd["out"], wd["from"] = "↗ " + " ".join(x for x in nt if x not in [v["out"] for v in words]), "محمد (عبارة)"
        out.append({"src": line, "tk": tk, "plain": plain, "words": words})
    return {"dialect": dialect, "lines": out, "tk": "\n".join(x["tk"] for x in out), "plain": "\n".join(x["plain"] for x in out)}
