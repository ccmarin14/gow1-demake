#!/usr/bin/env python3
"""The movement of the Hydra: every frame of every clip, as the joints of her neck and how her skull turns (D-74).

Usage:
    python3 scripts/pose_render/hydra_motion.py <motion.json>

Taken from filmed snakes and eels (`docs/direccion.md` 8): she draws back into an S before striking, the strike gathers
speed until two thirds of the way and brakes before the neck is straight, and then she springs back. The neck is one curve
whose length never changes: as the head goes forward, more of it comes over the edge. Its base moves first and the head
last, and a wave runs down it all the time.

Pixels of the sprite, Z up, from the point of the deck under where her head waits (`EDGE` px from the end of the screen).
A clip begins where the one before it ends, so nothing jumps from one to the next.
"""

from __future__ import annotations

import json
import math
import sys

SEG, BONES = 12, 40
EDGE = 150
#: Middle of the head and the wound of the finisher, from the joint of the neck, in the skull at rest.
CENTRE, WOUND, EYE, NOSE = (-26, 4), (-13, 19), (-20, 11.5), (-62, 2)

# joint (x, z), pitch (nose up), jaw, crest (negative: raised), yaw to the camera, roll, and the curve of the neck
POSES: dict[str, dict] = {
    "wait": dict(j=(28, 74), p=-7, w=10, c=10, n=[(64, 88), (92, 64), (84, 34), (116, 19), (178, 24), (420, 30)]),
    "coil": dict(j=(74, 66), p=3, w=34, c=-20, n=[(108, 90), (136, 66), (112, 36), (112, 15), (178, 18), (420, 30)]),
    "reach": dict(j=(-109, 42), p=4, w=5, c=22, n=[(-70, 46), (-8, 48), (62, 40), (136, 30), (210, 28), (420, 30)]),
    "spent": dict(j=(-101, 35), p=2, w=20, c=14, n=[(-64, 40), (-12, 25), (56, 19), (128, 23), (205, 26), (420, 30)]),
    "tower": dict(j=(44, 134), p=-20, w=42, c=-22, n=[(80, 134), (106, 104), (92, 62), (110, 27), (180, 24), (420, 30)]),
    "crash": dict(j=(-104, 38), p=-13, w=16, c=20, n=[(-70, 60), (-18, 70), (52, 52), (128, 32), (205, 28), (420, 30)]),
    "bitten": dict(j=(-104, 37), p=-12, w=12, c=12, n=[(-68, 48), (-16, 34), (52, 21), (126, 22), (205, 26), (420, 30)]),
    "down": dict(j=(-58, 29), p=-3, w=24, c=26, n=[(-22, 31), (30, 21), (86, 19), (146, 22), (215, 26), (420, 30)]),
    "limp": dict(j=(-58, 26), p=-4, w=30, c=34, r=16, n=[(-22, 24), (30, 18), (86, 18), (146, 20), (215, 24), (420, 30)]),
    "howl": dict(j=(30, 118), p=34, w=56, c=-24, n=[(62, 98), (84, 72), (84, 42), (114, 21), (180, 24), (420, 30)]),
}
CHANNELS = ("p", "w", "c", "y", "r")
DEFAULT = {"p": 0, "w": 10, "c": 10, "y": 12, "r": 0}


def pose(name: str, **changes) -> dict:
    """A pose, moved by `by` (the head, and less and less of the neck) and with other angles."""
    base = {**DEFAULT, **POSES[name]}
    dx, dz = changes.pop("by", (0, 0))
    count = len(base["n"])
    base["j"] = (base["j"][0] + dx, base["j"][1] + dz)
    base["n"] = [(x + dx * (1 - (i + 1) / count) ** 1.6, z + dz * (1 - (i + 1) / count) ** 1.6) for i, (x, z) in enumerate(base["n"])]
    return {**base, **changes}


def free(j, p, n, **angles) -> dict:
    return {**DEFAULT, "j": j, "p": p, "n": n, **angles}


W, C, R, S, T, X, B, D, L, H = "wait", "coil", "reach", "spent", "tower", "crash", "bitten", "down", "limp", "howl"

