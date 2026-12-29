"""
Headless Blender Python script for SpaceReviz AI.
Reads a validated Layout2D JSON file and builds walls, floor, ceiling,
furniture blocks, lighting, and a 360-degree equirectangular camera render.

Usage:
    blender --background --python render_room.py -- --input layout.json --output render_360.png
"""

import argparse
import json
import math
import sys

try:
    import bpy  # type: ignore
except ImportError:
    bpy = None


FEET_TO_METRES = 0.3048


def _to_metres(value: float, unit: str) -> float:
    return value * FEET_TO_METRES if unit == "feet" else value


def clear_scene() -> None:
    """Remove all default objects from the Blender scene."""
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)


def create_box(name: str, x: float, y: float, z: float, sx: float, sy: float, sz: float) -> None:
    """Create a box with its bottom-left-back corner at (x, y, z) and dimensions (sx, sy, sz)."""
    bpy.ops.mesh.primitive_cube_add(
        size=1.0,
        location=(x + sx / 2.0, y + sy / 2.0, z + sz / 2.0),
    )
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = (sx, sy, sz)


def build_room_and_render(layout_path: str, output_path: str) -> None:
    """Build the 3D scene from a Layout2D JSON file and render a 360 panorama."""
    if bpy is None:
        raise RuntimeError("This script must be executed inside Blender's Python environment.")

    with open(layout_path, "r", encoding="utf-8") as f:
        data = json.load(f)

    room = data["room"]
    unit = room.get("unit", "feet")
    rl = _to_metres(float(room["length"]), unit)
    rw = _to_metres(float(room["width"]), unit)
    rh = _to_metres(float(room["height"]), unit)
    wall_t = 0.15

    clear_scene()

    # Floor and ceiling
    create_box("Floor", 0.0, 0.0, -0.1, rl, rw, 0.1)
    create_box("Ceiling", 0.0, 0.0, rh, rl, rw, 0.1)

    # Four perimeter walls
    create_box("Wall_South", 0.0, -wall_t, 0.0, rl, wall_t, rh)
    create_box("Wall_North", 0.0, rw, 0.0, rl, wall_t, rh)
    create_box("Wall_West", -wall_t, 0.0, 0.0, wall_t, rw, rh)
    create_box("Wall_East", rl, 0.0, 0.0, wall_t, rw, rh)

    # Furniture items (placeholder geometry until asset library .blend models are linked)
    for item in data.get("furniture", []):
        rot = item.get("rotation_deg", 0)
        w = item["depth"] if rot in (90, 270) else item["width"]
        d = item["width"] if rot in (90, 270) else item["depth"]
        create_box(
            name=f"Item_{item['id']}_{item['name']}",
            x=_to_metres(float(item["x"]), unit),
            y=_to_metres(float(item["y"]), unit),
            z=0.0,
            sx=_to_metres(float(w), unit),
            sy=_to_metres(float(d), unit),
            sz=_to_metres(float(item["height"]), unit),
        )

    # Warm overhead area light at center of room
    bpy.ops.object.light_add(type="AREA", location=(rl / 2.0, rw / 2.0, rh - 0.15))
    light = bpy.context.active_object
    light.data.energy = 300.0
    light.data.size = min(rl, rw) * 0.4

    # 360-degree equirectangular camera at eye level (1.6m)
    bpy.ops.object.camera_add(
        location=(rl / 2.0, rw / 2.0, 1.6),
        rotation=(math.radians(90.0), 0.0, 0.0),
    )
    cam = bpy.context.active_object
    cam.data.type = "PANO"
    cam.data.panorama_type = "EQUIRECTANGULAR"
    bpy.context.scene.camera = cam

    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 64
    scene.render.resolution_x = 2048
    scene.render.resolution_y = 1024
    scene.render.filepath = output_path
    bpy.ops.render.render(write_still=True)


def main() -> None:
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    parser = argparse.ArgumentParser(description="Render a 360 room panorama from Layout2D JSON.")
    parser.add_argument("--input", required=True, help="Path to validated Layout2D JSON file")
    parser.add_argument("--output", required=True, help="Path to output 360 PNG image")
    args = parser.parse_args(argv)
    build_room_and_render(args.input, args.output)


if __name__ == "__main__":
    main()
