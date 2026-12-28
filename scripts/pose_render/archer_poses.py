#!/usr/bin/env python3
"""Write the archer's poses (`archer-poses/*.json`) and their recipes in `archer-frames.json` (BL-08).

Usage: python3 scripts/pose_render/archer_poses.py        (then archer_frame.py --write renders them)

The two approved frames, `idle-00` and `aim-00`, are read and never written: the shots start from the stance of the
draw and every other pose from a loop of the CC0 mannequin. Forward is -Y, up is +Z, -X is toward the camera; a positive
turn of `spine_01` leans the body forward. Angles of a shot are degrees above the horizontal (`d30` is 30 below).
"""

from __future__ import annotations

import copy
import json
import math
from pathlib import Path

HERE = Path(__file__).resolve().parent
OUT = HERE / "archer-poses"
RECIPES = HERE / "archer-frames.json"
APPROVED = ("idle-00", "aim-00")
AIM = json.loads((OUT / "aim-00.json").read_text(encoding="utf-8"))
X = [1, 0, 0]
#: Tilted shots, by the name of their frames.
TILTS = {"d15": -15, "d30": -30, "d45": -45, "u15": 15, "u30": 30, "u45": 45}
#: The body bends at the hips for a tilted shot, like a real archer; what is left turns at the shoulders.
HIP, SHOULDER = (0.0, 1.0), (0.0, 1.47)
BEND = 0.62
#: Canvas of the shots: at an angle the bow does not fit in the 64x56 of the character.
LARGE = [80, 64]
#: Lying on his back he is longer than the canvas is wide.
WIDE = [96, 56]
#: Frames of the walk: even steps of `Walk_Loop` (32 frames long).
STEPS = 8


def turned(point: list[float], degrees: float, pivot: tuple[float, float]) -> list[float]:
    """`point` turned `degrees` upwards round `pivot` (y, z) in the plane he shoots in."""
    angle, (py, pz) = math.radians(degrees), pivot
    ahead, up = -(point[1] - py), point[2] - pz
    return [
        point[0],
        round(py - (ahead * math.cos(angle) - up * math.sin(angle)), 4),
        round(pz + ahead * math.sin(angle) + up * math.cos(angle), 4),
    ]


def shot(tilt: float, right: list[float] | None = None, left: list[float] | None = None, bow: dict | None = None) -> dict:
    """The stance of the approved draw aimed `tilt` degrees up; `right` and `left` move the hands before the tilt."""
    pose = copy.deepcopy(AIM)
    hands = pose["ik"]
    if right:
        hands["hand_r"]["target"] = right
    if left:
        hands["hand_l"]["target"] = left
    bend = tilt * BEND
    for name in ("hand_r", "hand_l"):
        for key in ("target", "pole"):
            point = turned(hands[name][key], bend, HIP)
            hands[name][key] = turned(point, tilt - bend, tuple(turned([0, *SHOULDER], bend, HIP)[1:]))
    pose["rotations"]["spine_01"] = [X, round(-bend, 2)]
    if bow is not None:
        sizes = {key: AIM["bow"][key] for key in ("half", "belly", "recurve", "grip_at")}
        pose["bow"] = {**sizes, **bow, "pitch": tilt + bow.get("pitch", 0)}
    return pose


def body(turns: dict, right: list | None = None, left: list | None = None, bow: dict | None = None, **more) -> dict:
    """A pose of the mannequin: turns round the local X of each bone (or [axis, degrees]), hands as (target, elbow pole), the bow in the left one."""
    pose = {"rotations": {bone: turn if isinstance(turn, list) else [X, turn] for bone, turn in turns.items()}, **more}
    hands = {name: {"target": at[0], "pole": at[1]} for name, at in (("hand_r", right), ("hand_l", left)) if at}
    if hands:
        pose["ik"] = hands
    if bow is not None:
        pose["bow"] = bow
    return pose


def near(x: float, y: float, z: float) -> list:
    """The hand on the camera's side, its elbow lower and behind."""
    return [[x, y, z], [-0.6, round(y + 0.35, 3), round(z - 0.2, 3)]]


def far(y: float, z: float, x: float = 0.2) -> list:
    """The bow hand, on the far side, its elbow down and away."""
    return [[x, y, z], [0.6, round(y + 0.6, 3), round(z - 0.35, 3)]]


