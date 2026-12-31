"""
Headless Blender Python script for SpaceReviz AI.
Reads a validated Layout2D JSON file and builds walls, floor, POP ceiling,
doors, windows, composite furniture shapes, materials/colours, lighting,
and a 360-degree equirectangular camera render.

Usage:
    blender --background --python render_room.py -- --input layout.json --output render_360.png
"""

import argparse
import json
import math
import os
import sys
import time
from typing import Dict, Optional, Tuple

try:
    import bpy  # type: ignore
except ImportError:
    bpy = None


FEET_TO_METRES = 0.3048

COLOUR_MAP: Dict[str, Tuple[float, float, float, float]] = {
    "white": (0.94, 0.94, 0.93, 1.0),
    "beige": (0.82, 0.75, 0.64, 1.0),
    "cream": (0.93, 0.89, 0.78, 1.0),
    "oak": (0.68, 0.52, 0.34, 1.0),
    "natural oak": (0.68, 0.52, 0.34, 1.0),
    "teak": (0.52, 0.31, 0.16, 1.0),
    "walnut": (0.28, 0.17, 0.11, 1.0),
    "grey": (0.52, 0.53, 0.55, 1.0),
    "charcoal": (0.20, 0.21, 0.23, 1.0),
    "marble": (0.88, 0.87, 0.85, 1.0),
    "glass": (0.75, 0.88, 0.95, 0.35),
}


def _to_metres(value: float, unit: str) -> float:
    return value * FEET_TO_METRES if unit == "feet" else value


def _resolve_colour(colour_name: Optional[str], material_name: Optional[str], default: Tuple[float, float, float, float]) -> Tuple[float, float, float, float]:
    """Resolve an RGBA colour from an item/preference colour or material string."""
    for candidate in (colour_name, material_name):
        if not candidate:
            continue
        lower = candidate.lower().strip()
        if lower in COLOUR_MAP:
            return COLOUR_MAP[lower]
        for key, rgba in COLOUR_MAP.items():
            if key in lower:
                return rgba
    return default


def _apply_material(
    obj,
    name: str,
    rgba: Tuple[float, float, float, float],
    roughness: float = 0.5,
    transmission: float = 0.0,
) -> None:
    """Assign a Principled BSDF material with colour, roughness, and optional glass transmission."""
    mat = bpy.data.materials.new(name=name)
    if not mat.use_nodes:
        mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = rgba
        if "Roughness" in bsdf.inputs:
            bsdf.inputs["Roughness"].default_value = roughness
        if transmission > 0.0 and "Transmission Weight" in bsdf.inputs:
            bsdf.inputs["Transmission Weight"].default_value = transmission
    if obj.data.materials:
        obj.data.materials[0] = mat
    else:
        obj.data.materials.append(mat)


def _lighting_energy_and_color(setup: str) -> Tuple[float, Tuple[float, float, float]]:
    """Map lighting setup name to (energy, RGB colour) for Blender area light."""
    presets = {
        "warm": (320.0, (1.0, 0.86, 0.68)),
        "neutral": (350.0, (1.0, 0.96, 0.90)),
        "day": (420.0, (0.95, 0.98, 1.0)),
        "evening": (240.0, (1.0, 0.78, 0.55)),
        "accent": (200.0, (1.0, 0.85, 0.70)),
    }
    key = (setup or "warm").lower()
    for name, val in presets.items():
        if name in key:
            return val
    return presets["warm"]


def clear_scene() -> None:
    """Remove all default objects from the Blender scene."""
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)


def create_box(name: str, x: float, y: float, z: float, sx: float, sy: float, sz: float):
    """Create a box with its bottom-left-back corner at (x, y, z) and dimensions (sx, sy, sz)."""
    bpy.ops.mesh.primitive_cube_add(
        size=1.0,
        location=(x + sx / 2.0, y + sy / 2.0, z + sz / 2.0),
    )
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = (sx, sy, sz)
    return obj


def _build_pop_ceiling(rl: float, rw: float, rh: float, pop_type: str) -> None:
    """Build 3D POP false ceiling geometry (plain, border, cove light, tray, or coffered)."""
    ceil_obj = create_box("Ceiling_Base", 0.0, 0.0, rh, rl, rw, 0.1)
    _apply_material(ceil_obj, "Mat_Ceiling_Base", COLOUR_MAP["white"], roughness=0.6)

    kind = (pop_type or "plain").lower()
    if "plain" in kind:
        return

    drop_h = 0.12
    border_w = min(0.45, min(rl, rw) * 0.15)
    z_drop = rh - drop_h

    if "border" in kind or "cove" in kind or "tray" in kind or "perimeter" in kind:
        for name, bx, by, bsx, bsy in [
            ("POP_South", 0.0, 0.0, rl, border_w),
            ("POP_North", 0.0, rw - border_w, rl, border_w),
            ("POP_West", 0.0, border_w, border_w, rw - 2 * border_w),
            ("POP_East", rl - border_w, border_w, border_w, rw - 2 * border_w),
        ]:
            part = create_box(name, bx, by, z_drop, bsx, bsy, drop_h)
            _apply_material(part, f"Mat_{name}", COLOUR_MAP["cream"], roughness=0.5)

    if "cove" in kind:
        # Add subtle warm cove strip lights along the inner perimeter
        bpy.ops.object.light_add(type="AREA", location=(rl / 2.0, rw / 2.0, z_drop + 0.02))
        cove_light = bpy.context.active_object
        cove_light.name = "Cove_Perimeter_Light"
        cove_light.data.energy = 80.0
        cove_light.data.color = (1.0, 0.85, 0.65)
        cove_light.data.size = min(rl, rw) * 0.6


