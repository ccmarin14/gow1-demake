"""Render the animation of the Hydra with Blender: one rigged model, frame by frame, the way Kratos is rendered (D-34).

Usage:
    blender -b --python scripts/pose_render/hydra_render.py -- <hydra.json> <motion.json> <out_dir> [first:last:step | i,j,k]

`hydra.json` is the model: sections of the skull and the jaw, the neck, the coral and the harpoons. `motion.json` is what
`hydra_motion.py` writes: for each frame, where every joint of the neck is and how the skull, the jaw and the crests turn.
Both are in sprite pixels; the head looks to -X, +Z is up and the camera looks along +Y.

She is a single skin over an armature: `neck_00` (behind the skull) to `neck_NN`, `skull`, `jaw`, `crest_near`,
`crest_far`. As in `render.py`, a pixel is not a colour but R = material, G = tone (the same four steps, under the same
light), B = side; and each 8x8 block becomes a cell by the same vote as in `to_grid.py`. Writes `NNNN.txt`, a grid per frame.
"""

import json
import math
import os
import random
import sys

import bpy
import numpy as np
from mathutils import Matrix, Vector

SCALE = 8
TONE_STOPS = [(0.0, 0.2), (0.18, 0.4), (0.42, 0.6), (0.7, 0.8)]
SIDES = {"near": 0.8, "far": 0.3}
AROUND = 36

args = sys.argv[sys.argv.index("--") + 1:]
cfg = json.load(open(args[0], encoding="utf-8"))
motion = json.load(open(args[1], encoding="utf-8"))
out_dir = args[2]
os.makedirs(out_dir, exist_ok=True)
SEG, BONES = motion["seg"], motion["bones"]

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
materials: dict = {}


def paint(name: str, side: str = "near", tone: float | None = None) -> bpy.types.Material:
    key = (name, side, tone)
    if key in materials:
        return materials[key]
    red, blue = dict(cfg["materials"])[name], SIDES[side]
    mat = bpy.data.materials.new("_".join(map(str, key)))
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    nodes.clear()
    diffuse, to_rgb = nodes.new("ShaderNodeBsdfDiffuse"), nodes.new("ShaderNodeShaderToRGB")
    ramp, emission = nodes.new("ShaderNodeValToRGB"), nodes.new("ShaderNodeEmission")
    output = nodes.new("ShaderNodeOutputMaterial")
    ramp.color_ramp.interpolation = "CONSTANT"
    elements = ramp.color_ramp.elements
    for i, (position, green) in enumerate(TONE_STOPS):
        element = elements[i] if i < 2 else elements.new(position)
        element.position, element.color = position, (red, green if tone is None else tone, blue, 1)
    links.new(diffuse.outputs[0], to_rgb.inputs[0])
    links.new(to_rgb.outputs[0], ramp.inputs[0])
    links.new(ramp.outputs[0], emission.inputs[0])
    links.new(emission.outputs[0], output.inputs[0])
    materials[key] = mat
    return mat


# --- the armature, at rest in a straight line behind the skull -------------------------------------------------------
data = bpy.data.armatures.new("rig")
rig = bpy.data.objects.new("rig", data)
scene.collection.objects.link(rig)
bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode="EDIT")
for i in range(BONES):
    bone = data.edit_bones.new(f"neck_{i:02d}")
    bone.head, bone.tail = (i * SEG, 0, 0), ((i + 1) * SEG, 0, 0)
for name in ("skull", "jaw", "crest_near", "crest_far"):
    bone = data.edit_bones.new(name)
    bone.head, bone.tail = (0, 0, 0), (-SEG, 0, 0)
bpy.ops.object.mode_set(mode="OBJECT")
REST = {bone.name: bone.matrix_local.copy() for bone in data.bones}


