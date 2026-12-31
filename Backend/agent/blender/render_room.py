"""
Headless Blender Python script for SpaceReviz AI (Phase A+).
Reads a validated Layout2D JSON file and builds:
- Segmented perimeter walls with true passable door openings and window cutouts
- Image-based PBR textured floor, walls, skirting, and POP ceiling (CC0 Poly Haven)
- Real CC0 3D furniture models (Poly Haven glTF) with proper sRGB->linear colours
- Compressed GLB export (<= 25 MB), preview thumbnail, and walkthrough_meta.json

Usage:
    blender --background --python render_room.py -- \
        --input layout.json --glb-output room.glb --thumb-output thumb.png --meta-output meta.json
"""

import argparse
import json
import math
import os
import sys
import time
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

try:
    import bpy  # type: ignore
    from mathutils import Vector  # type: ignore
except ImportError:
    bpy = None
    Vector = None


FEET_TO_METRES = 0.3048
ASSETS_DIR = Path(__file__).resolve().parent.parent / "assets"
MODELS_DIR = ASSETS_DIR / "models"
TEXTURES_DIR = ASSETS_DIR / "textures"

COLOUR_MAP_SRGB: Dict[str, Tuple[float, float, float, float]] = {
    "white": (0.94, 0.94, 0.93, 1.0),
    "beige": (0.85, 0.78, 0.67, 1.0),
    "cream": (0.95, 0.91, 0.82, 1.0),
    "oak": (0.72, 0.56, 0.38, 1.0),
    "natural oak": (0.72, 0.56, 0.38, 1.0),
    "teak": (0.56, 0.35, 0.19, 1.0),
    "walnut": (0.32, 0.20, 0.13, 1.0),
    "grey": (0.55, 0.56, 0.58, 1.0),
    "charcoal": (0.24, 0.25, 0.27, 1.0),
    "marble": (0.92, 0.91, 0.89, 1.0),
    "glass": (0.75, 0.88, 0.95, 0.25),
}


def srgb_to_linear_channel(c: float) -> float:
    c = max(0.0, min(1.0, float(c)))
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def srgb_to_linear(rgba: Tuple[float, float, float, float]) -> Tuple[float, float, float, float]:
    """Convert an sRGB RGBA tuple to Blender linear RGBA."""
    return (
        srgb_to_linear_channel(rgba[0]),
        srgb_to_linear_channel(rgba[1]),
        srgb_to_linear_channel(rgba[2]),
        float(rgba[3]),
    )


def _to_metres(value: float, unit: str) -> float:
    return float(value) * FEET_TO_METRES if unit == "feet" else float(value)


def _resolve_srgb_colour(
    colour_name: Optional[str],
    material_name: Optional[str],
    default: Tuple[float, float, float, float],
) -> Tuple[float, float, float, float]:
    for candidate in (colour_name, material_name):
        if not candidate:
            continue
        lower = candidate.lower().strip()
        if lower in COLOUR_MAP_SRGB:
            return COLOUR_MAP_SRGB[lower]
        for key, rgba in COLOUR_MAP_SRGB.items():
            if key in lower:
                return rgba
    return default


def resolve_model_asset(item: Dict[str, Any]) -> Optional[Path]:
    """Resolve a furniture item to a local CC0 glTF 3D model in Backend/agent/assets/models/."""
    name = (item.get("name") or "").lower()
    cat = (item.get("category") or "").lower()

    if "armchair" in name or "lounge" in name:
        candidate = MODELS_DIR / "modern_arm_chair_01" / "modern_arm_chair_01_1k.gltf"
    elif "dining" in name and "chair" in name:
        candidate = MODELS_DIR / "dining_chair_02" / "dining_chair_02_1k.gltf"
    elif "dining" in name and "table" in name:
        candidate = MODELS_DIR / "dining_table" / "dining_table_1k.gltf"
    elif "chair" in name:
        candidate = MODELS_DIR / "modern_arm_chair_01" / "modern_arm_chair_01_1k.gltf"
    elif "sofa" in name or "couch" in name or cat == "seating":
        candidate = MODELS_DIR / "sofa_03" / "sofa_03_1k.gltf"
    elif "table" in name or cat == "table":
        candidate = MODELS_DIR / "modern_coffee_table_01" / "modern_coffee_table_01_1k.gltf"
    else:
        # Mandir, TV unit, cabinet, wardrobe, or storage
        candidate = MODELS_DIR / "modern_wooden_cabinet" / "modern_wooden_cabinet_1k.gltf"

    return candidate if candidate.exists() else None


