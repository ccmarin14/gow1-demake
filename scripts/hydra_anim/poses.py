"""The key poses of the Hydra: where her head is and which way her neck goes at each point of it (D-74).

A pose is not a set of joints but the direction of the neck along it, so one turns into another by changing its bends, as
a neck does. `src/sim/hydraBody.ts` plays them: when each one comes, the inertia between them, the wave that runs along
the neck, and how it gives way where it is struck. `build.py` packs them.

Pixels from the point of the deck under where she waits: X to the right, Y down.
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
#: The two ends of the chin, for the head that lies on the deck.
CHIN = ((299, 138.5), (313, 139))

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


#: Where the neck is bent, in pixels from the head; between two of them the bend changes little by little.
KNOTS = (0, 24, 56, 96, 144, 200, 264, 340)

WAIT = drawing((16, 86), w=0.85)
TOWER = drawing((8, 0))
HOWL = moved(drawing((0, 4), w=1.12), p=24)
COIL = free((60, -124), [(92, -142), (117, -116), (106, -80), (72, -52), (52, -20), (54, 20), (60, 60)], p=-6, w=1.0)
REACH = free((-106, -88), [(-70, -108), (-20, -114), (28, -90), (52, -46), (56, 2), (58, 44)], p=-9, w=0.3)
SPENT = free((-99, None), [(-62, -64), (-18, -50), (28, -36), (58, -12), (66, 20), (64, 60)], p=3, w=0.5)
DOWN = free((-56, None), [(-22, -53), (16, -37), (48, -22), (68, 6), (70, 44)], p=1, w=0.42)
LIMP = free((-56, None), [(-24, -45), (14, -28), (48, -14), (70, 14), (72, 50)], p=-5, w=0.4)
UNDER = free((66, 84), [(68, 120), (66, 160), (64, 200)], p=62, w=0.4)

POSES = {
    "wait": WAIT, "tower": TOWER, "howl": HOWL, "coil": COIL, "reach": REACH, "spent": SPENT, "down": DOWN, "limp": LIMP, "under": UNDER,
    # out of the sea, the hump of the neck first
    "surge": free((42, -44), [(56, -10), (62, 34), (62, 80)], p=44, w=0.5),
    "arch": moved(drawing((-10, 14), w=0.7), p=9, bend=-10),
    # the bite in an arc: over the top, and down on him with the mouth open
    "crest": free((22, -168), [(58, -178), (92, -152), (98, -108), (80, -60), (62, -10), (60, 40)], p=10, w=1.25),
    "dive": free((-64, -146), [(-30, -168), (16, -164), (54, -128), (68, -78), (62, -20), (60, 36)], p=-20, w=1.3),
    "divenear": free((-2, -138), [(32, -156), (70, -142), (90, -102), (78, -56), (62, -8), (60, 40)], p=-18, w=1.3),
    # the one that goes past over him, and ends beyond
    "over": free((-62, -146), [(-26, -162), (18, -158), (54, -124), (66, -74), (62, -18), (60, 38)], p=-6, w=1.15),
    "overnear": free((10, -146), [(44, -160), (78, -142), (92, -100), (78, -54), (62, -6), (60, 42)], p=-6, w=1.15),
    "past": free((-128, -134), [(-90, -144), (-36, -148), (18, -126), (50, -76), (58, -16), (58, 38)], p=12, w=0.3),
    "pastnear": free((-54, -138), [(-16, -150), (32, -144), (68, -106), (72, -56), (62, -6), (60, 40)], p=12, w=0.3),
    # the one from the front: as wide as her mouth goes, with him in it
    "maw": free((-94, -92), [(-58, -86), (-12, -84), (30, -66), (56, -30), (60, 8), (58, 46)], p=20, w=1.9),
    "mawnear": free((2, -92), [(38, -92), (74, -80), (90, -52), (78, -20), (62, 12), (60, 46)], p=20, w=1.9),
    # where the bite of a head that has only its neck to pull back goes through
    "draw": free((-14, -116), [(24, -126), (64, -118), (90, -86), (80, -44), (62, -4), (60, 44)], p=7, w=0.6),
    # off the deck, on the way back
    "lift": free((-42, -92), [(-6, -92), (34, -82), (66, -54), (68, -14), (62, 26), (60, 60)], p=9, w=0.5),
    # the knees of a neck: about to fall
    "buckle": free((2, -130), [(40, -138), (78, -114), (88, -70), (70, -24), (62, 20), (62, 60)], p=8, w=0.9),
    # near her: the same with the neck folded over itself
    "near": free((-10, -86), [(26, -112), (68, -108), (90, -74), (74, -34), (60, 6), (58, 44)], p=-9, w=0.3),
    "spentnear": free((-16, None), [(18, -76), (54, -78), (84, -50), (82, -10), (66, 22), (62, 60)], p=1, w=0.5),
    # thrown back by a parry, by a wrenched blade or by the lightning
    "flung": free((-40, -146), [(-4, -136), (36, -114), (64, -76), (68, -32), (62, 12), (60, 50)], p=30, w=1.12),
    # pulled down by the chain
    "hauled": free((-24, -112), [(14, -110), (50, -86), (68, -48), (66, -6), (64, 36)], p=13, w=1.1),
    # over the edge, and gone
    "slide": free((-8, -46), [(26, -36), (52, -8), (58, 32), (58, 74)], p=10, w=0.8),
    "sink": free((36, 18), [(56, 46), (60, 90), (60, 130)], p=40, w=0.8),
    "gone": free((56, 150), [(60, 190), (60, 230), (60, 270)], p=58, w=0.8),
}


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


def pack() -> dict:
    """Each pose as numbers: joint, pitch, gape, where the neck goes through the end of the screen, and its bends."""
    rest = lambda px: REST[min(COUNT - 1, round(px / SPAN))]
    return {
        "note": "Written by scripts/hydra_anim/build.py from poses.py: do not edit.",
        "span": SPAN, "knots": KNOTS, "home": HOME, "joint": [round(v, 2) for v in skin.JOINT], "rest": [round(v, 4) for v in REST],
        "poses": {name: [round(v, 4) for v in (*p["j"], p["p"], p["w"], foot(p["j"], p["n"]), *(p["n"][min(COUNT - 1, round(k / SPAN))] - rest(k) for k in KNOTS))] for name, p in POSES.items()},
    }