def finish(name: str, verts, faces, mats, weights, smooth=True) -> bpy.types.Object:
    """A mesh on the rig. `mats` gives a material per face; `weights` a list of (bone, weight) per vertex."""
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    slots: dict = {}
    for poly, mat in zip(mesh.polygons, mats):
        if mat not in slots:
            slots[mat] = len(mesh.materials)
            mesh.materials.append(mat)
        poly.material_index, poly.use_smooth = slots[mat], smooth
    obj = bpy.data.objects.new(name, mesh)
    scene.collection.objects.link(obj)
    groups: dict = {}
    for index, pairs in enumerate(weights):
        for bone, weight in pairs:
            if bone not in groups:
                groups[bone] = obj.vertex_groups.new(name=bone)
            groups[bone].add([index], weight, "REPLACE")
    obj.modifiers.new("rig", "ARMATURE").object = rig
    obj.parent = rig
    return obj


def catmull(rows, t: float):
    """Row at `t` (0..len-1) of a smooth curve through `rows`."""
    i = min(int(t), len(rows) - 2)
    f = t - i
    p0, p1, p2, p3 = rows[max(i - 1, 0)], rows[i], rows[i + 1], rows[min(i + 2, len(rows) - 1)]
    return [0.5 * (2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f * f + (3 * b - a - 3 * c + d) * f ** 3)
            for a, b, c, d in zip(p0, p1, p2, p3)]


def loft(name, sections, material_at, bone, steps=5, power=2.3):
    """A closed skin through `sections` (x, top, bottom, half width), a rounded box in each one."""
    verts, faces, mats = [], [], []
    count = (len(sections) - 1) * steps + 1
    for r in range(count):
        x, top, bottom, half = catmull(sections, r / steps)
        middle, height = (top + bottom) / 2, max((top - bottom) / 2, 0.2)
        for k in range(AROUND):
            a = 2 * math.pi * k / AROUND
            c, s = math.cos(a), math.sin(a)
            verts.append((x, math.copysign(abs(s) ** (2 / power), s) * max(half, 0.2), middle + math.copysign(abs(c) ** (2 / power), c) * height))
    for r in range(count - 1):
        for k in range(AROUND):
            n = (k + 1) % AROUND
            faces.append((r * AROUND + k, r * AROUND + n, (r + 1) * AROUND + n, (r + 1) * AROUND + k))
            mats.append(material_at((r + 0.5) / steps, 360 * (k + 0.5) / AROUND))
    for ring, mat_t in ((0, 0), (count - 1, len(sections) - 1)):
        verts.append(tuple(sum(verts[ring * AROUND + k][j] for k in range(AROUND)) / AROUND for j in range(3)))
        for k in range(AROUND):
            faces.append((ring * AROUND + k, ring * AROUND + (k + 1) % AROUND, len(verts) - 1))
            mats.append(material_at(mat_t, 90))
    obj = finish(name, verts, faces, mats, [[(bone, 1.0)]] * len(verts))
    bpy.context.view_layer.objects.active = obj
    obj.data.update()
    fix_normals(obj)
    return obj


def fix_normals(obj) -> None:
    import bmesh
    mesh = bmesh.new()
    mesh.from_mesh(obj.data)
    bmesh.ops.recalc_face_normals(mesh, faces=mesh.faces)
    mesh.to_mesh(obj.data)
    mesh.free()


def tube(name, points, radii, mat, bone, sides=8):
    """A rod through `points`, on one bone: a tooth, a branch of coral, the shaft of a harpoon."""
    verts, faces = [], []
    points = [Vector(p) for p in points]
    for i, (at, radius) in enumerate(zip(points, radii)):
        along = (points[min(i + 1, len(points) - 1)] - points[max(i - 1, 0)]).normalized()
        side = along.cross(Vector((0, 1, 0)))
        side = side.normalized() if side.length > 1e-3 else Vector((1, 0, 0))
        up = along.cross(side)
        for k in range(sides):
            a = 2 * math.pi * k / sides
            verts.append(at + (side * math.cos(a) + up * math.sin(a)) * radius)
    for i in range(len(points) - 1):
        for k in range(sides):
            n = (k + 1) % sides
            faces.append((i * sides + k, i * sides + n, (i + 1) * sides + n, (i + 1) * sides + k))
    faces += [tuple(range(sides)), tuple(range((len(points) - 1) * sides, len(points) * sides))]
    weights = [[(bone, 1.0)]] * len(verts) if isinstance(bone, str) else [bone] * len(verts)
    obj = finish(name, verts, faces, [mat] * len(faces), weights)
    fix_normals(obj)
    return obj


