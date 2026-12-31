from typing import Any, Dict, List
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field
from dotenv import load_dotenv

from app.agents.layout_agent import apply_text_revision, generate_mock_layout, run_layout_agent
from app.schemas.layout import DesignPreferences, Layout2D, Opening, RoomDimensions
from app.validators.layout_validator import validate_layout_2d

load_dotenv()

app = FastAPI(title="SpaceReviz AI Agent Service", version="0.1.0")


class GenerateLayoutRequest(BaseModel):
    """Input payload for generating a 2D room layout via Claude + LangGraph."""
    room: RoomDimensions
    openings: List[Opening] = Field(default_factory=list)
    preferences: DesignPreferences
    max_attempts: int = Field(default=3, ge=1, le=5)
    use_mock: bool = False


@app.get("/health")
def health_check():
    return {
        "status": "ok",
        "service": "spacereviz-agent",
    }


@app.post("/validate-layout")
def validate_layout(layout: Layout2D):
    """Validate 2D JSON layout for bounds, furniture overlaps, and door clearance."""
    errors = validate_layout_2d(layout)
    return {
        "valid": len(errors) == 0,
        "errors": errors,
        "item_count": len(layout.furniture),
    }


@app.post("/generate-layout")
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
            detail={"error": "AI_PROVIDER_ERROR", "message": result["error"]},
        )
    return result


class ReviseTextRequest(BaseModel):
    """Input payload for natural-language targeted revision of an existing Layout2D."""
    parent_layout: Dict[str, Any]
    instruction: str = Field(min_length=2)
    use_mock: bool = False


@app.post("/revise-layout")
def revise_layout(payload: ReviseTextRequest):
    """Apply a natural-language change request to an existing 2D layout and validate it."""
    result = apply_text_revision(
        parent_layout=payload.parent_layout,
        instruction=payload.instruction,
        use_mock=payload.use_mock,
    )
    if result.get("error"):
        raise HTTPException(
            status_code=503,
            detail={"error": "AI_PROVIDER_ERROR", "message": result["error"]},
        )
    return result
