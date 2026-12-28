#!/usr/bin/env python3
"""Draw or verify the undead archer's frames from their recipes (BL-08, D-34).

Usage:
    python3 scripts/pose_render/archer_frame.py [name ...] [--write] [--out DIR] [--jobs N] [--blender PATH]

Each recipe in `archer-frames.json` (action, frame, pose) goes through `archer_render.py` and the shared
`to_grid.py`. Without `--write` it FAILS if a grid in `grids/archer/` is not what its recipe produces;
with it, the grid is rewritten. `--out DIR` keeps the grids there instead and never touches `grids/`.
A recipe with a `"size"` is drawn on a larger canvas, with the same middle and the same row for the ground.
A recipe marked `"ground": false` (an arrow in flight) keeps its place on the canvas instead of standing on the ground row.
A recipe marked `"planted": true` also FAILS, and is not written, unless both feet lie flat on the ground row.
With the grid goes `src/assets/archer-anchors.json`: where his neck, his waist and the burning head of his arrow are, in
pixels from his feet (x ahead, y down), for the game to hold him by the throat or to light the arrow.
Then `python3 scripts/check_grid.py archer --build` derives the PNG.
"""

from __future__ import annotations

import argparse
import json
import math
import re
import subprocess
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from PIL import Image

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
GRIDS = ROOT / "grids" / "archer"
CONFIG = HERE / "archer.json"
ANCHORS = ROOT / "src" / "assets" / "archer-anchors.json"
GROUND_ROW = 55
sys.path.insert(0, str(HERE))
import to_grid  # noqa: E402

# Pixels of the 8x8 block a bowstring must cover, and what counts as covered by anything else (as in to_grid).
STRING_MIN, BODY_MIN = 14, to_grid.SCALE * to_grid.SCALE / 2.5
# A boot lying flat touches the ground row with at least this many cells; a toe or a heel alone, with fewer.
SOLE_MIN = 5