#: name: ticks, ticks between frames, keys (tick, pose), amplitude of the wave along the neck and times it runs in the clip.
CLIPS: dict[str, dict] = {
    "rise": dict(ticks=80, every=1, wave=(4, 1), keys=[
        (0, free((228, 16), 40, [(246, 2), (264, -14), (282, -30), (300, -44), (330, -54), (450, -60)], w=8, c=26)),
        (16, free((166, 96), 48, [(186, 66), (198, 34), (210, 4), (231, -12), (264, -10), (440, 10)], w=14, c=26)),
        (34, free((74, 138), 12, [(108, 124), (128, 92), (122, 50), (134, 24), (190, 18), (420, 26)], w=26, c=0)),
        (47, pose(H, by=(-10, 8), c=-26)), (56, pose(H, by=(-14, 4), p=30, w=60, r=5)), (80, pose(W))]),
    "wait": dict(ticks=120, every=4, loop=True, wave=(5, 1), keys=[
        (0, pose(W)), (24, pose(W, by=(-5, 5), p=-3, w=15, c=6, y=17)), (54, pose(W, by=(-8, -3), p=-10, w=12, c=12, y=9)),
        (88, pose(W, by=(3, -6), p=-11, w=7, c=13, y=6)), (120, pose(W))]),
    "warn-bite": dict(ticks=40, every=1, wave=(3, 1), keys=[
        (0, pose(W)), (10, pose(W, by=(-7, -7), p=-12, w=6, c=16)), (26, pose(C, by=(-6, 5), p=8, w=26, c=-18)), (34, pose(C, c=-26, y=15)), (40, pose(C))]),
    "bite": dict(ticks=10, every=1, wave=(0, 0), keys=[
        (0, pose(C)), (3, free((40, 62), 6, [(74, 76), (104, 66), (110, 42), (134, 24), (190, 22), (420, 30)], w=50, c=0)),
        (7, free((-74, 47), 6, [(-36, 53), (20, 58), (74, 46), (138, 30), (205, 27), (420, 30)], w=52, c=24)), (10, pose(R))]),
    "spent": dict(ticks=44, every=2.75, wave=(4, 1), keys=[
        (0, pose(R)), (5, pose(R, by=(10, 3), p=9, w=12, c=8)), (14, pose(S, by=(-2, -2), p=-3, w=26)), (24, pose(S, by=(0, 2), p=3, w=14)),
        (34, pose(S, by=(-1, -1), p=-1, w=26)), (44, pose(S))]),
    "back": dict(ticks=30, every=1, wave=(4, 1), keys=[
        (0, pose(S)), (12, free((-40, 74), 17, [(-4, 60), (40, 38), (84, 24), (134, 20), (196, 24), (420, 30)], w=14, c=20)),
        (22, pose(W, by=(8, 13), p=3, w=8, c=16)), (30, pose(W))]),
    "recoil": dict(ticks=18, every=1, wave=(2, 1), keys=[
        (0, pose(R)), (9, free((2, 62), 15, [(38, 58), (78, 46), (100, 26), (136, 18), (194, 20), (420, 30)], w=20, c=6)), (18, pose(C))]),
    "warn-slam": dict(ticks=42, every=1, wave=(3, 1), keys=[
        (0, pose(W)), (9, pose(W, by=(-8, -9), p=-14, w=6, c=18)), (25, pose(T, by=(2, 6), p=6, w=30, c=-24)), (31, pose(T, p=-8, w=50, c=-14, r=6)),
        (36, pose(T, by=(2, 2), p=-14, w=48, c=-28, r=-5)), (42, pose(T))]),
    "slam": dict(ticks=13, every=1, wave=(0, 0), keys=[
        (0, pose(T)), (4, free((4, 138), -34, [(40, 144), (84, 128), (98, 82), (116, 40), (184, 26), (420, 30)], w=50, c=4)),
        (7, free((-70, 92), -46, [(-40, 118), (16, 124), (78, 86), (126, 42), (196, 28), (420, 30)], w=46, c=24)), (9, pose(X)), (13, pose(X, by=(3, 5), p=-6, c=2))]),
    "stuck": dict(ticks=48, every=2.4, wave=(5, 2), keys=[
        (0, pose(X, by=(3, 5), p=-6, c=2)), (6, pose(B, by=(0, -2), p=-14)), (15, pose(B, by=(7, 4), p=-21, c=20, r=5)), (21, pose(B, p=-12)),
        (30, pose(B, by=(8, 5), p=-23, c=22, r=-6)), (36, pose(B, p=-11)), (48, pose(B, by=(10, 6), p=-24, c=24))]),
    "tear": dict(ticks=30, every=1, wave=(4, 1), keys=[
        (0, pose(B, by=(10, 6), p=-24, c=24)), (6, free((-64, 66), 20, [(-28, 54), (24, 34), (74, 22), (130, 21), (200, 25), (420, 30)], w=36, c=-6)),
        (15, free((-6, 102), 24, [(30, 86), (66, 58), (88, 32), (128, 20), (190, 24), (420, 30)], w=30, c=4)), (30, pose(W))]),
    "gather": dict(ticks=18, every=1, wave=(2, 1), keys=[
        (0, pose(X, by=(3, 5), p=-6, c=2)), (9, free((-6, 72), 18, [(32, 72), (76, 56), (100, 32), (134, 19), (194, 21), (420, 30)], w=26, c=0)), (18, pose(C))]),
    "dazed": dict(ticks=90, every=3, wave=(5, 2), keys=[
        (0, pose(R, w=30)), (7, free((-68, 96), 46, [(-36, 74), (14, 50), (66, 32), (130, 24), (200, 26), (420, 30)], w=52, c=-10, r=-14)),
        (20, pose(S, by=(16, 26), p=-12, w=34, c=26, r=12)), (34, pose(S, by=(8, 14), p=6, w=26, c=20, r=-14)), (50, pose(S, by=(12, 14), p=-9, w=30, c=24, r=11)),
        (66, pose(S, by=(6, 7), p=4, w=24, c=20, r=-8)), (90, pose(S))]),
    "fall-high": dict(ticks=30, every=1, wave=(3, 1), keys=[
        (0, pose(W)), (7, free((58, 118), 52, [(80, 92), (96, 62), (90, 34), (120, 20), (184, 24), (420, 30)], w=58, c=-22)),
        (14, free((22, 112), 14, [(58, 108), (88, 78), (90, 44), (122, 24), (186, 25), (420, 30)], w=44, c=4, r=8)), (22, pose(D, by=(0, 1), p=-11, w=12, c=-6)),
        (26, pose(D, by=(1, 8), p=2, w=26, c=18)), (30, pose(D))]),
    "fall-low": dict(ticks=30, every=1, wave=(3, 1), keys=[
        (0, pose(S)), (7, free((-66, 98), 48, [(-36, 76), (12, 52), (66, 33), (130, 24), (200, 26), (420, 30)], w=58, c=-20)),
        (14, free((-52, 92), 6, [(-16, 88), (34, 62), (80, 38), (132, 25), (202, 26), (420, 30)], w=42, c=6, r=8)), (22, pose(D, by=(0, 1), p=-11, w=12, c=-6)),
        (26, pose(D, by=(1, 8), p=2, w=26, c=18)), (30, pose(D))]),
    "down": dict(ticks=80, every=4, loop=True, wave=(3, 1), keys=[
        (0, pose(D)), (26, pose(D, by=(-2, 4), p=2, w=32, c=20, r=3)), (50, pose(D, by=(1, 1), p=-4, w=18, c=28)), (80, pose(D))]),
    "stabbed": dict(ticks=26, every=1.2, wave=(4, 1), keys=[
        (0, pose(D)), (9, pose(D, by=(0, 1), p=-1, w=20)), (12, pose(D, by=(-2, -3), p=-10, w=8, c=-8)), (17, pose(D, by=(3, 20), p=15, w=52, c=-20, r=-8)),
        (22, pose(D, by=(4, 5), p=-6, w=30, c=10, r=6)), (26, pose(D))]),
    "strain": dict(ticks=36, every=1, loop=True, wave=(4, 1), keys=[
        (0, pose(D)), (8, pose(D, by=(4, 6), p=5, w=36, c=4, r=5)), (18, pose(D, by=(-1, 1), p=-6, w=18, c=20, r=-3)), (27, pose(D, by=(5, 5), p=4, w=40, c=0, r=-6)), (36, pose(D))]),
    "wrench": dict(ticks=34, every=1, wave=(4, 1), keys=[
        (0, pose(D)), (8, pose(D, by=(2, 2), p=-6, w=16)), (12, pose(D, by=(6, 28), p=30, w=56, c=-24, r=-10)),
        (22, pose(H, by=(-16, 0), p=44, w=62, c=-28, r=8)), (34, pose(H))]),
    "calm": dict(ticks=30, every=1.5, wave=(4, 1), keys=[
        (0, pose(H)), (9, pose(H, by=(-10, 6), p=20, w=60, c=-26, r=6)), (18, pose(H, by=(-6, -8), p=6, w=44, c=-16, r=-5)), (30, pose(W))]),
    "loose": dict(ticks=30, every=1, wave=(4, 1), keys=[
        (0, pose(D)), (7, free((-26, 92), 48, [(6, 70), (48, 42), (84, 24), (128, 20), (196, 24), (420, 30)], w=56, c=-24, r=-8)),
        (16, pose(H, by=(4, 4), p=26, w=58, c=-26)), (30, pose(W))]),
    "hauled": dict(ticks=34, every=1, wave=(3, 1), keys=[
        (0, pose(D)), (9, free((-30, 74), 32, [(4, 62), (46, 42), (88, 26), (136, 21), (204, 25), (420, 30)], w=50, c=-20, r=-6)),
        (18, free((-16, 84), 20, [(20, 74), (62, 50), (94, 28), (138, 21), (204, 25), (420, 30)], w=58, c=-22, r=6)), (22, pose(D, by=(-4, -2), p=-12, w=8, c=-6)),
        (27, pose(D, by=(0, 9), p=4, w=34, c=20)), (34, pose(D))]),
    "nailed": dict(ticks=26, every=1.5, wave=(4, 1), keys=[
        (0, pose(D)), (7, pose(D, by=(5, 10), p=10, w=42, c=-8, r=5)), (13, pose(D, by=(-3, -2), p=-10, w=8, c=-4)), (18, pose(D, by=(2, 7), p=3, w=34, c=14)), (26, pose(D))]),
    "doomed": dict(ticks=22, every=1.5, wave=(4, 1), keys=[
        (0, pose(D)), (6, pose(D, by=(5, 8), p=8, w=40, c=-6, r=6)), (13, pose(D, by=(0, 2), p=-4, w=22, c=8, r=-5)), (22, pose(D, by=(2, 4), p=3, w=34, c=-16))]),
    "death": dict(ticks=110, every=2, wave=(4, 1), shake=(0, 26, 3.4), keys=[
        (0, pose(D, by=(2, 4), p=3, w=34, c=-16)), (4, pose(D, by=(12, 46), p=38, w=64, c=-32, r=-6)), (14, pose(D, by=(16, 56), p=46, w=62, c=-30, r=6)),
        (25, pose(D, by=(14, 52), p=38, w=64, c=-30, r=0)), (38, pose(L, by=(0, 0), p=-8, w=10)), (43, pose(L, by=(1, 5), p=-1, w=34)), (49, pose(L)), (60, pose(L)),
        (82, free((40, 29), -4, [(76, 26), (118, 24), (166, 18), (216, 6), (270, -10), (420, -30)], w=26, c=34, r=20)),
        (97, free((140, 32), 6, [(172, 24), (202, 8), (226, -14), (244, -40), (262, -66), (420, -100)], w=26, c=34, r=22)),
        (110, free((240, -8), 26, [(258, -30), (270, -54), (282, -80), (300, -100), (320, -120), (420, -140)], w=34, c=34, r=24))]),
}