def build_wall_segments(
    wall: str,
    wall_length: float,
    wall_height: float,
    wall_thickness: float,
    openings: List[Dict[str, Any]],
    unit: str,
) -> List[Dict[str, float]]:
    """
    Compute non-overlapping 3D box segments for a wall so door openings are
    genuinely passable at floor level and windows have real cutouts.
    Returned coordinates are in metres.
    """
    wall_ops = [o for o in openings if o.get("wall") == wall]
    parsed_ops = []
    for op in wall_ops:
        start = max(0.0, _to_metres(float(op.get("offset", 0.0)), unit))
        ow = max(0.1, _to_metres(float(op.get("width", 3.0)), unit))
        end = min(wall_length, start + ow)
        if end <= start:
            continue
        kind = op.get("kind", "door")
        if kind == "door":
            z0 = 0.0
            z1 = min(2.1, wall_height - 0.15)
        else:
            z0 = 0.9
            z1 = min(2.1, wall_height - 0.15)
        parsed_ops.append((start, end, z0, z1))

    parsed_ops.sort(key=lambda t: t[0])

    def _to_world_box(u0: float, u1: float, z0: float, z1: float) -> Dict[str, float]:
        du = u1 - u0
        dz = z1 - z0
        if wall == "south":
            return {"x": u0, "y": -wall_thickness, "z": z0, "sx": du, "sy": wall_thickness, "sz": dz}
        if wall == "north":
            return {"x": u0, "y": wall_length_ortho, "z": z0, "sx": du, "sy": wall_thickness, "sz": dz}
        if wall == "west":
            return {"x": -wall_thickness, "y": u0, "z": z0, "sx": wall_thickness, "sy": du, "sz": dz}
        return {"x": wall_length_ortho, "y": u0, "z": z0, "sx": wall_thickness, "sy": du, "sz": dz}

    # Note: caller passes wall_length (rl for north/south, rw for east/west);
    # for north/east placement we use build_all_wall_segments below.
    segments: List[Dict[str, float]] = []
    cursor = 0.0
    for u0, u1, z0, z1 in parsed_ops:
        if u0 > cursor + 1e-4:
            segments.append({"u0": cursor, "u1": u0, "z0": 0.0, "z1": wall_height})
        if z0 > 1e-4:
            segments.append({"u0": u0, "u1": u1, "z0": 0.0, "z1": z0})
        if z1 < wall_height - 1e-4:
            segments.append({"u0": u0, "u1": u1, "z0": z1, "z1": wall_height})
        cursor = max(cursor, u1)

    if cursor < wall_length - 1e-4:
        segments.append({"u0": cursor, "u1": wall_length, "z0": 0.0, "z1": wall_height})

    # Convert (u0, u1, z0, z1) to axis-aligned boxes in local wall coords
    wall_length_ortho = wall_length  # placeholder when called standalone
    boxes: List[Dict[str, float]] = []
    for seg in segments:
        du = seg["u1"] - seg["u0"]
        dz = seg["z1"] - seg["z0"]
        if wall in ("south", "north"):
            boxes.append({"x": seg["u0"], "y": 0.0, "z": seg["z0"], "sx": du, "sy": wall_thickness, "sz": dz})
        else:
            boxes.append({"x": 0.0, "y": seg["u0"], "z": seg["z0"], "sx": wall_thickness, "sy": du, "sz": dz})
    return boxes


