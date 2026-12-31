import math
from typing import List, Tuple
from app.schemas.layout import FurnitureItem, Layout2D, Opening


Rect = Tuple[float, float, float, float]  # (x1, y1, x2, y2)


def _item_rect(item: FurnitureItem) -> Rect:
    return (
        item.x,
        item.y,
        item.x + item.effective_width,
        item.y + item.effective_depth,
    )


def _rects_overlap(a: Rect, b: Rect, tolerance: float = 1e-6) -> bool:
    ax1, ay1, ax2, ay2 = a
    bx1, by1, bx2, by2 = b
    return (
        ax1 < bx2 - tolerance
        and ax2 > bx1 + tolerance
        and ay1 < by2 - tolerance
        and ay2 > by1 + tolerance
    )


def _rect_distance(a: Rect, b: Rect) -> float:
    """Compute minimum Euclidean distance between two non-overlapping axis-aligned rectangles."""
    ax1, ay1, ax2, ay2 = a
    bx1, by1, bx2, by2 = b
    dx = max(0.0, max(ax1 - bx2, bx1 - ax2))
    dy = max(0.0, max(ay1 - by2, by1 - ay2))
    return math.hypot(dx, dy)


def _opening_clearance_rect(opening: Opening, room_length: float, room_width: float) -> Rect:
    """Compute the clear zone inside the room in front of a door or window."""
    c = opening.swing_clearance if opening.kind == "door" else (
        opening.swing_clearance if opening.swing_clearance > 0 else 1.0
    )
    if opening.wall == "south":
        return (opening.offset, 0.0, opening.offset + opening.width, c)
    if opening.wall == "north":
        return (opening.offset, room_width - c, opening.offset + opening.width, room_width)
    if opening.wall == "west":
        return (0.0, opening.offset, c, opening.offset + opening.width)
    # east
    return (room_length - c, opening.offset, room_length, opening.offset + opening.width)


def validate_layout_2d(layout: Layout2D) -> List[str]:
    """
    Validate that:
    1. Layout contains at least one furniture item.
    2. All furniture stays within room boundaries.
    3. No two furniture items overlap, and walkway space >= min_walkway is preserved.
    4. Door and window clearance zones stay free of furniture.
    Returns a list of human-readable error strings (empty list = valid).
    """
    errors: List[str] = []
    if not layout.furniture:
        errors.append("Layout must contain at least one furniture item.")
        return errors

    rl = layout.room.length
    rw = layout.room.width

    rects: List[Tuple[FurnitureItem, Rect]] = []
    for item in layout.furniture:
        r = _item_rect(item)
        rects.append((item, r))

        # 1. Room bounds check
        if r[2] > rl + 1e-6 or r[3] > rw + 1e-6:
            errors.append(
                f"'{item.name}' ({item.id}) goes outside room bounds ({rl} x {rw} {layout.room.unit})."
            )

    # 2. Pairwise overlap and walkway clearance check
    for i in range(len(rects)):
        item_a, rect_a = rects[i]
        for j in range(i + 1, len(rects)):
            item_b, rect_b = rects[j]
            if _rects_overlap(rect_a, rect_b):
                errors.append(
                    f"Overlap detected between '{item_a.name}' ({item_a.id}) and '{item_b.name}' ({item_b.id})."
                )
            else:
                gap = _rect_distance(rect_a, rect_b)
                if gap < layout.min_walkway - 1e-6:
                    errors.append(
                        f"Insufficient walkway space ({gap:.2f} {layout.room.unit} < {layout.min_walkway} {layout.room.unit}) "
                        f"between '{item_a.name}' ({item_a.id}) and '{item_b.name}' ({item_b.id})."
                    )

    # 3. Door and window clearance check
    for opening in layout.openings:
        clear_zone = _opening_clearance_rect(opening, rl, rw)
        for item, rect in rects:
            if _rects_overlap(rect, clear_zone):
                errors.append(
                    f"'{item.name}' ({item.id}) blocks {opening.kind} '{opening.id}' on {opening.wall} wall."
                )

    return errors
