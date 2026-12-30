"""Render the poses of the Hydra's head with Blender: her own model, built here from nothing.

Usage:
    blender -b --python scripts/pose_render/hydra_render.py -- <hydra.json> <out_dir> [pose,pose...]

The model is a long skull with a hooked snout, a separate jaw, a crest of branching coral, barnacles and broken harpoons on
a thick neck. She looks to the left of the picture; +X is the right of it, +Z is up and the camera looks along +Y.
A pose places the skull (`at`, `pitch`), opens the jaw (`jaw`) and draws the neck through `neck`, all in sprite pixels from
the point of the deck under the skull. Every material is flat, one palette colour per tone, so `hydra_grid.py` only has to
pick the letter. Next to each picture, `<pose>.points.json` says where the crown and the brow fall on the canvas.
"""

import json
import math
import os
import random
import sys

import bpy
from mathutils import Matrix, Vector

SCALE = 8
args = sys.argv[sys.argv.index("--") + 1:]
with open(args[0], encoding="utf-8") as handle:
    cfg = json.load(handle)
out_dir = args[1]
wanted = args[2].split(",") if len(args) > 2 else list(cfg["poses"])
os.makedirs(out_dir, exist_ok=True)
palette = json.load(open(cfg["palette"], encoding="utf-8"))["colors"]


