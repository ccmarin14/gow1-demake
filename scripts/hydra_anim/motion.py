"""The movement of the Hydra: the curve of her neck, her head and her jaw in every frame of every clip (D-74).

Taken from filmed snakes and morays (`docs/direccion.md` 8). What makes her one animal and not a puppet: a pose is not a
set of joints but the direction of the neck at each point of it, and one pose turns into another by changing its bends,
as a neck does; the length never changes, and what is missing or left over comes from below the screen. Every change starts
at the base and gets to the head last, and a wave runs along the neck all the time.

Pixels from the point of the deck under where she waits: X to the right, Y down. A clip begins where the one before it ends.
"""

from __future__ import annotations

import math

import skin

#: Point of the drawing that is that point of the deck.
HOME = (330, 258)
#: Below this nothing is seen: the end of the screen, and what the camera shakes.
BOTTOM = 20
#: Pixels between two directions of the neck, and how many: enough for the longest neck.
SPAN, COUNT = 4, 112
#: Points of the head of the drawing: its middle, where the blade goes in, the eye and the end of the nose.
MIDDLE, WOUND, EYE, NOSE = (316, 98), (309, 63), (315, 82.5), (279, 91)
#: The two ends of the chin, for the head that lies on the deck.
CHIN = ((299, 138.5), (313, 139))

#: Tick of her death from which the eye is shut.
DIES = 38

PER = round(SPAN / skin.STEP)