def spline(keys, t: float, loop: bool):
    """Value at `t` of a smooth curve through (time, value) keys: it does not stop at any of them but the ends."""
    n = len(keys)
    if t <= keys[0][0] and not loop:
        return keys[0][1]
    if t >= keys[-1][0] and not loop:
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


def catmull(points, steps: int = 40):
    out = []
    for i in range(len(points) - 1):
        a, b, c, d = points[max(i - 1, 0)], points[i], points[i + 1], points[min(i + 2, len(points) - 1)]
        for k in range(steps):
            f = k / steps
            out.append(tuple(0.5 * (2 * q + (r - p) * f + (2 * p - 5 * q + 4 * r - s) * f * f + (3 * q - p - 3 * r + s) * f ** 3)
                             for p, q, r, s in zip(a, b, c, d)))
    return out + [points[-1]]


def joints(points):
    """The neck: joints `SEG` px apart along the curve, from the skull on."""
    dense = catmull(points)
    out = [dense[0]]
    for q in dense:
        while (gap := math.dist(q, out[-1])) >= SEG and len(out) <= BONES:
            a = out[-1]
            out.append((a[0] + (q[0] - a[0]) * SEG / gap, a[1] + (q[1] - a[1]) * SEG / gap))
    while len(out) <= BONES:
        a, b = out[-2:]
        out.append((2 * b[0] - a[0], 2 * b[1] - a[1]))
    return out


