import json
import os
from typing import Any, Dict, List, Optional, TypedDict

import anthropic
from anthropic import Anthropic
from langgraph.graph import END, StateGraph
from pydantic import BaseModel, Field, ValidationError

from app.planners.layout_planner import place_furniture_in_room
from app.schemas.layout import DesignPreferences, Layout2D, Opening, RoomDimensions
from app.validators.layout_validator import validate_layout_2d

PROMPT_VERSION = "v2.0.0"
DEFAULT_MODEL = os.getenv("CLAUDE_MODEL", "claude-sonnet-5-6")

# Pricing per 1M tokens for Claude Sonnet 5.6 ($2 input, $10 output)
INPUT_COST_PER_M = 2.0
OUTPUT_COST_PER_M = 10.0


class FurnitureChoice(BaseModel):
    """Furniture item selected by Claude without coordinates (code places exact positions)."""
    id: str
    name: str
    category: str
    width: float = Field(gt=0)
    depth: float = Field(gt=0)
    height: float = Field(gt=0)
    material: Optional[str] = None
    colour: Optional[str] = None


class FurnitureSelectionPayload(BaseModel):
    furniture: List[FurnitureChoice] = Field(min_length=1)


class LayoutAgentState(TypedDict):
    room: Dict[str, Any]
    openings: List[Dict[str, Any]]
    preferences: Dict[str, Any]
    chosen_furniture: Optional[List[Dict[str, Any]]]
    layout_json: Optional[Dict[str, Any]]
    validation_errors: List[str]
    attempts: int
    max_attempts: int
    tokens_input: int
    tokens_output: int
    model_version: str
    error_message: Optional[str]


def compute_cost_usd(tokens_input: int, tokens_output: int) -> float:
    """Compute estimated Claude API cost in USD."""
    cost = (tokens_input / 1_000_000.0) * INPUT_COST_PER_M + (tokens_output / 1_000_000.0) * OUTPUT_COST_PER_M
    return round(cost, 6)


def _format_api_error(exc: Exception) -> str:
    """Convert Anthropic SDK / network exceptions into clear user-facing error messages."""
    if isinstance(exc, anthropic.AuthenticationError):
        return "Claude API authentication failed. Please verify ANTHROPIC_API_KEY."
    if isinstance(exc, anthropic.RateLimitError):
        return "Claude API rate limit exceeded. Please try again in a moment."
    if isinstance(exc, anthropic.APIConnectionError):
        return "Unable to connect to Claude API. Please check network connectivity."
    if isinstance(exc, anthropic.APIStatusError):
        return f"Claude API returned error status {exc.status_code}."
    return f"Unexpected AI provider error: {exc}"


def _build_prompt(state: LayoutAgentState) -> str:
    """Build prompt asking Claude to choose furniture items and finishes (no x/y coordinates)."""
    room = state["room"]
    prefs = state["preferences"]
    errors = state["validation_errors"]

    feedback_block = ""
    if errors:
        joined = "\n".join(f"- {e}" for e in errors)
        feedback_block = (
            "\n\nYour previous furniture selection could not be placed due to:\n"
            f"{joined}\nChoose smaller or fewer items that fit comfortably.\n"
        )

    schema_hint = FurnitureSelectionPayload.model_json_schema()
    return (
        "You are an interior space planner for SpaceReviz AI.\n"
        "Select appropriate furniture items, sizes, materials, and colours for this room.\n"
        "Do NOT output x, y coordinates or rotations; placement code will compute exact positions.\n"
        "Rules:\n"
        "1. Respect the requested theme, finishes, pooja_corner, and avoid list.\n"
        "2. Choose realistic item dimensions in the room's unit system.\n"
        "3. Return ONLY raw JSON matching the target schema (no markdown fences).\n\n"
        f"Room: {json.dumps(room)}\n"
        f"Preferences: {json.dumps(prefs)}\n"
        f"Target JSON Schema: {json.dumps(schema_hint)}"
        f"{feedback_block}"
    )


def _choose_furniture_node(state: LayoutAgentState) -> LayoutAgentState:
    """Call Claude API to select furniture items and materials."""
    api_key = os.getenv("ANTHROPIC_API_KEY", "").strip()
    if not api_key or api_key == "sk-ant-your-key-here":
        return {
            **state,
            "attempts": state["attempts"] + 1,
            "error_message": "ANTHROPIC_API_KEY is not configured on the agent server.",
        }

    model_name = os.getenv("CLAUDE_MODEL", state["model_version"])
    client = Anthropic(api_key=api_key)
    prompt = _build_prompt(state)

    try:
        response = client.messages.create(
            model=model_name,
            max_tokens=1500,
            messages=[{"role": "user", "content": prompt}],
        )
    except Exception as exc:
        return {
            **state,
            "attempts": state["attempts"] + 1,
            "model_version": model_name,
            "error_message": _format_api_error(exc),
        }

    raw_text = "".join(
        block.text for block in response.content if getattr(block, "type", None) == "text"
    ).strip()

    if raw_text.startswith("```"):
        lines = raw_text.splitlines()
        raw_text = "\n".join(lines[1:-1] if lines[-1].startswith("```") else lines[1:]).strip()

    tokens_in = state["tokens_input"] + getattr(response.usage, "input_tokens", 0)
    tokens_out = state["tokens_output"] + getattr(response.usage, "output_tokens", 0)

    try:
        parsed = json.loads(raw_text)
        selection = FurnitureSelectionPayload.model_validate(parsed)
        return {
            **state,
            "chosen_furniture": [item.model_dump() for item in selection.furniture],
            "attempts": state["attempts"] + 1,
            "tokens_input": tokens_in,
            "tokens_output": tokens_out,
            "model_version": model_name,
            "error_message": None,
        }
    except (json.JSONDecodeError, ValidationError) as exc:
        return {
            **state,
            "attempts": state["attempts"] + 1,
            "tokens_input": tokens_in,
            "tokens_output": tokens_out,
            "model_version": model_name,
            "validation_errors": [f"Invalid furniture selection returned by model: {exc}"],
        }


