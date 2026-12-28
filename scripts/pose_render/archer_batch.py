"""Render many frames of the archer in one Blender: `archer_render.py` once per job, with the model imported only once.

Usage: blender -b --python scripts/pose_render/archer_batch.py -- <model.glb> <jobs.json> <cache.blend>
`jobs.json`: [{"config", "action", "frame", "pose", "out"}, ...]. Before the output of each job it prints `JOB <index>`.
"""

import json
import os
import sys

import bpy

SCRIPT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "archer_render.py")
model, jobs_path, cache = sys.argv[sys.argv.index("--") + 1:]
with open(jobs_path, encoding="utf-8") as handle:
    jobs = json.load(handle)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=model)
bpy.ops.wm.save_as_mainfile(filepath=cache)
with open(SCRIPT, encoding="utf-8") as handle:
    code = compile(handle.read(), SCRIPT, "exec")
for index, job in enumerate(jobs):
    print(f"JOB {index}", flush=True)
    bpy.ops.wm.open_mainfile(filepath=cache)
    sys.argv = ["blender", "--", job["config"], job["action"], job["out"], str(job["frame"]), job["pose"]]
    exec(code, {"__name__": "__main__", "__file__": SCRIPT, "LOADED": True})  # noqa: S102