def _build_opening(opening: dict, rl: float, rw: float, rh: float, wall_t: float, unit: str) -> None:
    """Build a door or window frame and panel/glass on the specified wall."""
    kind = opening.get("kind", "door")
    wall = opening.get("wall", "south")
    offset = _to_metres(float(opening.get("offset", 0.0)), unit)
    ow = _to_metres(float(opening.get("width", 3.0)), unit)
    oid = opening.get("id", "op")

    if kind == "door":
        z0 = 0.0
        oh = min(2.1, rh - 0.15)
        rgba = COLOUR_MAP["walnut"]
        roughness = 0.45
        transmission = 0.0
    else:
        z0 = 0.9
        oh = min(1.2, max(0.5, rh - 1.2))
        rgba = COLOUR_MAP["glass"]
        roughness = 0.08
        transmission = 0.85

    frame_t = 0.06
    if wall == "south":
        x, y, sx, sy = offset, -0.02, ow, wall_t * 0.4
    elif wall == "north":
        x, y, sx, sy = offset, rw - 0.02, ow, wall_t * 0.4
    elif wall == "west":
        x, y, sx, sy = -0.02, offset, wall_t * 0.4, ow
    else:
        x, y, sx, sy = rl - 0.02, offset, wall_t * 0.4, ow

    panel = create_box(f"Opening_{kind}_{oid}", x, y, z0, sx, sy, oh)
    _apply_material(panel, f"Mat_{kind}_{oid}", rgba, roughness=roughness, transmission=transmission)

    # Top lintel / frame bar
    lintel = create_box(f"Frame_{kind}_{oid}", x, y, z0 + oh, sx, sy, frame_t)
    _apply_material(lintel, f"Mat_Frame_{oid}", COLOUR_MAP["teak"], roughness=0.4)


def _build_furniture_shape(item: dict, unit: str) -> None:
    """Build a composite furniture shape (sofa, table, mandir, bed, or cabinet) instead of a single plain box."""
    rot = item.get("rotation_deg", 0)
    w = _to_metres(float(item["depth"] if rot in (90, 270) else item["width"]), unit)
    d = _to_metres(float(item["width"] if rot in (90, 270) else item["depth"]), unit)
    h = _to_metres(float(item["height"]), unit)
    x = _to_metres(float(item["x"]), unit)
    y = _to_metres(float(item["y"]), unit)

    item_id = item["id"]
    cat = (item.get("category") or "").lower()
    name = (item.get("name") or "").lower()
    rgba = _resolve_colour(item.get("colour"), item.get("material"), COLOUR_MAP["beige"])
    roughness = 0.75 if "fabric" in (item.get("material") or "").lower() or "linen" in (item.get("material") or "").lower() else 0.4

    if "sofa" in name or cat == "seating":
        leg_h = 0.12
        seat_h = h * 0.35
        arm_w = min(0.22, w * 0.12)
        back_d = min(0.25, d * 0.28)
        parts = [
            ("Seat", x, y, leg_h, w, d, seat_h),
            ("Backrest", x, y + d - back_d, leg_h + seat_h, w, back_d, h - leg_h - seat_h),
            ("ArmLeft", x, y, leg_h + seat_h, arm_w, d, h * 0.28),
            ("ArmRight", x + w - arm_w, y, leg_h + seat_h, arm_w, d, h * 0.28),
        ]
        for suffix, px, py, pz, psx, psy, psz in parts:
            obj = create_box(f"{item_id}_{suffix}", px, py, pz, psx, psy, psz)
            _apply_material(obj, f"Mat_{item_id}_{suffix}", rgba, roughness=roughness)
        return

    if "table" in name or cat == "table":
        top_t = 0.06
        leg_w = 0.06
        top = create_box(f"{item_id}_Top", x, y, h - top_t, w, d, top_t)
        _apply_material(top, f"Mat_{item_id}_Top", rgba, roughness=0.3)
        for idx, (lx, ly) in enumerate([
            (x + 0.04, y + 0.04),
            (x + w - leg_w - 0.04, y + 0.04),
            (x + 0.04, y + d - leg_w - 0.04),
            (x + w - leg_w - 0.04, y + d - leg_w - 0.04),
        ]):
            leg = create_box(f"{item_id}_Leg{idx}", lx, ly, 0.0, leg_w, leg_w, h - top_t)
            _apply_material(leg, f"Mat_{item_id}_Leg{idx}", COLOUR_MAP["walnut"], roughness=0.35)
        return

    if "mandir" in name or cat == "mandir":
        base_h = h * 0.35
        pillar_w = 0.06
        roof_h = 0.12
        base = create_box(f"{item_id}_Base", x, y, 0.0, w, d, base_h)
        _apply_material(base, f"Mat_{item_id}_Base", rgba, roughness=0.35)
        roof = create_box(f"{item_id}_Roof", x, y, h - roof_h, w, d, roof_h)
        _apply_material(roof, f"Mat_{item_id}_Roof", rgba, roughness=0.35)
        for idx, (px, py) in enumerate([
            (x + 0.04, y + 0.04),
            (x + w - pillar_w - 0.04, y + 0.04),
            (x + 0.04, y + d - pillar_w - 0.04),
            (x + w - pillar_w - 0.04, y + d - pillar_w - 0.04),
        ]):
            p_obj = create_box(f"{item_id}_Pillar{idx}", px, py, base_h, pillar_w, pillar_w, h - base_h - roof_h)
            _apply_material(p_obj, f"Mat_{item_id}_Pillar{idx}", rgba, roughness=0.35)
        return

    # Generic cabinet/furniture fallback with top trim
    body = create_box(f"{item_id}_Body", x, y, 0.0, w, d, h * 0.92)
    _apply_material(body, f"Mat_{item_id}_Body", rgba, roughness=roughness)
    trim = create_box(f"{item_id}_Top", x, y, h * 0.92, w, d, h * 0.08)
    _apply_material(trim, f"Mat_{item_id}_Top", COLOUR_MAP["walnut"], roughness=0.3)