def _place_and_validate_node(state: LayoutAgentState) -> LayoutAgentState:
    """Deterministically place Claude's chosen furniture and validate the resulting 2D layout."""
    if state.get("error_message") or not state.get("chosen_furniture"):
        return state

    room = RoomDimensions.model_validate(state["room"])
    openings = [Opening.model_validate(o) for o in state["openings"]]
    prefs = DesignPreferences.model_validate(state["preferences"])

    try:
        layout = place_furniture_in_room(
            room=room,
            openings=openings,
            choices=state["chosen_furniture"],
            preferences=prefs,
        )
    except ValueError as exc:
        return {
            **state,
            "validation_errors": [str(exc)],
        }

    errors = validate_layout_2d(layout)
    return {
        **state,
        "layout_json": layout.model_dump(),
        "validation_errors": errors,
    }


def _should_retry(state: LayoutAgentState) -> str:
    """Retry furniture selection when placement/validation fails and attempts remain."""
    if state.get("error_message"):
        return "end"
    if not state["validation_errors"] and state.get("layout_json"):
        return "end"
    if state["attempts"] >= state["max_attempts"]:
        return "end"
    return "retry"


def _build_graph():
    workflow = StateGraph(LayoutAgentState)
    workflow.add_node("choose_furniture", _choose_furniture_node)
    workflow.add_node("place_and_validate", _place_and_validate_node)
    workflow.set_entry_point("choose_furniture")
    workflow.add_edge("choose_furniture", "place_and_validate")
    workflow.add_conditional_edges(
        "place_and_validate",
        _should_retry,
        {"retry": "choose_furniture", "end": END},
    )
    return workflow.compile()


_layout_graph = _build_graph()


def run_layout_agent(
    room: RoomDimensions,
    openings: List[Opening],
    preferences: DesignPreferences,
    max_attempts: int = 3,
) -> Dict[str, Any]:
    """Execute the LangGraph furniture-selection + deterministic-placement loop."""
    model_name = os.getenv("CLAUDE_MODEL", DEFAULT_MODEL)
    initial_state: LayoutAgentState = {
        "room": room.model_dump(),
        "openings": [o.model_dump() for o in openings],
        "preferences": preferences.model_dump(),
        "chosen_furniture": None,
        "layout_json": None,
        "validation_errors": [],
        "attempts": 0,
        "max_attempts": max_attempts,
        "tokens_input": 0,
        "tokens_output": 0,
        "model_version": model_name,
        "error_message": None,
    }

    final_state = _layout_graph.invoke(initial_state)
    tokens_in = final_state["tokens_input"]
    tokens_out = final_state["tokens_output"]

    return {
        "success": final_state["error_message"] is None and len(final_state["validation_errors"]) == 0,
        "layout_2d": final_state["layout_json"],
        "validation_errors": final_state["validation_errors"],
        "attempts": final_state["attempts"],
        "tokens_input": tokens_in,
        "tokens_output": tokens_out,
        "estimated_cost_usd": compute_cost_usd(tokens_in, tokens_out),
        "model_version": final_state["model_version"],
        "prompt_version": PROMPT_VERSION,
        "error": final_state["error_message"],
    }


