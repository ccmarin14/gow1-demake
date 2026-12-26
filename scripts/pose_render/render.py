"""Render a pose guide of the 3D mannequin with Blender (D-34).

Usage:
    blender -b --python scripts/pose_render/render.py -- <config.json> <action> <out_dir> <frames> [pose.json]

`pose.json` (optional) adjusts the action for Kratos' attitude:
    {
      "camera_yaw_deg": 45,                      # optional, overrides the config
      "rotations": {"spine_02": [[1, 0, 0], -10]}, # bone-local axis, degrees
      "subframe": 0.4,                           # optional, adds to the action frame
      "ik": {"hand_r": {"target": [x, y, z], "pole": [x, y, z]}}
    }
`ik` places a hand at a world point (meters; the model faces -Y, up is +Z,
-X is toward the camera) with a two-bone chain; the pole aims the elbow.

Example:
    blender -b --python scripts/pose_render/render.py -- scripts/pose_render/kratos.json \
        Sprint_Loop docs/tmp/poseref/run 0,2,4,6,8,10,12,14

Each pixel encodes what `to_grid.py` needs, not a final color:
    R = material (skin 0.25, leather 0.5, foot 0.75)
    G = tone, four flat steps of a toon ramp (0.2 dark .. 0.8 lit)
    B = side (near 0.8, far 0.3)
The render is 8x the sprite canvas; `to_grid.py` reduces it to the palette grid.
Next to each PNG it writes `<name>.bones.json`: where the bones the weapon
layer needs (`BONES`) fall on the 64x56 sprite canvas, before any `--ground`
shift (`build_anchors.py` applies it).
"""

import json
import math
import os
import sys

import bpy
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Quaternion, Vector

SCALE = 8
TONE_STOPS = [(0.0, 0.2), (0.18, 0.4), (0.42, 0.6), (0.7, 0.8)]
DEFAULT_MATERIALS = [("skin", 0.25), ("leather", 0.5), ("foot", 0.75)]
SIDES = [("near", 0.8), ("far", 0.3)]
ALWAYS_NEAR = ("Head", "neck_01")
# Bones exported per frame: the spine, neck and pelvis carry the blades on the back.
BONES = ("hand_r", "hand_l", "upperarm_r", "upperarm_l", "spine_02", "spine_03", "neck_01", "pelvis")

args = sys.argv[sys.argv.index("--") + 1:]
config_path, action_name, out_dir, frame_list = args[:4]
with open(config_path, encoding="utf-8") as handle:
    cfg = json.load(handle)
pose: dict = {}
pose_offsets: dict = {}
pose_ik: dict = {}
if len(args) > 4:
    with open(args[4], encoding="utf-8") as handle:
        pose = json.load(handle)
    pose_offsets = pose.get("rotations", {})
    pose_ik = pose.get("ik", {})
    cfg["camera_yaw_deg"] = pose.get("camera_yaw_deg", cfg["camera_yaw_deg"])
    for name, override in pose.get("groups", {}).items():
        cfg.setdefault("groups", {}).setdefault(name, {}).update(override)
MATERIALS = [(name, red) for name, red in cfg.get("materials", DEFAULT_MATERIALS)]
frames = [int(value) for value in frame_list.split(",")]
os.makedirs(out_dir, exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=cfg["model"])
for obj in list(bpy.data.objects):
    if obj.name.startswith("Icosphere"):
        bpy.data.objects.remove(obj)
armature = bpy.data.objects["Armature"]
body = bpy.data.objects["Mannequin"]
action = bpy.data.actions[action_name]
armature.animation_data.action = action
if armature.animation_data.action_slot is None and len(action.slots):
    armature.animation_data.action_slot = action.slots[0]


def toon_material(name: str, red: float, blue: float, flat: float | None = None) -> bpy.types.Material:
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    nodes.clear()
    diffuse = nodes.new("ShaderNodeBsdfDiffuse")
    to_rgb = nodes.new("ShaderNodeShaderToRGB")
    ramp = nodes.new("ShaderNodeValToRGB")
    emission = nodes.new("ShaderNodeEmission")
    output = nodes.new("ShaderNodeOutputMaterial")
    ramp.color_ramp.interpolation = "CONSTANT"
    elements = ramp.color_ramp.elements
    for i, (position, green) in enumerate(TONE_STOPS):
        element = elements[i] if i < 2 else elements.new(position)
        element.position = position
        # A flat material keeps one tone in every pose (rigid gear must not change color).
        element.color = (red, green if flat is None else flat, blue, 1)
    links.new(diffuse.outputs[0], to_rgb.inputs[0])
    links.new(to_rgb.outputs[0], ramp.inputs[0])
    links.new(ramp.outputs[0], emission.inputs[0])
    links.new(emission.outputs[0], output.inputs[0])
    return mat


