#!/usr/bin/env python3
"""List every recipe of `archer-frames.json` in `grids/archer/manifest.json`: file, state, canvas and whether it stands."""

import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
MANIFEST = HERE.parent.parent / "grids" / "archer" / "manifest.json"
recipes = json.loads((HERE / "archer-frames.json").read_text(encoding="utf-8"))["frames"]
manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
manifest["frames"] = [
    {
        "file": f"{name}.txt",
        "state": name.split("-")[0],
        "grounded": recipe.get("ground", True),
        "png": f"archer-{name}",
        **({"size": {"w": recipe["size"][0], "h": recipe["size"][1]}} if "size" in recipe else {}),
    }
    for name, recipe in recipes.items()
]
MANIFEST.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
print(f"{len(recipes)} frames")
