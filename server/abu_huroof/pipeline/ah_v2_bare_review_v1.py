"""17 أكتوبر (محمد: «شو راح استفيد من غير تشكيل… لازم يكونوا مشكلين عشان اعرف الصح من الغلط» ← «تم»).
  الكلمات اللي ضلّت بلا تشكيل بعد الكاتب v8 (state/ah_v2/bare_occ_v1.json، 178 كلمة) ← Claude شكّلهم (state/ah_v2/bare_mine_v1.json)
  ومرّقهم على قواعد v2 (بحروف أبو الحروف: ئ، گ، ز). صفحة: الكلمة مشكّلة + السطر + مقطع الصوت ← محمد بيكبس ✓ أو ✗ وملاحظة.
  الصوت كله بملف mp3 واحد (مقاطع ورا بعض) والصفحة بتقفز للمقطع. الأجوبة بـ db (collection "bare"). ببلاش، محلي.
  .venv/bin/python pipeline/ah_v2_bare_review_v1.py --out <مجلد>
"""
import argparse, json, re, subprocess, sys, tempfile
from pathlib import Path
STUDIO = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(STUDIO / "pipeline"))
import abu_huroof_v2_rules as R  # noqa: E402

H = "ً-ْ"; st = lambda w: re.sub(f"[{H}]", "", w)  # noqa: E731
PUN = "،,.!?؟:;…\"'«»"; PAD0, PAD1, MAXOCC = 0.4, 0.5, 2


def transfer(k, v):
    """شكلي بالحروف الأصلية (ق) ← حروف أبو الحروف من الكلمة نفسها (ئ/أ/ء/گ/ز)، والحركات تبعي."""
    if " " in v or len(st(v)) != len(k):
        return v
    return "".join(k[i] + c[1:] for i, c in enumerate(R.chars(v)))


def final(k, v):
    return " ".join(R.apply_line(transfer(k, x) if " " not in v else x, st(x)) for x in v.split())


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--out", required=True); a = ap.parse_args()
    out = Path(a.out); out.mkdir(parents=True, exist_ok=True)
    U = json.loads((STUDIO / "state/ah_v2/bare_occ_v1.json").read_text()); M = json.loads((STUDIO / "state/ah_v2/bare_mine_v1.json").read_text())
    items, t, parts = [], 0.0, []
    with tempfile.TemporaryDirectory() as td:
        for n, (k, occ) in enumerate(sorted(U.items(), key=lambda x: -len(x[1]))):
            v = M["forms"][k]; fw = final(k, v); O = []
            for o in occ[:MAXOCC]:
                src = STUDIO / f"data/factory_audio/{o['ds']}/{'rt' if o['ds'] == 'rotana' else 'eg'}_{o['id']}.m4a"
                if o["t0"] is None or not src.exists():
                    continue
                s0 = max(0, o["t0"] - PAD0); d = o["t1"] + PAD1 - s0; wav = Path(td) / f"{len(parts):04d}.wav"
                subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", f"{s0:.2f}", "-t", f"{d:.2f}", "-i", str(src), "-ac", "1", "-ar", "24000", str(wav)], check=True)
                d = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(wav)], capture_output=True, text=True).stdout)
                parts.append(wav)
                line = " ".join(fw if w.strip(PUN) == k else w for w in o["line"].split())
                O.append({"a": round(t, 2), "b": round(t + d, 2), "line": line, "text": o["text"]}); t += d
            items.append({"key": f"b{n:03d}", "k": k, "w": fw, "n": len(occ), "fix": k in M["fix"], "doubt": k in M["doubt"], "occ": O})
        lst = Path(td) / "l.txt"; lst.write_text("".join(f"file '{p}'\n" for p in parts))
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", str(lst), "-ac", "1", "-b:a", "48k", str(out / "clips.mp3")], check=True)
    tpl = (STUDIO / "ui/karaoke/bare_review_tpl.html").read_text()
    (out / "bare_review.html").write_text(tpl.replace("%%DATA%%", json.dumps({"items": items}, ensure_ascii=False).replace("</", "<\\/")))
    print(f"✅ {len(items)} كلمة · {len(parts)} مقطع · {t / 60:.1f} دقيقة صوت")


if __name__ == "__main__":
    main()
