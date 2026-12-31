import json
import os
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

from blender.render_room import build_wall_segments, srgb_to_linear, resolve_model_asset


AGENT_DIR = Path(__file__).resolve().parent.parent
BLENDER_BIN = os.getenv("BLENDER_PATH", r"C:\Program Files\Blender Foundation\Blender 5.3\blender.exe")
SAMPLE_LAYOUT = AGENT_DIR / "blender" / "sample_layout.json"
RENDER_SCRIPT = AGENT_DIR / "blender" / "render_room.py"


class TestPhaseABlenderGLB(unittest.TestCase):
    def test_srgb_to_linear_converts_gamma_correctly(self) -> None:
        r, g, b, a = srgb_to_linear((0.5, 0.5, 0.5, 1.0))
        self.assertLess(r, 0.25)
        self.assertGreater(r, 0.18)
        self.assertEqual(a, 1.0)

    def test_wall_segments_cut_passable_door_and_window_openings(self) -> None:
        # South wall 4m wide with a 1m door at offset 1m..2m
        segs = build_wall_segments(
            wall="south",
            wall_length=4.0,
            wall_height=3.0,
            wall_thickness=0.15,
            openings=[{"id": "d1", "kind": "door", "wall": "south", "offset": 1.0, "width": 1.0}],
            unit="metres",
        )
        # Must have left segment (0..1), right segment (2..4), and lintel above door (z=2.1..3.0)
        # No floor-level segment spanning 1.0..2.0
        floor_blocking = [
            s for s in segs
            if s["z"] < 2.0 and s["x"] < 2.0 and (s["x"] + s["sx"]) > 1.0
        ]
        self.assertEqual(floor_blocking, [], f"Doorway blocked at floor level: {floor_blocking}")
        self.assertTrue(any(s["z"] >= 2.0 for s in segs), "Expected lintel above door")

    def test_furniture_resolves_to_existing_cc0_model_files(self) -> None:
        for item in [
            {"name": "3-Seater Sofa", "category": "seating"},
            {"name": "Coffee Table", "category": "table"},
            {"name": "Pooja Mandir", "category": "mandir"},
        ]:
            model_path = resolve_model_asset(item)
            self.assertIsNotNone(model_path, f"Missing CC0 model for {item}")
            self.assertTrue(Path(model_path).exists(), f"Model file does not exist: {model_path}")

    @unittest.skipUnless(Path(BLENDER_BIN).exists(), "Blender executable not found")
    def test_blender_exports_compressed_glb_under_25mb_with_meta_and_thumb(self) -> None:
        tmp_dir = Path(tempfile.mkdtemp(prefix="phase_a_glb_"))
        try:
            glb_out = tmp_dir / "room.glb"
            thumb_out = tmp_dir / "thumb.png"
            meta_out = tmp_dir / "meta.json"
            reimport_dir = tmp_dir / "reimport"
            cmd = [
                BLENDER_BIN,
                "--background",
                "--python",
                str(RENDER_SCRIPT),
                "--",
                "--input",
                str(SAMPLE_LAYOUT),
                "--glb-output",
                str(glb_out),
                "--thumb-output",
                str(thumb_out),
                "--meta-output",
                str(meta_out),
                "--verify-reimport-dir",
                str(reimport_dir),
            ]
            proc = subprocess.run(cmd, capture_output=True, text=True, timeout=180)
            self.assertEqual(proc.returncode, 0, proc.stderr)
            self.assertTrue(glb_out.exists(), "GLB output missing")
            self.assertLess(glb_out.stat().st_size, 25 * 1024 * 1024, "GLB exceeds 25 MB")
            self.assertEqual(glb_out.read_bytes()[:4], b"glTF", "Invalid GLB magic header")
            self.assertTrue(thumb_out.exists(), "Thumbnail PNG missing")
            self.assertTrue(meta_out.exists(), "Walkthrough meta JSON missing")

            meta = json.loads(meta_out.read_text(encoding="utf-8"))
            self.assertEqual(meta.get("units"), "metres")
            self.assertEqual(meta.get("eyeHeight"), 1.6)
            self.assertIn("axes", meta)
            self.assertIn("gltfUp", meta["axes"])
            self.assertIn("rooms", meta)
            self.assertGreaterEqual(len(meta["rooms"]), 1)
            self.assertGreater(meta["rooms"][0]["areaSqM"], 0)
            self.assertIn("bounds", meta)
            self.assertIn("spawn", meta)
            self.assertIn("colliders", meta)
            self.assertIn("doorways", meta)
            self.assertEqual(meta["spawn"]["z"], 1.6)

            for view_name in ("view1_spawn.png", "view2_center.png", "view3_corner.png"):
                vp = reimport_dir / view_name
                self.assertTrue(vp.exists(), f"Missing re-imported GLB render {view_name}")
                self.assertGreater(vp.stat().st_size, 1000, f"Empty render {view_name}")
        finally:
            shutil.rmtree(tmp_dir, ignore_errors=True)


if __name__ == "__main__":
    unittest.main()
