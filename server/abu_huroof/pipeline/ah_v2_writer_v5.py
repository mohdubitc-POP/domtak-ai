"""أبو الحروف v2 — الكاتب الواحد، نسخة 5 (16 أكتوبر): القاموس من الحكم v3 (الصوت بشكلين ← جيميناي القاموس). نسخة 4: القاموس من الحكم v2 («بمعنيين» ≥ 40%). (نسخة 3:) الكاتب الواحد، نسخة 3 (16 أكتوبر): نفس نسخة 2 بس RARE = 1 (كل كلمة بالقاموس بتتشكّل، حتى اللي إجت مرة). (الأصل نسخة 2:) نفس ah_v2_writer.py بس القاموس = القاموس الذهبي المحكوم (state/ah_v2/judged_v3_15908.json):
  جيميناي نص بقواعدنا + الصوت كحَكَم (73% متّفقين). محمد: «أبو الحروف بيكبر كل ما زاد التدريب».
  1) الكلمة بالقاموس وإجت ≥ 3 مرات بأغانينا ← شكلها من القاموس.
  2) نادرة (< 3) أو جديدة أو «بمعنيين» ← قواعد أبو الحروف بس، بلا تشكيل — بالتدريب وبالتوليد نفس الشي، فالقارئ بيتعلّم يقرا الكلمة الفاضية من الصوت.
  3) القواعد v2 على السطر كله. ولا جيميناي وقت التوليد.
"""
import json, re, sys
from collections import Counter
from pathlib import Path

STUDIO = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(STUDIO / "pipeline"))
from abu_huroof import core as ahc  # noqa: E402
import abu_huroof_v2_rules as R  # noqa: E402

H = "ً-ْ"
st = lambda w: re.sub(f"[{H}ـ]", "", w)  # noqa: E731
RARE = 1   # نسخة 3: كل كلمة بالقاموس مشكّلة (محمد: «لسا في كلمات مش مشكّلة»)
_S = None


def load():
    global _S
    if _S is None:
        J = json.loads((STUDIO / "state/ah_v2/judged_v3_15908.json").read_text())["rows"]
        D = {st(r["word"]): r["final"] for r in J if r["why"] != "بمعنيين ← بلا تشكيل" and re.search(f"[{H}]", r["final"] or "")
             and not re.search("[A-Za-z]", r["word"])}
        cnt = Counter(json.loads((STUDIO / "state/ah_v2/word_counts.json").read_text())) if (STUDIO / "state/ah_v2/word_counts.json").exists() else Counter()
        _S = (D, cnt)
    return _S


def word(tw):
    D, cnt = load(); k = st(tw)
    if re.search("[A-Za-z]", tw):   # إنجليزي بيضل زي ما هو (محمد)
        return tw, "إنجليزي"
    if k in D and cnt.get(k, RARE) >= RARE:
        return D[k], "قاموس"
    L = ahc.load("eg")
    return L["rules"]["word"](k, L["qaf"]), "قواعد"


def write_line(text, with_src=False):
    out = [word(w) for w in text.split()]
    line = R.apply_line(" ".join(x for x, _ in out), text)
    return (line, [s for _, s in out]) if with_src else line