def ball(name, at, size, mat, bone):
    verts, faces, rings = [], [], 10
    for r in range(rings + 1):
        t = math.pi * r / rings
        for k in range(14):
            a = 2 * math.pi * k / 14
            verts.append((at[0] + size[0] * math.sin(t) * math.cos(a), at[1] + size[1] * math.sin(t) * math.sin(a), at[2] + size[2] * math.cos(t)))
    for r in range(rings):
        for k in range(14):
            n = (k + 1) % 14
            faces.append((r * 14 + k, r * 14 + n, (r + 1) * 14 + n, (r + 1) * 14 + k))
    return finish(name, verts, faces, [mat] * len(faces), [[(bone, 1.0)]] * len(verts))


def coral(name, at, direction, length, radius, depth, mat, bone, rng):
    """Every branch bends a little and splits in two shorter ones; the tips are blunt."""
    direction = Vector(direction).normalized()
    at = Vector(at)
    bend = Vector((rng.uniform(-0.12, 0.2), 0, rng.uniform(-0.05, 0.15)))
    middle = at + direction * length * 0.5
    tip = middle + (direction + bend).normalized() * length * 0.5
    tube(name, [at, middle, tip], [radius, radius * 0.9, radius * 0.78], mat, bone, 7)
    if depth == 0:
        return
    for i, spread in enumerate((-1, 1)):
        turned = Matrix.Rotation(math.radians(spread * rng.uniform(24, 40)), 3, "Y") @ (tip - middle).normalized()
        coral(f"{name}{i}", tip, turned + Vector((0, rng.uniform(-0.2, 0.2), 0)), length * rng.uniform(0.6, 0.8), radius * 0.8, depth - 1, mat, bone, rng)


# --- the skull and the jaw --------------------------------------------------------------------------------------------
def skull_paint(t: float, angle: float):
    """The top is hide; the gums run along the edge of the mouth."""
    under = min(abs(angle - 180), 180)
    if under < 62 and t < cfg["skull"]["mouth_until"]:
        return paint("mouth")
    if min(angle, 360 - angle) < cfg["skull"]["mask"] * min(1.0, max(0.0, t - 1.2) / 3):
        return paint("saddle")
    return paint("hide")


def jaw_paint(t: float, angle: float):
    if min(angle, 360 - angle) < 58 and t < cfg["jaw"]["mouth_until"]:
        return paint("mouth")
    return paint("belly")


loft("skull", cfg["skull"]["sections"], skull_paint, "skull")
loft("jaw", cfg["jaw"]["sections"], jaw_paint, "jaw")
for i, (at, size) in enumerate(cfg["skull"]["bulges"]):
    for side in (-1, 1):
        ball(f"bulge{i}{side}", (at[0], at[1] * side, at[2]), size, paint("hide"), "skull")
for i, (x, z, length, radius, lean, far_too) in enumerate(cfg["fangs"]["upper"] + cfg["fangs"]["lower"]):
    low = i >= len(cfg["fangs"]["upper"])
    for side in (-1, 1) if far_too else (-1,):
        half = cfg["fangs"]["half_width"]
        down = 1 if low else -1
        root = Vector((x, half * side, z))
        points = [root, root + Vector((lean * 0.35, 0.4 * side, down * length * 0.5)), root + Vector((lean, 0, down * length))]
        tube(f"fang{i}{side}", points, [radius, radius * 0.72, 0.25], paint("bone", "near" if side < 0 else "far"), "jaw" if low else "skull")
