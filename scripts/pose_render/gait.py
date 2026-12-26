"""Write the per-frame poses of a gait of Kratos (run with a short stride, walk) from a loop of the base model.

Usage (from the repository root):
    blender -b --python scripts/pose_render/gait.py -- [gait,...] [out_dir]

A gait takes a CC0 loop of the mannequin, samples it at even steps and changes two things: how far each limb swings
around the middle of its own cycle (`thighs`, `calves`, `arms`: under 1 shortens the stride, over 1 lengthens it) and
the bearing of Kratos (`bearing`, degrees over the local X of a bone, the same in every frame). The timing is that of
the loop. Real gaits behind it: docs/direccion.md 5. Without `out_dir` the poses go to
`scripts/pose_render/poses/<gait>-NN.json`; `build_anchors.py` renders them. It also prints the path of the left foot,
in sprite pixels: the pace of the planted foot times the frames is the `stridePx` of `src/config.ts`.
"""

import json
import math
import os
import sys

import bpy
from mathutils import Quaternion, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
THIGHS = ("thigh_l", "thigh_r")
CALVES = ("calf_l", "calf_r")
ARMS = ("upperarm_l", "lowerarm_l", "upperarm_r", "lowerarm_r")
GAITS = {
    "run-short": {"action": "Jog_Fwd_Loop", "frames": 8, "phase": 1.4, "thighs": 0.72, "calves": 0.8, "arms": 0.85,
                  "bearing": {"spine_01": 8, "neck_01": -8}},
    "run-long": {"action": "Jog_Fwd_Loop", "frames": 8, "phase": 1.4, "thighs": 1.0, "calves": 1.0, "arms": 1.0,
                 "bearing": {"spine_01": 8, "neck_01": -8}},
    "walk": {"action": "Walk_Loop", "frames": 8, "phase": 0.0, "thighs": 1.5, "calves": 1.5, "arms": 1.5,
             "bearing": {"spine_01": 16, "spine_03": 8, "neck_01": -18}},
}

args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
wanted = args[0].split(",") if args else ["run-short", "walk"]
out_dir = args[1] if len(args) > 1 else os.path.join(HERE, "poses")
os.makedirs(out_dir, exist_ok=True)
with open(os.path.join(HERE, "kratos.json"), encoding="utf-8") as handle:
    cfg = json.load(handle)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=cfg["model"])
scene = bpy.context.scene
armature = next(item for item in bpy.data.objects if item.type == "ARMATURE")
for track in armature.animation_data.nla_tracks:
    track.mute = True
# The camera looks at him turned by `camera_yaw_deg`: what he goes forward is seen that much shorter.
PX = cfg["frame"]["body_px"] / cfg["frame"]["model_height_m"] * math.cos(math.radians(cfg["camera_yaw_deg"]))


def at(frame: float) -> None:
    scene.frame_set(int(frame), subframe=frame - int(frame))


def scaled(turn: Quaternion, factor: float) -> Quaternion:
    axis, angle = turn.to_axis_angle()
    return Quaternion(axis, (angle - 2 * math.pi if angle > math.pi else angle) * factor)


for name in wanted:
    gait = GAITS[name]
    action = bpy.data.actions[gait["action"]]
    armature.animation_data.action = action
    armature.animation_data.action_slot = action.slots[0]
    length = action.frame_range[1] - action.frame_range[0]
    swing = {**dict.fromkeys(THIGHS, gait["thighs"]), **dict.fromkeys(CALVES, gait["calves"]),
             **dict.fromkeys(ARMS, gait["arms"])}
    middle = {bone: Vector((0, 0, 0, 0)) for bone in swing}
    for step in range(32):
        at(step * length / 32)
        for bone, total in middle.items():
            turn = Vector(armature.pose.bones[bone].matrix_basis.to_quaternion())
            middle[bone] = total + (turn if turn.dot(total) >= 0 else -turn)
    path = []
    for index in range(gait["frames"]):
        frame = (gait["phase"] + index * length / gait["frames"]) % length
        at(frame)
        rotations = {}
        for bone, factor in swing.items():
            now = armature.pose.bones[bone].matrix_basis.to_quaternion()
            mean = Quaternion(middle[bone]).normalized()  # (a 4D Vector only normalizes its first three numbers)
            offset = now.inverted() @ mean @ scaled(mean.inverted() @ now, factor)
            axis, angle = offset.to_axis_angle()
            angle = angle - 2 * math.pi if angle > math.pi else angle
            if abs(angle) > 1e-4:
                rotations[bone] = [[round(value, 4) for value in axis], round(math.degrees(angle), 2)]
        for bone, degrees in gait["bearing"].items():
            rotations[bone] = [[1, 0, 0], degrees]
        for bone, (axis, degrees) in rotations.items():
            item = armature.pose.bones[bone]
            item.rotation_mode = "QUATERNION"
            item.rotation_quaternion = item.rotation_quaternion @ Quaternion(axis, math.radians(degrees))
        bpy.context.view_layer.update()
        foot = armature.matrix_world @ armature.pose.bones["ball_l"].head
        path.append((round(-foot.y * PX, 1), round(foot.z * PX, 1)))
        pose = {"subframe": round(frame % 1, 4), "rotations": rotations}
        with open(os.path.join(out_dir, f"{name}-{index:02d}.json"), "w", encoding="utf-8") as handle:
            handle.write(json.dumps(pose) + "\n")
        print(f"FRAME {name}-{index:02d} {gait['action']} {int(frame)}")
    print(f"FOOT {name} {path}")