def legs(right: float, right_knee: float, left: float, left_knee: float) -> dict[str, float]:
    return {"thigh_r": right, "calf_r": right_knee, "thigh_l": left, "calf_l": left_knee}


def moves(still: dict) -> dict[str, tuple[dict, dict]]:
    """Everything he does besides shooting."""
    made: dict[str, tuple[dict, dict]] = {}
    # Walking: the legs of the loop, the back of his rest, the bow swaying a little with the step
    for step in range(STEPS):
        frame = step * 32 // STEPS
        sway = math.sin(2 * math.pi * step / STEPS)
        ahead = body({"spine_01": 1, "spine_02": 4, "neck_01": -3}, near(-0.3, round(-0.04 + 0.1 * sway, 3), 0.88),
                     far(round(-0.62 - 0.05 * sway, 3), 1.0), {"pitch": round(-10 + 4 * sway, 1)})
        made[f"walk-{step:02d}"] = (ahead, {"action": "Walk_Loop", "frame": frame})
        # Giving ground: the same legs backwards, upright, the bow kept up between him and Kratos
        back = body({"spine_01": -7, "spine_02": 2, "neck_01": 3}, near(-0.28, round(-0.3 + 0.03 * sway, 3), 1.12),
                    far(round(-0.72 - 0.03 * sway, 3), 1.24), {"pitch": round(4 + 3 * sway, 1)})
        made[f"back-{step:02d}"] = (back, {"action": "Walk_Loop", "frame": (32 - frame) % 32})
    # Turning round: his front to the camera, then three quarters on the new side
    rest = json.loads((OUT / "idle-00.json").read_text(encoding="utf-8"))
    made["turn-00"] = ({**rest, "camera_yaw_deg": 84}, still)
    made["turn-01"] = ({**rest, "camera_yaw_deg": 54}, still)
    # Hit: thrown back from the chest, doubled over, straightening up
    chest = {"action": "Hit_Chest", "frame": 3}
    made["hit-00"] = (body({"spine_01": -7, "spine_02": -5, "neck_01": -6, "Head": -10}, near(-0.42, -0.2, 1.36), far(-0.58, 1.46), {"pitch": 22}), chest)
    made["hit-01"] = (body({"spine_01": 13, "spine_02": 9, "neck_01": 2, "Head": 6}, near(-0.16, -0.3, 1.02), far(-0.62, 0.94), {"pitch": -26}), chest)
    made["hit-02"] = (body({"spine_01": 6, "spine_02": 6, "neck_01": -2}, near(-0.26, -0.24, 0.92), far(-0.58, 0.96), {"pitch": -18}), chest)
    # In the air: thrown up with his back arched, then folding as he comes down
    made["air-00"] = (body({"spine_01": -8, "spine_02": -6, "neck_01": -6, "Head": -10, **legs(4, 34, 24, 46)}, near(-0.45, -0.1, 1.62), far(-0.55, 1.6), {"pitch": 34}), still)
    made["air-01"] = (body({"spine_01": 6, "spine_02": 6, "neck_01": -4, **legs(-34, 42, -12, 30)}, near(-0.45, -0.3, 1.66), far(-0.62, 1.5), {"pitch": 12}), still)
    # Held by the throat: hanging, clawing at the wrist, the bow limp in his other hand; the second folds at a blow
    hang = {"neck_01": -8, "Head": -8, "spine_01": 5, "spine_02": -3, **legs(6, 10, 12, 18)}
    fold = {"neck_01": -10, "spine_01": 5, "spine_02": 29, **legs(-8, 16, 4, 12)}
    hung = body(hang, [[-0.16, -0.42, 1.42], [-0.7, -0.1, 1.1]], far(0.02, 0.72, 0.3), {"pitch": 8})
    folded = body(fold, near(-0.3, -0.42, 0.95), far(-0.2, 0.62, 0.3), {"pitch": -8})
    made["held-00"], made["held-01"] = (hung, still), (folded, still)
    # Carried and thrown: the same body with the picture rolled, as the legionnaire's
    limp = body(hang, near(-0.3, -0.05, 0.5), far(-0.02, 0.72, 0.3), {"pitch": 6})
    for index, roll in enumerate((-90, -135, -170)):
        made[f"flip-{index:02d}"] = ({**limp, "camera_roll_deg": roll}, still)
    for index in range(4):
        made[f"tumble-{index:02d}"] = ({**folded, "camera_roll_deg": -60 - 90 * index}, still)
    # Dying: the knees go, he sits back and falls on his back; the bow leaves his hand and drops in front of him
    fallen = [[-0.42, 0.3, 0.1], [-0.9, 0.55, 0.4]], [[0.42, 0.4, 0.12], [0.9, 0.6, 0.4]]  # arms at his sides, not over his face
    down = {"belly": 0.1, "recurve": 0.06, "pitch": 90}
    for index, (frame, bow) in enumerate((
        (8, {"pitch": -6}), (14, {"pitch": -24}), (19, {"at": [-0.1, -0.72, 0.62], "pitch": -40}),
        (23, {"at": [-0.1, -0.86, 0.26], "pitch": 62, "belly": 0.2}), (30, {**down, "at": [-0.3, -0.9, 0.03]}), (57, {**down, "at": [-0.3, -0.9, 0.03]}),
    )):
        step = (0, 0, 3, 6, 10, 12)[index]  # his feet slide out from under him: the body ends where he stood
        made[f"death-{index:02d}"] = (body({}, *(fallen if index > 3 else (None, None)), bow=bow, step_px=step), {"action": "Death01", "frame": frame, "size": WIDE})
    # Coming in: he leaps up to his post, lands crouched and rises
    for index, (action, frame) in enumerate((("Jump_Start", 9), ("Jump_Loop", 0), ("Jump_Land", 5), ("Jump_Land", 14))):
        made[f"spawn-{index:02d}"] = (body({}, left=far(-0.62, (0.95, 1.2, 0.72, 0.92)[index]), bow={"pitch": (-20, 10, -26, -14)[index]}), {"action": action, "frame": frame})
    return made