eye = cfg["eye"]
ball("socket", (eye["at"][0] + 0.6, eye["at"][1] + 1.0, eye["at"][2]), (eye["size"] * 1.7, 2.2, eye["size"] * 1.25), paint("pit"), "skull")
ball("eye", eye["at"], (eye["size"], 1.8, eye["size"] * 0.72), paint("eye", tone=0.8), "skull")
ball("pupil", (eye["at"][0] - 0.8, eye["at"][1] - 1.8, eye["at"][2]), (0.75, 0.6, eye["size"] * 0.8), paint("pit"), "skull")
ball("nostril", cfg["nostril"], (1.7, 1.0, 1.1), paint("pit"), "skull")
ball("tongue", (-24, 0, -1.5), (20, 4.5, 2.4), paint("eye", tone=0.4), "jaw")
rng = random.Random(cfg["crest"]["seed"])
for side, bone in ((-1, "crest_near"), (1, "crest_far")):
    for i, (x, y, z, lean, length, radius, depth) in enumerate(cfg["crest"]["branches"]):
        way = (math.sin(math.radians(lean)), 0.22 * side, math.cos(math.radians(lean)))
        coral(f"crest{side}{i}", (x, y * side, z), way, length, radius, depth, paint("coral", "near" if side < 0 else "far"), bone, rng)
for i, (x, z, length) in enumerate(cfg["beard"]):
    coral(f"beard{i}", (x, -4, z), (0.45, -0.1, -1), length, 1.5, 1, paint("coral"), "jaw", rng)


# --- the neck: a single skin ------------------------------------------------------------------------------------------
def neck_radius(s: float) -> float:
    rows = cfg["neck"]["radius"]
    for (a, ra), (b, rb) in zip(rows, rows[1:]):
        if s <= b:
            t = max(0, (s - a) / (b - a))
            return ra + (rb - ra) * t * t * (3 - 2 * t)
    return rows[-1][1]


def neck_weights(s: float):
    at = s / SEG - 0.5
    i = max(0, min(BONES - 1, math.floor(at)))
    f = min(1.0, max(0.0, at - i))
    if i + 1 >= BONES or f == 0:
        return [(f"neck_{i:02d}", 1.0)]
    return [(f"neck_{i:02d}", 1 - f), (f"neck_{i + 1:02d}", f)]


def saddle(s: float, angle: float) -> bool:
    """The dark blotches of her back: they tell the skin from a tube, and let the eye follow a wave down it."""
    rows = cfg["neck"]["saddles"]
    turn = s / rows["every"]
    centre = (math.floor(turn) + 0.5) * rows["every"] + 3 * math.sin(math.floor(turn) * 2.4)
    reach = rows["reach"] * (0.8 + 0.25 * math.sin(math.floor(turn) * 1.7 + 1))
    along = abs(s - centre) / rows["half"]
    down = min(angle, 360 - angle) / reach
    return along ** 2 + down ** 2 < 1


verts, faces, mats, weights = [], [], [], []
step, plate = cfg["neck"]["step"], cfg["neck"]["plate"]
rings = int((BONES * SEG) / step)
for r in range(rings):
    s = r * step
    # each plate of the back rides over the one behind it
    lip = cfg["neck"]["lip"] * (1 - (s % plate) / plate)
    for k in range(AROUND):
        a = 2 * math.pi * k / AROUND
        radius = neck_radius(s) * (1 + lip * max(0.0, math.cos(a)))
        verts.append((s, math.sin(a) * radius * cfg["neck"]["flat"], math.cos(a) * radius))
        weights.append(neck_weights(s))
for r in range(rings - 1):
    s = (r + 0.5) * step
    for k in range(AROUND):
        n = (k + 1) % AROUND
        faces.append((r * AROUND + k, r * AROUND + n, (r + 1) * AROUND + n, (r + 1) * AROUND + k))
        angle = 360 * (k + 0.5) / AROUND
        if abs(angle - 180) < cfg["neck"]["belly"]:
            mats.append(paint("belly", "near", 0.2) if s % plate < step else paint("belly"))
        else:
            mats.append(paint("saddle" if saddle(s, angle) else "hide"))