def smooth(row, times: int = 2):
    """Takes the kinks out of the curve; both ends stay."""
    for _ in range(times):
        row = [row[0]] + [tuple((a + 2 * b + c) / 4 for a, b, c in zip(row[i - 1], row[i], row[i + 1])) for i in range(1, len(row) - 1)] + [row[-1]]
    return row


def frame_at(clip: dict, t: float) -> dict:
    keys, ticks, loop = clip["keys"], clip["ticks"], clip.get("loop", False)
    value = lambda pick, at: spline([(k, pick(p)) for k, p in keys], at, loop)
    j = tuple(value(lambda p: p["j"][axis], t) for axis in (0, 1))
    angles = {c: value(lambda p: p[c], t) for c in CHANNELS}
    # the base of the neck goes ahead of the head: up to 8% of the clip, and never past its ends
    neck = []
    for i in range(6):
        lead = min(4.0, ticks * 0.08) * (i + 1) / 6
        # `lead` fades at both ends so that a clip still begins and ends in its pose
        at = t + (lead if loop else lead * math.sin(math.pi * min(1, max(0, t / ticks))))
        neck.append(tuple(value(lambda p: p["n"][i][axis], at) for axis in (0, 1)))
    if "shake" in clip and clip["shake"][0] < t < clip["shake"][1]:
        size, sign = clip["shake"][2], 1 if int(t / 2) % 2 else -1
        j = (j[0] + sign * size * 0.6, j[1] + size * (0.5 if int(t / 2) % 3 else -0.7))
        angles["r"] += sign * 5
    p = math.radians(angles["p"])
    behind = (j[0] + 15 * math.cos(p), j[1] - 15 * math.sin(p))
    row = joints([j, behind, *neck])
    # the wave: it runs from the head to the edge, always at a right angle to the neck
    size, runs = clip["wave"]
    if size:
        fade = 1.0 if loop else math.sin(math.pi * t / ticks) ** 0.7 if 0 < t < ticks else 0.0
        phase = 2 * math.pi * (runs * t / ticks if loop else runs * t / ticks)
        waved = []
        for i, (x, z) in enumerate(row):
            (ax, az), (bx, bz) = row[max(i - 1, 0)], row[min(i + 1, BONES)]
            length = math.dist((ax, az), (bx, bz)) or 1
            reach = size * fade * min(1, i / 6) ** 1.5
            # at the start of the loop the wave is where the other clips leave it: flat
            push = reach * (math.sin(i * SEG / 34 - phase) - (math.sin(i * SEG / 34) if loop else 0))
            waved.append((x - (bz - az) / length * push, z + (bx - ax) / length * push))
        row = waved
    return {"head": j, "neck": smooth(row), "pitch": angles["p"], "jaw": max(0, angles["w"]), "crest": angles["c"], "yaw": angles["y"], "roll": angles["r"]}