slots: dict[tuple[str, str], int] = {}
body.data.materials.clear()
for mat_name, red in MATERIALS:
    for side, blue in SIDES:
        slots[(mat_name, side)] = len(body.data.materials)
        body.data.materials.append(toon_material(f"{mat_name}_{side}", red, blue, cfg.get("flat", {}).get(mat_name)))

group_names = {group.index: group.name for group in body.vertex_groups}


def dominant_group(vertex) -> str:
    best = max(vertex.groups, key=lambda g: g.weight, default=None)
    return group_names[best.group] if best else ""


def material_of(bone: str) -> str:
    bone = bone.lower()
    if "foot" in bone or "ball" in bone:
        return "foot"
    for material, keys in cfg.get("bone_materials", {}).items():
        if any(key in bone for key in keys):
            return material
    if any(key in bone for key in cfg["leather_bones"]):
        return "leather"
    return "skin"


# The model's left side faces away from the camera, so `_l` bones are the far side.
vertices = body.data.vertices
for poly in body.data.polygons:
    bones = [dominant_group(vertices[i]) for i in poly.vertices]
    far = sum(b.endswith("_l") for b in bones) * 2 > len(bones) and not any(b in ALWAYS_NEAR for b in bones)
    kinds = [material_of(b) for b in bones]
    poly.material_index = slots[(max(set(kinds), key=kinds.count), "far" if far else "near")]

# Red marks painted on the skin (`cfg["marks"]`): polylines in the camera plane of the
# rest pose, (u, z) in meters, u = horizontal across the picture. A camera-facing skin
# polygon whose centre falls within `width` of a line turns to the `mark` material, so
# the mark follows the skin through every pose.
marks = cfg.get("marks")
if marks:
    view_yaw = math.radians(cfg["camera_yaw_deg"])
    to_cam = Vector((-math.cos(view_yaw), -math.sin(view_yaw), 0))
    across = Vector((-math.sin(view_yaw), math.cos(view_yaw), 0))

    def near_line(u: float, z: float) -> bool:
        for line in marks["lines"]:
            # A line is a point list, or {"points", "width"} to override the width.
            width = line.get("width", marks["width"]) if isinstance(line, dict) else marks["width"]
            points = line["points"] if isinstance(line, dict) else line
            for (u0, z0), (u1, z1) in zip(points, points[1:]):
                du, dz = u1 - u0, z1 - z0
                t = max(0.0, min(1.0, ((u - u0) * du + (z - z0) * dz) / (du * du + dz * dz)))
                if math.hypot(u - u0 - t * du, z - z0 - t * dz) <= width:
                    return True
        return False

    skin = {slots[("skin", "near")], slots[("skin", "far")]}
    for poly in body.data.polygons:
        if poly.material_index in skin and poly.normal.dot(to_cam) > 0.1:
            centre = body.matrix_world @ poly.center
            if near_line(centre.dot(across), centre.z):
                side = "near" if poly.material_index == slots[("skin", "near")] else "far"
                poly.material_index = slots[("mark", side)]

scene = bpy.context.scene
skirt = cfg.get("skirt")
if skirt:
    pelvis = armature.matrix_world @ armature.data.bones["pelvis"].head_local
    bpy.ops.mesh.primitive_cone_add(
        vertices=24,
        radius1=skirt["bottom_radius"],
        radius2=skirt["top_radius"],
        depth=skirt["depth"],
        end_fill_type="NOTHING",
        location=(pelvis.x, pelvis.y, pelvis.z - skirt["drop"]),
    )
    cone = bpy.context.active_object
    group = cone.vertex_groups.new(name="pelvis")
    group.add([v.index for v in cone.data.vertices], 1.0, "REPLACE")
    cone.modifiers.new("armature", "ARMATURE").object = armature
    cone.modifiers.new("solidify", "SOLIDIFY").thickness = 0.01
    cone.data.materials.append(body.data.materials[slots[("leather", "near")]])
    # Pteruges: leather strips hanging from the belt over the skirt, a gap between each
    # so the hem reads as a fringe. Strips on the far half use the far material.
    strips = skirt.get("strips", 0)
    for i in range(strips):
        angle = 2 * math.pi * i / strips
        radius = skirt["bottom_radius"] + 0.012
        bpy.ops.mesh.primitive_cube_add(size=1.0)
        strip = bpy.context.active_object
        strip.scale = (skirt["strip_width"], 0.012, skirt["strip_length"])
        strip.location = (
            pelvis.x + radius * math.cos(angle),
            pelvis.y + radius * math.sin(angle),
            pelvis.z - skirt["drop"] - skirt["strip_length"] / 2 + skirt["depth"] / 2,
        )
        strip.rotation_euler = (0, 0, angle + math.pi / 2)
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
        group = strip.vertex_groups.new(name="pelvis")
        group.add([v.index for v in strip.data.vertices], 1.0, "REPLACE")
        strip.modifiers.new("armature", "ARMATURE").object = armature
        side = "far" if math.cos(angle) > 0.2 else "near"
        tone = skirt.get("strip_tones", [0.4, 0.6])[i % 2]
        strip.data.materials.append(toon_material(f"strip_{i}", dict(MATERIALS)["leather"], dict(SIDES)[side], tone))

