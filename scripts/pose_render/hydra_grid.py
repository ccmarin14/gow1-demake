#!/usr/bin/env python3
"""Turn the renders of `hydra_render.py` into the grids of the Hydra (D-34, D-74).

Usage:
    python3 scripts/pose_render/hydra_grid.py <render_dir> [--write]

Each 8x8 block of a render takes the letter most of its pixels have, and an outline goes round the silhouette. `--write`
rewrites `grids/hydra/*.txt` and `src/assets/hydra-anchors.json` (for each frame, where her wound (where the blade goes in), brow, nose and eye are from
the point of the deck under her: x right, y down, and `tilt`, the degrees her snout is up); without it they are only compared.
"""

import json
import math
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent.parent
SCALE = 8
CFG = json.loads((ROOT / "scripts/pose_render/hydra.json").read_text(encoding="utf-8"))
COLORS = {name: tuple(int(value[i:i + 2], 16) for i in (1, 3, 5)) for name, value in json.loads((ROOT / CFG["palette"]).read_text(encoding="utf-8"))["colors"].items()}
ANCHORS = ROOT / "src/assets/hydra-anchors.json"


def letter_of(pixel, cache={}):
    if pixel not in cache:
        cache[pixel] = min(COLORS, key=lambda name: sum((a - b) ** 2 for a, b in zip(COLORS[name], pixel)))
    return cache[pixel]


def reduce_render(path: Path) -> list[str]:
    image = Image.open(path).convert("RGBA")
    pixels = image.load()
    width, height = image.width // SCALE, image.height // SCALE
    grid = [["."] * width for _ in range(height)]
    for gy in range(height):
        for gx in range(width):
            votes = {}
            for y in range(gy * SCALE, gy * SCALE + SCALE):
                for x in range(gx * SCALE, gx * SCALE + SCALE):
                    r, g, b, a = pixels[x, y]
                    if a >= 128:
                        name = letter_of((r, g, b))
                        # what is small and gives her a face must not be lost to the skin around it
                        votes[name] = votes.get(name, 0) + CFG.get("weights", {}).get(name, 1)
            if sum(votes.values()) * 2.5 >= SCALE * SCALE:
                grid[gy][gx] = max(votes, key=votes.get)
    outlined = [row[:] for row in grid]
    for y in range(height):
        for x in range(width):
            if grid[y][x] == "." and any(0 <= x + dx < width and 0 <= y + dy < height and grid[y + dy][x + dx] != "." for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))):
                outlined[y][x] = "o"
    return ["".join(row) for row in outlined]


def spots_of(pose: dict) -> dict:
    """Where the points of the skull (`spots`) fall in a pose, from the deck under it: x right, y down."""
    pitch, yaw = math.radians(pose["pitch"]), math.radians(pose.get("yaw", CFG["yaw"]))
    found = {}
    for name, (x, y, z) in CFG["spots"].items():
        x, y, z = (v * CFG["head_scale"] for v in (x, y, z))
        ahead, up = x * math.cos(pitch) + z * math.sin(pitch), z * math.cos(pitch) - x * math.sin(pitch)
        found[name] = [round(pose["at"][0] + ahead * math.cos(yaw) - y * math.sin(yaw), 1), round(-pose["at"][1] - up, 1)]
    return {**found, "tilt": pose["pitch"]}


def main() -> int:
    source, write = Path(sys.argv[1]), "--write" in sys.argv
    anchors = {f"hydra-{name}": spots_of(pose) for name, pose in CFG["poses"].items()}
    drifted = []
    names = [name for name in CFG["poses"] if (source / f"{name}.png").exists()]
    with ProcessPoolExecutor(4) as pool:
        for name, rows in zip(names, pool.map(reduce_render, [source / f"{name}.png" for name in names])):
            grid = ROOT / "grids/hydra" / f"{name}.txt"
            if write:
                grid.write_text("\n".join(rows) + "\n", encoding="utf-8")
            elif grid.read_text(encoding="utf-8").splitlines() != rows:
                drifted.append(name)
    if not write and json.loads(ANCHORS.read_text(encoding="utf-8")) != anchors:
        drifted.append(ANCHORS.name)
    if write:
        ANCHORS.write_text(json.dumps(anchors, indent=2) + "\n", encoding="utf-8")
    print("FAIL " + ", ".join(drifted) if drifted else "ok")
    return 1 if drifted else 0


if __name__ == "__main__":
    raise SystemExit(main())
