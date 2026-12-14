"""أبو الحروف v2 — الكاتب الواحد، نسخة 10 (17 أكتوبر، محمد: «بدي اياهم يطلعوا 26000 كلمة»).
  نفس v9، زائد القاموس المراجَع (state/ah_v2/dict_reviewed_v1.json — Claude راجع 24,407 كلمة، بحماية الحروف والقواعد):
  1) كلمة بالتصليحات ← شكلها المصلّح (أول شي بعد الإنجليزي).  2) كلمة «بمعنيين» ← من الصوت بالسطر إذا موجود (وتدقيق Claude بيقرر بالجملة).
  والقواعد (abu_huroof_v2_rules) بتحمي واو الكلمات المصلّحة (ما بترجع تقلبها عطف/أصلية).
"""
import json, re, sys
from pathlib import Path
STUDIO = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(STUDIO / "pipeline"))
import ah_v2_writer_v9 as W9  # noqa: E402
import abu_huroof as ah  # noqa: E402
import abu_huroof_v2_rules as R  # noqa: E402

st = W9.st; PUN = W9.PUN; split_p = W9.split_p; align = W9.align
REV = json.loads((STUDIO / "state/ah_v2/dict_reviewed_v1.json").read_text())
FIX, HOMO3 = REV["fix"], set(REV["homo"])


def homo(k):
    return W9.homo(k) or k in HOMO3


def word(w):
    k = st(w)
    if not re.search("[A-Za-z]", w) and k in FIX:
        return FIX[k], "مراجعة"
    return W9.word(w)


def write_line(text, audio_full=None, with_src=False):
    parts = [split_p(w) for w in text.split()]; parts = [p for p in parts if p[1]]
    tw = [p[1] for p in parts]; af = [x for x in (audio_full or "").split() if x.strip(PUN)]
    am = align(tw, [x.strip(PUN) for x in af]); out = []
    for i, w in enumerate(tw):
        k = st(w)
        if (i in am and homo(k) and W9._n(k) not in W9.MINE_N and k not in FIX
                and any(len(c) > 1 for c in R.chars(am[i])[:-1])):
            out.append((ah.apply_fixes(am[i].replace("ـ", ""), st(am[i]), "eg")[0], "صوت"))
        else:
            out.append(word(w))
    for i, w in enumerate(tw):
        k = st(w); f = out[i][0].rstrip("\u0652")
        if k.endswith("ه") and len(k) > 3 and f.endswith("َه") and W9.W8.word(k[:-1])[1] != "قواعد":
            out[i] = (f[:-2] + "ُه", out[i][1])
    line = R.apply_line(" ".join(x for x, _ in out), " ".join(tw)).split()
    if len(line) == len(parts):
        line = [p[0] + x + p[2] for p, x in zip(parts, line)]
    line = " ".join(line)
    return (line, [s for _, s in out]) if with_src else line
