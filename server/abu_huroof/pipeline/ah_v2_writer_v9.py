"""أبو الحروف v2 — الكاتب الواحد، نسخة 9 (17 أكتوبر، فحص الـ20 أغنية كلمة كلمة، محمد: «كل اللي بتحكيه صح… كمل الشغل وظبط»).
  نفس نسخة 8، زائد:
  1) كلمات بمعنيين جديدة بتاخد حركة الصوت بالسطر: مرة (مَرَّة/مُرَّة)، حكم، تسلم، بتعود، أهون، أغير، صعبت، بينسى، ظبط، بدوق، عيونك/عيونه (مذكر/مؤنث).
  3) و/ب/ف + كلمة موجودة بالقاموس ← البادئة + شكل القاموس. وكلمات بمعنيين بلا صوت ← شكل ثابت (عُيُونَك).
  4) الكلمات اللي كانت بلا تشكيل (state/ah_v2/bare_mine_v1.json) ← تشكيل Claude (178 كلمة).
  5) (الجولة التانية) ضمير ـه بعد فتحة ← ـُو إذا الكلمة بلاه بالقاموس (حُدُودُو).
  2) الكلمة المكتوبة «عالـ…» (عالوفاء، عالنجاح): باقيها بيتشكّل من القاموس («الوفاء») وبعدين القواعد بتعمل عَال…
  (والقواعد نفسها اتصلّحت بـ abu_huroof_v2_rules.py — شوف docs/ABU_HUROOF_RULES_v2_DRAFT_2026-10-15.md، قسم 17 أكتوبر.)
"""
import sys
from pathlib import Path
STUDIO = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(STUDIO / "pipeline"))
import ah_v2_writer_v8 as W8  # noqa: E402
import ah_v2_writer_v6 as W6  # noqa: E402
import abu_huroof as ah  # noqa: E402
import abu_huroof_v2_rules as R  # noqa: E402

st = W8.st; PUN = W8.PUN; split_p = W8.split_p; align = W8.align
HOMO2 = {"مرة", "مره", "حكم", "تسلم", "بتعود", "أهون", "وأهون", "اهون", "أغير", "وأغير", "اغير", "صعبت", "بينسى", "بينسي", "ظبط", "بدوق",
         "عيونك", "عيونه", "وعيونك", "ويا", "وقع", "وقعت", "وقعنا", "وقعتي", "وقعني", "وقعتني"}   # ويا/وقع حسب الجملة (محمد 17 أكتوبر)


def homo(k):
    return k in W6.HOMO or k in HOMO2 or k in ("ولا", "غنى") or (len(k) > 2 and k.endswith("ك") and k not in ("كده",))


import ah_v2_bare_review_v1 as BR  # noqa: E402
import json as _j
_M = _j.loads((STUDIO / "state/ah_v2/bare_mine_v1.json").read_text())["forms"]
MINE = {k: BR.final(k, v) for k, v in _M.items() if " " not in v and k != "ممم"}   # الكلمات اللي كانت بلا تشكيل: تشكيل Claude (محمد «كلامك صح»)
def _n(x):
    import re as _r
    x = x.replace("ج", "گ").replace("ذ", "ز")
    x = _r.sub("^[أإآ]", "ا", x)
    return x[:1] + _r.sub("[أإآئؤءق]", "ء", x[1:])


MINE_N = {_n(k): v for k, v in MINE.items()}
DEFAULT = {"عيونك": "عُيُونَك", "عيونه": "عُيُونُو", "وعيونك": "وِعُيُونَك"}   # كلمات بمعنيين بلا صوت (وقت التوليد)
PRE = {"و": "وِ", "ب": "بِ", "ف": "فَ"}


def word(w):
    k = st(w)
    if k in DEFAULT:
        return DEFAULT[k], "ثابت"
    for pre in ("", "و"):
        if k.startswith(pre + "عال") and len(k) > 4 + len(pre):
            r = W8.word("ال" + k[len(pre) + 3:])
            if r[1] != "قواعد":
                return ("وِ" if pre else "") + "عَا" + r[0][r[0].index("ل"):], r[1] + " (عال)"
    r = W8.word(w)
    if _n(k) in MINE_N and (r[1] == "قواعد" or not __import__("re").search("[\u064b-\u0652]", r[0])):
        return MINE_N[_n(k)], "تشكيل Claude"
    if r[1] == "قواعد" and len(k) > 3 and k[0] in PRE:   # و/ب/ف + كلمة بالقاموس (واللحم ← وِ + اللَّحْم)
        r2 = W8.word(w[1:])
        if r2[1] != "قواعد":
            return PRE[k[0]] + r2[0], r2[1] + " (+" + k[0] + ")"
    return r


def write_line(text, audio_full=None, with_src=False):
    parts = [split_p(w) for w in text.split()]; parts = [p for p in parts if p[1]]
    tw = [p[1] for p in parts]; af = [x for x in (audio_full or "").split() if x.strip(PUN)]
    am = align(tw, [x.strip(PUN) for x in af]); out = []
    for i, w in enumerate(tw):
        if i in am and homo(st(w)) and _n(st(w)) not in MINE_N and any(len(c) > 1 for c in R.chars(am[i])[:-1]):   # صوت بلا تشكيل (إلا آخر حرف) ← القاموس
            out.append((ah.apply_fixes(am[i].replace("ـ", ""), st(am[i]), "eg")[0], "صوت"))
        else:
            out.append(word(w))
    for i, w in enumerate(tw):   # ضمير ـه بعد فتحة (حُدُودَه) ← ـُه ← القواعد بتعملها ـُو، بس إذا الكلمة بلا ه موجودة بالقاموس
        k = st(w); f = out[i][0].rstrip("\u0652")
        if k.endswith("ه") and len(k) > 3 and f.endswith("َه") and W8.word(k[:-1])[1] != "قواعد":
            out[i] = (f[:-2] + "ُه", out[i][1])
    line = R.apply_line(" ".join(x for x, _ in out), " ".join(tw)).split()
    if len(line) == len(parts):
        line = [p[0] + x + p[2] for p, x in zip(parts, line)]
    line = " ".join(line)
    return (line, [s for _, s in out]) if with_src else line
