#!/usr/bin/env python3
"""Everything the game needs of the Hydra: her movement and her atlas, from the approved drawing (D-74).

Usage:
    python3 scripts/hydra_anim/build.py [--jobs N]   # draws every frame and writes the atlas and the motion
    python3 scripts/hydra_anim/build.py --check      # she is still the approved drawing, and the files agree with the movement

`layers/` (the drawing, by `split.py`), `skin.py` (bends it) and `motion.py` (how she moves) are the source. The atlas
(`public/assets/characters/hydra-N.png`) and `src/sim/hydra-motion.json` come out of them: never edit either by hand.
"""

from __future__ import annotations

import json
import os
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

from PIL import Image

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
OUT = ROOT / "src/sim/hydra-motion.json"
SHEETS = ROOT / "public/assets/characters"
DRAWING = HERE.parent / "hydra_design/reference.txt"
PAGE = 2048
#: What can be seen, from the point of the deck under where she waits: the rest of the screen on the right and below, with
#: room for the shake of the camera.
RIGHT = 160
sys.path.insert(0, str(HERE))
import motion  # noqa: E402
import skin  # noqa: E402


def describe(data: dict) -> dict:
    """What does not depend on the drawings: the clips, and where the head is in each frame."""
    return {"clips": data["clips"], "anchors": [motion.anchors(frame) for frame in data["frames"]]}


def loose(art: dict) -> int:
    """Pixels that do not touch the rest of her."""
    left = set(art)
    queue = [next(iter(left))]
    left.discard(queue[0])
    while queue:
        x, y = queue.pop()
        for n in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1), (x + 1, y + 1), (x - 1, y - 1), (x + 1, y - 1), (x - 1, y + 1)):
            if n in left:
                left.discard(n)
                queue.append(n)
    return min(len(left), len(art) - len(left))


def cut(frame: dict) -> tuple[int, int, list[str]] | None:
    """The drawing of a frame: its corner and its rows."""
    art = skin.draw(frame["neck"], frame["pitch"], frame["gape"], frame["lags"], frame["shut"])
    if loose(art):
        raise SystemExit(f"she is not in one piece: {loose(art)} loose pixels with the head at {frame['neck'][0]}")
    art = {q: c for q, c in art.items() if q[0] < RIGHT and q[1] <= motion.BOTTOM}
    if not art:
        return None
    left, right = min(x for x, _ in art), max(x for x, _ in art)
    top, bottom = min(y for _, y in art), max(y for _, y in art)
    return left, top, ["".join(art.get((x, y), ".") for x in range(left, right + 1)) for y in range(top, bottom + 1)]


def write(data: dict, jobs: int) -> None:
    with ProcessPoolExecutor(jobs) as pool:
        cuts = list(pool.map(cut, data["frames"], chunksize=8))
    letters = sorted(skin.PALETTE)
    order = sorted((n for n, c in enumerate(cuts) if c), key=lambda n: (-len(cuts[n][2]), n))
    pages, places = [[0, 0, 0]], {}
    for n in order:
        h, w = len(cuts[n][2]), len(cuts[n][2][0])
        x, y, shelf = pages[-1]
        if x + w > PAGE:
            x, y, shelf = 0, y + shelf + 1, 0
        if y + h > PAGE:
            pages.append([0, 0, 0])
            x, y, shelf = pages[-1]
        places[n] = (len(pages) - 1, x, y, w, h)
        pages[-1] = [x + w + 1, y, max(shelf, h)]
    for old in SHEETS.glob("hydra-*.png"):
        old.unlink()
    lookup = str.maketrans({".": "\0", **{letter: chr(i + 1) for i, letter in enumerate(letters)}})
    for index, (_, y, shelf) in enumerate(pages):
        sheet = Image.new("P", (PAGE, y + shelf), 0)
        sheet.putpalette([0, 0, 0] + [int(skin.PALETTE[letter][i:i + 2], 16) for letter in letters for i in (1, 3, 5)])
        for n, (page, x, top, w, h) in places.items():
            if page == index:
                sheet.paste(Image.frombytes("P", (w, h), "".join(cuts[n][2]).translate(lookup).encode("latin1")), (x, top))
        sheet.save(SHEETS / f"hydra-{index}.png", transparency=0, optimize=True)
    out = describe(data)
    # page, x, y, width, height, and its corner from the point of the deck under where her head waits
    out["cuts"] = [None if c is None else [*places[n], c[0], c[1]] for n, c in enumerate(cuts)]
    out["pages"] = len(pages)
    OUT.write_text(json.dumps(out, separators=(",", ":")) + "\n")
    print(f"{len(cuts)} frames in {len(pages)} pages, {sum(f.stat().st_size for f in SHEETS.glob('hydra-*.png')) // 1024} KB")


def check() -> int:
    data = json.loads(OUT.read_text())
    problems = []
    rows = DRAWING.read_text().split()
    want = {(x, y): c for y, row in enumerate(rows) for x, c in enumerate(row) if c != "."}
    if {q: c for q, c in skin.draw(skin.REST).items() if q[1] < len(rows)} != want:
        problems.append("at rest she is not the approved drawing")
    if len(skin.rest_patch()) > len(want) * 0.02:
        problems.append(f"bending gives back a different drawing: {len(skin.rest_patch())} pixels")
    fresh = json.loads(json.dumps(describe(motion.build())))
    if any(data[key] != fresh[key] for key in fresh):
        problems.append("src/sim/hydra-motion.json is not what motion.py writes: run build.py")
    allowed = {tuple(int(v[i:i + 2], 16) for i in (1, 3, 5)) for v in skin.PALETTE.values()}
    for index in range(data["pages"]):
        sheet = Image.open(SHEETS / f"hydra-{index}.png").convert("RGBA")
        for _, (r, g, b, a) in sheet.getcolors(1 << 16) or []:
            if a not in (0, 255) or (a and (r, g, b) not in allowed):
                problems.append(f"hydra-{index}.png: {(r, g, b, a)} is not a colour of the drawing")
        for n, piece in enumerate(data["cuts"]):
            if piece and piece[0] == index and (piece[1] + piece[3] > sheet.width or piece[2] + piece[4] > sheet.height):
                problems.append(f"frame {n} is out of hydra-{index}.png")
    if len(data["cuts"]) != len(data["anchors"]):
        problems.append("there are frames without a drawing")
    print("\n".join(problems) or f"hydra: {len(data['cuts'])} frames ok, the same drawing at rest")
    return 1 if problems else 0


if __name__ == "__main__":
    args = sys.argv[1:]
    if "--check" in args:
        raise SystemExit(check())
    write(motion.build(), int(args[args.index("--jobs") + 1]) if "--jobs" in args else min(6, os.cpu_count() or 1))