neck = finish("neck", verts, faces, mats, weights)
fix_normals(neck)
rng = random.Random(cfg["spurs"]["seed"])
s = cfg["spurs"]["from"]
while s < BONES * SEG - 10:
    r = neck_radius(s)
    lean = rng.uniform(12, 34)
    coral(f"spur{int(s)}", (s, rng.uniform(-3, 0), r * 0.9), (math.sin(math.radians(lean)), 0, math.cos(math.radians(lean))), rng.uniform(*cfg["spurs"]["length"]), 1.9, 1,
          paint("coral"), neck_weights(s), rng)
    s += rng.uniform(*cfg["spurs"]["every"])
for i, (s, lean, turn, length) in enumerate(cfg["harpoons"]):
    r, bone = neck_radius(s), neck_weights(s)
    way = Vector((math.sin(math.radians(lean)), -math.sin(math.radians(turn)), math.cos(math.radians(lean)))).normalized()
    base = Vector((s, -r * 0.35, r * 0.62))
    tube(f"iron{i}", [base, base + way * length * 0.3], [1.5, 1.3], paint("bone", "near", 0.4), bone)
    tube(f"wood{i}", [base + way * length * 0.3, base + way * length], [1.7, 1.6], paint("wood"), bone)

# --- light and camera, the ones of Kratos seen from this side ---------------------------------------------------------
sun = bpy.data.lights.new("sun", "SUN")
sun.energy = 4.0
sun_obj = bpy.data.objects.new("sun", sun)
scene.collection.objects.link(sun_obj)
sun_obj.rotation_euler = (-Vector(cfg["light_dir"]).normalized()).to_track_quat("Z", "Y").to_euler()
frame_cfg = cfg["frame"]
width, height = frame_cfg["w"], frame_cfg["h"]
camera = bpy.data.cameras.new("cam")
camera.type, camera.ortho_scale, camera.clip_end = "ORTHO", max(width, height), 3000
camera_obj = bpy.data.objects.new("cam", camera)
scene.collection.objects.link(camera_obj)
scene.camera = camera_obj
camera_obj.rotation_euler = (math.radians(90), 0, 0)
camera_obj.location = (width / 2 - frame_cfg["origin_x"], -900, height / 2 - frame_cfg["under"])
engines = [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items]
scene.render.engine = "BLENDER_EEVEE" if "BLENDER_EEVEE" in engines else "BLENDER_EEVEE_NEXT"
scene.eevee.taa_render_samples = 1
scene.render.resolution_x, scene.render.resolution_y = width * SCALE, height * SCALE
scene.render.film_transparent = True
scene.render.filter_size = 0.0
scene.view_settings.view_transform = "Standard"
scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.color_mode = "RGBA"
scene.render.image_settings.compression = 5


def turned(at, pitch: float, yaw: float = 0.0, roll: float = 0.0) -> Matrix:
    """A frame whose -X looks `pitch` degrees up, and `yaw` towards the camera."""
    return (Matrix.Translation((at[0], 0, at[1])) @ Matrix.Rotation(math.radians(pitch), 4, "Y")
            @ Matrix.Rotation(math.radians(yaw), 4, "Z") @ Matrix.Rotation(math.radians(roll), 4, "X"))