def generate_mock_layout(
    room: RoomDimensions,
    openings: List[Opening],
    preferences: DesignPreferences,
) -> Dict[str, Any]:
    """Choose sample furniture based on theme/preferences and use code to place exact positions."""
    theme_lower = preferences.theme.lower()
    is_indian = "indian" in theme_lower or "warm" in theme_lower
    sofa_colour = "Cream" if is_indian else "Beige"
    table_colour = "Teak" if is_indian else "Natural Oak"

    choices = [
        {
            "id": "f1",
            "name": "3-Seater Sofa",
            "category": "seating",
            "width": min(6.0, max(3.5, room.length * 0.4)),
            "depth": 3.0,
            "height": 2.8,
            "material": preferences.fabric,
            "colour": sofa_colour,
        },
        {
            "id": "f2",
            "name": "Coffee Table",
            "category": "table",
            "width": 3.0,
            "depth": 2.0,
            "height": 1.5,
            "material": preferences.wood_laminate,
            "colour": table_colour,
        },
    ]

    if preferences.pooja_corner and room.length >= 12 and room.width >= 10:
        choices.append(
            {
                "id": "f3",
                "name": "Pooja Mandir",
                "category": "mandir",
                "width": 2.5,
                "depth": 1.5,
                "height": 4.0,
                "material": preferences.wood_laminate,
                "colour": table_colour,
            }
        )

    layout_obj = place_furniture_in_room(
        room=room,
        openings=openings,
        choices=choices,
        preferences=preferences,
        min_walkway=2.5,
    )
    errors = validate_layout_2d(layout_obj)

    return {
        "success": len(errors) == 0,
        "layout_2d": layout_obj.model_dump(),
        "validation_errors": errors,
        "attempts": 1,
        "tokens_input": 0,
        "tokens_output": 0,
        "estimated_cost_usd": 0.0,
        "model_version": f"{os.getenv('CLAUDE_MODEL', DEFAULT_MODEL)} (mock)",
        "prompt_version": PROMPT_VERSION,
        "error": None,
    }


def apply_text_revision(
    parent_layout: Dict[str, Any],
    instruction: str,
    use_mock: bool = False,
) -> Dict[str, Any]:
    """
    Apply a natural-language client change request (e.g. 'Only TV unit turns walnut')
    to an existing Layout2D, keeping room/openings fixed and re-validating.
    """
    layout_copy = json.loads(json.dumps(parent_layout))
    text = instruction.lower()

    if use_mock or not os.getenv("ANTHROPIC_API_KEY", "").strip() or os.getenv("ANTHROPIC_API_KEY", "").strip() == "sk-ant-your-key-here":
        known_colours = ["walnut", "teak", "oak", "natural oak", "beige", "cream", "white", "grey", "charcoal"]
        target_colour = next((c.title() for c in known_colours if c in text), None)

        changed = False
        if target_colour:
            for item in layout_copy.get("furniture", []):
                item_name = (item.get("name") or "").lower()
                item_cat = (item.get("category") or "").lower()
                if any(word in text for word in item_name.split()) or (item_cat and item_cat in text):
                    item["colour"] = target_colour
                    item["material"] = target_colour
                    changed = True
            if not changed and layout_copy.get("furniture"):
                layout_copy["furniture"][0]["colour"] = target_colour

        layout_obj = Layout2D.model_validate(layout_copy)
        errors = validate_layout_2d(layout_obj)
        return {
            "success": len(errors) == 0,
            "layout_2d": layout_obj.model_dump(),
            "validation_errors": errors,
            "tokens_input": 0,
            "tokens_output": 0,
            "estimated_cost_usd": 0.0,
            "model_version": f"{os.getenv('CLAUDE_MODEL', DEFAULT_MODEL)} (mock-revise)",
            "prompt_version": PROMPT_VERSION,
            "error": None,
        }

    model_name = os.getenv("CLAUDE_MODEL", DEFAULT_MODEL)
    client = Anthropic(api_key=os.getenv("ANTHROPIC_API_KEY", "").strip())
    prompt = (
        "You are an interior space planner. Apply ONLY the requested change to the furniture list below.\n"
        "Do NOT change room dimensions or openings. Return ONLY raw JSON matching the Layout2D schema.\n\n"
        f"Client instruction: {instruction}\n"
        f"Current Layout2D: {json.dumps(layout_copy)}"
    )

    try:
        response = client.messages.create(
            model=model_name,
            max_tokens=2048,
            messages=[{"role": "user", "content": prompt}],
        )
        raw_text = "".join(
            block.text for block in response.content if getattr(block, "type", None) == "text"
        ).strip()
        if raw_text.startswith("```"):
            lines = raw_text.splitlines()
            raw_text = "\n".join(lines[1:-1] if lines[-1].startswith("```") else lines[1:]).strip()

        tokens_in = getattr(response.usage, "input_tokens", 0)
        tokens_out = getattr(response.usage, "output_tokens", 0)
        parsed = json.loads(raw_text)
        parsed["room"] = parent_layout["room"]
        parsed["openings"] = parent_layout.get("openings", [])
        layout_obj = Layout2D.model_validate(parsed)
        errors = validate_layout_2d(layout_obj)
        return {
            "success": len(errors) == 0,
            "layout_2d": layout_obj.model_dump(),
            "validation_errors": errors,
            "tokens_input": tokens_in,
            "tokens_output": tokens_out,
            "estimated_cost_usd": compute_cost_usd(tokens_in, tokens_out),
            "model_version": model_name,
            "prompt_version": PROMPT_VERSION,
            "error": None,
        }
    except Exception as exc:
        return {
            "success": False,
            "layout_2d": None,
            "validation_errors": [],
            "tokens_input": 0,
            "tokens_output": 0,
            "estimated_cost_usd": 0.0,
            "model_version": model_name,
            "prompt_version": PROMPT_VERSION,
            "error": _format_api_error(exc),
        }