def _rest() -> list[float]:
    """Directions of the neck of the drawing; past its end it turns straight down."""
    out = [skin.REST_ANGLES[min(i * PER, skin.DRAWN)] for i in range(COUNT)]
    for i in range(skin.DRAWN // PER, COUNT):
        out[i] = out[i - 1] + (math.pi / 2 - out[i - 1]) * 0.12
    return out


REST = _rest()
START = (skin.JOINT[0] - HOME[0], skin.JOINT[1] - HOME[1])


def nod(turns: list[float], degrees: float) -> list[float]:
    """The head does not turn on a hinge: the neck behind it bends with it."""
    return [a + math.radians(degrees) * 0.75 * math.exp(-i * SPAN / 38) for i, a in enumerate(turns)]


def drawing(by, p=0.0, w=1.0, bend=0.0) -> dict:
    """The neck of the drawing itself, moved by whole pixels. `bend`: tighter arch (degrees), or looser."""
    turns = [a + math.radians(bend) * math.sin(math.pi * min(1, i * SPAN / 240)) for i, a in enumerate(REST)]
    return {"j": (START[0] + by[0], START[1] + by[1]), "p": p, "w": w, "n": nod(turns, p)}


def lowest(p: float, w: float) -> float:
    """How far under the joint the chin is."""
    return max(skin.on_head(q, (0, 0), p, w)[1] for q in CHIN)


def free(j, points, p=0.0, w=1.0) -> dict:
    """A neck through these points. A joint without height is that of a head that lies on the deck."""
    if j[1] is None:
        j = (j[0], -lowest(p, w) + 1)
    row = skin.spline([j, *points], False, 24)
    row = skin.resample(row, skin.STEP, SPAN * COUNT)
    for _ in range(40):
        row = [row[0]] + [((a[0] + 2 * b[0] + c[0]) / 4, (a[1] + 2 * b[1] + c[1]) / 4) for a, b, c in zip(row, row[1:], row[2:])] + [row[-1]]
    turns = skin.angles(row)
    return {"j": j, "p": p, "w": w, "n": [turns[min(i * PER, len(turns) - 1)] for i in range(COUNT)]}


def moved(pose: dict, by=(0, 0), p=0.0, w=None, bend=0.0) -> dict:
    """The same pose with the head elsewhere (`by`), nodding by `p` and with another gape."""
    turns = [a + math.radians(bend) * math.sin(math.pi * min(1, i * SPAN / 200)) for i, a in enumerate(pose["n"])]
    return {"j": (pose["j"][0] + by[0], pose["j"][1] + by[1]), "p": pose["p"] + p, "w": pose["w"] if w is None else w, "n": nod(turns, p)}


WAIT = drawing((16, 86), w=0.85)
TOWER = drawing((8, 0))
HOWL = moved(drawing((0, 4), w=1.12), p=24)
COIL = free((60, -124), [(92, -142), (117, -116), (106, -80), (72, -52), (52, -20), (54, 20), (60, 60)], p=-6, w=1.0)
REACH = free((-106, -90), [(-68, -104), (-18, -106), (28, -84), (52, -44), (56, 2), (58, 44)], p=2, w=0.3)
SPENT = free((-99, None), [(-62, -64), (-18, -50), (28, -36), (58, -12), (66, 20), (64, 60)], p=3, w=0.5)
CRASH = free((-99, None), [(-66, -112), (-20, -120), (28, -92), (52, -46), (56, 2), (58, 44)], p=-17, w=0.55)
BITTEN = free((-96, None), [(-62, -96), (-18, -98), (28, -74), (54, -34), (58, 8), (58, 48)], p=-13, w=0.4)
DOWN = free((-56, None), [(-22, -53), (16, -37), (48, -22), (68, 6), (70, 44)], p=1, w=0.42)
LIMP = free((-56, None), [(-24, -45), (14, -28), (48, -14), (70, 14), (72, 50)], p=-5, w=0.4)
UNDER = free((66, 84), [(68, 120), (66, 160), (64, 200)], p=62, w=0.4)

#: name: ticks, ticks between frames, keys (tick, pose), and the wave: how much each point turns (degrees) and how many
#: times it runs along the neck in the clip.
CLIPS: dict[str, dict] = {
    # the moray that comes out from under a rock: the hump of the neck first, and the head level at the end
    "rise": dict(ticks=80, every=2, wave=(5, 1), keys=[
        (0, UNDER), (17, free((42, -44), [(56, -10), (62, 34), (62, 80)], p=44, w=0.5)), (35, moved(drawing((-10, 14), w=0.7), p=9, bend=-10)),
        (47, HOWL), (56, moved(HOWL, (-5, -3), p=4, w=1.18)), (80, WAIT)]),
    # the raised cobra: the neck sways and the head stays level; the mouth, as the moray that breathes
    "wait": dict(ticks=120, every=3, loop=True, wave=(15, 1), keys=[
        (0, WAIT), (30, moved(WAIT, (-11, 5), p=-3, w=0.5, bend=6)), (62, moved(WAIT, (-3, 13), p=2, w=0.95, bend=10)),
        (92, moved(WAIT, (8, 4), p=3, w=0.55, bend=2)), (120, WAIT)]),
    # the garter snake: she gathers the neck behind her head, and the mouth opens before she goes
    "warn-bite": dict(ticks=40, every=2, wave=(5, 1), keys=[
        (0, WAIT), (9, moved(WAIT, (-8, 8), p=-4, w=0.5, bend=-6)), (25, moved(COIL, (-4, 3), p=2, w=0.55)), (34, moved(COIL, (3, -2), p=-3, w=1.05)), (40, COIL)]),
    "bite": dict(ticks=10, every=1, wave=(0, 0), keys=[
        (0, COIL), (3, free((24, -122), [(62, -142), (100, -128), (112, -88), (84, -46), (62, -6), (60, 40)], p=-2, w=1.15)),
        (7, free((-74, -98), [(-36, -118), (12, -120), (54, -94), (70, -48), (62, 2), (60, 44)], p=5, w=1.15)), (10, REACH)]),
    "spent": dict(ticks=44, every=2, wave=(5, 1), keys=[
        (0, REACH), (6, moved(REACH, (12, 2), p=5, w=0.5)), (15, moved(SPENT, (2, 0), p=-2, w=0.75)), (25, moved(SPENT, (0, -4), p=2, w=0.45)),
        (35, moved(SPENT, (1, 0), p=-1, w=0.75)), (44, SPENT)]),
    "back": dict(ticks=30, every=1.5, wave=(6, 1), keys=[
        (0, SPENT), (11, free((-42, -92), [(-6, -92), (34, -82), (66, -54), (68, -14), (62, 26), (60, 60)], p=9, w=0.5)), (22, moved(WAIT, (9, -9), p=4, w=0.6, bend=-6)), (30, WAIT)]),
    "recoil": dict(ticks=18, every=1, wave=(4, 1), keys=[
        (0, REACH), (9, free((-14, -116), [(24, -126), (64, -118), (90, -86), (80, -44), (62, -4), (60, 44)], p=7, w=0.6)), (18, COIL)]),
    # the cobra that stretches up before it falls on what it strikes
    "warn-slam": dict(ticks=42, every=1, wave=(5, 1), keys=[
        (0, WAIT), (9, moved(WAIT, (-8, 12), p=-6, w=0.5, bend=10)), (26, moved(TOWER, (-2, 6), p=12, w=0.8, bend=-6)), (34, moved(TOWER, (3, -3), p=6, w=1.15)), (42, TOWER)]),
    "slam": dict(ticks=13, every=1, wave=(0, 0), keys=[
        (0, TOWER), (4, free((-12, -196), [(28, -214), (70, -194), (88, -148), (74, -92), (58, -34), (56, 30)], p=-20, w=1.1)),
        (7, free((-72, -142), [(-38, -168), (10, -172), (54, -136), (68, -82), (60, -24), (58, 34)], p=-30, w=1.0)), (9, CRASH), (13, moved(CRASH, (3, -6), p=4, w=0.45))]),
    "stuck": dict(ticks=48, every=2, wave=(6, 2), keys=[
        (0, moved(CRASH, (3, -6), p=4, w=0.45)), (7, moved(BITTEN, (0, 1), p=-2)), (15, moved(BITTEN, (9, -5), p=-9, w=0.5, bend=-8)), (22, moved(BITTEN, (0, 0), p=1)),
        (31, moved(BITTEN, (10, -6), p=-11, w=0.52, bend=-10)), (38, moved(BITTEN, (1, 0), p=1)), (48, moved(BITTEN, (11, -6), p=-11, w=0.5, bend=-8))]),
    "tear": dict(ticks=30, every=1, wave=(6, 1), keys=[
        (0, moved(BITTEN, (11, -6), p=-11, w=0.5, bend=-8)), (7, free((-56, -110), [(-18, -110), (24, -96), (56, -62), (64, -20), (60, 24), (60, 60)], p=16, w=0.95)),
        (17, moved(WAIT, (-16, -30), p=12, w=0.9, bend=-10)), (30, WAIT)]),
    "gather": dict(ticks=18, every=1, wave=(4, 1), keys=[
        (0, moved(CRASH, (3, -6), p=4, w=0.45)), (9, free((-12, -122), [(26, -134), (66, -124), (92, -90), (80, -46), (62, -4), (60, 44)], p=8, w=0.7)), (18, COIL)]),
    "dazed": dict(ticks=90, every=3, wave=(7, 2), keys=[
        (0, moved(REACH, w=0.6)), (8, free((-66, -138), [(-30, -132), (12, -116), (48, -84), (64, -40), (60, 8), (60, 50)], p=30, w=1.1)),
        (22, moved(SPENT, (24, -30), p=-12, w=0.7)), (36, moved(SPENT, (4, -16), p=11, w=0.55)), (52, moved(SPENT, (18, -14), p=-9, w=0.75)),
        (68, moved(SPENT, (2, -6), p=7, w=0.5)), (90, SPENT)]),
    "fall-high": dict(ticks=30, every=1.5, wave=(4, 1), keys=[
        (0, WAIT), (8, moved(drawing((6, 40), w=1.15), p=26)), (15, free((2, -130), [(40, -138), (78, -114), (88, -70), (70, -24), (62, 20), (62, 60)], p=8, w=0.9)),
        (22, moved(DOWN, (0, 1), p=-6, w=0.45)), (26, moved(DOWN, (1, -7), p=2, w=0.75)), (30, DOWN)]),
    "fall-low": dict(ticks=30, every=1.5, wave=(4, 1), keys=[
        (0, SPENT), (8, free((-56, -140), [(-20, -132), (22, -114), (56, -78), (66, -34), (62, 12), (62, 50)], p=30, w=1.12)),
        (15, free((-46, -124), [(-8, -130), (34, -112), (62, -74), (68, -30), (64, 14), (62, 50)], p=6, w=0.85)),
        (22, moved(DOWN, (0, 1), p=-6, w=0.45)), (26, moved(DOWN, (1, -7), p=2, w=0.75)), (30, DOWN)]),
    "down": dict(ticks=80, every=4, loop=True, wave=(5, 1), keys=[
        (0, DOWN), (26, moved(DOWN, (-1, -3), p=1, w=0.75)), (52, moved(DOWN, (1, 0), p=-1, w=0.5)), (80, DOWN)]),
    "stabbed": dict(ticks=26, every=1, wave=(5, 1), keys=[
        (0, DOWN), (9, moved(DOWN, (0, 0), p=1, w=0.5)), (12, moved(DOWN, (-2, 2), p=-6, w=0.35)), (17, moved(DOWN, (4, -20), p=12, w=1.12)),
        (22, moved(DOWN, (3, -4), p=-3, w=0.8)), (26, DOWN)]),
    "strain": dict(ticks=36, every=1, loop=True, wave=(8, 1), keys=[
        (0, DOWN), (8, moved(DOWN, (5, -7), p=6, w=0.95)), (18, moved(DOWN, (-1, 0), p=-3, w=0.55)), (27, moved(DOWN, (6, -6), p=5, w=1.0)), (36, DOWN)]),
    "wrench": dict(ticks=34, every=1, wave=(6, 1), keys=[
        (0, DOWN), (8, moved(DOWN, (1, 1), p=-4, w=0.45)), (12, moved(DOWN, (6, -30), p=22, w=1.12)), (22, moved(HOWL, (-14, 0), p=8, w=1.18)), (34, HOWL)]),
    "calm": dict(ticks=30, every=1.5, wave=(6, 1), keys=[
        (0, HOWL), (9, moved(HOWL, (-8, 6), p=-6, w=1.15)), (19, moved(WAIT, (-8, -26), p=5, w=0.9, bend=6)), (30, WAIT)]),
    "loose": dict(ticks=30, every=1.5, wave=(6, 1), keys=[
        (0, DOWN), (8, free((-24, -128), [(12, -124), (50, -100), (68, -60), (66, -16), (62, 26), (60, 60)], p=30, w=1.15)),
        (17, moved(drawing((0, 34), w=1.15), p=16)), (30, WAIT)]),
    "hauled": dict(ticks=34, every=1, wave=(5, 1), keys=[
        (0, DOWN), (9, free((-34, -106), [(2, -102), (40, -80), (62, -44), (66, -4), (64, 40)], p=18, w=1.05)),
        (18, free((-20, -118), [(18, -116), (54, -92), (70, -52), (66, -8), (64, 36)], p=10, w=1.15)), (22, moved(DOWN, (-4, 2), p=-7, w=0.3)),
        (27, moved(DOWN, (0, -8), p=3, w=0.85)), (34, DOWN)]),
    "nailed": dict(ticks=26, every=1.5, wave=(6, 1), keys=[
        (0, DOWN), (7, moved(DOWN, (6, -10), p=8, w=1.0)), (13, moved(DOWN, (-3, 2), p=-6, w=0.35)), (18, moved(DOWN, (2, -7), p=3, w=0.85)), (26, DOWN)]),
    "doomed": dict(ticks=22, every=1.5, wave=(6, 1), keys=[
        (0, DOWN), (6, moved(DOWN, (5, -8), p=7, w=0.95)), (13, moved(DOWN, (0, -1), p=-2, w=0.6)), (22, moved(DOWN, (2, -4), p=3, w=0.9))]),
    "death": dict(ticks=110, every=2, wave=(5, 1), shake=(0, 26, 3.0), keys=[
        (0, moved(DOWN, (2, -4), p=3, w=0.9)), (4, free((-36, -122), [(0, -118), (38, -96), (62, -58), (66, -14), (64, 34)], p=26, w=1.18)),
        (14, free((-28, -138), [(8, -134), (46, -108), (66, -66), (66, -20), (64, 30)], p=32, w=1.15)), (25, free((-32, -132), [(4, -128), (42, -104), (64, -64), (66, -18), (64, 30)], p=26, w=1.18)),
        (38, moved(LIMP, (0, 1), p=-3, w=0.25)), (43, moved(LIMP, (1, -5), p=2, w=0.6)), (49, LIMP), (60, LIMP),
        # the neck gives way over the edge and takes the head along
        (80, free((-8, -46), [(26, -36), (52, -8), (58, 32), (58, 74)], p=10, w=0.8)),
        (96, free((36, 18), [(56, 46), (60, 90), (60, 130)], p=40, w=0.8)), (110, free((56, 124), [(60, 160), (60, 200), (60, 240)], p=58, w=0.8))]),
}


def spline(keys, t: float, loop: bool) -> float:
    """Value at `t` of a smooth curve through (time, value) keys: it does not stop at any of them but the ends."""
    n = len(keys)
    if not loop and t <= keys[0][0]:
        return keys[0][1]
    if not loop and t >= keys[-1][0]:
        return keys[-1][1]
    span = keys[-1][0] - keys[0][0]
    if loop:
        t = keys[0][0] + (t - keys[0][0]) % span
    i = max(k for k in range(n - 1) if keys[k][0] <= t)

    def slope(k: int) -> float:
        if loop and k in (0, n - 1):
            (ta, a), (tb, b) = (keys[n - 2][0] - span, keys[n - 2][1]), keys[1]
            tk, v = keys[0]
        elif k in (0, n - 1):
            return 0.0
        else:
            (ta, a), (tk, v), (tb, b) = keys[k - 1], keys[k], keys[k + 1]
        left, right = (v - a) / (tk - ta), (b - v) / (tb - tk)
        # an extreme is a rest, not an overshoot
        return 0.0 if left * right <= 0 else 2 * left * right / (left + right)

    (t0, a), (t1, b) = keys[i], keys[i + 1]
    h, f = t1 - t0, (t - t0) / (t1 - t0)
    return ((1 + 2 * f) * (1 - f) ** 2) * a + f * (1 - f) ** 2 * h * slope(i) + f * f * (3 - 2 * f) * b + f * f * (f - 1) * h * slope(i + 1)


def laid(j, turns: list[float]) -> list[skin.Point]:
    """The neck from the directions of it, `STEP` apart."""
    x, y = j
    row = [(x, y)]
    for i in range(COUNT - 1):
        a, b = turns[i], turns[i + 1]
        for k in range(PER):
            c = a + (b - a) * (k + 0.5) / PER
            x += math.cos(c) * skin.STEP
            y += math.sin(c) * skin.STEP
            row.append((x, y))
            # both edges are out of sight
            if y > BOTTOM + 44 and len(row) > 60:
                return row
    return row


def foot(j, turns) -> float:
    """Where the neck goes through the end of the screen."""
    row = laid(j, turns)
    return next((x for x, y in row if y >= BOTTOM), row[-1][0])


def frame_at(clip: dict, t: float) -> dict:
    keys, ticks, loop = clip["keys"], clip["ticks"], clip.get("loop", False)
    value = lambda pick, at: spline([(k, pick(p)) for k, p in keys], at, loop)
    j = tuple(value(lambda p: p["j"][axis], t) for axis in (0, 1))
    pitch, gape = value(lambda p: p["p"], t), value(lambda p: p["w"], t)
    # a change runs up the neck: its base is ahead of the head, but never past the ends of the clip
    lead = min(4.0, ticks * 0.09) * (1 if loop else math.sin(math.pi * min(1, max(0, t / ticks))))
    turns = [value(lambda p: p["n"][i], t + lead * min(1, i * SPAN / 220)) for i in range(COUNT)]
    if "shake" in clip and clip["shake"][0] < t < clip["shake"][1]:
        size, sign = clip["shake"][2], 1 if int(t / 2) % 2 else -1
        j = (j[0] + sign * size * 0.6, j[1] - size * (0.5 if int(t / 2) % 3 else -0.7))
        pitch += sign * 3
    size, runs = clip["wave"]
    if size:
        fade = 1.0 if loop else math.sin(math.pi * t / ticks) ** 0.7 if 0 < t < ticks else 0.0
        phase = 2 * math.pi * runs * t / ticks
        # from the base to the head; at the start of a loop it is where the other clips leave it: flat
        turns = [a + math.radians(size) * fade * min(1, i * SPAN / 50) * (math.sin(i * SPAN / 34 + phase) - (math.sin(i * SPAN / 34) if loop else 0)) for i, a in enumerate(turns)]
    # she comes out of the same place all the time: what is off there is taken up all along the neck
    def base(pose):
        if "foot" not in pose:
            pose["foot"] = foot(pose["j"], pose["n"])
        return pose["foot"]
    want = value(base, t)
    ease = [min(1, i * SPAN / 90) for i in range(COUNT)]
    extra = 0.0
    if j[1] < -30:
        for _ in range(6):
            off = foot(j, [a + extra * e for a, e in zip(turns, ease)]) - want
            if abs(off) < 0.2:
                break
            extra += max(-0.12, min(0.12, off / 170))
    return {"neck": laid(j, [a + extra * e for a, e in zip(turns, ease)]), "pitch": pitch, "gape": max(0.12, gape), "turns": turns}


def build() -> dict:
    """The clips, and every frame of them."""
    frames, clips = [], {}
    for name, clip in CLIPS.items():
        count, loop = round(clip["ticks"] / clip["every"]), clip.get("loop", False)
        clips[name] = {"first": len(frames), "count": count, "ticks": clip["ticks"], "loop": loop}
        # a loop comes round to its first frame; the others reach their last pose
        step = clip["ticks"] / (count if loop else count - 1)
        row = [frame_at(clip, k * step) for k in range(count)]
        for k, frame in enumerate(row):
            before = row[k - 1] if k or loop else frame
            # the fins are soft: they stay behind when the neck under them turns
            lags = []
            for i, root in enumerate(skin.ROOTS):
                at = min(COUNT - 1, root // PER)
                speed = math.degrees(frame["turns"][at] - before["turns"][at]) / step
                sway = 3.0 * math.sin(2 * math.pi * k / count * max(1, round(clip["ticks"] / 60)) - i * 0.9) * (1 if loop else math.sin(math.pi * k / max(1, count - 1)))
                rest = 3.0 * math.sin(-i * 0.9) if loop else 0
                lags.append(max(-15.0, min(15.0, -speed * 3.5)) + sway - rest)
            frame["lags"] = lags
            frame["shut"] = name == "death" and k * step >= DIES
        frames += row
    return {"clips": clips, "frames": frames}


def anchors(frame: dict) -> dict:
    """What the game needs to know of a frame, from the point of the deck under where she waits."""
    at = lambda q: [round(v, 1) for v in skin.on_head(q, frame["neck"][0], frame["pitch"])]
    return {"head": at(MIDDLE), "wound": at(WOUND), "eye": at(EYE), "nose": at(NOSE), "tilt": round(frame["pitch"], 1)}
