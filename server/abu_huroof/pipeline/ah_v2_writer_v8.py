"""أبو الحروف v2 — الكاتب الواحد، نسخة 8 (17 أكتوبر، محمد «ok» على تعديلات الفاحص ah_v2_validate_v1):
  نفس نسخة 7، زائد:
  1) لما سطر الصوت (tk) عدد كلماته مختلف عن السطر ← بنطابق كل كلمة مع أختها بالحروف (مش بالترتيب)، فالكلمات بمعنيين بتاخد حركة الصوت كمان.
     والكلمات اللي ما كانت بأي قاموس لأنها بس بأسطر هيك ← انضافت لقاموس صغير (state/ah_v2/dict_new_c100_aligned.json، بنفس طريقة القاموس الجديد:
     أغلبية تشكيل الصوت بعد apply_fixes) — فبالتوليد كمان بتنكتب نفس الشي (كاتب واحد).
  2) علامات الترقيم اللازقة بالكلمة (، . ! ؟) ← بتنشال قبل القاموس وبترجع مكانها بعد القواعد.
  («الله / إيه» صارت بقواعد v2 نفسها: allah_pass.)
"""
import difflib, json, re, sys
from pathlib import Path
STUDIO = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(STUDIO / "pipeline"))
import ah_v2_writer_v6 as W6  # noqa: E402
import ah_v2_writer_v7 as W7  # noqa: E402
import abu_huroof as ah  # noqa: E402
import abu_huroof_v2_rules as R  # noqa: E402

st = W7.st
PUN = "،,.!?؟:;…\"'«»"
_AL = STUDIO / "state/ah_v2/dict_new_c100_aligned.json"
ALN = json.loads(_AL.read_text())["best"] if _AL.exists() else {}


def split_p(w):
    a = len(w) - len(w.lstrip(PUN)); z = len(w.rstrip(PUN))
    return w[:a], w[a:z], w[z:]


def norm(w):
    w = st(w).strip(PUN)
    for a, b in (("[أإآءئؤ]", "ا"), ("ى", "ي"), ("ة", "ه"), ("[جگ]", "گ"), ("ق", "ا"), ("ذ", "ز"), ("ث", "س"), ("ظ", "ز")):
        w = re.sub(a, b, w)
    return w


def align(tw, af):
    """كلمات السطر ↔ كلمات الصوت ← {رقم كلمة السطر: كلمة الصوت}. نفس العدد ← بالترتيب؛ غير هيك ← بالحروف."""
    if not af:
        return {}
    if len(af) == len(tw):
        return dict(enumerate(af))
    a, b = [norm(x) for x in tw], [norm(x) for x in af]; m = {}
    for op, i1, i2, j1, j2 in difflib.SequenceMatcher(None, a, b, autojunk=False).get_opcodes():
        if op == "equal" or (op == "replace" and i2 - i1 == j2 - j1):
            for k in range(i2 - i1):
                if op == "equal" or difflib.SequenceMatcher(None, a[i1 + k], b[j1 + k]).ratio() >= 0.75:
                    m[i1 + k] = af[j1 + k]
    return m


def word(w):
    r = W7.word(w)
    if r[1] == "قواعد" and st(w) in ALN:
        return ALN[st(w)], "قاموس مطابق"
    return r


def write_line(text, audio_full=None, with_src=False):
    parts = [split_p(w) for w in text.split()]; parts = [p for p in parts if p[1]]
    tw = [p[1] for p in parts]; af = [x for x in (audio_full or "").split() if x.strip(PUN)]
    am = align(tw, [x.strip(PUN) for x in af]); out = []
    for i, w in enumerate(tw):
        k = st(w)
        if i in am and (k in W6.HOMO or k in ("ولا", "غنى") or (len(k) > 2 and k.endswith("ك") and k not in ("كده",))):
            out.append((ah.apply_fixes(am[i].replace("ـ", ""), st(am[i]), "eg")[0], "صوت"))
        else:
            out.append(word(w))
    line = R.apply_line(" ".join(x for x, _ in out), " ".join(tw)).split()
    if len(line) == len(parts):
        line = [p[0] + x + p[2] for p, x in zip(parts, line)]
    line = " ".join(line)
    return (line, [s for _, s in out]) if with_src else line
