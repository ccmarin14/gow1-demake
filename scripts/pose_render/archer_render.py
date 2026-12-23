"""Render the undead archer: the shared mannequin render plus his bow, string and arrow (BL-08).

Usage (same arguments as render.py, one frame per call):
    blender -b --python scripts/pose_render/archer_render.py -- <config.json> <action> <out_dir> <frame> <pose.json>

It runs `render.py` untouched, then builds the bow in world space from the posed hands (so the grip is
always in the fist and a drawn string always reaches the fingers) and renders the same picture again.
The pose may hold:
    "bow": {"pitch": deg}                     braced, aiming `pitch` degrees above the horizontal
    "bow": {"drawn": true}                    aimed from the string hand to the bow hand, arrow nocked
    "arrow_only": deg                         no archer, just an arrow at that pitch
Bow sizes come from `cfg["bow"]` (meters) and a pose may override any of them.
"""

import json
import math
import os
import sys

import bpy
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Vector

RENDER = os.path.join(os.path.dirname(os.path.abspath(__file__)), "render.py")
base: dict = {"__name__": "__main__", "__file__": RENDER}
with open(RENDER, encoding="utf-8") as source:
    exec(compile(source.read(), RENDER, "exec"), base)  # noqa: S102 (render.py is a top-level script)

scene, camera, armature, pose = base["scene"], base["camera_obj"], base["armature"], base["pose"]
# How far along the hand bone the fist closes.
GRIP_AT = 1.1
canvas = base["cfg"]["frame"]


def flat(material: str, tone: float) -> bpy.types.Material:
    return base["toon_material"](f"{material}_{tone}", dict(base["MATERIALS"])[material], dict(base["SIDES"])["near"], tone)


def tube(points, radii, material) -> None:
    """A rod through `points`, `radii` thick at each of them."""
    curve = bpy.data.curves.new("tube", "CURVE")
    curve.dimensions = "3D"
    curve.bevel_depth = 1.0
    curve.bevel_resolution = 3
    curve.use_fill_caps = True
    spline = curve.splines.new("POLY")
    spline.points.add(len(points) - 1)
    for point, location, radius in zip(spline.points, points, radii):
        point.co = (*location, 1)
        point.radius = radius
    curve.materials.append(material)
    scene.collection.objects.link(bpy.data.objects.new("tube", curve))


def palm(hand: str) -> Vector:
    bone = armature.pose.bones[hand]
    return armature.matrix_world @ bone.head.lerp(bone.tail, GRIP_AT)


def arrow(nock: Vector, direction: Vector, length: float) -> None:
    along = direction.normalized()
    across = along.cross(Vector((1, 0, 0))).normalized()
    toward = Vector((-0.12, 0, 0))  # toward the camera: the shaft passes in front of the bow arm
    nock = nock + toward
    tip = nock + along * length
    tube([nock, tip], [0.021] * 2, flat("bronze", 0.8))
    for at in (0.03, 0.09):
        tube([nock + along * at - across * 0.045, nock + along * at + across * 0.045], [0.022] * 2, flat("feather", 0.6))
    tube([tip - along * 0.05, tip + along * 0.02, tip + along * 0.09], [0.05, 0.075, 0.02], flat("ember", 0.6))
    tube([tip - along * 0.02 + toward, tip + along * 0.045 + toward], [0.036, 0.032], flat("ember", 0.8))


def bow(spec: dict) -> None:
    grip, pull = palm("hand_l"), palm("hand_r")
    drawn = spec.get("drawn", False)
    pitch = math.radians(spec.get("pitch", 0))
    forward = (grip - pull).normalized() if drawn else Vector((0, -math.cos(pitch), math.sin(pitch)))
    up = (Vector((0, 0, 1)) - forward * forward.z).normalized()
    thick = spec["thick"]
    behind_fist = grip + Vector((0.05, 0, 0))  # away from the camera: the fingers close over the wood

    def limb(t: float) -> Vector:
        reach = abs(t)
        curl = spec["recurve"] * max(0.0, (reach - 0.72) / 0.28) ** 2
        return behind_fist + up * (t * spec["half"]) + forward * (curl - spec["belly"] * reach ** spec["round"])

    steps = [i / 20 for i in range(-20, 21)]
    tube([limb(t) for t in steps], [thick * (1 - 0.5 * abs(t)) for t in steps], flat("bronze", 0.6))
    edge = steps[4:-4]
    tube([limb(t) + forward * 0.03 for t in edge], [thick * 0.55 * (1 - 0.4 * abs(t)) for t in edge], flat("bronze", 0.8))
    top, bottom = limb(0.93), limb(-0.93)
    nock = pull if drawn else (top + bottom) / 2
    tube([top, nock], [0.016] * 2, flat("string", 0.6))
    tube([nock, bottom], [0.016] * 2, flat("string", 0.6))
    if drawn:
        arrow(pull - forward * 0.03, grip + up * 0.07 - pull, (grip - pull).length + 0.16)
    seen = {name: world_to_camera_view(scene, camera, at) for name, at in {"grip": grip, "pull": pull, "nock": nock}.items()}
    print("BOW", json.dumps({n: [round(v.x * canvas["w"], 1), round((1 - v.y) * canvas["h"], 1)] for n, v in seen.items()}))


if "arrow_only" in pose:
    for thing in scene.objects:
        thing.hide_render = thing.type in ("MESH", "CURVE")
    angle = math.radians(pose["arrow_only"])
    course = Vector((0, -math.cos(angle), math.sin(angle)))
    arrow(Vector((0, 0, 1.2)) - course * 0.38, course, 0.72)
elif "bow" in pose:
    bow({**base["cfg"]["bow"], **pose["bow"]})
bpy.ops.render.render(write_still=True)  # over the picture render.py just wrote