def reduce_archer(source: Path, ground: int | None = GROUND_ROW) -> tuple[list[str], int]:
    """Like `to_grid.reduce_render`, but the bowstring stays one cell wide and grows no outline.
    Returns the rows and how far they were shifted down onto `ground`."""
    image = Image.open(source).convert("RGBA")
    pixels = image.load()
    assert pixels is not None
    size = to_grid.SCALE
    string: dict[tuple[int, int], int] = {}
    body: dict[tuple[int, int], int] = {}
    for y in range(image.height):
        for x in range(image.width):
            kind = to_grid.classify(pixels[x, y])  # type: ignore[arg-type]
            if kind:
                votes = string if kind[0] == "string" else body
                cell = (x // size, y // size)
                votes[cell] = votes.get(cell, 0) + 1
                if votes is string:
                    pixels[x, y] = (0, 0, 0, 0)
    with tempfile.NamedTemporaryFile(suffix=".png") as bare:
        image.save(bare.name)
        rows, shift = to_grid.reduce_render(bare.name, ground)
    grid = [list(row) for row in rows]
    tone = to_grid.ROLES[("string", "near")][2]
    for (x, y), count in string.items():
        if count >= STRING_MIN and body.get((x, y), 0) < BODY_MIN and 0 <= y + shift < len(grid):
            grid[y + shift][x] = tone
    return ["".join(row) for row in grid], shift


def canvas(recipe: dict) -> dict:
    """The canvas of a frame: that of the character, or a larger one when the bow does not fit (`"size": [w, h]`)."""
    frame = json.loads(CONFIG.read_text(encoding="utf-8"))["frame"]
    width, height = recipe.get("size", (frame["w"], frame["h"]))
    return {**frame, "w": width, "h": height, "ground": height - 1}


def soles(rows: list[str]) -> list[tuple[int, int]]:
    """Columns (first, last) of every stretch of the figure that rests on the ground row."""
    return [(run.start(), run.end() - 1) for run in re.finditer(r"[^.]+", rows[-1])]


def anchors_of(rows: list[str], points: dict[str, tuple[float, float]]) -> dict[str, list[float]]:
    """What the game needs of a frame, in pixels from his feet with y down; the head of the arrow is its white-hot cell."""
    kept = {"neck": points["neck_01"], "pelvis": points["pelvis"]}
    found = {name: [x, round(-y, 1)] for name, (x, y) in kept.items()}
    if "tip" in points:
        x, y = points["tip"]
        cells = [(col - len(row) // 2, at - len(rows)) for at, row in enumerate(rows) for col, char in enumerate(row) if char == "w"]
        found["tip"] = list(min(cells, key=lambda cell: math.hypot(cell[0] - x, cell[1] + y)))
    return found


def draw(names: list[str], recipes: dict, blender: str) -> dict[str, tuple[list[str], dict]]:
    """The grid and the anchors of each of `names`, all rendered by one Blender."""
    with tempfile.TemporaryDirectory(prefix="archer-") as folder:
        config = json.loads(CONFIG.read_text(encoding="utf-8"))
        for name in names:
            (Path(folder) / f"{name}.json").write_text(json.dumps({**config, "frame": canvas(recipes[name])}), encoding="utf-8")
        jobs = [
            {"config": str(Path(folder) / f"{name}.json"), "action": recipes[name]["action"], "frame": recipes[name]["frame"], "out": str(Path(folder) / name),
             "pose": str(HERE / "archer-poses" / recipes[name]["pose"])}
            for name in names
        ]
        listed = Path(folder) / "jobs.json"
        listed.write_text(json.dumps(jobs), encoding="utf-8")
        command = [
            blender, "-b", "-t", "2", "--python-exit-code", "1", "--python", str(HERE / "archer_batch.py"), "--",
            config["model"], str(listed), str(Path(folder) / "model.blend"),
        ]
        done = subprocess.run(command, cwd=ROOT, capture_output=True, text=True, check=False)
        if done.returncode:
            raise SystemExit(f"FAIL {names[max(0, done.stdout.count('JOB ') - 1)]}: {done.stderr[-800:]}")
        found = [json.loads(line[8:]) for line in done.stdout.splitlines() if line.startswith("ANCHORS")]
        drawn = {}
        for name, job, anchors in zip(names, jobs, found, strict=True):
            bottom = canvas(recipes[name])["ground"]
            ground = bottom if recipes[name].get("ground", True) else None
            rows, shift = reduce_archer(Path(job["out"]) / f"{job['action']}_{job['frame']:03d}.png", ground)
            middle = len(rows[0]) // 2
            # From the character's point on the ground (canvas centre, ground row), facing right: x ahead, y up.
            points = {k: (round(x - middle, 1), round(bottom - y - shift, 1)) for k, (x, y) in anchors.items()}
            print(name, points)
            drawn[name] = rows, anchors_of(rows, points) if recipes[name].get("ground", True) else {}
        return drawn


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("names", nargs="*")
    parser.add_argument("--write", action="store_true")
    parser.add_argument("--out", type=Path)
    parser.add_argument("--jobs", type=int, default=3)
    parser.add_argument("--blender", default=str(Path.home() / ".local" / "bin" / "blender"))
    args = parser.parse_args()
    to_grid.load_config(str(CONFIG))
    recipes = json.loads((HERE / "archer-frames.json").read_text(encoding="utf-8"))["frames"]
    failures = 0
    names = args.names or list(recipes)
    with ThreadPoolExecutor(args.jobs) as pool:
        shares = pool.map(lambda share: draw(share, recipes, args.blender), [names[at :: args.jobs] for at in range(min(args.jobs, len(names)))])
        drawn = {name: frame for share in shares for name, frame in share.items()}
    anchors = json.loads(ANCHORS.read_text(encoding="utf-8")) if ANCHORS.exists() else {}
    for name in names:
        rows, points = drawn[name]
        if recipes[name].get("planted"):
            flat = [run for run in soles(rows) if run[1] - run[0] + 1 >= SOLE_MIN]
            if len(flat) != 2:
                failures += 1
                print(f"FAIL {name}: both feet must lie flat on the ground row, found {soles(rows)}")
                continue
            print(f"ok   {name}: both feet flat on the ground row, columns {flat}")
        target = (args.out or GRIDS) / f"{name}.txt"
        if args.write or args.out:
            target.write_text("\n".join(rows) + "\n", encoding="utf-8")
            print(f"wrote {target}")
            anchors[f"archer-{name}"] = points
        elif target.exists() and target.read_text(encoding="utf-8").splitlines() == rows and anchors.get(f"archer-{name}", {}) == points:
            print(f"ok   {name}")
        else:
            failures += 1
            print(f"FAIL {name}: the recipe does not reproduce {target.relative_to(ROOT)}")
    if args.write and not args.out:
        kept = [f"  {json.dumps(key)}: {json.dumps(anchors[key])}" for key in (f"archer-{name}" for name in recipes) if anchors.get(key)]
        ANCHORS.write_text("{\n" + ",\n".join(kept) + "\n}\n", encoding="utf-8")
    return 1 if failures else 0


if __name__ == "__main__":
    raise SystemExit(main())
