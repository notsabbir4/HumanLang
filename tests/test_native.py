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


if __name__ == "__main__":
    unittest.main()
