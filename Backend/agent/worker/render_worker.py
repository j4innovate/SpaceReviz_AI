"""
Background Render Worker for SpaceReviz AI.
Polls PostgreSQL render_jobs for queued jobs, executes headless Blender
using render_room.py, and stores the 360-degree output key.

Usage:
    python -m worker.render_worker          # continuous polling
    python -m worker.render_worker --once   # process at most one job and exit
"""

import argparse
import json
import os
import subprocess
import tempfile
import time
from pathlib import Path
from typing import Optional

import psycopg
from dotenv import load_dotenv

AGENT_DIR = Path(__file__).resolve().parent.parent
load_dotenv(AGENT_DIR / ".env")

DATABASE_URL = os.getenv("DATABASE_URL", "")
BLENDER_BIN = os.getenv("BLENDER_PATH", "blender")
BLENDER_SCRIPT = AGENT_DIR / "blender" / "render_room.py"
STORAGE_RENDERS_DIR = AGENT_DIR.parent / "storage" / "renders"


def process_next_job(conn: psycopg.Connection) -> bool:
    """Claim one queued render job, run Blender, and update job status. Returns True if a job was processed."""
    with conn.cursor() as cur:
        cur.execute(
            """
            SELECT rj.id, rj.version_id, dv.session_id, dv.layout_2d_json
            FROM render_jobs rj
            JOIN design_versions dv ON dv.id = rj.version_id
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

        job_id, version_id, session_id, layout_2d_json = row
        cur.execute(
            "UPDATE render_jobs SET status = 'running', updated_at = NOW() WHERE id = %s",
            (job_id,),
        )
        conn.commit()

    STORAGE_RENDERS_DIR.mkdir(parents=True, exist_ok=True)
    output_filename = f"{job_id}_360.png"
    output_path = STORAGE_RENDERS_DIR / output_filename
    storage_key = f"renders/{output_filename}"

    try:
        with tempfile.NamedTemporaryFile(mode="w", suffix=".json", delete=False, encoding="utf-8") as tmp:
            json.dump(layout_2d_json, tmp)
            layout_tmp_path = tmp.name

        cmd = [
            BLENDER_BIN,
            "--background",
            "--python",
            str(BLENDER_SCRIPT),
            "--",
            "--input",
            layout_tmp_path,
            "--output",
            str(output_path),
        ]
        result = subprocess.run(cmd, capture_output=True, text=True, timeout=600)
        Path(layout_tmp_path).unlink(missing_ok=True)

        if result.returncode != 0 or not output_path.exists():
            raise RuntimeError(result.stderr.strip() or f"Blender exited with code {result.returncode}")

        with conn.cursor() as cur:
            cur.execute(
                """
                UPDATE render_jobs
                SET status = 'completed',
                    output_360_keys = %s::jsonb,
                    updated_at = NOW()
                WHERE id = %s
                """,
                (json.dumps([storage_key]), job_id),
            )
            cur.execute(
                "UPDATE design_sessions SET status = 'completed', updated_at = NOW() WHERE id = %s",
                (session_id,),
            )
            conn.commit()

    except Exception as exc:
        with conn.cursor() as cur:
            cur.execute(
                """
                UPDATE render_jobs
                SET status = 'failed',
                    error_message = %s,
                    updated_at = NOW()
                WHERE id = %s
                """,
                (str(exc)[:1000], job_id),
            )
            conn.commit()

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
