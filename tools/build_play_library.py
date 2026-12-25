"""Builds Play's built-in asset library (website/static/play/library/) from the Kenney packs (all CC0).
Usage: python3 tools/build_play_library.py /path/to/folder/with/the/unzipped/kenney_* folders
Each model becomes ONE .glb with its pictures inside, so Play can load it with a single request."""
import json, os, shutil, struct, sys

SRC = sys.argv[1] if len(sys.argv) > 1 else "/tmp/kenney"
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "website", "static", "play", "library")

def embed(path):
    b = open(path, "rb").read(); jl = struct.unpack("<I", b[12:16])[0]; j = json.loads(b[20:20 + jl]); off = 20 + jl
    binc = b""
    if off + 8 <= len(b):
        n = struct.unpack("<I", b[off:off + 4])[0]; binc = b[off + 8:off + 8 + n]
    d = os.path.dirname(path); data = bytearray(binc)
    for im in j.get("images", []):
        u = im.get("uri")
        if not u or u.startswith("data:"): continue
        t = open(os.path.join(d, u), "rb").read()
        while len(data) % 4: data.append(0)
        j.setdefault("bufferViews", []).append({"buffer": 0, "byteOffset": len(data), "byteLength": len(t)})
        im["bufferView"] = len(j["bufferViews"]) - 1; im["mimeType"] = "image/png"; del im["uri"]; data += t
    while len(data) % 4: data.append(0)
    j["buffers"] = [{"byteLength": len(data)}]
    js = json.dumps(j, separators=(",", ":")).encode(); js += b" " * ((4 - len(js) % 4) % 4)
    total = 12 + 8 + len(js) + 8 + len(data)
    return struct.pack("<III", 0x46546C67, 2, total) + struct.pack("<II", len(js), 0x4E4F534A) + js + struct.pack("<II", len(data), 0x004E4942) + bytes(data)

def nice(n): return n.replace("-", " ").replace("_", " ").strip().capitalize()

MODEL_PACKS = [("kenney_retro-urban-kit", "urban", "Retro Urban Kit"), ("kenney_blocky-characters_20", "characters", "Blocky Characters")]
shutil.rmtree(OUT, ignore_errors=True); os.makedirs(OUT)
packs = []
for folder, pid, title in MODEL_PACKS:
    glb = os.path.join(SRC, folder, "Models", "GLB format"); prev = os.path.join(SRC, folder, "Previews")
    os.makedirs(os.path.join(OUT, pid, "thumbs"))
    items = []
    for f in sorted(os.listdir(glb)):
        if not f.endswith(".glb"): continue
        n = f[:-4]; open(os.path.join(OUT, pid, f), "wb").write(embed(os.path.join(glb, f)))
        item = {"name": nice(n), "file": pid + "/" + f}
        if os.path.exists(os.path.join(prev, n + ".png")):
            shutil.copy(os.path.join(prev, n + ".png"), os.path.join(OUT, pid, "thumbs", n + ".png")); item["thumb"] = pid + "/thumbs/" + n + ".png"
        items.append(item)
    packs.append({"id": pid, "title": title, "kind": "model", "credit": "Kenney (kenney.nl), CC0", "items": items})
tex = []
os.makedirs(os.path.join(OUT, "textures"))
for sub, folder, skip in [("PNG", "kenney_retro-textures-fantasy", ""), ("", "kenney_development-essentials", "")]:
    root = os.path.join(SRC, folder, sub)
    for dp, _, fs in os.walk(root):
        for f in sorted(fs):
            if not f.endswith(".png") or "pixel-" in f: continue
            name = ("Dev " if "development" in folder else "Fantasy ") + nice(f[:-4])
            dst = ("dev_" if "development" in folder else "fantasy_") + f
            shutil.copy(os.path.join(dp, f), os.path.join(OUT, "textures", dst))
            tex.append({"name": name, "file": "textures/" + dst, "thumb": "textures/" + dst})
packs.append({"id": "textures", "title": "Textures (retro fantasy + test patterns)", "kind": "texture", "credit": "Kenney (kenney.nl), CC0", "items": tex})
open(os.path.join(OUT, "index.json"), "w").write(json.dumps({"packs": packs}, separators=(",", ":")))
open(os.path.join(OUT, "LICENSE.txt"), "w").write("""Play asset library\n\nEverything in this folder was made by Kenney (https://www.kenney.nl) and is released under Creative Commons Zero (CC0):\nhttp://creativecommons.org/publicdomain/zero/1.0/\nYou can use it for personal, educational and commercial work. Crediting 'Kenney' or 'www.kenney.nl' is kind but not required.\n\nPacks: Retro Urban Kit 2.0, Blocky Characters 2.0, Retro Textures Fantasy, Development Essentials.\nBuilt with tools/build_play_library.py.\n""")
print(sum(len(p["items"]) for p in packs), "items", sum(os.path.getsize(os.path.join(dp, f)) for dp, _, fs in os.walk(OUT) for f in fs) // 1024, "KB")