def build_room_and_render(layout_path: str, output_path: str) -> float:
    """Build the 3D scene from a Layout2D JSON file, render a 360 panorama, and return elapsed seconds."""
    if bpy is None:
        raise RuntimeError("This script must be executed inside Blender's Python environment.")

    start_time = time.perf_counter()
    with open(layout_path, "r", encoding="utf-8") as f:
        data = json.load(f)

    room = data["room"]
    prefs = data.get("preferences") or {}
    unit = room.get("unit", "feet")
    rl = _to_metres(float(room["length"]), unit)
    rw = _to_metres(float(room["width"]), unit)
    rh = _to_metres(float(room["height"]), unit)
    wall_t = 0.15

    clear_scene()

    floor_rgba = _resolve_colour(None, prefs.get("floor_material"), COLOUR_MAP["marble"])
    wall_rgba = _resolve_colour(None, prefs.get("wall_finish"), COLOUR_MAP["cream"])

    # Floor and POP ceiling
    floor_obj = create_box("Floor", 0.0, 0.0, -0.1, rl, rw, 0.1)
    _apply_material(floor_obj, "Mat_Floor", floor_rgba, roughness=0.2)
    _build_pop_ceiling(rl, rw, rh, prefs.get("pop_ceiling", "plain"))

    # Four perimeter walls
    for wall_name, wx, wy, wsx, wsy in [
        ("Wall_South", 0.0, -wall_t, rl, wall_t),
        ("Wall_North", 0.0, rw, rl, wall_t),
        ("Wall_West", -wall_t, 0.0, wall_t, rw),
        ("Wall_East", rl, 0.0, wall_t, rw),
    ]:
        w_obj = create_box(wall_name, wx, wy, 0.0, wsx, wsy, rh)
        _apply_material(w_obj, f"Mat_{wall_name}", wall_rgba, roughness=0.7)

    # Doors and windows from layout openings
    for opening in data.get("openings", []):
        _build_opening(opening, rl, rw, rh, wall_t, unit)

    # Composite furniture shapes
    for item in data.get("furniture", []):
        _build_furniture_shape(item, unit)

    # Area light configured by preferences lighting_setup
    energy, rgb = _lighting_energy_and_color(prefs.get("lighting_setup", "warm"))
    bpy.ops.object.light_add(type="AREA", location=(rl / 2.0, rw / 2.0, rh - 0.15))
    light = bpy.context.active_object
    light.data.energy = energy
    light.data.color = rgb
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

    abs_output_path = os.path.abspath(output_path)
    os.makedirs(os.path.dirname(abs_output_path), exist_ok=True)

    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = int(os.getenv("BLENDER_SAMPLES", "24"))
    scene.cycles.use_denoising = True
    scene.render.resolution_x = 1536
    scene.render.resolution_y = 768
    scene.render.filepath = abs_output_path
    bpy.ops.render.render(write_still=True)

    elapsed = round(time.perf_counter() - start_time, 2)
    print(f"RENDER_COMPLETE output={abs_output_path} elapsed_seconds={elapsed}")
    return elapsed


def main() -> None:
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    parser = argparse.ArgumentParser(description="Render a 360 room panorama from Layout2D JSON.")
    parser.add_argument("--input", required=True, help="Path to validated Layout2D JSON file")
    parser.add_argument("--output", required=True, help="Path to output 360 PNG image")
    args = parser.parse_args(argv)
    build_room_and_render(args.input, args.output)


if __name__ == "__main__":
    main()