def build_room_wall_boxes(
    rl: float,
    rw: float,
    rh: float,
    wall_t: float,
    openings: List[Dict[str, Any]],
    unit: str,
) -> List[Dict[str, Any]]:
    """Build world-space wall boxes for all 4 walls with door/window cutouts."""
    all_boxes: List[Dict[str, Any]] = []
    specs = [
        ("south", rl, 0.0, -wall_t),
        ("north", rl, 0.0, rw),
        ("west", rw, -wall_t, 0.0),
        ("east", rw, rl, 0.0),
    ]
    for wall, length, ox, oy in specs:
        segs = build_wall_segments(wall, length, rh, wall_t, openings, unit)
        for idx, s in enumerate(segs):
            all_boxes.append({
                "name": f"Wall_{wall.title()}_{idx}",
                "x": s["x"] + ox if wall in ("south", "north") else ox,
                "y": oy if wall in ("south", "north") else s["y"] + oy,
                "z": s["z"],
                "sx": s["sx"],
                "sy": s["sy"],
                "sz": s["sz"],
            })
    return all_boxes


def _apply_flat_material(
    obj,
    name: str,
    srgb_rgba: Tuple[float, float, float, float],
    roughness: float = 0.5,
    alpha: float = 1.0,
) -> None:
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = srgb_to_linear(srgb_rgba)
        if "Roughness" in bsdf.inputs:
            bsdf.inputs["Roughness"].default_value = roughness
        if alpha < 1.0 and "Alpha" in bsdf.inputs:
            bsdf.inputs["Alpha"].default_value = alpha
            mat.blend_method = "BLEND" if hasattr(mat, "blend_method") else "BLEND"
    if obj.data.materials:
        obj.data.materials[0] = mat
    else:
        obj.data.materials.append(mat)


def _apply_pbr_texture_material(
    obj,
    name: str,
    tex_dir: Path,
    tint_srgb: Tuple[float, float, float, float],
    uv_scale: float = 1.0,
    roughness_fallback: float = 0.5,
) -> None:
    """Assign an image-based PBR material (Diffuse + Normal + Roughness) that exports cleanly to GLB."""
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    links = mat.node_tree.links
    bsdf = nodes.get("Principled BSDF")
    if not bsdf:
        return

    tex_coord = nodes.new("ShaderNodeTexCoord")
    mapping = nodes.new("ShaderNodeMapping")
    mapping.inputs["Scale"].default_value = (uv_scale, uv_scale, uv_scale)
    links.new(tex_coord.outputs["UV"], mapping.inputs["Vector"])

    diff_path = next((tex_dir / f"diffuse.{ext}" for ext in ("jpg", "png") if (tex_dir / f"diffuse.{ext}").exists()), None)
    if diff_path:
        tex_img = nodes.new("ShaderNodeTexImage")
        tex_img.image = bpy.data.images.load(str(diff_path), check_existing=True)
        tex_img.image.colorspace_settings.name = "sRGB"
        links.new(mapping.outputs["Vector"], tex_img.inputs["Vector"])

        mix = nodes.new("ShaderNodeMix")
        mix.data_type = "RGBA"
        mix.blend_type = "MULTIPLY"
        mix.inputs["Factor"].default_value = 0.35
        mix.inputs[7].default_value = srgb_to_linear(tint_srgb)
        links.new(tex_img.outputs["Color"], mix.inputs[6])
        links.new(mix.outputs[2], bsdf.inputs["Base Color"])
    else:
        bsdf.inputs["Base Color"].default_value = srgb_to_linear(tint_srgb)

    rough_path = next((tex_dir / f"rough.{ext}" for ext in ("jpg", "png") if (tex_dir / f"rough.{ext}").exists()), None)
    if rough_path and "Roughness" in bsdf.inputs:
        r_img = nodes.new("ShaderNodeTexImage")
        r_img.image = bpy.data.images.load(str(rough_path), check_existing=True)
        r_img.image.colorspace_settings.name = "Non-Color"
        links.new(mapping.outputs["Vector"], r_img.inputs["Vector"])
        links.new(r_img.outputs["Color"], bsdf.inputs["Roughness"])
    elif "Roughness" in bsdf.inputs:
        bsdf.inputs["Roughness"].default_value = roughness_fallback

    nor_path = next((tex_dir / f"nor_gl.{ext}" for ext in ("jpg", "png") if (tex_dir / f"nor_gl.{ext}").exists()), None)
    if nor_path and "Normal" in bsdf.inputs:
        n_img = nodes.new("ShaderNodeTexImage")
        n_img.image = bpy.data.images.load(str(nor_path), check_existing=True)
        n_img.image.colorspace_settings.name = "Non-Color"
        links.new(mapping.outputs["Vector"], n_img.inputs["Vector"])
        nmap = nodes.new("ShaderNodeNormalMap")
        nmap.inputs["Strength"].default_value = 0.45
        links.new(n_img.outputs["Color"], nmap.inputs["Color"])
        links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])

    if obj.data.materials:
        obj.data.materials[0] = mat
    else:
        obj.data.materials.append(mat)


