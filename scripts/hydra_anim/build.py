"""Packs the approved drawing of the Hydra for the game, which bends it as she moves (D-74).

    python3 scripts/hydra_anim/build.py            # writes src/entities/hydra-skin.json and src/sim/hydra-poses.json
    python3 scripts/hydra_anim/build.py --check    # fails if they are not what the layers and the poses give

`split.py` cuts the drawing in layers and `skin.py` measures them, for `src/entities/hydraSkin.ts` to draw her;
`poses.py` has the poses that `src/sim/hydraBody.ts` moves her through.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

import poses
import skin

ROOT = Path(__file__).resolve().parent.parent.parent


def piece(art) -> dict:
    """The rows of a piece and the pixel of the drawing its corner is."""
    left, top = min(q[0] for q in art), min(q[1] for q in art)
    right, bottom = max(q[0] for q in art), max(q[1] for q in art)
    get = art.get if isinstance(art, dict) else lambda q, d: "x" if q in art else d
    return {"x": left, "y": top, "rows": ["".join(get((x, y), ".") for x in range(left, right + 1)) for y in range(top, bottom + 1)]}


def pack() -> dict:
    two = lambda row: [round(v, 2) for v in row]
    return {
        "note": "Written by scripts/hydra_anim/build.py from the layers of the approved drawing: do not edit.",
        "palette": skin.PALETTE,
        "rest": [round(v, 3) for p in skin.REST for v in p],
        "toBack": two(skin.TO_BACK), "toBelly": two(skin.TO_BELLY),
        "loop": skin.LOOP, "loopEnd": skin.LOOP_END,
        "strips": [{"first": first, "row": "".join(c or "." for c in row)} for first, row in skin.STRIPS],
        "lines": [[[i, round(n, 2)] for i, n in line] for line in skin.LINES],
        "head": piece(skin.HEAD), "edged": piece(skin.EDGED), "upper": piece(skin.UPPER), "lower": piece(skin.LOWER),
        "fins": [{**piece(fin), "root": root, "onSkull": share} for fin, root, share in zip(skin.FINS, skin.ROOTS, skin.ON_SKULL)],
        "drawing": (skin.HERE.parent / "hydra_design/reference.txt").read_text().split(),
    }


if __name__ == "__main__":
    for target, data in (("src/entities/hydra-skin.json", pack()), ("src/sim/hydra-poses.json", poses.pack())):
        text = json.dumps(data, separators=(",", ":")) + "\n"
        if "--check" not in sys.argv:
            (ROOT / target).write_text(text)
            print(f"{target}: {len(text) // 1024} KB")
        elif not (ROOT / target).exists() or (ROOT / target).read_text() != text:
            sys.exit(f"FAIL {target} is not up to date: run scripts/hydra_anim/build.py")
        else:
            print(f"{target} ok")