# Props (a shield, a sword, a helmet) glued to a bone, for characters whose
# gear the mannequin lacks. Each is {"shape": "disc"|"box"|"sphere"|"cone", "bone", optional "tone" (0.2..0.8, fixed),
# "material", "size": [x, y, z] (meters), "offset" and "rotation" (bone-local
# from the bone's tail; degrees)}. Kratos' config has none.
groups: dict = {}


def prop_parent(prop):
    """A prop with a `group` hangs from one empty on the bone, so the whole group tilts together
    (`cfg["groups"][name] = {"bone", "rotation"}`, degrees); otherwise it hangs from the bone."""
    name = prop.get("group")
    if not name:
        return armature, prop["bone"]
    if name not in groups:
        empty = bpy.data.objects.new(name, None)
        bpy.context.scene.collection.objects.link(empty)
        empty.parent = armature
        empty.parent_type = "BONE"
        empty.parent_bone = prop["bone"]
        # Roll about the blade (Y) first, then tilt about X, so a roll turns the flat to the camera.
        empty.rotation_mode = "YXZ"
        empty.rotation_euler = [math.radians(a) for a in cfg["groups"][name]["rotation"]]
        groups[name] = empty
    return groups[name], None


for prop in cfg.get("props", []):
    if prop["shape"] == "disc":
        bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=0.5, depth=1.0)
    elif prop["shape"] == "cone":
        bpy.ops.mesh.primitive_cone_add(vertices=4, radius1=0.5, depth=1.0)
    elif prop["shape"] == "sphere":
        bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=12, radius=0.5)
    else:
        bpy.ops.mesh.primitive_cube_add(size=1.0)
    gear = bpy.context.active_object
    gear.scale = prop["size"]
    parent, bone = prop_parent(prop)
    gear.parent = parent
    if bone:
        gear.parent_type = "BONE"
        gear.parent_bone = bone
    gear.location = prop.get("offset", [0, 0, 0])
    gear.rotation_euler = [math.radians(a) for a in prop.get("rotation", [0, 0, 0])]
    side = "far" if prop["bone"].endswith("_l") else "near"
    if "tone" in prop:
        # One tone for this piece in every pose (a blade, its edge, its groove).
        red = dict(MATERIALS)[prop["material"]]
        blue = dict(SIDES)[side]
        gear.data.materials.append(toon_material(f'{prop["name"]}_flat', red, blue, prop["tone"]))
    else:
        gear.data.materials.append(body.data.materials[slots[(prop["material"], side)]])

sun = bpy.data.lights.new("sun", "SUN")
sun.energy = 4.0
sun_obj = bpy.data.objects.new("sun", sun)
scene.collection.objects.link(sun_obj)
travel = Vector(cfg["light_dir"]).normalized()
sun_obj.rotation_euler = (-travel).to_track_quat("Z", "Y").to_euler()

frame = cfg["frame"]
px_per_m = frame["body_px"] / frame["model_height_m"]
yaw = math.radians(cfg["camera_yaw_deg"])
camera = bpy.data.cameras.new("cam")
camera.type = "ORTHO"
camera.ortho_scale = frame["w"] / px_per_m
camera_obj = bpy.data.objects.new("cam", camera)
scene.collection.objects.link(camera_obj)
scene.camera = camera_obj
camera_obj.rotation_euler = (math.radians(90), 0, math.radians(-90) + yaw)
# A pose may roll the camera about its viewing axis (`"camera_roll_deg"`): the picture comes out turned, so a
# standing body reads as lying or diving (a soldier thrown overhead in the circle grab) with the rig untouched.
roll = pose.get("camera_roll_deg", 0)
if roll:
    from mathutils import Matrix

    camera_obj.rotation_euler = (camera_obj.rotation_euler.to_matrix() @ Matrix.Rotation(math.radians(roll), 3, "Z")).to_euler()
camera_obj.location = (-10 * math.cos(yaw), -10 * math.sin(yaw), (frame["h"] / 2 - 1) / px_per_m)

engines = [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items]
scene.render.engine = "BLENDER_EEVEE" if "BLENDER_EEVEE" in engines else "BLENDER_EEVEE_NEXT"
scene.render.resolution_x = frame["w"] * SCALE
scene.render.resolution_y = frame["h"] * SCALE
scene.render.film_transparent = True
scene.render.filter_size = 0.0
scene.view_settings.view_transform = "Standard"
scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.color_mode = "RGBA"