def clear_scene() -> None:
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)


def create_box(name: str, x: float, y: float, z: float, sx: float, sy: float, sz: float):
    """Create a box with min-corner at (x, y, z) and dimensions (sx, sy, sz), with clean UVs."""
    bpy.ops.mesh.primitive_cube_add(
        size=1.0,
        location=(x + sx / 2.0, y + sy / 2.0, z + sz / 2.0),
    )
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = (sx, sy, sz)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    # Box-project UVs in world-metres scale so PBR textures tile cleanly in GLB
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.cube_project(cube_size=1.5)
    bpy.ops.object.mode_set(mode="OBJECT")
    return obj


def _build_pop_ceiling(rl: float, rw: float, rh: float, pop_type: str) -> None:
    ceil_tex = TEXTURES_DIR / "plaster_grey_04"
    ceil_obj = create_box("Ceiling_Base", 0.0, 0.0, rh, rl, rw, 0.1)
    _apply_pbr_texture_material(ceil_obj, "Mat_Ceiling_Base", ceil_tex, COLOUR_MAP_SRGB["white"], uv_scale=1.0, roughness_fallback=0.65)

    kind = (pop_type or "plain").lower()
    if "plain" in kind:
        return

    drop_h = 0.12
    border_w = min(0.45, min(rl, rw) * 0.15)
    z_drop = rh - drop_h

    if any(k in kind for k in ("border", "cove", "tray", "perimeter")):
        for name, bx, by, bsx, bsy in [
            ("POP_South", 0.0, 0.0, rl, border_w),
            ("POP_North", 0.0, rw - border_w, rl, border_w),
            ("POP_West", 0.0, border_w, border_w, rw - 2 * border_w),
            ("POP_East", rl - border_w, border_w, border_w, rw - 2 * border_w),
        ]:
            part = create_box(name, bx, by, z_drop, bsx, bsy, drop_h)
            _apply_pbr_texture_material(part, f"Mat_{name}", ceil_tex, COLOUR_MAP_SRGB["cream"], uv_scale=1.0, roughness_fallback=0.55)


