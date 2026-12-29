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


def _door_clearance_rect(opening: Opening, room_length: float, room_width: float) -> Rect:
    """Compute the clear zone inside the room in front of a door."""
    c = opening.swing_clearance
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
    1. All furniture stays within room boundaries.
    2. No two furniture items overlap.
    3. Door swing/entry zones stay clear.
    Returns a list of human-readable error strings (empty list = valid).
    """
    errors: List[str] = []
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

    # 2. Pairwise overlap check
    for i in range(len(rects)):
        item_a, rect_a = rects[i]
        for j in range(i + 1, len(rects)):
            item_b, rect_b = rects[j]
            if _rects_overlap(rect_a, rect_b):
                errors.append(
                    f"Overlap detected between '{item_a.name}' ({item_a.id}) and '{item_b.name}' ({item_b.id})."
                )

    # 3. Door clearance check
    for opening in layout.openings:
        if opening.kind != "door":
            continue
        clear_zone = _door_clearance_rect(opening, rl, rw)
        for item, rect in rects:
            if _rects_overlap(rect, clear_zone):
                errors.append(
                    f"'{item.name}' ({item.id}) blocks door '{opening.id}' on {opening.wall} wall."
                )

    return errors
