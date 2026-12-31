import hmac
import os
from typing import Optional

from fastapi import Depends, FastAPI, Header, HTTPException
from pydantic import BaseModel, ConfigDict, Field
from dotenv import load_dotenv

from app.agents.layout_agent import apply_text_revision, generate_mock_layout, run_layout_agent
from app.schemas.layout import DesignPreferences, Layout2D, Opening, RoomDimensions
from app.validators.layout_validator import validate_layout_2d

load_dotenv()

MIN_INTERNAL_API_KEY_LENGTH = 32


def get_internal_api_key() -> str:
    """Require AGENT_INTERNAL_API_KEY of at least 32 characters in every environment."""
    key = os.getenv("AGENT_INTERNAL_API_KEY", "").strip()
    if not key:
        raise RuntimeError("AGENT_INTERNAL_API_KEY environment variable is required and must not be empty")
    if len(key) < MIN_INTERNAL_API_KEY_LENGTH:
        raise RuntimeError(
            f"AGENT_INTERNAL_API_KEY must be at least {MIN_INTERNAL_API_KEY_LENGTH} characters long"
        )
    return key


# Fail fast at startup if AGENT_INTERNAL_API_KEY is missing or too short
get_internal_api_key()


def require_internal_api_key(
    x_agent_api_key: Optional[str] = Header(default=None, alias="X-Agent-Api-Key"),
) -> None:
    """Authenticate internal calls from Backend/api using constant-time comparison."""
    expected = get_internal_api_key()
    if not x_agent_api_key or not hmac.compare_digest(x_agent_api_key, expected):
        raise HTTPException(status_code=401, detail={"error": "UNAUTHORIZED_AGENT_CALL"})


app = FastAPI(title="SpaceReviz AI Agent Service", version="0.1.0")


class GenerateLayoutRequest(BaseModel):
    """Input payload for generating a 2D room layout via Claude + LangGraph."""
    model_config = ConfigDict(extra="forbid")

    room: RoomDimensions
    openings: list[Opening] = Field(default_factory=list, max_length=50)
    preferences: DesignPreferences
    max_attempts: int = Field(default=3, ge=1, le=5)
    use_mock: bool = False


class ReviseTextRequest(BaseModel):
    """Input payload for natural-language targeted revision of an existing Layout2D."""
    model_config = ConfigDict(extra="forbid")

    parent_layout: Layout2D
    instruction: str = Field(min_length=2, max_length=500)
    use_mock: bool = False


@app.get("/health")
def health_check():
    return {
        "status": "ok",
        "service": "spacereviz-agent",
    }


@app.post("/validate-layout", dependencies=[Depends(require_internal_api_key)])
def validate_layout(layout: Layout2D):
    """Validate 2D JSON layout for bounds, furniture overlaps, and door clearance."""
    errors = validate_layout_2d(layout)
    return {
        "valid": len(errors) == 0,
        "errors": errors,
        "item_count": len(layout.furniture),
    }


@app.post("/generate-layout", dependencies=[Depends(require_internal_api_key)])
def generate_layout(payload: GenerateLayoutRequest):
    """Generate and validate a 2D room layout using Claude and LangGraph (or deterministic mock mode)."""
    if payload.use_mock:
        return generate_mock_layout(
            room=payload.room,
            openings=payload.openings,
            preferences=payload.preferences,
        )

    result = run_layout_agent(
        room=payload.room,
        openings=payload.openings,
        preferences=payload.preferences,
        max_attempts=payload.max_attempts,
    )
    if result.get("error"):
        raise HTTPException(
            status_code=503,
            detail={
                "error": "AI_PROVIDER_ERROR",
                "message": result["error"],
                "tokens_input": result.get("tokens_input", 0),
                "tokens_output": result.get("tokens_output", 0),
                "estimated_cost_usd": result.get("estimated_cost_usd", 0.0),
                "claude_called": bool(result.get("claude_called", False)),
                "usage_unknown": bool(result.get("usage_unknown", False)),
            },
        )
    return result


@app.post("/revise-layout", dependencies=[Depends(require_internal_api_key)])
def revise_layout(payload: ReviseTextRequest):
    """Apply a natural-language change request to an existing 2D layout and validate it."""
    result = apply_text_revision(
        parent_layout=payload.parent_layout.model_dump(),
        instruction=payload.instruction,
        use_mock=payload.use_mock,
    )
    if result.get("error"):
        raise HTTPException(
            status_code=503,
            detail={
                "error": "AI_PROVIDER_ERROR",
                "message": result["error"],
                "tokens_input": result.get("tokens_input", 0),
                "tokens_output": result.get("tokens_output", 0),
                "estimated_cost_usd": result.get("estimated_cost_usd", 0.0),
                "claude_called": bool(result.get("claude_called", False)),
                "usage_unknown": bool(result.get("usage_unknown", False)),
            },
        )
    return result