def _build_opening_fixtures(opening: dict, rl: float, rw: float, rh: float, wall_t: float, unit: str) -> Dict[str, Any]:
    """Build door frame + open/ajar door leaf (passable!) or window frame + glass."""
    kind = opening.get("kind", "door")
    wall = opening.get("wall", "south")
    offset = _to_metres(float(opening.get("offset", 0.0)), unit)
    ow = _to_metres(float(opening.get("width", 3.0)), unit)
    oid = opening.get("id", "op")

    frame_t = 0.05
    if kind == "door":
        oh = min(2.1, rh - 0.15)
        # Side jambs + top lintel frame (leaving threshold completely open to walk through)
        if wall in ("south", "north"):
            wy = -wall_t if wall == "south" else rw
            j1 = create_box(f"DoorFrameL_{oid}", offset, wy, 0.0, frame_t, wall_t, oh)
            j2 = create_box(f"DoorFrameR_{oid}", offset + ow - frame_t, wy, 0.0, frame_t, wall_t, oh)
            top = create_box(f"DoorFrameTop_{oid}", offset, wy, oh - frame_t, ow, wall_t, frame_t)
            door_meta = {"id": oid, "wall": wall, "minX": round(offset, 3), "maxX": round(offset + ow, 3), "minY": round(wy - 0.05, 3), "maxY": round(wy + wall_t + 0.05, 3)}
        else:
            wx = -wall_t if wall == "west" else rl
            j1 = create_box(f"DoorFrameL_{oid}", wx, offset, 0.0, wall_t, frame_t, oh)
            j2 = create_box(f"DoorFrameR_{oid}", wx, offset + ow - frame_t, 0.0, wall_t, frame_t, oh)
            top = create_box(f"DoorFrameTop_{oid}", wx, offset, oh - frame_t, wall_t, ow, frame_t)
            door_meta = {"id": oid, "wall": wall, "minX": round(wx - 0.05, 3), "maxX": round(wx + wall_t + 0.05, 3), "minY": round(offset, 3), "maxY": round(offset + ow, 3)}

        for part in (j1, j2, top):
            _apply_flat_material(part, f"Mat_{part.name}", COLOUR_MAP_SRGB["teak"], roughness=0.4)
        return door_meta

    # Window: frame + translucent glass pane
    z0 = 0.9
    oh = min(1.2, max(0.5, rh - 1.2))
    if wall in ("south", "north"):
        wy = -wall_t * 0.6 if wall == "south" else rw + wall_t * 0.2
        glass = create_box(f"WindowGlass_{oid}", offset + frame_t, wy, z0 + frame_t, max(0.1, ow - 2 * frame_t), 0.03, max(0.1, oh - 2 * frame_t))
        sill = create_box(f"WindowSill_{oid}", offset, -wall_t if wall == "south" else rw, z0, ow, wall_t, frame_t)
    else:
        wx = -wall_t * 0.6 if wall == "west" else rl + wall_t * 0.2
        glass = create_box(f"WindowGlass_{oid}", wx, offset + frame_t, z0 + frame_t, 0.03, max(0.1, ow - 2 * frame_t), max(0.1, oh - 2 * frame_t))
        sill = create_box(f"WindowSill_{oid}", -wall_t if wall == "west" else rl, offset, z0, wall_t, ow, frame_t)

    _apply_flat_material(glass, f"Mat_Glass_{oid}", COLOUR_MAP_SRGB["glass"], roughness=0.08, alpha=0.28)
    _apply_flat_material(sill, f"Mat_Sill_{oid}", COLOUR_MAP_SRGB["teak"], roughness=0.4)
    return {}


