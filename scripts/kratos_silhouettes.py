#!/usr/bin/env python3
"""Writes src/sim/kratos-silhouettes.json: what the drawings of Kratos cover, for the simulation (arrows hit the drawing).

One entry per frame of grids/kratos/manifest.json: its rows from the deck up, each `[first, last]` drawn column from the
middle of the canvas (facing right), or 0 where nothing is drawn. The simulation does not know which frame of a loop is on
screen, so `loop-idle`, `loop-run` and `loop-walk` hold what at least three in four of their frames cover, and half of them
where the legs swing too much for that: an arrow may sink a little into the drawing there, but it does not stop short of it.

Usage: python3 scripts/kratos_silhouettes.py [--check]
"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
GRIDS = ROOT / 'grids' / 'kratos'
OUT = ROOT / 'src' / 'sim' / 'kratos-silhouettes.json'
LOOPS = {'loop-idle': 'idle', 'loop-run': 'run-long', 'loop-walk': 'walk'}
SHARES = (0.75, 0.5)


def pixels(name: str, width: int, height: int) -> set[tuple[int, int]]:
    rows = [line for line in (GRIDS / name).read_text().splitlines() if len(line) == width]
    assert len(rows) == height, name
    return {(col - width // 2, height - 1 - row) for row, line in enumerate(rows) for col, cell in enumerate(line) if cell != '.'}


def spans(drawn: set[tuple[int, int]]) -> list:
    rows = []
    for up in range(max(up for _, up in drawn) + 1):
        cols = [col for col, row in drawn if row == up]
        rows.append([min(cols), max(cols)] if cols else 0)
    return rows


def build() -> str:
    manifest = json.loads((GRIDS / 'manifest.json').read_text())
    size = manifest['frame_size']
    out = {}
    loops: dict[str, list] = {state: [] for state in LOOPS.values()}
    for frame in manifest['frames']:
        drawn = pixels(frame['file'], size['w'], size['h'])
        out[Path(frame['file']).stem] = spans(drawn)
        if frame['state'] in loops:
            loops[frame['state']].append(drawn)
    for name, state in LOOPS.items():
        frames = loops[state]
        every = set().union(*frames)
        most, half = (spans({c for c in every if sum(c in f for f in frames) >= share * len(frames)}) for share in SHARES)
        out[name] = [most[up] if up < len(most) and most[up] else row for up, row in enumerate(half)]
    lines = [f'  {json.dumps(name)}: {json.dumps(rows, separators=(",", ":"))}' for name, rows in out.items()]
    return '{\n' + ',\n'.join(lines) + '\n}\n'


if __name__ == '__main__':
    text = build()
    if '--check' in sys.argv:
        if OUT.read_text() != text:
            sys.exit(f'{OUT.relative_to(ROOT)} is not what the drawings say: run python3 scripts/kratos_silhouettes.py')
        print('silhouettes ok')
    else:
        OUT.write_text(text)
        print(f'{OUT.relative_to(ROOT)}: {len(text)} bytes')