def on_skull(frame: dict, local) -> tuple[float, float]:
    p, yaw = math.radians(frame["pitch"]), math.cos(math.radians(frame["yaw"]))
    x, z = local[0] * yaw, local[1]
    return frame["head"][0] + x * math.cos(p) + z * math.sin(p), frame["head"][1] - x * math.sin(p) + z * math.cos(p)


def build() -> dict:
    frames, clips = [], {}
    for name, clip in CLIPS.items():
        count = round(clip["ticks"] / clip["every"])
        first = len(frames)
        for k in range(count):
            # a loop comes round to its first frame; the others reach their last pose
            t = clip["ticks"] * (k / count if clip.get("loop") else k / (count - 1))
            frame = frame_at(clip, t)
            frames.append(frame)
        clips[name] = {"first": first, "count": count, "ticks": clip["ticks"], "loop": clip.get("loop", False)}
    return {"seg": SEG, "bones": BONES, "clips": clips, "frames": frames}


def anchors(frame: dict) -> dict:
    """What the game needs to know of a frame, from the deck under where she waits (Y down)."""
    def at(local) -> list[float]:
        x, z = on_skull(frame, local)
        return [round(x, 1), round(-z, 1)]

    return {"head": at(CENTRE), "wound": at(WOUND), "eye": at(EYE), "nose": at(NOSE), "tilt": round(frame["pitch"], 1)}


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit(__doc__)
    data = build()
    with open(sys.argv[1], "w", encoding="utf-8") as handle:
        json.dump(data, handle)
    print(len(data["frames"]), {k: v["count"] for k, v in data["clips"].items()})