def linear(hexa: str) -> tuple:
    values = [int(hexa[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in values) + (1,)


def toon(name: str, tones: str, stops=(0.0, 0.16, 0.42, 0.72)) -> bpy.types.Material:
    """Flat bands of palette colours, `tones` from dark to lit."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    nodes.clear()
    emission = nodes.new("ShaderNodeEmission")
    output = nodes.new("ShaderNodeOutputMaterial")
    links.new(emission.outputs[0], output.inputs[0])
    if len(tones) == 1:
        emission.inputs[0].default_value = linear(palette[tones])
        return mat
    diffuse = nodes.new("ShaderNodeBsdfDiffuse")
    to_rgb = nodes.new("ShaderNodeShaderToRGB")
    ramp = nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.interpolation = "CONSTANT"
    elements = ramp.color_ramp.elements
    for i, letter in enumerate(tones):
        element = elements[i] if i < 2 else elements.new(stops[i])
        element.position = stops[i]
        element.color = linear(palette[letter])
    links.new(diffuse.outputs[0], to_rgb.inputs[0])
    links.new(to_rgb.outputs[0], ramp.inputs[0])
    links.new(ramp.outputs[0], emission.inputs[0])
    return mat


def fresh_scene() -> dict:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    return {name: toon(name, tones) for name, tones in cfg["materials"].items()}


def add(mesh_op, material, parent=None, at=(0, 0, 0), size=(1, 1, 1), turn=(0, 0, 0), **kwargs):
    mesh_op(**kwargs)
    obj = bpy.context.active_object
    obj.scale, obj.location = size, at
    obj.rotation_euler = [math.radians(a) for a in turn]
    if parent:
        obj.parent = parent
    if material:
        obj.data.materials.append(material)
    return obj


def ball(material, parent, at, size, turn=(0, 0, 0)):
    obj = add(bpy.ops.mesh.primitive_uv_sphere_add, material, parent, at, size, turn, segments=24, ring_count=16, radius=1)
    bpy.ops.object.shade_smooth()
    return obj


def spike(material, parent, at, radius, length, turn):
    """A cone whose base is at `at`, pointing up before `turn`."""
    obj = add(bpy.ops.mesh.primitive_cone_add, material, parent, at, (1, 1, 1), turn, vertices=10, radius1=radius, radius2=radius * 0.12, depth=length)
    obj.data.transform(Matrix.Translation((0, 0, length / 2)))
    return obj


def melt(parts, material, parent, voxel):
    """Fuses the balls into one skin."""
    bpy.ops.object.select_all(action="DESELECT")
    for part in parts:
        part.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    bpy.ops.object.join()
    skin = bpy.context.active_object
    skin.modifiers.new("remesh", "REMESH").voxel_size = voxel
    smooth = skin.modifiers.new("smooth", "SMOOTH")
    smooth.factor, smooth.iterations = 0.6, 8
    skin.data.materials.clear()
    skin.data.materials.append(material)
    for poly in skin.data.polygons:
        poly.use_smooth = True
    skin.modifiers["remesh"].use_smooth_shade = True
    skin.parent = parent
    return skin


def branch(material, parent, at, direction, length, radius, depth, rng):
    """Coral: every branch splits in two shorter ones and ends in a blunt tip."""
    tip = at + direction * length
    middle = (at + tip) / 2
    rod = add(bpy.ops.mesh.primitive_cylinder_add, material, parent, middle, vertices=8, radius=radius, depth=length)
    rod.rotation_euler = direction.to_track_quat("Z", "Y").to_euler()
    ball(material, parent, tip, (radius * 1.15,) * 3)
    if depth == 0:
        return
    for side in (-1, 1):
        angle = math.radians(side * rng.uniform(22, 44))
        turned = Matrix.Rotation(angle, 3, "Y") @ direction
        turned = (turned + Vector((0, rng.uniform(-0.3, 0.3), 0))).normalized()
        branch(material, parent, tip, turned, length * rng.uniform(0.6, 0.85), radius * 0.78, depth - 1, rng)


def build_head(mats, jaw_deg, eye) -> bpy.types.Object:
    """The skull at the origin (the hinge of the jaw), looking to -X. Units are sprite pixels."""
    head = bpy.data.objects.new("head", None)
    bpy.context.scene.collection.objects.link(head)
    skull = [
        ball(None, None, (4, 0, 8), (15, 13, 13)),
        ball(None, None, (-12, 0, 9), (16, 11, 10)),
        ball(None, None, (-30, 0, 7), (15, 8.5, 7.5)),
        ball(None, None, (-43, 0, 5), (9, 7, 6.5)),
        ball(None, None, (-49, 0, 1), (4.5, 5, 6)),
        ball(None, None, (-9, -8, 16), (11, 4, 4), (0, 12, 0)),
        ball(None, None, (-9, 8, 16), (11, 4, 4), (0, 12, 0)),
        ball(None, None, (-42, -4, 10.5), (4, 2.5, 2.5)),
    ]
    melt(skull, mats["scale"], head, 1.1)
    ball(mats["mouth"], head, (-24, 0, 1.5), (25, 6.8, 3.2))
    # the eye, sunk under the brow
    ball(mats["socket"], head, (-13, -9.4, 10.8), (5.2, 2.6, 3.6))
    if eye == "open":
        ball(mats["eye"], head, (-13.5, -11, 10.8), (3.4, 1.8, 2.6))
        ball(mats["pupil"], head, (-14, -12.6, 10.8), (0.9, 0.8, 2.4))
    elif eye == "burnt":
        ball(mats["tooth"], head, (-13.5, -11, 10.8), (4.2, 1.8, 3.2))
    elif eye == "half":
        ball(mats["eye"], head, (-13.5, -11, 9.8), (3.2, 1.8, 1.3))
    ball(mats["socket"], head, (-46.5, -5.4, 8), (1.6, 1.6, 1.1))
    # upper teeth: two hooked fangs at the front and a saw behind them
    for y in (-5.2, 5.2):
        spike(mats["tooth"], head, (-46, y, 0), 2.1, 12.5, (180, 14, 0))
        spike(mats["tooth"], head, (-39, y * 1.1, 1), 1.6, 8, (180, 10, 0))
        for i in range(5):
            spike(mats["tooth"], head, (-33 + i * 5.2, y * 1.2, 1), 1.4, 5.2 - i * 0.5, (180, 6, 0))
    # the jaw hangs from its own hinge
    hinge = bpy.data.objects.new("jaw", None)
    bpy.context.scene.collection.objects.link(hinge)
    hinge.parent = head
    hinge.location = (2, 0, 0)
    hinge.rotation_euler = (0, math.radians(-jaw_deg), 0)
    jaw = [
        ball(None, None, (0, 0, -4), (9, 10, 6)),
        ball(None, None, (-15, 0, -5), (15, 8.5, 4.6)),
        ball(None, None, (-32, 0, -4.5), (13, 6.5, 4)),
        ball(None, None, (-42, 0, -3), (5.5, 5, 4)),
    ]
    melt(jaw, mats["belly"], hinge, 1.1)
    ball(mats["mouth"], hinge, (-20, 0, -1.6), (22, 6, 2.4))
    ball(mats["tongue"], hinge, (-19, 0, 0.6), (16, 3, 1.8), (0, 4, 0))
    for y in (-4.8, 4.8):
        spike(mats["tooth"], hinge, (-42, y, -1), 1.8, 9, (0, -12, 0))
        for i in range(5):
            spike(mats["tooth"], hinge, (-35 + i * 5.4, y * 1.2, -1.5), 1.3, 5 - i * 0.5, (0, -6, 0))
    # crest of coral, tallest over the nape
    rng = random.Random(7)
    for x, z, length, lean, depth in cfg["crest"]:
        for y in (-2.5, 2.5):
            direction = Vector((math.sin(math.radians(lean)), y * 0.09, math.cos(math.radians(lean)))).normalized()
            branch(mats["coral"], head, Vector((x + y * 0.6, y, z)), direction, length, 1.75, depth, rng)
    # beard of short coral under the jaw
    for x in (-34, -24, -14):
        branch(mats["coral"], hinge, Vector((x, -4, -8)), Vector((0.35, -0.2, -1)).normalized(), 3.6, 1.2, 1, rng)
    return head


def build_neck(mats, points, radii):
    """A tube through `points` (x, z), with plates of bone under it, barnacles and the harpoons of older ships."""
    curve = bpy.data.curves.new("neck", "CURVE")
    curve.dimensions = "3D"
    curve.bevel_depth, curve.bevel_resolution, curve.resolution_u, curve.use_fill_caps = 1, 8, 16, True
    spline = curve.splines.new("BEZIER")
    spline.bezier_points.add(len(points) - 1)
    for point, (x, z), radius in zip(spline.bezier_points, points, radii):
        point.co, point.radius = (x, 0, z), radius
        point.handle_left_type = point.handle_right_type = "AUTO"
    neck = bpy.data.objects.new("neck", curve)
    neck.data.materials.append(mats["scale"])
    bpy.context.scene.collection.objects.link(neck)
    # samples along it
    mesh_points = []
    from mathutils.geometry import interpolate_bezier
    for a, b in zip(spline.bezier_points, spline.bezier_points[1:]):
        bpy.context.view_layer.update()
        steps = 24
        for i, at in enumerate(interpolate_bezier(a.co, a.handle_right, b.handle_left, b.co, steps)):
            t = i / (steps - 1)
            mesh_points.append((Vector(at), a.radius + (b.radius - a.radius) * t))
    travelled, last = 0.0, mesh_points[0][0]
    ring = 0
    for i, (at, radius) in enumerate(mesh_points[1:-1], 1):
        travelled += (at - last).length
        last = at
        if travelled < 5.6:
            continue
        travelled = 0
        along = (mesh_points[i + 1][0] - mesh_points[i - 1][0]).normalized()
        under = Vector((-along.z, 0, along.x)) * (1 if along.x < 0 else -1)
        plate = ball(mats["belly"], None, at + under * radius * 0.62 + Vector((0, -radius * 0.34, 0)), (3.6, radius * 0.72, radius * 0.5))
        plate.rotation_euler = (0, -math.atan2(along.z, along.x), 0)
        ring += 1
        over = -under
        # a row of dorsal spines of coral, smaller as they go down
        if ring % 3 == 0:
            branch(mats["coral"], None, at + over * radius * 0.92, (over + along * 0.35).normalized(), 6.6, 1.8, 1, random.Random(ring))
        if ring % 4 == 1:
            for dx, dz in ((0, 0), (5.2, 2.4), (-1.6, 5.4)):
                spot = at + Vector((dx, -radius * 0.9, dz)) + over * radius * 0.15
                add(bpy.ops.mesh.primitive_cone_add, mats["bone"], None, spot, (1, 1, 1), (90, 0, 0), vertices=10, radius1=3.0, radius2=1.7, depth=3.2)
                ball(mats["socket"], None, spot + Vector((0, -1.7, 0)), (1.1, 0.6, 1.1))
    for share, lean, length in cfg["harpoons"]:
        at, radius = mesh_points[int(share * (len(mesh_points) - 1))]
        direction = Vector((math.sin(math.radians(lean)), -0.35, math.cos(math.radians(lean)))).normalized()
        base = at + direction * radius * 0.7
        for part, start, end, thick in (("iron", 0, 0.35, 1.0), ("wood", 0.35, 1, 1.25)):
            rod = add(bpy.ops.mesh.primitive_cylinder_add, mats[part], None, base + direction * length * (start + end) / 2, vertices=8, radius=thick, depth=length * (end - start))
            rod.rotation_euler = direction.to_track_quat("Z", "Y").to_euler()


def shoot(name: str, pose: dict) -> None:
    mats = fresh_scene()
    head = build_head(mats, pose["jaw"], pose.get("eye", "open"))
    x, z = pose["at"]
    head.location = (x, 0, z)
    head.scale = (cfg["head_scale"],) * 3
    head.rotation_euler = (0, math.radians(pose["pitch"]), math.radians(pose.get("yaw", cfg["yaw"])))
    build_neck(mats, [tuple(p[:2]) for p in pose["neck"]], [p[2] for p in pose["neck"]])
    scene = bpy.context.scene
    sun = bpy.data.lights.new("sun", "SUN")
    sun.energy = 3.6
    sun_obj = bpy.data.objects.new("sun", sun)
    scene.collection.objects.link(sun_obj)
    sun_obj.rotation_euler = (-Vector(cfg["light"]).normalized()).to_track_quat("Z", "Y").to_euler()
    w, h = cfg["canvas"]["w"], cfg["canvas"]["h"]
    left, ground = cfg["canvas"]["feet_x"], cfg["canvas"]["ground"]
    camera = bpy.data.cameras.new("cam")
    camera.type, camera.ortho_scale, camera.clip_end = "ORTHO", max(w, h), 2000
    camera_obj = bpy.data.objects.new("cam", camera)
    scene.collection.objects.link(camera_obj)
    scene.camera = camera_obj
    camera_obj.rotation_euler = (math.radians(90), 0, 0)
    camera_obj.location = (w / 2 - left, -500, (ground + 1) - h / 2)
    scene.render.engine = "BLENDER_EEVEE" if "BLENDER_EEVEE" in [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items] else "BLENDER_EEVEE_NEXT"
    scene.render.resolution_x, scene.render.resolution_y = w * SCALE, h * SCALE
    scene.render.film_transparent = True
    scene.render.filter_size = 0.0
    scene.view_settings.view_transform = "Standard"
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.filepath = os.path.join(out_dir, f"{name}.png")
    bpy.ops.render.render(write_still=True)
    bpy.context.view_layer.update()
    spots = {}
    for spot, local in cfg["spots"].items():
        world = head.matrix_world @ Vector(local)
        spots[spot] = [round(world.x + left, 1), round(ground + 1 - world.z, 1)]
    with open(os.path.join(out_dir, f"{name}.points.json"), "w", encoding="utf-8") as handle:
        json.dump(spots, handle)


for pose_name in wanted:
    shoot(pose_name, cfg["poses"][pose_name])
