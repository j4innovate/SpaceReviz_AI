from typing import List, Optional, Tuple
from app.schemas.layout import (
    DesignPreferences,
    FurnitureItem,
    Layout2D,
    Opening,
    RoomDimensions,
)
from app.validators.layout_validator import _opening_clearance_rect, _rect_distance, _rects_overlap


def _fits_at(
    x: float,
    y: float,
    w: float,
    d: float,
    room: RoomDimensions,
    placed_rects: List[Tuple[float, float, float, float]],
    clearance_rects: List[Tuple[float, float, float, float]],
    min_walkway: float,
) -> bool:
    """Check if an item rectangle at (x, y) with size (w, d) is inside room bounds, clear of openings, and respects walkway space."""
    if x < 0 or y < 0 or x + w > room.length + 1e-6 or y + d > room.width + 1e-6:
        return False
    candidate = (x, y, x + w, y + d)
    for cz in clearance_rects:
        if _rects_overlap(candidate, cz):
            return False
    for pr in placed_rects:
        if _rects_overlap(candidate, pr) or _rect_distance(candidate, pr) < min_walkway - 1e-6:
            return False
    return True


def place_furniture_in_room(
    room: RoomDimensions,
    openings: List[Opening],
    choices: List[dict],
    preferences: Optional[DesignPreferences] = None,
    min_walkway: float = 2.5,
) -> Layout2D:
    """
    Deterministically compute valid (x, y, rotation_deg) positions for furniture items
    chosen by Claude, keeping doors/windows clear and preserving walkway space.
    """
    clearance_rects = [
        _opening_clearance_rect(op, room.length, room.width) for op in openings
    ]
    placed_items: List[FurnitureItem] = []
    placed_rects: List[Tuple[float, float, float, float]] = []

    step = 0.5
    margin = 0.5

    for idx, choice in enumerate(choices):
        w = float(choice["width"])
        d = float(choice["depth"])
        h = min(float(choice["height"]), room.height - 0.1)
        item_id = str(choice.get("id") or f"f{idx + 1}")

        found = False
        for rot, eff_w, eff_d in [(0, w, d), (90, d, w)]:
            y = margin
            while y + eff_d <= room.width - margin + 1e-6 and not found:
                x = margin
                while x + eff_w <= room.length - margin + 1e-6:
                    if _fits_at(x, y, eff_w, eff_d, room, placed_rects, clearance_rects, min_walkway):
                        placed_items.append(
                            FurnitureItem(
                                id=item_id,
                                name=choice["name"],
                                category=choice.get("category", "furniture"),
                                x=round(x, 2),
                                y=round(y, 2),
                                width=w,
                                depth=d,
                                height=round(h, 2),
                                rotation_deg=rot,
                                material=choice.get("material"),
                                colour=choice.get("colour"),
                            )
                        )
                        placed_rects.append((x, y, x + eff_w, y + eff_d))
                        found = True
                        break
                    x += step
                y += step
            if found:
                break

    if not placed_items:
        raise ValueError("None of the chosen furniture items could fit in the room with required clearances.")

    return Layout2D(
        room=room,
        openings=openings,
        furniture=placed_items,
        preferences=preferences,
        min_walkway=min_walkway,
    )
