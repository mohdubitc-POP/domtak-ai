"""أبو الحروف لأي كلام جديد. الاستعمال:
  python3 tools/abu_huroof.py "كلمة أو سطر"
  python3 tools/abu_huroof.py ملف.txt        (كل سطر لحاله، وبيكتب ملف.ah.txt جنبه)
الكلمة اللي إلها أكثر من قراءة وما في صوت بيتعلّم عليها ⚠ (لازم تتأكد منها بالأذن)."""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent/"pipeline"))
import ah_v2_writer_v10 as W
def one(t):
    out, src = W.write_line(t, with_src=True); ws = out.split(); bad = [w for w, raw in zip(ws, t.split()) if W.homo(W.st(raw))]
    return out, bad
a = " ".join(sys.argv[1:]).strip()
if not a: print(__doc__); sys.exit()
p = Path(a)
if p.suffix == ".txt" and p.exists():
    res = []
    for line in p.read_text(encoding="utf-8").splitlines():
        if not line.strip(): res.append(""); continue
        o, b = one(line); res.append(o + (("   ⚠ " + " ".join(b)) if b else "")); print(res[-1])
    q = p.with_suffix(".ah.txt"); q.write_text("\n".join(res), encoding="utf-8"); print("\nانكتب:", q)
else:
    o, b = one(a); print(o); print("⚠ تأكد بالأذن:", " ".join(b)) if b else None
