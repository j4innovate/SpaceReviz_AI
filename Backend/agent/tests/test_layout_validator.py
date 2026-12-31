import unittest
from pydantic import ValidationError

from app.schemas.layout import FurnitureItem, Layout2D, Opening, RoomDimensions
from app.validators.layout_validator import validate_layout_2d


class TestLayoutValidationRules(unittest.TestCase):
    def _base_room(self) -> RoomDimensions:
        return RoomDimensions(unit="feet", length=14, width=12, height=10)

    def test_rejects_negative_or_zero_measurements(self) -> None:
        with self.assertRaises(ValidationError):
            RoomDimensions(unit="feet", length=0, width=12, height=10)
        with self.assertRaises(ValidationError):
            RoomDimensions(unit="feet", length=-14, width=12, height=10)
        with self.assertRaises(ValidationError):
            FurnitureItem(id="f1", name="Sofa", category="seating", x=1, y=1, width=0, depth=3, height=3)
        with self.assertRaises(ValidationError):
            Opening(id="w1", kind="window", wall="north", offset=2, width=-4)

    def test_rejects_layout_with_no_furniture(self) -> None:
        with self.assertRaises(ValidationError):
            Layout2D(room=self._base_room(), openings=[], furniture=[])

    def test_rejects_furniture_blocking_window(self) -> None:
        layout = Layout2D(
            room=self._base_room(),
            openings=[Opening(id="w1", kind="window", wall="north", offset=2, width=4, swing_clearance=2.0)],
            furniture=[
                FurnitureItem(id="f1", name="Wardrobe", category="storage", x=3, y=8.5, width=3, depth=2, height=7),
            ],
        )
        errors = validate_layout_2d(layout)
        self.assertTrue(any("blocks window 'w1'" in err for err in errors), errors)

    def test_rejects_insufficient_walkway_space(self) -> None:
        layout = Layout2D(
            room=self._base_room(),
            openings=[],
            min_walkway=2.5,
            furniture=[
                FurnitureItem(id="f1", name="Sofa", category="seating", x=1, y=6, width=6, depth=3, height=3),
                FurnitureItem(id="f2", name="Coffee Table", category="table", x=1, y=3, width=3, depth=2, height=1.5),
            ],
        )
        errors = validate_layout_2d(layout)
        self.assertTrue(any("Insufficient walkway space" in err for err in errors), errors)

    def test_accepts_valid_layout_with_walkway_and_clear_openings(self) -> None:
        layout = Layout2D(
            room=self._base_room(),
            openings=[
                Opening(id="d1", kind="door", wall="south", offset=1, width=3, swing_clearance=3.0),
                Opening(id="w1", kind="window", wall="north", offset=2, width=4, swing_clearance=2.0),
            ],
            min_walkway=2.5,
            furniture=[
                FurnitureItem(id="f1", name="Sofa", category="seating", x=7, y=6.5, width=6, depth=3, height=3),
                FurnitureItem(id="f2", name="Coffee Table", category="table", x=7, y=1.5, width=3, depth=2, height=1.5),
            ],
        )
        errors = validate_layout_2d(layout)
        self.assertEqual(errors, [])


if __name__ == "__main__":
    unittest.main()