def pose(frame: dict) -> None:
    joints = frame["neck"]
    world = {}
    for i in range(BONES):
        (x0, z0), (x1, z1) = joints[i], joints[i + 1]
        # the twist of the skull fades out along the first bones
        fade = max(0.0, 1 - i / 7) ** 1.5
        # the skin of the rest pose starts at x = i * SEG
        spin = Matrix.Rotation(-math.atan2(z1 - z0, x1 - x0), 4, "Y") @ Matrix.Rotation(math.radians(frame["roll"] * fade), 4, "X")
        world[f"neck_{i:02d}"] = Matrix.Translation((x0, 0, z0)) @ spin @ Matrix.Translation((-i * SEG, 0, 0))
    skull = turned(frame["head"], frame["pitch"], frame["yaw"], frame["roll"])
    world["skull"] = skull
    world["jaw"] = skull @ Matrix.Rotation(math.radians(-frame["jaw"]), 4, "Y")
    for bone, sign in (("crest_near", 1), ("crest_far", 0.8)):
        pivot = Matrix.Translation(Vector(cfg["crest"]["pivot"]))
        world[bone] = skull @ pivot @ Matrix.Rotation(math.radians(frame["crest"] * sign), 4, "Y") @ pivot.inverted()
    for name, matrix in world.items():
        rig.pose.bones[name].matrix_basis = REST[name].inverted() @ matrix @ REST[name]


picked = args[3] if len(args) > 3 else "0::1"
if ":" in picked:
    first, last, every = (int(v) if v else None for v in picked.split(":"))
    numbers = range(len(motion["frames"]))[first:last:every]
else:
    numbers = [int(v) for v in picked.split(",")]
def to_cells(path: str) -> list[str]:
    """`to_grid.reduce_render` for flat colours, on whole arrays: there are hundreds of frames."""
    image = bpy.data.images.load(path)
    image.colorspace_settings.name = "sRGB"
    px = np.empty(width * SCALE * height * SCALE * 4, dtype=np.float32)
    image.pixels.foreach_get(px)
    bpy.data.images.remove(image)
    px = (px * 255 + 0.5).astype(np.uint8).reshape(height * SCALE, width * SCALE, 4)[::-1]
    level = np.arange(256) / 255
    level = np.where(level <= 0.04045, level / 12.92, ((level + 0.055) / 1.055) ** 2.4)
    material_of = np.abs(level[:, None] - np.array([red for _, red in cfg["materials"]])).argmin(-1)
    tone_of = np.abs(level[:, None] - np.array([green for _, green in TONE_STOPS])).argmin(-1)
    kind = (material_of.astype(np.uint8) * 8)[px[..., 0]] + (tone_of.astype(np.uint8) * 2)[px[..., 1]] + (level > 0.55).astype(np.uint8)[px[..., 2]]
    kind[px[..., 3] < 128] = 255
    votes = np.zeros((len(cfg["materials"]) * 8, height, width), dtype=np.uint8)
    for k in np.unique(kind):
        if k != 255:
            votes[k] = (kind == k).reshape(height, SCALE, width, SCALE).sum((1, 3))
    solid = votes.sum(0, dtype=np.uint16) * 2.5 >= SCALE * SCALE
    best = votes.argmax(0)
    letters = "".join(cfg["grid_roles"][name][side][t] for name, _ in cfg["materials"] for t in range(4) for side in ("far", "near"))
    cells = np.where(solid, np.array(list(letters))[best], ".")
    near = solid & (best % 2 == 1)

    def touches(mask):
        around = np.zeros_like(mask)
        around[1:] |= mask[:-1]
        around[:-1] |= mask[1:]
        around[:, 1:] |= mask[:, :-1]
        around[:, :-1] |= mask[:, 1:]
        return around

    cells = np.where(solid & ~near & touches(near), "o", cells)
    cells = np.where(~solid & touches(solid), "o", cells)
    return ["".join(row) for row in cells]


for number in numbers:
    pose(motion["frames"][number])
    scene.render.filepath = os.path.join(out_dir, f"{number:04d}.png")
    bpy.ops.render.render(write_still=True)
    with open(os.path.join(out_dir, f"{number:04d}.txt"), "w", encoding="utf-8") as handle:
        handle.write("\n".join(to_cells(scene.render.filepath)) + "\n")
    if "--keep" not in args:
        os.remove(scene.render.filepath)
