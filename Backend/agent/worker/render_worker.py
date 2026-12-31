"""
Background Render Worker for SpaceReviz AI.
Polls PostgreSQL render_jobs for queued jobs, validates Layout2D, executes headless
Blender using render_room.py to export a compressed GLB walkthrough + thumbnail +
walkthrough_meta_json, and updates render_jobs.

Usage:
    python -m worker.render_worker          # continuous polling
    python -m worker.render_worker --once   # process at most one job and exit
"""

import argparse
import json
import logging
import os
import subprocess
import tempfile
import time
from pathlib import Path

import psycopg
from dotenv import load_dotenv

from app.schemas.layout import Layout2D

logger = logging.getLogger(__name__)

AGENT_DIR = Path(__file__).resolve().parent.parent
load_dotenv(AGENT_DIR / ".env")

DATABASE_URL = os.getenv("DATABASE_URL", "")
BLENDER_BIN = os.getenv("BLENDER_PATH", r"C:\Program Files\Blender Foundation\Blender 5.3\blender.exe")
BLENDER_SCRIPT = AGENT_DIR / "blender" / "render_room.py"
STORAGE_RENDERS_DIR = AGENT_DIR.parent / "storage" / "renders"
MAX_GLB_BYTES = 25 * 1024 * 1024


def process_next_job(conn: psycopg.Connection) -> bool:
    """Claim one queued render job, run Blender, and update job status. Returns True if a job was processed."""
    with conn.cursor() as cur:
        cur.execute(
            """
            SELECT rj.id, rj.version_id, dv.session_id, dv.layout_2d_json, r.name AS room_name
            FROM render_jobs rj
            JOIN design_versions dv ON dv.id = rj.version_id
            JOIN design_sessions ds ON ds.id = dv.session_id
            JOIN rooms r ON r.id = ds.room_id
            WHERE rj.status = 'queued'
            ORDER BY rj.created_at ASC
            FOR UPDATE OF rj SKIP LOCKED
            LIMIT 1
            """
        )
        row = cur.fetchone()
        if not row:
            conn.rollback()
            return False

        job_id, version_id, session_id, layout_2d_json, room_name = row
        cur.execute(
            "UPDATE render_jobs SET status = 'running', updated_at = NOW() WHERE id = %s",
            (job_id,),
        )
        conn.commit()

    STORAGE_RENDERS_DIR.mkdir(parents=True, exist_ok=True)
    glb_filename = f"{job_id}.glb"
    thumb_filename = f"{job_id}_thumb.png"
    glb_path = STORAGE_RENDERS_DIR / glb_filename
    thumb_path = STORAGE_RENDERS_DIR / thumb_filename
    glb_key = f"renders/{glb_filename}"
    thumb_key = f"renders/{thumb_filename}"

    layout_tmp_path = None
    meta_tmp_path = None
    try:
        validated = Layout2D.model_validate(layout_2d_json)
        blender_payload = validated.model_dump()
        blender_payload["roomName"] = room_name or "Room"

        with tempfile.NamedTemporaryFile(mode="w", suffix=".json", delete=False, encoding="utf-8") as tmp:
            json.dump(blender_payload, tmp)
            layout_tmp_path = tmp.name

        with tempfile.NamedTemporaryFile(mode="w", suffix="_meta.json", delete=False, encoding="utf-8") as mtmp:
            meta_tmp_path = mtmp.name

        cmd = [
            BLENDER_BIN,
            "--background",
            "--python",
            str(BLENDER_SCRIPT),
            "--",
            "--input",
            layout_tmp_path,
            "--glb-output",
            str(glb_path),
            "--thumb-output",
            str(thumb_path),
            "--meta-output",
            meta_tmp_path,
        ]
        result = subprocess.run(cmd, capture_output=True, text=True, timeout=600)

        if result.returncode != 0 or not glb_path.exists():
            logger.error("Blender render failed for job %s (code %s): %s", job_id, result.returncode, result.stderr.strip())
            raise RuntimeError("BLENDER_RENDER_FAILED")

        if glb_path.stat().st_size > MAX_GLB_BYTES:
            logger.error("GLB exceeded 25MB cap for job %s (%d bytes)", job_id, glb_path.stat().st_size)
            glb_path.unlink(missing_ok=True)
            raise RuntimeError("GLB_TOO_LARGE")

        walkthrough_meta = json.loads(Path(meta_tmp_path).read_text(encoding="utf-8"))

        with conn.cursor() as cur:
            cur.execute(
                """
                UPDATE render_jobs
                SET status = 'completed',
                    glb_key = %s,
                    thumbnail_key = %s,
                    walkthrough_meta_json = %s::jsonb,
                    updated_at = NOW()
                WHERE id = %s
                """,
                (glb_key, thumb_key if thumb_path.exists() else None, json.dumps(walkthrough_meta), job_id),
            )
            cur.execute(
                "UPDATE design_sessions SET status = 'completed', updated_at = NOW() WHERE id = %s",
                (session_id,),
            )
            conn.commit()

    except subprocess.TimeoutExpired:
        logger.error("Blender render timed out for job %s", job_id)
        with conn.cursor() as cur:
            cur.execute(
                """
                UPDATE render_jobs
                SET status = 'failed',
                    error_message = %s,
                    updated_at = NOW()
                WHERE id = %s
                """,
                ("RENDER_TIMEOUT", job_id),
            )
            conn.commit()
    except Exception as exc:
        logger.error("Render job %s failed: %s", job_id, exc)
        public_error = str(exc) if str(exc) in ("BLENDER_RENDER_FAILED", "GLB_TOO_LARGE") else "RENDER_JOB_FAILED"
        with conn.cursor() as cur:
            cur.execute(
                """
                UPDATE render_jobs
                SET status = 'failed',
                    error_message = %s,
                    updated_at = NOW()
                WHERE id = %s
                """,
                (public_error, job_id),
            )
            conn.commit()
    finally:
        if layout_tmp_path:
            Path(layout_tmp_path).unlink(missing_ok=True)
        if meta_tmp_path:
            Path(meta_tmp_path).unlink(missing_ok=True)

    return True


def run_worker(once: bool = False, poll_seconds: int = 5) -> None:
    """Run the render worker loop."""
    if not DATABASE_URL:
        raise RuntimeError("DATABASE_URL is not configured.")

    with psycopg.connect(DATABASE_URL) as conn:
        while True:
            processed = process_next_job(conn)
            if once:
                break
            if not processed:
                time.sleep(poll_seconds)


def main() -> None:
    parser = argparse.ArgumentParser(description="SpaceReviz AI Background Render Worker")
    parser.add_argument("--once", action="store_true", help="Process at most one queued job and exit")
    args = parser.parse_args()
    run_worker(once=args.once)


if __name__ == "__main__":
    main()