def _import_and_place_cc0_model(item: Dict[str, Any], unit: str) -> Dict[str, float]:
    """Import a real CC0 glTF model and place/scale it to match the validated 2D bounding box."""
    rot = int(item.get("rotation_deg", 0))
    eff_w = _to_metres(float(item["depth"] if rot in (90, 270) else item["width"]), unit)
    eff_d = _to_metres(float(item["width"] if rot in (90, 270) else item["depth"]), unit)
    target_h = _to_metres(float(item["height"]), unit)
    x = _to_metres(float(item["x"]), unit)
    y = _to_metres(float(item["y"]), unit)

    model_path = resolve_model_asset(item)
    if not model_path:
        raise RuntimeError(f"No CC0 3D model available for item: {item.get('name')}")

    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(model_path))
    imported = [o for o in bpy.data.objects if o not in before]
    meshes = [o for o in imported if o.type == "MESH"]
    if not meshes:
        raise RuntimeError(f"Imported model contained no meshes: {model_path}")

    # Parent all imported roots under a single container empty for clean transform & rotation
    root = bpy.data.objects.new(f"Furn_{item['id']}", None)
    bpy.context.collection.objects.link(root)
    for o in imported:
        if o.parent is None:
            o.parent = root

    if rot:
        root.rotation_euler = (0.0, 0.0, math.radians(rot))
    bpy.context.view_layer.update()

    # Compute world-space bounding box of all imported meshes
    min_v = Vector((float("inf"), float("inf"), float("inf")))
    max_v = Vector((float("-inf"), float("-inf"), float("-inf")))
    for m in meshes:
        for corner in m.bound_box:
            wc = m.matrix_world @ Vector(corner)
            min_v.x = min(min_v.x, wc.x)
            min_v.y = min(min_v.y, wc.y)
            min_v.z = min(min_v.z, wc.z)
            max_v.x = max(max_v.x, wc.x)
            max_v.y = max(max_v.y, wc.y)
            max_v.z = max(max_v.z, wc.z)

    cur_w = max(0.05, max_v.x - min_v.x)
    cur_d = max(0.05, max_v.y - min_v.y)
    cur_h = max(0.05, max_v.z - min_v.z)

    sx = eff_w / cur_w
    sy = eff_d / cur_d
    sz = target_h / cur_h
    root.scale = (sx, sy, sz)
    bpy.context.view_layer.update()

    # Recompute min corner after scaling so bottom-left sits at (x, y, 0.0)
    min_v2 = Vector((float("inf"), float("inf"), float("inf")))
    for m in meshes:
        for corner in m.bound_box:
            wc = m.matrix_world @ Vector(corner)
            min_v2.x = min(min_v2.x, wc.x)
            min_v2.y = min(min_v2.y, wc.y)
            min_v2.z = min(min_v2.z, wc.z)

    root.location.x += x - min_v2.x
    root.location.y += y - min_v2.y
    root.location.z += 0.0 - min_v2.z
    bpy.context.view_layer.update()

    return {
        "id": str(item["id"]),
        "name": str(item.get("name", "Furniture")),
        "minX": round(x, 3),
        "maxX": round(x + eff_w, 3),
        "minY": round(y, 3),
        "maxY": round(y + eff_d, 3),
        "height": round(target_h, 3),
    }


def _find_spawn_point(rl: float, rw: float, doorways: List[Dict[str, Any]], colliders: List[Dict[str, Any]]) -> Dict[str, float]:
    """Choose a collision-free eye-level (1.6 m) spawn point inside the room."""
    candidates = [(rl / 2.0, rw / 2.0), (rl * 0.25, rw * 0.25), (rl * 0.75, rw * 0.75)]
    if doorways:
        d = doorways[0]
        cx = (d["minX"] + d["maxX"]) / 2.0
        cy = (d["minY"] + d["maxY"]) / 2.0
        # Step 0.8 m inside room from doorway
        candidates.insert(0, (
            max(0.4, min(rl - 0.4, cx)),
            max(0.4, min(rw - 0.4, cy + (0.8 if cy < rw / 2 else -0.8))),
        ))

    for sx, sy in candidates:
        blocked = any(
            (c["minX"] - 0.35) <= sx <= (c["maxX"] + 0.35) and (c["minY"] - 0.35) <= sy <= (c["maxY"] + 0.35)
            for c in colliders
        )
        if not blocked:
            return {"x": round(sx, 3), "y": round(sy, 3), "z": 1.6}
    return {"x": round(rl / 2.0, 3), "y": round(rw / 2.0, 3), "z": 1.6}


def _look_at(obj, target: Tuple[float, float, float]) -> None:
    """Point a Blender camera toward a 3D target point."""
    direction = Vector(target) - obj.location
    rot_quat = direction.to_track_quat("-Z", "Y")
    obj.rotation_euler = rot_quat.to_euler()


