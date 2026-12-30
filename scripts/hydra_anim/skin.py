"""Bends the approved drawing of the Hydra along another neck (D-74): flat pixels in, flat pixels out.

There is no model: the only source is the drawing itself, in the layers of `split.py`. The neck is one strip, laid along a
single curve, so it cannot come apart; the head turns whole at the end of it, with the jaw stretching as skin does; each
fin turns with the neck where it grows. Colours are never mixed: a pixel takes the letter most of its area falls on, and
the 1 px outline and the lines of the belly are drawn again on top. At rest it gives the drawing back.

Pixels of the drawing: X to the right, Y down; the pixel (x, y) goes from there to (x + 1, y + 1). `s` runs along the neck from the head, `n` across it, towards the back.
"""

from __future__ import annotations

import math
import sys
from pathlib import Path

from PIL import Image, ImageDraw

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "hydra_design"))
import trace_parts as traced  # noqa: E402
from pixels import spline  # noqa: E402
from reference import pal as PALETTE  # noqa: E402

Point = tuple[float, float]
#: Pixels between two samples of the neck, along and across.
STEP = 0.5
FOUR = ((1, 0), (-1, 0), (0, 1), (0, -1))
BELLY, SKIN = "SMD", "abe"


def on_drawing(points) -> list[Point]:
    """From the units of the tracing to the pixels of the drawing."""
    return [(450 - 0.19 * p[0], 0.19 * p[1] - 6) for p in points]


def layer(name: str) -> dict[tuple[int, int], str]:
    rows = (HERE / "layers" / f"{name}.txt").read_text().split("\n")
    return {(x, y): c for y, row in enumerate(rows) for x, c in enumerate(row) if c != "."}


def around(mask) -> set:
    return {(x + a, y + b) for x, y in mask for a, b in FOUR} - set(mask)


