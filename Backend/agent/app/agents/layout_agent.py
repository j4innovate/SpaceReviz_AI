import json
import os
from typing import Any, Dict, List, Optional, TypedDict

from anthropic import Anthropic
from langgraph.graph import END, StateGraph
from pydantic import ValidationError

from app.schemas.layout import DesignPreferences, Layout2D, Opening, RoomDimensions
from app.validators.layout_validator import validate_layout_2d

PROMPT_VERSION = "v1.0.0"
DEFAULT_MODEL = os.getenv("CLAUDE_MODEL", "claude-sonnet-4-5")


class LayoutAgentState(TypedDict):
    room: Dict[str, Any]
    openings: List[Dict[str, Any]]
    preferences: Dict[str, Any]
    layout_json: Optional[Dict[str, Any]]
    validation_errors: List[str]
    attempts: int
    max_attempts: int
    tokens_input: int
    tokens_output: int
    model_version: str
    error_message: Optional[str]


def _build_prompt(state: LayoutAgentState) -> str:
    """Build the system/user prompt for Claude to generate a 2D furniture layout JSON."""
    room = state["room"]
    openings = state["openings"]
    prefs = state["preferences"]
    errors = state["validation_errors"]

    feedback_block = ""
    if errors:
        joined = "\n".join(f"- {e}" for e in errors)
        feedback_block = (
            "\n\nYour previous layout failed validation with these errors. Fix all of them:\n"
            f"{joined}\n"
        )

    schema_hint = Layout2D.model_json_schema()
    return (
        "You are an interior space planner for SpaceReviz AI.\n"
        "Generate a valid 2D room furniture layout strictly as JSON matching the provided schema.\n"
        "Rules:\n"
        "1. Keep all furniture strictly inside room dimensions (0 <= x, 0 <= y, x + effective_width <= length, y + effective_depth <= width).\n"
        "2. Do not overlap any two furniture items.\n"
        "3. Keep all door swing_clearance zones completely free of furniture.\n"
        "4. Respect the requested theme, finishes, pooja_corner, and avoid list.\n"
        "5. Return ONLY raw JSON without markdown fences or extra commentary.\n\n"
        f"Room: {json.dumps(room)}\n"
        f"Openings: {json.dumps(openings)}\n"
        f"Preferences: {json.dumps(prefs)}\n"
        f"Target JSON Schema: {json.dumps(schema_hint)}"
        f"{feedback_block}"
    )


def _generate_node(state: LayoutAgentState) -> LayoutAgentState:
    """Call Claude API to produce or refine the 2D layout JSON."""
    api_key = os.getenv("ANTHROPIC_API_KEY", "").strip()
    if not api_key or api_key == "sk-ant-your-key-here":
        return {
            **state,
            "attempts": state["attempts"] + 1,
            "error_message": "ANTHROPIC_API_KEY is not configured on the agent server.",
        }

    client = Anthropic(api_key=api_key)
    prompt = _build_prompt(state)

    response = client.messages.create(
        model=state["model_version"],
        max_tokens=2048,
        messages=[{"role": "user", "content": prompt}],
    )

    raw_text = "".join(
        block.text for block in response.content if getattr(block, "type", None) == "text"
    ).strip()

    # Strip accidental markdown code fences if present
    if raw_text.startswith("```"):
        lines = raw_text.splitlines()
        raw_text = "\n".join(lines[1:-1] if lines[-1].startswith("```") else lines[1:]).strip()

    tokens_in = state["tokens_input"] + getattr(response.usage, "input_tokens", 0)
    tokens_out = state["tokens_output"] + getattr(response.usage, "output_tokens", 0)

    try:
        parsed = json.loads(raw_text)
        return {
            **state,
            "layout_json": parsed,
            "attempts": state["attempts"] + 1,
            "tokens_input": tokens_in,
            "tokens_output": tokens_out,
            "error_message": None,
        }
    except json.JSONDecodeError as exc:
        return {
            **state,
            "attempts": state["attempts"] + 1,
            "tokens_input": tokens_in,
            "tokens_output": tokens_out,
            "validation_errors": [f"Invalid JSON returned by model: {exc}"],
        }


def _validate_node(state: LayoutAgentState) -> LayoutAgentState:
    """Run Pydantic schema validation and deterministic geometry/overlap checks."""
    if state.get("error_message") or not state.get("layout_json"):
        return state

    try:
        layout = Layout2D.model_validate(state["layout_json"])
    except ValidationError as exc:
        return {
            **state,
            "validation_errors": [f"Schema validation error: {exc}"],
        }

    errors = validate_layout_2d(layout)
    return {
        **state,
        "layout_json": layout.model_dump(),
        "validation_errors": errors,
    }


def _should_retry(state: LayoutAgentState) -> str:
    """Retry generation when validation fails and attempts remain."""
    if state.get("error_message"):
        return "end"
    if not state["validation_errors"]:
        return "end"
    if state["attempts"] >= state["max_attempts"]:
        return "end"
    return "retry"


def _build_graph():
    workflow = StateGraph(LayoutAgentState)
    workflow.add_node("generate", _generate_node)
    workflow.add_node("validate", _validate_node)
    workflow.set_entry_point("generate")
    workflow.add_edge("generate", "validate")
    workflow.add_conditional_edges(
        "validate",
        _should_retry,
        {"retry": "generate", "end": END},
    )
    return workflow.compile()


_layout_graph = _build_graph()


def run_layout_agent(
    room: RoomDimensions,
    openings: List[Opening],
    preferences: DesignPreferences,
    max_attempts: int = 3,
) -> Dict[str, Any]:
    """Execute the LangGraph layout generation and validation loop."""
    initial_state: LayoutAgentState = {
        "room": room.model_dump(),
        "openings": [o.model_dump() for o in openings],
        "preferences": preferences.model_dump(),
        "layout_json": None,
        "validation_errors": [],
        "attempts": 0,
        "max_attempts": max_attempts,
        "tokens_input": 0,
        "tokens_output": 0,
        "model_version": DEFAULT_MODEL,
        "error_message": None,
    }

    final_state = _layout_graph.invoke(initial_state)

    return {
        "success": final_state["error_message"] is None and len(final_state["validation_errors"]) == 0,
        "layout_2d": final_state["layout_json"],
        "validation_errors": final_state["validation_errors"],
        "attempts": final_state["attempts"],
        "tokens_input": final_state["tokens_input"],
        "tokens_output": final_state["tokens_output"],
        "model_version": final_state["model_version"],
        "prompt_version": PROMPT_VERSION,
        "error": final_state["error_message"],
    }
