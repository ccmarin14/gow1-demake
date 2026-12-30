#!/usr/bin/env python3
"""Everything the game needs of the Hydra: movement, render and atlas (D-74).

Usage:
    python3 scripts/pose_render/build_hydra.py [--jobs N] [--keep DIR]   # `hydra_motion.py`, Blender and the atlas
    python3 scripts/pose_render/build_hydra.py --atlas DIR               # the atlas again, from the grids kept in DIR
    python3 scripts/pose_render/build_hydra.py --check                   # without Blender: the movement and the atlas agree

There are hundreds of frames, so their grids are not kept in `grids/`: the model (`hydra.json`, `hydra_render.py`) and
the movement (`hydra_motion.py`) are the source, and the atlas (`public/assets/characters/hydra-N.png`) with
`src/sim/hydra-motion.json` is what comes out. Never edit either by hand. The palette is the one of Kratos.
"""

from __future__ import annotations

import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path

from PIL import Image

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
OUT = ROOT / "src/sim/hydra-motion.json"
SHEETS = ROOT / "public/assets/characters"
PAGE = 2048
#: How much further than in the clips a blow can land (`reachPx`): that much more neck is drawn beyond the edge.
SHIFT = 30
SHIFTED = {"bite", "spent", "back", "recoil", "slam", "stuck", "tear", "gather", "dazed", "fall-low"}
sys.path.insert(0, str(HERE))
import hydra_motion  # noqa: E402


def palette() -> dict[str, tuple[int, int, int]]:
    colors = json.loads((ROOT / "palette/kratos.json").read_text())["colors"]
    return {k: tuple(int(v[i:i + 2], 16) for i in (1, 3, 5)) for k, v in colors.items()}


def describe(motion: dict) -> dict:
    """What does not depend on the drawings: the clips, and where the head is in each frame."""
    return {"clips": motion["clips"], "anchors": [hydra_motion.anchors(frame) for frame in motion["frames"]]}


def render(motion_path: Path, frames: Path, jobs: int) -> None:
    blender = Path.home() / ".local/bin/blender"
    command = lambda k: [str(blender), "-b", "--python-exit-code", "1", "--python", str(HERE / "hydra_render.py"), "--",
                         str(HERE / "hydra.json"), str(motion_path), str(frames), f"{k}::{jobs}"]
    running = [subprocess.Popen(command(k), stdout=subprocess.DEVNULL, stderr=subprocess.STDOUT) for k in range(jobs)]
    if any([process.wait() for process in running]):
        raise SystemExit("Blender failed")


def atlas(motion: dict, frames: Path) -> None:
    frame_cfg = json.loads((HERE / "hydra.json").read_text())["frame"]
    origin, deck = frame_cfg["origin_x"], frame_cfg["h"] - frame_cfg["under"]
    colors = palette()
    letters = sorted(colors)
    clip_of = {n: name for name, clip in motion["clips"].items() for n in range(clip["first"], clip["first"] + clip["count"])}
    cut = []
    for n in range(len(motion["frames"])):
        rows = (frames / f"{n:04d}.txt").read_text().split()
        right = origin + hydra_motion.EDGE + (SHIFT if clip_of[n] in SHIFTED else 4)
        rows = [row[:right] for row in rows]
        used = [y for y, row in enumerate(rows) if row.strip(".")]
        if not used:
            cut.append(None)
            continue
        left = min(len(row) - len(row.lstrip(".")) for row in rows if row.strip("."))
        end = max(len(row.rstrip(".")) for row in rows)
        cut.append((left, used[0], [row[left:end] for row in rows[used[0]:used[-1] + 1]]))
    order = sorted((n for n, c in enumerate(cut) if c), key=lambda n: -len(cut[n][2]))
    pages, places = [[0, 0, 0]], {}
    for n in order:
        h, w = len(cut[n][2]), len(cut[n][2][0])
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
    for index, (_, y, shelf) in enumerate(pages):
        sheet = Image.new("P", (PAGE, y + shelf), 0)
        sheet.putpalette([0, 0, 0] + [v for letter in letters for v in colors[letter]])
        lookup = str.maketrans({".": "\0", **{letter: chr(i + 1) for i, letter in enumerate(letters)}})
        for n, (page, x, top, w, h) in places.items():
            if page == index:
                sheet.paste(Image.frombytes("P", (w, h), "".join(cut[n][2]).translate(lookup).encode("latin1")), (x, top))
        sheet.save(SHEETS / f"hydra-{index}.png", transparency=0, optimize=True)
    data = describe(motion)
    # page, x, y, width, height, and its corner from the point of the deck under where her head waits
    data["cuts"] = [None if c is None else [*places[n], c[0] - origin, c[1] - deck] for n, c in enumerate(cut)]
    data["pages"] = len(pages)
    OUT.write_text(json.dumps(data, separators=(",", ":")) + "\n")
    print(f"{len(cut)} frames in {len(pages)} pages, {sum(f.stat().st_size for f in SHEETS.glob('hydra-*.png')) // 1024} KB")


def check() -> int:
    data = json.loads(OUT.read_text())
    problems = []
    fresh = json.loads(json.dumps(describe(hydra_motion.build())))
    if any(data[key] != fresh[key] for key in fresh):
        problems.append("src/sim/hydra-motion.json is not what hydra_motion.py writes: run build_hydra.py")
    allowed = set(palette().values())
    for index in range(data["pages"]):
        sheet = Image.open(SHEETS / f"hydra-{index}.png").convert("RGBA")
        for _, (r, g, b, a) in sheet.getcolors(1 << 16) or []:
            if a not in (0, 255) or (a and (r, g, b) not in allowed):
                problems.append(f"hydra-{index}.png: {(r, g, b, a)} is not in the palette")
        for n, piece in enumerate(data["cuts"]):
            if piece and piece[0] == index and (piece[1] + piece[3] > sheet.width or piece[2] + piece[4] > sheet.height):
                problems.append(f"frame {n} is out of hydra-{index}.png")
    if len(data["cuts"]) != len(data["anchors"]):
        problems.append("there are frames without a drawing")
    print("\n".join(problems) or f"hydra: {len(data['cuts'])} frames ok")
    return 1 if problems else 0


def main() -> int:
    args = sys.argv[1:]
    if "--check" in args:
        return check()
    motion = hydra_motion.build()
    if "--atlas" in args:
        atlas(motion, Path(args[args.index("--atlas") + 1]))
        return 0
    jobs = int(args[args.index("--jobs") + 1]) if "--jobs" in args else min(3, os.cpu_count() or 1)
    with tempfile.TemporaryDirectory() as scratch:
        frames = Path(args[args.index("--keep") + 1]) if "--keep" in args else Path(scratch)
        frames.mkdir(parents=True, exist_ok=True)
        motion_path = Path(scratch) / "motion.json"
        motion_path.write_text(json.dumps(motion))
        render(motion_path, frames, jobs)
        atlas(motion, frames)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
