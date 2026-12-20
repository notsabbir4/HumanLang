"""Collects the files the desktop app shows (Play and the 3D library) into desktop/app, from a fresh website build."""
import os, shutil, subprocess, sys, tempfile
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)
out = os.path.join(HERE, "app")
shutil.rmtree(out, ignore_errors=True)
with tempfile.TemporaryDirectory() as tmp:
    site = os.path.join(tmp, "site")
    subprocess.check_call([sys.executable, os.path.join(ROOT, "website", "build.py"), "--out", site])
    os.makedirs(out)
    for name in ("play.html", "icon-32.png", "favicon.ico"):
        shutil.copy(os.path.join(site, name), out)
    for d in ("play", "vendor"):
        shutil.copytree(os.path.join(site, d), os.path.join(out, d))
shutil.copy(os.path.join(HERE, "build", "icon.png"), os.path.join(out, "icon.png"))
# the app does not need the website's download box or link back
sys.path.insert(0, ROOT)
from humanlang import __version__
print("prepared desktop/app for HumanLang", __version__)
open(os.path.join(HERE, "VERSION"), "w").write(__version__)