def poses() -> dict[str, tuple[dict, dict]]:
    """Every pose to write: name -> (pose, recipe)."""
    still = {"action": "Idle_Loop", "frame": 0}
    planted = {**still, "planted": True, "size": LARGE}
    made: dict[str, tuple[dict, dict]] = {}
    # Drawing: the bow comes up with the string half way, then the full draw at the angle of the shot
    half = shot(-25, right=[-0.24, -0.42, 1.42], left=[0.0, -1.2, 1.4])
    made["draw-00"] = (half, planted)
    for name, tilt in TILTS.items():
        made[f"aim-{name}"] = (shot(tilt), planted)
    # Letting go: the string snaps straight and the hand flies back, then the bow swings forward in a loose fist
    for name, tilt in {"00": 0, **TILTS}.items():
        made[f"loose-a-{name}"] = (shot(tilt, right=[-0.3, 0.32, 1.56], bow={}), planted)
        made[f"loose-b-{name}"] = (shot(tilt * 0.8, right=[-0.34, 0.42, 1.3], left=[0.0, -1.22, 1.32], bow={"pitch": -28}), planted)
    made["lower-00"] = (shot(0, right=[-0.32, 0.05, 1.0], left=[0.1, -0.85, 1.12], bow={"pitch": -14}), planted)
    # The arrow alone, burning, with its middle in the middle of the canvas
    for name, tilt in {"00": 0, **TILTS}.items():
        for beat in (0, 1):
            made[f"arrow-{name}-{beat}"] = ({"arrow_only": tilt, "flame": beat}, {**still, "ground": False})
    return {**made, **moves(still)}


def main() -> None:
    recipes = json.loads(RECIPES.read_text(encoding="utf-8"))
    frames = {name: recipes["frames"][name] for name in APPROVED}
    for name, (pose, recipe) in poses().items():
        assert name not in APPROVED
        (OUT / f"{name}.json").write_text(json.dumps(pose) + "\n", encoding="utf-8")
        frames[name] = {**recipe, "pose": f"{name}.json"}
    RECIPES.write_text(json.dumps({"frames": frames}, indent=2) + "\n", encoding="utf-8")
    print(f"wrote {len(frames) - len(APPROVED)} poses")


if __name__ == "__main__":
    main()