# Thicken the mannequin toward Kratos. Children must not inherit the scale or
# the limbs would compound it; the handler reapplies it after the action pose.
for bone in armature.data.bones:
    bone.inherit_scale = "NONE"


def apply_bulk(_scene, *_args) -> None:
    for pose_bone in armature.pose.bones:
        name = pose_bone.name.lower()
        for key, value in cfg["bulk"].items():
            if key.lower() in name:
                pose_bone.scale = value if isinstance(value, list) else (value, 1.0, value)
                break
    for bone_name, (axis, degrees) in pose_offsets.items():
        pose_bone = armature.pose.bones[bone_name]
        pose_bone.rotation_mode = "QUATERNION"
        pose_bone.rotation_quaternion = pose_bone.rotation_quaternion @ Quaternion(axis, math.radians(degrees))


bpy.app.handlers.frame_change_post.append(apply_bulk)


def add_empty(name: str, location) -> bpy.types.Object:
    empty = bpy.data.objects.new(name, None)
    empty.location = location
    bpy.context.scene.collection.objects.link(empty)
    return empty


for hand, spec in pose_ik.items():
    forearm = armature.pose.bones[hand.replace("hand", "lowerarm")]
    constraint = forearm.constraints.new("IK")
    constraint.target = add_empty(f"ik_{hand}", spec["target"])
    constraint.chain_count = 2
    if "pole" in spec:
        constraint.pole_target = add_empty(f"pole_{hand}", spec["pole"])
        constraint.pole_angle = math.radians(spec.get("pole_angle", -90))
def bone_points() -> dict:
    """Head of each exported bone on the sprite canvas (x right, y down)."""
    bpy.context.view_layer.update()
    points = {}
    for name in BONES:
        world = armature.matrix_world @ armature.pose.bones[name].head
        view = world_to_camera_view(scene, camera_obj, world)
        points[name] = [round(view.x * frame["w"], 2), round((1 - view.y) * frame["h"], 2)]
    return points


# A group with `measure` (base and tip, in group space) keeps the same apparent length in
# every pose: a blade pointing along the camera axis is foreshortened, so it is stretched
# back along its own axis (shrunk by at most 8%, stretched by at most FIT_MAX times).
FIT_MIN, FIT_MAX = 0.92, 1.8
fit_markers = []
for group_name, group in groups.items():
    measure = cfg["groups"][group_name].get("measure")
    if measure:
        ends = []
        for end in ("base", "tip"):
            marker = bpy.data.objects.new(f"{group_name}_{end}", None)
            bpy.context.scene.collection.objects.link(marker)
            marker.parent = group
            marker.location = measure[end]
            ends.append(marker)
        fit_markers.append((group, ends[0], ends[1], math.dist(measure["base"], measure["tip"]) * px_per_m))


def screen_length(base, tip) -> float:
    a = world_to_camera_view(scene, camera_obj, base.matrix_world.translation)
    b = world_to_camera_view(scene, camera_obj, tip.matrix_world.translation)
    return math.hypot((a.x - b.x) * frame["w"], (a.y - b.y) * frame["h"])


def fit_groups(label: str) -> None:
    for group, base, tip, wanted in fit_markers:
        group.scale = (1, 1, 1)
        bpy.context.view_layer.update()
        seen = screen_length(base, tip)
        ratio = min(max(wanted / seen, FIT_MIN), FIT_MAX) if seen > 0.5 else FIT_MAX
        group.scale = (1, ratio, 1)
        bpy.context.view_layer.update()
        print(f"FIT {label} {group.name} seen={seen:.1f}px wanted={wanted:.1f}px ratio={ratio:.2f} now={screen_length(base, tip):.1f}px")


for number in frames:
    scene.frame_set(number, subframe=pose.get("subframe", 0))
    if "subframe" in pose:
        # Rendering evaluates the action again, and between two frames it does not give the pose just measured:
        # hold this one. (Only here: the older poses were judged by eye as they come out.)
        held = {item.name: (item.location.copy(), item.rotation_quaternion.copy(), item.scale.copy()) for item in armature.pose.bones}
        bpy.app.handlers.frame_change_post.remove(apply_bulk)
        armature.animation_data_clear()
        for item in armature.pose.bones:
            item.rotation_mode = "QUATERNION"
            item.location, item.rotation_quaternion, item.scale = held[item.name]
        bpy.context.view_layer.update()
    fit_groups(os.path.basename(out_dir.rstrip("/")) + f"_{number}")
    stem = os.path.join(out_dir, f"{action_name}_{number:03d}")
    scene.render.filepath = stem + ".png"
    bpy.ops.render.render(write_still=True)
    with open(stem + ".bones.json", "w", encoding="utf-8") as handle:
        json.dump(bone_points(), handle)
