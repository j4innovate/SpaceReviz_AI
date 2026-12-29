from typing import List
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field
from dotenv import load_dotenv

from app.agents.layout_agent import run_layout_agent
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
    """Generate and validate a 2D room layout using Claude and LangGraph."""
    result = run_layout_agent(
        room=payload.room,
        openings=payload.openings,
        preferences=payload.preferences,
        max_attempts=payload.max_attempts,
    )
    if result.get("error"):
        raise HTTPException(status_code=503, detail=result["error"])
    return result
