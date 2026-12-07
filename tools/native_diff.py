"""Run every core program with BOTH engines (Python and native) and compare what they print.

Usage:  python tools/native_diff.py        (build first: cd native && cargo build --release)
MATCH = same output and same exit status. UNSUPPORTED = the native engine says it lacks that part (pages, games).
DIFF = a real difference (a bug to fix). Exits 1 if there is any DIFF.
"""
import glob
import os
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
HL = os.path.join(ROOT, "native", "target", "release", "hl" + (".exe" if os.name == "nt" else ""))
ENV = dict(os.environ, PYTHONIOENCODING="utf-8", HL_NO_OPEN="1")


def run(cmd, stdin_text, cwd):
    try:
        p = subprocess.run(cmd, input=stdin_text, capture_output=True, cwd=cwd, timeout=60, env=ENV)
        return p.returncode, p.stdout.decode("utf-8", "replace").replace("\r\n", "\n"), p.stderr.decode("utf-8", "replace").replace("\r\n", "\n")
    except subprocess.TimeoutExpired:
        return "timeout", "", ""


def main():
    if not os.path.exists(HL):
        print("Build the native engine first:  cd native && cargo build --release")
        return 2
    files = sorted(glob.glob(os.path.join(ROOT, "tests", "programs", "*.hum")) +
                   glob.glob(os.path.join(ROOT, "native", "tests", "*.hum")) +
                   glob.glob(os.path.join(ROOT, "examples", "*.hum")))
    counts = {"MATCH": 0, "DIFF": 0, "UNSUPPORTED": 0}
    for f in files:
        inp = f[:-4] + ".in"
        data = open(inp, "rb").read() if os.path.exists(inp) else b""
        cwd = os.path.dirname(f)
        py = run([sys.executable, "-m", "humanlang", "run", f], data, ROOT)
        nat = run([HL, "run", f], data, ROOT)
        rel = os.path.relpath(f, ROOT)
        if "native engine does not have" in nat[2]:
            status = "UNSUPPORTED"
        elif py[0] == nat[0] and py[1] == nat[1] and py[2] == nat[2]:
            status = "MATCH"
        else:
            status = "DIFF"
        if status == "MATCH" and "show a page" in open(f, encoding="utf-8").read() and not py[0]:
            # a page must also be BUILT to the very same HTML, byte for byte
            import tempfile
            with tempfile.TemporaryDirectory() as tmp:
                a, b = os.path.join(tmp, "py.html"), os.path.join(tmp, "native.html")
                run([sys.executable, "-m", "humanlang", "build", f, "--out", a], b"", ROOT)
                run([HL, "build", f, "--out", b], b"", ROOT)
                same = os.path.exists(a) and os.path.exists(b) and open(a, "rb").read() == open(b, "rb").read()
                if not same:
                    status = "DIFF"
                    print(f"    the built HTML differs for {rel}")
        counts[status] += 1
        print(f"{status:12} {rel}")
        if status == "DIFF":
            print(f"    exit python={py[0]} native={nat[0]}")
            for label, a, b in (("stdout", py[1], nat[1]), ("stderr", py[2], nat[2])):
                if a != b:
                    al, bl = a.splitlines(), b.splitlines()
                    for k in range(max(len(al), len(bl))):
                        x = al[k] if k < len(al) else "<missing>"
                        y = bl[k] if k < len(bl) else "<missing>"
                        if x != y:
                            print(f"    {label} line {k + 1}:\n      python: {x[:150]}\n      native: {y[:150]}")
                            break
    print(f"\n{counts['MATCH']} MATCH, {counts['DIFF']} DIFF, {counts['UNSUPPORTED']} UNSUPPORTED (of {len(files)})")
    return 1 if counts["DIFF"] else 0


if __name__ == "__main__":
    sys.exit(main())