def filled(points, box) -> set:
    """Pixels at least half inside of a polygon."""
    left, top, w, h = box
    scale = 4
    sheet = Image.new("L", (w * scale, h * scale))
    ImageDraw.Draw(sheet).polygon([((x - left) * scale, (y - top) * scale) for x, y in points], fill=255)
    data = sheet.resize((w, h), Image.BOX).tobytes()
    return {(i % w + left, i // w + top) for i, v in enumerate(data) if v >= 128}


def resample(points: list[Point], step: float, length: float) -> list[Point]:
    """Points `step` apart along a polyline, going straight on past its end."""
    out, left, i = [points[0]], step, 0
    a = points[0]
    (px, py), (qx, qy) = points[-2:]
    size = math.dist((px, py), (qx, qy)) or 1
    row = points[1:] + [(qx + (qx - px) / size * length, qy + (qy - py) / size * length)]
    count = round(length / step)
    while len(out) <= count and i < len(row):
        gap = math.dist(a, row[i])
        if gap >= left:
            a = (a[0] + (row[i][0] - a[0]) * left / gap, a[1] + (row[i][1] - a[1]) * left / gap)
            out.append(a)
            left = step
        else:
            left -= gap
            a = row[i]
            i += 1
    return out


def normals(row: list[Point]) -> list[Point]:
    out = []
    for i in range(len(row)):
        (ax, ay), (bx, by) = row[max(0, i - 2)], row[min(len(row) - 1, i + 2)]
        size = math.dist((ax, ay), (bx, by)) or 1
        out.append(((by - ay) / size, (ax - bx) / size))
    return out


def reach(origin: Point, way: Point, line: list[Point]) -> float:
    """How far the line is from a point, that way."""
    best = 1e9
    (ox, oy), (dx, dy) = origin, way
    for (ax, ay), (bx, by) in zip(line, line[1:]):
        ex, ey = bx - ax, by - ay
        cross = dx * ey - dy * ex
        if abs(cross) < 1e-9:
            continue
        along = ((ax - ox) * ey - (ay - oy) * ex) / cross
        at = ((ax - ox) * dy - (ay - oy) * dx) / cross
        if -1e-6 <= at <= 1 + 1e-6 and 0 < along < best:
            best = along
    return best


def _centre() -> tuple[list[Point], list[float], list[float]]:
    """The middle of the neck in the drawing, and how far its back and its belly are from it."""
    def longer(row):
        (ax, ay), (bx, by) = row[1], row[0]
        (cx, cy), (dx, dy) = row[-2:]
        return [(bx + (bx - ax) * 20, by + (by - ay) * 20), *row, (dx + (dx - cx) * 60, dy + (dy - cy) * 60)]

    back, front = (on_drawing(spline(p, False)) for p in (traced.BACK, traced.FRONT))
    measure = lambda row: resample(row, sum(map(math.dist, row, row[1:])) / 160, sum(map(math.dist, row, row[1:])))[:161]
    middle = [((a + c) / 2, (b + d) / 2) for (a, b), (c, d) in zip(measure(back), measure(front))]
    back, front = longer(back), longer(front)
    for _ in range(8):
        moved = []
        for p, (nx, ny) in zip(middle, normals(middle)):
            b, f = reach(p, (nx, ny), back), reach(p, (-nx, -ny), front)
            k = (b - f) / 2 if max(b, f) < 90 else 0
            moved.append((p[0] + nx * k, p[1] + ny * k))
        for _ in range(3):
            moved = [moved[0]] + [tuple((a + 2 * b + c) / 4 for a, b, c in zip(*moved[i - 1:i + 2])) for i in range(1, len(moved) - 1)] + [moved[-1]]
        middle = moved
    middle = resample(middle, STEP, sum(map(math.dist, middle, middle[1:])) - 24)
    ways = normals(middle)
    return middle, [reach(p, n, back) for p, n in zip(middle, ways)], [reach(p, (-n[0], -n[1]), front) for p, n in zip(middle, ways)]


REST, TO_BACK, TO_BELLY = _centre()
#: Length of the neck in the drawing; further down the same scales are drawn over and over.
DRAWN = len(REST) - 1
REST_WAYS = normals(REST)
JOINT = REST[0]


def angles(row: list[Point]) -> list[float]:
    """Direction of the neck at each sample, without jumps of a whole turn."""
    out: list[float] = []
    for (nx, ny) in normals(row):
        a = math.atan2(nx, -ny)
        if out:
            a += 2 * math.pi * round((out[-1] - a) / (2 * math.pi))
        out.append(a)
    return out


REST_ANGLES = angles(REST)


def upscaled(art: dict, times: int = 2) -> tuple[dict, int]:
    """Scale2x, twice: slanted edges stay clean when the piece is turned."""
    for _ in range(times):
        out = {}
        for x, y in set(art) | around(art):
            c, up, down = art.get((x, y), "."), art.get((x, y - 1), "."), art.get((x, y + 1), ".")
            left, right = art.get((x - 1, y), "."), art.get((x + 1, y), ".")
            four = [c] * 4
            if up != down and left != right:
                four = [up if up == left else c, up if up == right else c, down if down == left else c, down if down == right else c]
            for k, v in enumerate(four):
                if v != ".":
                    out[(2 * x + k % 2, 2 * y + k // 2)] = v
        art = out
    return art, 2 ** times


# ---- the pieces, from the layers -------------------------------------------------------------------------------------

def _pieces():
    from pixels import setT, poly
    import pixels
    height, pixels.H = pixels.H, 340
    setT(0.19, 30, -6)
    mirrored = lambda mask: {(479 - x, y) for x, y in mask}
    seam = [mirrored(poly(p)) for p in (traced.JAW, traced.HORN1, traced.HORN2, traced.HORN3)]
    solid = set().union(*seam, *(mirrored(poly(p)) for p in (traced.SKULL, traced.MOUTH, *traced.CREST)))
    pixels.H = height
    head = layer("head")
    teeth = {q for q, c in head.items() if c == "t"}
    # the dark edge outside of the head is drawn again; the dark of the mouth and of the eye is part of it
    head = {q: c for q, c in head.items() if c != "o" or q in solid}
    upper = {q: "t" for q in teeth if q[1] < 106}
    lower = {q: "t" for q in teeth if q[1] >= 106}
    bare = {q: c for q, c in head.items() if q not in teeth}
    for q in sorted(teeth & solid, key=lambda q: -q[1]):
        near = [bare[n] for n in around({q}) if n in bare]
        bare[q] = "o" if q in upper else max("orR", key=near.count) if near else "o"
    fins = [layer(f"fin{i}") for i in range(5)]
    return bare, set().union(*seam), upper, lower, [{q: c for q, c in fin.items() if c != "o"} for fin in fins]


HEAD, EDGED, UPPER, LOWER, FINS = _pieces()
HEAD_BIG, UPPER_BIG, LOWER_BIG = (upscaled(p) for p in (HEAD, UPPER, LOWER))
FINS_BIG = [upscaled(fin) for fin in FINS]
#: The root of each fin: the sample of the neck it grows from.
ROOTS = []
for _points in traced.FINS:
    _ends = on_drawing([_points[0], _points[-2]] if len(_points) < 8 else [_points[0], _points[5]])
    _mid = (sum(p[0] for p in _ends) / 2, sum(p[1] for p in _ends) / 2)
    ROOTS.append(min(range(DRAWN), key=lambda i: math.dist(_mid, (REST[i][0] + REST_WAYS[i][0] * TO_BACK[i], REST[i][1] + REST_WAYS[i][1] * TO_BACK[i]))))


#: How much of each fin grows from the skull and not from the neck.
ON_SKULL = (0, 0, 0, 0.1, 0.6)


def _neck():
    """The skin of the neck without its lines, and the lines as points along and across it."""
    art = layer("neck")
    body = set(art)
    lines: list[list[tuple[int, int]]] = []
    left = {q for q, c in art.items() if c == "c"}
    while left:
        start = left.pop()
        group, queue = {start}, [start]
        while queue:
            x, y = queue.pop()
            for a in (-1, 0, 1):
                for b in (-1, 0, 1):
                    if (x + a, y + b) in left:
                        left.remove((x + a, y + b))
                        group.add((x + a, y + b))
                        queue.append((x + a, y + b))
        if len(group) > 5:
            lines.append(sorted(group))
    divide = on_drawing(spline(traced.DIVIDE, False))
    front = on_drawing(spline(traced.FRONT, False))
    belly = filled(divide + front[::-1], (250, 0, 230, 340)) & body
    plain = {q: c for q, c in art.items() if (c in BELLY) == (q in belly) and c in BELLY + SKIN}
    hollow = body - set(plain)
    while hollow:
        done = {}
        for q in hollow:
            near = [plain[n] for n in around({q}) if n in plain and (plain[n] in BELLY) == (q in belly)] or [plain[n] for n in around({q}) if n in plain]
            if near:
                done[q] = max(sorted(set(near)), key=near.count)
        if not done:
            break
        plain.update(done)
        hollow -= set(done)

    def place(q) -> tuple[float, float]:
        q = (q[0] + 0.5, q[1] + 0.5)
        i = min(range(DRAWN), key=lambda k: abs((q[0] - REST[k][0]) * -REST_WAYS[k][1] + (q[1] - REST[k][1]) * REST_WAYS[k][0]) + 0.02 * math.dist(q, REST[k]))
        return i, (q[0] - REST[i][0]) * REST_WAYS[i][0] + (q[1] - REST[i][1]) * REST_WAYS[i][1]

    return plain, [sorted((place(q) for q in line), key=lambda p: p[1]) for line in lines]


PLAIN, LINES = _neck()
#: What repeats further down than the drawing goes: from one line of the belly to another, two scales on.
_starts = sorted(sum(p[0] for p in line) / len(line) for line in LINES)
LOOP = round(_starts[-2] - _starts[-4])
LOOP_END = round(_starts[-2])


def sample_of(i: int) -> int:
    """The sample of the drawing for one of the neck, however far down."""
    return i if i < LOOP_END else LOOP_END - LOOP + (i - LOOP_END) % LOOP


#: Letter of each sample of the neck, across it from the belly to the back.
def _strips():
    strips = []
    for i in range(DRAWN + 1):
        (x, y), (nx, ny) = REST[i], REST_WAYS[i]
        first, last = -math.floor(TO_BELLY[i] / STEP), math.floor(TO_BACK[i] / STEP)
        row = [PLAIN.get((math.floor(x + nx * k * STEP), math.floor(y + ny * k * STEP))) for k in range(first, last + 1)]
        strips.append((first, row))
    return strips


STRIPS = _strips()


# ---- drawing ---------------------------------------------------------------------------------------------------------

def line_of(points: list[Point]) -> list[tuple[int, int]]:
    out: list[tuple[int, int]] = []
    for (ax, ay), (bx, by) in zip(points, points[1:]):
        n = max(1, math.ceil(max(abs(bx - ax), abs(by - ay)) * 2))
        for k in range(n + 1):
            q = (math.floor(ax + (bx - ax) * k / n), math.floor(ay + (by - ay) * k / n))
            if not out or out[-1] != q:
                out.append(q)
    row: list[tuple[int, int]] = []
    for i, q in enumerate(out):
        if row and i + 1 < len(out) and abs(row[-1][0] - out[i + 1][0]) == 1 and abs(row[-1][1] - out[i + 1][1]) == 1 and (q[0] == row[-1][0] or q[1] == row[-1][1]):
            continue
        row.append(q)
    return row


def specks(art: dict, mask, least: int) -> None:
    """An island of one letter smaller than `least` takes the letter around it."""
    seen: set = set()
    for q in sorted(mask):
        if q in seen:
            continue
        letter, island, queue = art[q], {q}, [q]
        while queue:
            x, y = queue.pop()
            for a, b in FOUR:
                n = (x + a, y + b)
                if n not in island and n in mask and art[n] == letter:
                    island.add(n)
                    queue.append(n)
        seen |= island
        if len(island) < least:
            near = [art[n] for n in around(island) if n in mask]
            if near:
                new = max(sorted(set(near)), key=near.count)
                for n in island:
                    art[n] = new


def turned(big: tuple[dict, int], pivot: Point, at: Point, degrees: float, bend=None) -> dict:
    """A piece turned around `pivot`, which lands on `at`. `bend` says where a point of the moved piece was at rest."""
    art, k = big
    cos, sin = math.cos(math.radians(degrees)), math.sin(math.radians(degrees))
    xs, ys = [q[0] / k for q in art], [q[1] / k for q in art]
    corners = [(x, y) for x in (min(xs), max(xs) + 1) for y in (min(ys), max(ys) + 14 if bend else max(ys) + 1)]
    spots = [(at[0] + (x - pivot[0]) * cos - (y - pivot[1]) * sin, at[1] + (x - pivot[0]) * sin + (y - pivot[1]) * cos) for x, y in corners]
    out = {}
    subs = (-0.34, 0.0, 0.34)
    get = art.get
    for ty in range(math.floor(min(p[1] for p in spots)) - 1, math.ceil(max(p[1] for p in spots)) + 2):
        for tx in range(math.floor(min(p[0] for p in spots)) - 1, math.ceil(max(p[0] for p in spots)) + 2):
            votes: dict[str, int] = {}
            for a in subs:
                for b in subs:
                    dx, dy = tx + 0.5 + a - at[0], ty + 0.5 + b - at[1]
                    x, y = pivot[0] + dx * cos + dy * sin, pivot[1] - dx * sin + dy * cos
                    if bend:
                        x, y = bend(x, y)
                    c = get((math.floor(x * k), math.floor(y * k)))
                    if c:
                        votes[c] = votes.get(c, 0) + 1
            if votes and sum(votes.values()) >= 5:
                out[(tx, ty)] = max(sorted(votes), key=votes.get)
    return out


#: The mouth of the drawing: its roof, how far it opens, and from where to where the cheek stretches with the jaw.
ROOF, GAPE, CHEEK = 98.0, 28.0, (352.0, 319.0)


def stretch(x: float) -> float:
    f = max(0.0, min(1.0, (CHEEK[0] - x) / (CHEEK[0] - CHEEK[1])))
    return f * f * (3 - 2 * f)


def jaw_bend(gape: float):
    """`gape`: 1 as in the drawing, 0 shut."""
    def back(x: float, y: float) -> Point:
        if y <= ROOF:
            return x, y
        k = max(0.04, 1 + (gape - 1) * stretch(x))
        return (x, ROOF + (y - ROOF) / k) if y <= ROOF + k * GAPE else (x, y - (k - 1) * GAPE)
    return back


def on_head(point: Point, joint: Point, pitch: float, gape: float | None = None) -> Point:
    """Where a point of the head of the drawing is. `gape`: for those of the jaw."""
    x, y = point
    if gape is not None and y > ROOF:
        y += (gape - 1) * stretch(x) * min(GAPE, y - ROOF)
    cos, sin = math.cos(math.radians(pitch)), math.sin(math.radians(pitch))
    dx, dy = x - JOINT[0], y - JOINT[1]
    return joint[0] + dx * cos - dy * sin, joint[1] + dx * sin + dy * cos


def draw(neck: list[Point], pitch: float = 0, gape: float = 1, lags=(0, 0, 0, 0, 0), shut: bool = False) -> dict:
    """The Hydra with her neck along `neck` (samples `STEP` apart, from the joint of the head on)."""
    art = bent(neck, pitch, gape, lags)
    if shut:
        # the lid over the eye, and the line where it ends
        eye = {q for q, c in art.items() if c in "yY"}
        art.update({q: "b" if (q[0], q[1] + 1) in eye else "o" for q in eye})
    # as in the drawing, moved by whole pixels: then it is the drawing, to the last pixel
    dx, dy = round(neck[0][0] - JOINT[0]), round(neck[0][1] - JOINT[1])
    if abs(pitch) < 0.5 and abs(gape - 1) < 0.02 and max(map(abs, lags)) < 1 and len(neck) >= DRAWN and all(
            math.dist((x + dx, y + dy), q) < 0.75 for (x, y), q in zip(REST[:VISIBLE], neck)):
        for (x, y), letter in rest_patch().items():
            if letter == ".":
                art.pop((x + dx, y + dy), None)
            else:
                art[(x + dx, y + dy)] = letter
    return art


#: Samples of the neck down to the end of the drawing.
VISIBLE = 560
_patch: dict = {}


def rest_patch() -> dict:
    """The few pixels that bending the drawing by nothing does not give back."""
    if not _patch:
        rows = (HERE.parent / "hydra_design/reference.txt").read_text().split()
        want = {(x, y): c for y, row in enumerate(rows) for x, c in enumerate(row) if c != "."}
        got = bent(REST, 0, 1, (0, 0, 0, 0, 0))
        _patch.update({q: want.get(q, ".") for q in set(want) | set(got) if q[1] < len(rows) and want.get(q) != got.get(q)})
    return _patch


def bent(neck: list[Point], pitch: float, gape: float, lags) -> dict:
    art: dict = {}
    ways = normals(neck)
    turn = angles(neck)
    joint = neck[0]
    for i, fin in enumerate(FINS_BIG):
        r = ROOTS[i]
        if r >= len(neck):
            continue
        root = lambda row, way: (row[r][0] + way[r][0] * TO_BACK[r], row[r][1] + way[r][1] * TO_BACK[r])
        piece = turned(fin, root(REST, REST_WAYS), root(neck, ways), math.degrees(turn[r] - REST_ANGLES[r]) * (1 - ON_SKULL[i]) + pitch * ON_SKULL[i] + lags[i])
        art.update(dict.fromkeys(around(piece), "o"))
        art.update(piece)

    # the neck: every sample votes for the pixel it falls on
    votes: dict = {}
    backs, fronts = [], []
    for i, ((x, y), (nx, ny)) in enumerate(zip(neck, ways)):
        k = sample_of(i)
        # past the drawing the neck stays as wide as at its end
        wide = min(i, DRAWN)
        backs.append((x + nx * TO_BACK[wide], y + ny * TO_BACK[wide]))
        fronts.append((x - nx * TO_BELLY[wide], y - ny * TO_BELLY[wide]))
        first, row = STRIPS[k]
        grow = 1.0 if wide == k else (TO_BACK[wide] + TO_BELLY[wide]) / (TO_BACK[k] + TO_BELLY[k])
        nx, ny = nx * STEP * grow, ny * STEP * grow
        for n, letter in enumerate(row, first):
            if letter:
                key = (math.floor(x + nx * n), math.floor(y + ny * n), letter)
                votes[key] = votes.get(key, 0) + 1
    outline = backs + fronts[::-1]
    left, top = math.floor(min(p[0] for p in outline)) - 2, math.floor(min(p[1] for p in outline)) - 2
    box = (left, top, math.ceil(max(p[0] for p in outline)) - left + 3, math.ceil(max(p[1] for p in outline)) - top + 3)
    # piece by piece, so that a tight bend does not turn the shape inside out
    body = set()
    for i in range(0, len(neck) - 1, 40):
        j = min(len(neck), i + 42)
        body |= filled(backs[i:j] + fronts[i:j][::-1], box)
    skin: dict = {}
    best: dict = {}
    for (x, y, letter), count in votes.items():
        if (x, y) in body and (count, letter) > best.get((x, y), (0, "")):
            best[(x, y)] = (count, letter)
            skin[(x, y)] = letter
    hollow = body - set(skin)
    while hollow:
        done = {}
        for q in hollow:
            near = [skin[n] for n in around({q}) if n in skin]
            if near:
                done[q] = max(sorted(set(near)), key=near.count)
        if not done:
            break
        skin.update(done)
        hollow -= set(done)
    specks(skin, set(skin), 5)
    belly = {q for q, c in skin.items() if c in BELLY}
    period = 0
    while True:
        drawn_any = False
        for line in LINES:
            low = min(p[0] for p in line)
            if period and low < LOOP_END - LOOP:
                continue
            if max(p[0] for p in line) + period * LOOP >= len(neck):
                continue
            drawn_any = True
            points = []
            for i, n in line:
                j = i + period * LOOP
                grow = (TO_BACK[min(j, DRAWN)] + TO_BELLY[min(j, DRAWN)]) / (TO_BACK[i] + TO_BELLY[i])
                points.append((neck[j][0] + ways[j][0] * n * grow, neck[j][1] + ways[j][1] * n * grow))
            skin.update({q: "c" for q in line_of(points) if q in belly})
        if period and not drawn_any:
            break
        period += 1
    other = body - belly
    skin.update({q: "a" for q in belly if any(n in other for n in around({q}))})
    art.update(dict.fromkeys(around(body), "o"))
    art.update(skin)

    head = turned(HEAD_BIG, JOINT, joint, pitch, jaw_bend(gape))
    specks(head, {q for q, c in head.items() if c not in "yYoa"}, 3)
    # over the neck only the horns and the jaw have an edge: the skull goes on into it
    cos, sin = math.cos(math.radians(pitch)), math.sin(math.radians(pitch))
    back = jaw_bend(gape)

    def edged(q) -> bool:
        dx, dy = q[0] + 0.5 - joint[0], q[1] + 0.5 - joint[1]
        x, y = back(JOINT[0] + dx * cos + dy * sin, JOINT[1] - dx * sin + dy * cos)
        return (math.floor(x), math.floor(y)) in EDGED

    art.update({q: "o" for q in around(head) if q not in body or any(n in head and edged(n) for n in around({q}))})
    art.update(head)
    shift = (gape - 1) * GAPE
    down = (-math.sin(math.radians(pitch)) * shift, math.cos(math.radians(pitch)) * shift)
    for big, at in ((UPPER_BIG, joint), (LOWER_BIG, (joint[0] + down[0], joint[1] + down[1]))):
        teeth = turned(big, JOINT, at, pitch)
        art.update({q: "o" for q in around(teeth) if q not in head})
        art.update(teeth)
    return art


def image(art: dict, box) -> Image.Image:
    left, top, w, h = box
    out = Image.new("RGBA", (w, h))
    for (x, y), c in art.items():
        if left <= x < left + w and top <= y < top + h:
            v = PALETTE[c]
            out.putpixel((x - left, y - top), (int(v[1:3], 16), int(v[3:5], 16), int(v[5:7], 16), 255))
    return out
