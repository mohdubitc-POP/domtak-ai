import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "pipeline"))
import ah_v2_writer_v10 as W

TAG_LINE_RE = re.compile(r"^\s*\[[^\]]+\]\s*$")

def main():
    raw_text = sys.stdin.read()
    lines = raw_text.splitlines()
    out_lines = []
    ambiguous = []

    for line in lines:
        stripped = line.strip()
        if not stripped or TAG_LINE_RE.match(stripped):
            out_lines.append(line)
            continue
        converted, _src = W.write_line(line, with_src=True)
        ws = converted.split()
        raw_ws = line.split()
        for w, rw in zip(ws, raw_ws):
            if W.homo(W.st(rw)):
                ambiguous.append({"raw": rw, "suggested": w})
        out_lines.append(converted)

    # Deduplicate ambiguous words by raw form
    seen = set()
    uniq_ambiguous = []
    for item in ambiguous:
        if item["raw"] not in seen:
            seen.add(item["raw"])
            uniq_ambiguous.append(item)

    sys.stdout.write(
        json.dumps(
            {
                "ok": True,
                "convertedLyrics": "\n".join(out_lines),
                "ambiguousWords": uniq_ambiguous,
            },
            ensure_ascii=False,
        )
    )

if __name__ == "__main__":
    main()
