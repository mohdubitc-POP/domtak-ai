"""أبو الحروف v2 — الكاتب الواحد، نسخة 6 (16 أكتوبر). محمد: «خدني… جيميناي كتبها صح، ليش إحنا غلطنا؟ بدي إياها بشكل قاطع».
  السبب: القاموس بيعطي شكل واحد لكل كلمة ← رمى اللي سمعه جيميناي بالسطر (المعنى). الحل: الكلمات اللي إلها معنيين فعلاً (HOMO، حكم Claude
  من 158 كلمة بعد القواعد؛ الباقي تلخبط جيميناي) ← بالتدريب من تشكيل جيميناي بالسطر نفسه (audio_full)، وبعدها القواعد. كل كلمة تانية ← القاموس (نسخة 5).
  بالتوليد (بلا audio_full): القاموس، أو تشكيل الزبون إذا كتبه.
"""
import re, sys
from pathlib import Path
STUDIO = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(STUDIO / "pipeline"))
import ah_v2_writer_v5 as W5  # noqa: E402
import abu_huroof as ah  # noqa: E402
import abu_huroof_v2_rules as R  # noqa: E402

st = W5.st
HOMO = {"بعدك", "بعده", "بعدي", "بعدها", "بعدنا", "بعدهم", "خد", "خدني", "خده", "خدها", "خدنا", "خدهم", "نفسك", "نفسي", "نفسها", "نفسه",
        "طلع", "كتر", "دور", "حمل", "حنين", "ثانية", "عينك", "حبيتك", "لك", "إن", "ان", "بحب", "حب"}


def write_line(text, audio_full=None, with_src=False):
    tw = text.split(); af = audio_full.split() if audio_full else []
    use_audio = len(af) == len(tw)
    out = []
    for i, w in enumerate(tw):
        if use_audio and st(w) in HOMO:
            out.append((ah.apply_fixes(af[i].replace("ـ", ""), st(af[i]), "eg")[0], "صوت"))
        else:
            out.append(W5.word(w))
    line = R.apply_line(" ".join(x for x, _ in out), text)
    return (line, [s for _, s in out]) if with_src else line