def verify_glb_reimport_renders(glb_path: str, out_dir: str, meta: Dict[str, Any]) -> None:
    """Clear scene, re-import the exported GLB, and render 3 interior viewpoints for verification."""
    clear_scene()
    bpy.ops.import_scene.gltf(filepath=os.path.abspath(glb_path))

    bounds = meta["bounds"]
    rl, rw, rh = bounds["length"], bounds["width"], bounds["height"]
    spawn = meta["spawn"]

    # Soft world ambient + interior area fill matching Three.js RoomEnvironment
    world = bpy.data.worlds.get("World") or bpy.data.worlds.new("World")
    bpy.context.scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.85, 0.88, 0.92, 1.0)
        bg.inputs["Strength"].default_value = 0.45

    bpy.ops.object.light_add(type="AREA", location=(rl / 2.0, rw / 2.0, rh - 0.15))
    light = bpy.context.active_object
    light.data.energy = 320.0
    light.data.size = min(rl, rw) * 0.5

    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = int(os.getenv("BLENDER_SAMPLES", "12"))
    scene.cycles.use_denoising = True
    scene.render.resolution_x = 800
    scene.render.resolution_y = 450

    out_path = Path(out_dir)
    out_path.mkdir(parents=True, exist_ok=True)

    viewpoints = [
        ("view1_spawn.png", (spawn["x"], spawn["y"], 1.6), (rl * 0.5, rw * 0.65, 1.0)),
        ("view2_center.png", (rl * 0.5, rw * 0.5, 1.6), (rl * 0.15, rw * 0.55, 1.1)),
        ("view3_corner.png", (rl * 0.82, rw * 0.82, 1.6), (rl * 0.25, rw * 0.2, 1.0)),
    ]

    bpy.ops.object.camera_add(location=(spawn["x"], spawn["y"], 1.6))
    cam = bpy.context.active_object
    cam.data.lens = 24
    scene.camera = cam

    for filename, loc, target in viewpoints:
        cam.location = loc
        _look_at(cam, target)
        scene.render.filepath = str((out_path / filename).resolve())
        bpy.ops.render.render(write_still=True)


