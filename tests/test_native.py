"""HL Native must print exactly what the Python engine prints (skipped when Rust is not installed)."""
import os
import shutil
import subprocess
import sys
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


@unittest.skipUnless(shutil.which("cargo"), "Rust is not installed")
class NativeMatchesPython(unittest.TestCase):
    def test_same_output(self):
        b = subprocess.run(["cargo", "build", "--release"], cwd=os.path.join(ROOT, "native"), capture_output=True, text=True)
        self.assertEqual(b.returncode, 0, b.stderr[-2000:])
        r = subprocess.run([sys.executable, os.path.join(ROOT, "tools", "native_diff.py")], capture_output=True, text=True,
                           encoding="utf-8", errors="replace")
        self.assertEqual(r.returncode, 0, r.stdout[-3000:])
        self.assertIn(" 0 DIFF", r.stdout)


@unittest.skipUnless(shutil.which("cargo"), "Rust is not installed")
class NativeDraws3D(unittest.TestCase):
    def test_scene_picture(self):
        import tempfile
        import zlib
        exe = os.path.join(ROOT, "native", "target", "release", "hl" + (".exe" if os.name == "nt" else ""))
        subprocess.run(["cargo", "build", "--release"], cwd=os.path.join(ROOT, "native"), capture_output=True)
        with tempfile.TemporaryDirectory() as tmp:
            src = os.path.join(ROOT, "native", "examples3d", "shapes.hum")
            r = subprocess.run([exe, "run", src], cwd=tmp, capture_output=True, text=True)
            self.assertEqual(r.returncode, 0, r.stderr)
            data = open(os.path.join(tmp, "shapes.png"), "rb").read()
            self.assertEqual(data[:8], b"\x89PNG\r\n\x1a\n")
            # find IDAT and check the picture is not one flat colour
            i = data.index(b"IDAT")
            n = int.from_bytes(data[i - 4:i], "big")
            raw = zlib.decompress(data[i + 4:i + 4 + n])
            self.assertGreater(len(set(raw)), 40)

    def test_model_with_shadows_and_checkers(self):
        import tempfile
        import zlib
        exe = os.path.join(ROOT, "native", "target", "release", "hl" + (".exe" if os.name == "nt" else ""))
        folder = os.path.join(ROOT, "native", "examples3d")
        with tempfile.TemporaryDirectory() as tmp:
            for name in ("model.hum", "donut.obj"):
                shutil.copy(os.path.join(folder, name), tmp)
            r = subprocess.run([exe, "run", "model.hum"], cwd=tmp, capture_output=True, text=True)
            self.assertEqual(r.returncode, 0, r.stderr)
            data = open(os.path.join(tmp, "model.png"), "rb").read()
            i = data.index(b"IDAT")
            raw = zlib.decompress(data[i + 4:i + 4 + int.from_bytes(data[i - 4:i], "big")])
            self.assertGreater(len(set(raw)), 60)

    def test_scene_mistakes_are_friendly(self):
        import tempfile
        exe = os.path.join(ROOT, "native", "target", "release", "hl" + (".exe" if os.name == "nt" else ""))
        with tempfile.TemporaryDirectory() as tmp:
            p = os.path.join(tmp, "bad.hum")
            open(p, "w").write("put a cube in nowhere at 0, 0, 0\n")
            r = subprocess.run([exe, "run", p], capture_output=True, text=True)
            self.assertNotEqual(r.returncode, 0)
            self.assertIn('I don\'t know a scene called "nowhere"', r.stderr)


if __name__ == "__main__":
    unittest.main()
