#!/usr/bin/env python3
"""Draw or verify the undead archer's frames from their recipes (BL-08, D-34).

Usage:
    python3 scripts/pose_render/archer_frame.py [name ...] [--write] [--out DIR] [--blender PATH]

Each recipe in `archer-frames.json` (action, frame, pose) goes through `archer_render.py` and the shared
`to_grid.py`. Without `--write` it FAILS if a grid in `grids/archer/` is not what its recipe produces;
with it, the grid is rewritten. `--out DIR` keeps the grids there instead and never touches `grids/`.
Then `python3 scripts/check_grid.py archer --build` derives the PNG.
"""

from __future__ import annotations

import argparse
import json
import subprocess
import sys
import tempfile
from pathlib import Path

from PIL import Image

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
GRIDS = ROOT / "grids" / "archer"
CONFIG = HERE / "archer.json"
GROUND_ROW = 55
sys.path.insert(0, str(HERE))
import to_grid  # noqa: E402

# Pixels of the 8x8 block a bowstring must cover, and what counts as covered by anything else (as in to_grid).
STRING_MIN, BODY_MIN = 14, to_grid.SCALE * to_grid.SCALE / 2.5


def reduce_archer(source: Path, ground: int | None = GROUND_ROW) -> list[str]:
    """Like `to_grid.reduce_render`, but the bowstring stays one cell wide and grows no outline."""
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
    return ["".join(row) for row in grid]


def draw(name: str, recipe: dict, blender: str, config: Path = CONFIG) -> list[str]:
    with tempfile.TemporaryDirectory(prefix="archer-") as folder:
        command = [
            blender, "-b", "-t", "2", "--python-exit-code", "1", "--python", str(HERE / "archer_render.py"), "--",
            str(config), recipe["action"], folder, str(recipe["frame"]), str(HERE / "archer-poses" / recipe["pose"]),
        ]
        done = subprocess.run(command, cwd=ROOT, capture_output=True, text=True, check=False)
        if done.returncode:
            raise SystemExit(f"FAIL {name}: {done.stderr[-800:]}")
        print(name, *[line for line in done.stdout.splitlines() if line.startswith("BOW")])
        return reduce_archer(Path(folder) / f"{recipe['action']}_{recipe['frame']:03d}.png")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("names", nargs="*")
    parser.add_argument("--write", action="store_true")
    parser.add_argument("--out", type=Path)
    parser.add_argument("--blender", default=str(Path.home() / ".local" / "bin" / "blender"))
    args = parser.parse_args()
    to_grid.load_config(str(CONFIG))
    recipes = json.loads((HERE / "archer-frames.json").read_text(encoding="utf-8"))["frames"]
    failures = 0
    for name in args.names or recipes:
        rows = draw(name, recipes[name], args.blender)
        target = (args.out or GRIDS) / f"{name}.txt"
        if args.write or args.out:
            target.write_text("\n".join(rows) + "\n", encoding="utf-8")
            print(f"wrote {target}")
        elif target.read_text(encoding="utf-8").splitlines() == rows:
            print(f"ok   {name}")
        else:
            failures += 1
            print(f"FAIL {name}: the recipe does not reproduce {target.relative_to(ROOT)}")
    return 1 if failures else 0


if __name__ == "__main__":
    raise SystemExit(main())
