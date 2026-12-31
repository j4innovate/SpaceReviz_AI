import os
import unittest
from types import SimpleNamespace
from unittest.mock import patch

import anthropic

from app.agents.layout_agent import DEFAULT_MODEL, compute_cost_usd, run_layout_agent
from app.planners.layout_planner import place_furniture_in_room
from app.schemas.layout import DesignPreferences, Opening, RoomDimensions
from app.validators.layout_validator import validate_layout_2d


class TestLayoutAgentAndPlanner(unittest.TestCase):
    def _prefs(self, theme: str = "Modern Light") -> DesignPreferences:
        return DesignPreferences(
            theme=theme,
            wall_finish="Putty and paint",
            floor_material="Vitrified tile",
            wood_laminate="Natural Oak",
            fabric="Linen",
            pop_ceiling="Plain",
            lighting_setup="Warm",
            pooja_corner=True,
        )

    def test_default_model_is_claude_sonnet_5_6(self) -> None:
        self.assertEqual(DEFAULT_MODEL, "claude-sonnet-5-6")

    def test_code_places_furniture_deterministically_with_clearances(self) -> None:
        room = RoomDimensions(unit="feet", length=14, width=12, height=10)
        openings = [
            Opening(id="d1", kind="door", wall="south", offset=1, width=3, swing_clearance=3.0),
            Opening(id="w1", kind="window", wall="north", offset=2, width=4, swing_clearance=2.0),
        ]
        choices = [
            {"id": "f1", "name": "Sofa", "category": "seating", "width": 6, "depth": 3, "height": 2.8},
            {"id": "f2", "name": "Coffee Table", "category": "table", "width": 3, "depth": 2, "height": 1.5},
        ]
        layout = place_furniture_in_room(room, openings, choices, self._prefs(), min_walkway=2.5)
        self.assertEqual(len(layout.furniture), 2)
        self.assertEqual(validate_layout_2d(layout), [])

    @patch("app.agents.layout_agent.Anthropic")
    def test_agent_uses_env_model_computes_cost_and_places_positions(self, mock_anthropic) -> None:
        fake_msg = SimpleNamespace(
            content=[
                SimpleNamespace(
                    type="text",
                    text='{"furniture": [{"id": "f1", "name": "Sofa", "category": "seating", "width": 5, "depth": 3, "height": 2.8, "material": "Linen", "colour": "Beige"}]}',
                )
            ],
            usage=SimpleNamespace(input_tokens=1000, output_tokens=500),
        )
        mock_anthropic.return_value.messages.create.return_value = fake_msg

        with patch.dict(os.environ, {"ANTHROPIC_API_KEY": "sk-ant-test", "CLAUDE_MODEL": "claude-sonnet-5-6"}):
            res = run_layout_agent(
                room=RoomDimensions(unit="feet", length=14, width=12, height=10),
                openings=[],
                preferences=self._prefs(),
            )

        self.assertTrue(res["success"], res)
        self.assertEqual(res["model_version"], "claude-sonnet-5-6")
        self.assertEqual(res["tokens_input"], 1000)
        self.assertEqual(res["tokens_output"], 500)
        self.assertEqual(res["estimated_cost_usd"], compute_cost_usd(1000, 500))
        self.assertIn("x", res["layout_2d"]["furniture"][0])
        self.assertIn("y", res["layout_2d"]["furniture"][0])

    @patch("app.agents.layout_agent.Anthropic")
    def test_agent_handles_api_errors_with_clear_message(self, mock_anthropic) -> None:
        mock_anthropic.return_value.messages.create.side_effect = anthropic.APIConnectionError(
            request=None
        )
        with patch.dict(os.environ, {"ANTHROPIC_API_KEY": "sk-ant-test"}):
            res = run_layout_agent(
                room=RoomDimensions(unit="feet", length=14, width=12, height=10),
                openings=[],
                preferences=self._prefs(),
            )
        self.assertFalse(res["success"])
        self.assertIn("Unable to connect to Claude API", res["error"])


if __name__ == "__main__":
    unittest.main()