def build_room_and_export(
    layout_path: str,
    glb_output: Optional[str] = None,
    thumb_output: Optional[str] = None,
    meta_output: Optional[str] = None,
    verify_reimport_dir: Optional[str] = None,
) -> float:
    """Build the 3D scene from validated Layout2D JSON, export compressed GLB, thumbnail, and metadata."""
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

    floor_mat_pref = (prefs.get("floor_material") or "").lower()
    floor_tex = TEXTURES_DIR / ("brown_planks_03" if "wood" in floor_mat_pref or "oak" in floor_mat_pref else "floor_tiles_06")
    wall_tex = TEXTURES_DIR / "painted_plaster_wall"

    floor_srgb = _resolve_srgb_colour(None, prefs.get("floor_material"), COLOUR_MAP_SRGB["marble"])
    wall_srgb = _resolve_srgb_colour(None, prefs.get("wall_finish"), COLOUR_MAP_SRGB["cream"])

    floor_obj = create_box("Floor", 0.0, 0.0, -0.1, rl, rw, 0.1)
    _apply_pbr_texture_material(floor_obj, "Mat_Floor", floor_tex, floor_srgb, uv_scale=1.0, roughness_fallback=0.25)

    _build_pop_ceiling(rl, rw, rh, prefs.get("pop_ceiling", "plain"))

    openings = data.get("openings", [])
    wall_boxes = build_room_wall_boxes(rl, rw, rh, wall_t, openings, unit)
    wall_colliders: List[Dict[str, Any]] = []
    for wb in wall_boxes:
        w_obj = create_box(wb["name"], wb["x"], wb["y"], wb["z"], wb["sx"], wb["sy"], wb["sz"])
        _apply_pbr_texture_material(w_obj, f"Mat_{wb['name']}", wall_tex, wall_srgb, uv_scale=0.8, roughness_fallback=0.75)
        if wb["z"] < 1.8:
            wall_colliders.append({
                "id": wb["name"],
                "kind": "wall",
                "minX": round(wb["x"], 3),
                "maxX": round(wb["x"] + wb["sx"], 3),
                "minY": round(wb["y"], 3),
                "maxY": round(wb["y"] + wb["sy"], 3),
            })

    doorways: List[Dict[str, Any]] = []
    for opening in openings:
        dmeta = _build_opening_fixtures(opening, rl, rw, rh, wall_t, unit)
        if dmeta:
            doorways.append(dmeta)

    furniture_colliders: List[Dict[str, Any]] = []
    for item in data.get("furniture", []):
        fmeta = _import_and_place_cc0_model(item, unit)
        fmeta["kind"] = "furniture"
        furniture_colliders.append(fmeta)

    spawn = _find_spawn_point(rl, rw, doorways, wall_colliders + furniture_colliders)

    if glb_output:
        abs_glb = os.path.abspath(glb_output)
        os.makedirs(os.path.dirname(abs_glb), exist_ok=True)
        bpy.ops.export_scene.gltf(
            filepath=abs_glb,
            export_format="GLB",
            export_draco_mesh_compression_enable=True,
            export_draco_mesh_compression_level=6,
            export_image_format="JPEG",
            export_jpeg_quality=85,
            export_apply=True,
        )

    if thumb_output:
        abs_thumb = os.path.abspath(thumb_output)
        os.makedirs(os.path.dirname(abs_thumb), exist_ok=True)
        bpy.ops.object.light_add(type="AREA", location=(rl / 2.0, rw / 2.0, rh - 0.15))
        light = bpy.context.active_object
        light.data.energy = 320.0
        light.data.size = min(rl, rw) * 0.5

        bpy.ops.object.camera_add(
            location=(spawn["x"], spawn["y"], 1.6),
            rotation=(math.radians(82.0), 0.0, math.radians(-30.0)),
        )
        bpy.context.scene.camera = bpy.context.active_object
        scene = bpy.context.scene
        scene.render.engine = "CYCLES"
        scene.cycles.samples = int(os.getenv("BLENDER_SAMPLES", "12"))
        scene.cycles.use_denoising = True
        scene.render.resolution_x = 640
        scene.render.resolution_y = 360
        scene.render.filepath = abs_thumb
        bpy.ops.render.render(write_still=True)

    meta = {
        "units": "metres",
        "axes": {
            "gltfRight": "+X",
            "gltfUp": "+Y",
            "gltfForward": "-Z",
            "roomToGltf": "gltfX = roomX, gltfY = roomZ, gltfZ = -roomY",
        },
        "eyeHeight": 1.6,
        "roomName": data.get("roomName", "Room"),
        "bounds": {"length": round(rl, 3), "width": round(rw, 3), "height": round(rh, 3)},
        "rooms": [
            {
                "name": data.get("roomName", "Room"),
                "areaSqM": round(rl * rw, 3),
                "bounds": {"minX": 0.0, "maxX": round(rl, 3), "minY": 0.0, "maxY": round(rw, 3)},
            }
        ],
        "spawn": spawn,
        "lightingSetup": prefs.get("lighting_setup", "Warm"),
        "doorways": doorways,
        "colliders": wall_colliders + furniture_colliders,
    }

    if meta_output:
        abs_meta = os.path.abspath(meta_output)
        os.makedirs(os.path.dirname(abs_meta), exist_ok=True)
        with open(abs_meta, "w", encoding="utf-8") as mf:
            json.dump(meta, mf)

    if verify_reimport_dir and glb_output:
        verify_glb_reimport_renders(glb_output, verify_reimport_dir, meta)

    elapsed = round(time.perf_counter() - start_time, 2)
    print(f"BUILD_COMPLETE elapsed_seconds={elapsed}")
    return elapsed


def main() -> None:
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    parser = argparse.ArgumentParser(description="Build GLB walkthrough + thumbnail from Layout2D JSON.")
    parser.add_argument("--input", required=True, help="Path to validated Layout2D JSON file")
    parser.add_argument("--glb-output", required=False, help="Path to output GLB file")
    parser.add_argument("--thumb-output", required=False, help="Path to output thumbnail PNG")
    parser.add_argument("--meta-output", required=False, help="Path to output walkthrough meta JSON")
    parser.add_argument("--verify-reimport-dir", required=False, help="Directory to render 3 viewpoints of re-imported GLB")
    parser.add_argument("--output", required=False, help="Legacy 360 PNG output alias")
    args = parser.parse_args(argv)
    build_room_and_export(
        layout_path=args.input,
        glb_output=args.glb_output,
        thumb_output=args.thumb_output or args.output,
        meta_output=args.meta_output,
        verify_reimport_dir=args.verify_reimport_dir,
    )


if __name__ == "__main__":
    main()
