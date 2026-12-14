"""أبو الحروف v2 — الكاتب الواحد، نسخة 7 (17 أكتوبر، محمد: «بلّش أبو الحروف وشيك على كل الكلام… لغاية 99%»).
  (+17 أكتوبر، محمد «ok»: ولا، غنى، وكاف الضمير بتاخد حركة السطر — قاعدة الكلمات بمعنيين.)
  نفس نسخة 6، بس القاموس أكبر: القاموس الذهبي (judged_v3) + كلمات الـ100 ساعة الجديدة (state/ah_v2/dict_new_c100.json:
  الأغلبية من تشكيل جيميناي بنفس طلبة الكلمات «tk»، بعد قرارات محمد القديمة). الكلمات بمعنيين ← تشكيل السطر نفسه. القواعد v2 فوق الكل.
"""
import json, re, sys
from pathlib import Path
STUDIO = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(STUDIO / "pipeline"))
import ah_v2_writer_v5 as W5  # noqa: E402
import ah_v2_writer_v6 as W6  # noqa: E402
import abu_huroof as ah  # noqa: E402
import abu_huroof_v2_rules as R  # noqa: E402

st = W5.st
NEW = json.loads((STUDIO / "state/ah_v2/dict_new_c100.json").read_text())["best"]


def word(w):
    D, _ = W5.load(); k = st(w)
    if re.search("[A-Za-z]", w):
        return w, "إنجليزي"
    if k in D:
        return D[k], "قاموس"
    if k in NEW:
        return NEW[k], "قاموس جديد"
    return W5.word(w)


def write_line(text, audio_full=None, with_src=False):
    tw = text.split(); af = audio_full.split() if audio_full else []
    use_audio = len(af) == len(tw); out = []
    for i, w in enumerate(tw):
        k = st(w)
        if use_audio and (k in W6.HOMO or k in ("ولا", "غنى") or (len(k) > 2 and k.endswith("ك") and k not in ("كده",))):   # بمعنيين: ولا، غنى، كاف الضمير (ئَلْبَك/ئَلْبِك)
            out.append((ah.apply_fixes(af[i].replace("ـ", ""), st(af[i]), "eg")[0], "صوت"))
        else:
            out.append(word(w))
    line = R.apply_line(" ".join(x for x, _ in out), text)
    return (line, [s for _, s in out]) if with_src else line
