"""HumanLang Play (the 3D game and movie maker): the project logic, the built page and, where a browser is installed, the real editor."""
import http.server
import io
import json
import os
import shutil
import subprocess
import tempfile
import threading
import unittest
import zipfile
import functools

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CORE = os.path.join(ROOT, "website", "static", "play", "play-core.js")
NODE = shutil.which("node")


def node(code):
    r = subprocess.run([NODE, "-e", f"const C=require({json.dumps(CORE)});{code}"], capture_output=True, text=True, timeout=60)
    assert r.returncode == 0, r.stderr
    return r.stdout


@unittest.skipUnless(NODE, "node is needed")
class Core(unittest.TestCase):
    def test_new_projects(self):
        out = json.loads(node('console.log(JSON.stringify(["game","movie"].map(k=>{const p=C.newProject("T",k,"empty");return [p.kind,p.objects.map(o=>o.type)]})))'))
        self.assertEqual(out[0], ["game", ["plane", "light", "cube"]])
        self.assertEqual(out[1], ["movie", ["plane", "light", "camera"]])

    def test_open_checks_the_file(self):
        bad = node('try{C.validate({format:"nope"})}catch(e){console.log(e.message)}')
        self.assertIn("not a HumanLang", bad)
        new = node('try{C.validate({format:"hl-studio",version:99})}catch(e){console.log(e.message)}')
        self.assertIn("newer", new)
        ok = node('const p=C.newProject("T","movie","showcase");const q=C.validate(JSON.parse(JSON.stringify(p)));console.log(q.objects.length===p.objects.length&&q.kind)')
        self.assertEqual(ok.strip(), "movie")

    def test_keyframes_between_keys(self):
        v = json.loads(node('const a={tracks:{},cuts:[]};C.setKey(a,"x","position",0,[0,0,0],"linear");C.setKey(a,"x","position",2,[4,0,0]);console.log(JSON.stringify([0,1,2,3].map(t=>C.sampleTrack(a.tracks.x.position,t))))'))
        self.assertEqual([p[0] for p in v], [0, 2, 4, 4])

    def test_camera_cuts(self):
        out = node('const p=C.newProject("T","movie","empty");const c=C.makeObject("camera");p.objects.push(c);p.anim.cuts.push({t:1,id:c.id});const first=p.objects.find(o=>o.type==="camera");console.log(C.cameraAt(p,0)===first.id, C.cameraAt(p,1.5)===c.id)')
        self.assertEqual(out.split(), ["true", "true"])

    def test_game_script(self):
        text = node('console.log(C.exportHL(C.newProject("Coin run","game","coins")))')
        for want in ("make a scene called world", "put a sphere called", "open a window for world", "key pressed", "delete t5_coin_1 from world", "say \"You got them all!\""):
            self.assertIn(want, text)

    def test_movie_script_has_every_frame(self):
        text = node('const p=C.newProject("M","movie","showcase");p.settings.fps=10;p.settings.duration=2;console.log(C.exportHL(p))')
        self.assertIn("for each frame from 1 to 20", text)
        self.assertIn('save world as picture "frame{frame}.png"', text)

    def test_zip_is_a_real_zip(self):
        data = node('const z=C.makeZip([{name:"a.txt",bytes:new TextEncoder().encode("hello")},{name:"b/c.png",bytes:new Uint8Array([1,2,3,255])}]);process.stdout.write(Buffer.from(z).toString("base64"))')
        import base64
        z = zipfile.ZipFile(io.BytesIO(base64.b64decode(data)))
        self.assertIsNone(z.testzip())
        self.assertEqual(z.read("a.txt"), b"hello")
        self.assertEqual(z.read("b/c.png"), bytes([1, 2, 3, 255]))

    @unittest.skipUnless(shutil.which("ffprobe"), "ffprobe is needed")
    def test_webm_container_is_readable(self):
        with tempfile.TemporaryDirectory() as d:
            f = os.path.join(d, "x.webm")
            node(f'require("fs").writeFileSync({json.dumps(f)},C.muxWebM([{{ms:0,key:true,data:new Uint8Array([1,2,3])}},{{ms:42,key:false,data:new Uint8Array([4])}}],{{width:64,height:48,codec:"vp9",durationMs:84}}))')
            out = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "stream=codec_name,width,height", "-of", "default=nw=1", f], capture_output=True, text=True).stdout
            self.assertIn("codec_name=vp9", out)
            self.assertIn("width=64", out)


class Page(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.dist = tempfile.mkdtemp()
        subprocess.run(["python3", os.path.join(ROOT, "website", "build.py"), "--out", cls.dist], check=True, capture_output=True)

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.dist, ignore_errors=True)

    def read(self, name):
        with open(os.path.join(self.dist, name), encoding="utf-8") as f:
            return f.read()

    def test_page_and_files_exist(self):
        page = self.read("play.html")
        self.assertIn('type="importmap"', page)
        for f in ("play/play.js", "play/stage.js", "play/play-core.js", "play/play.css", "play/play-logo.png", "vendor/three/three.module.min.js", "vendor/three/addons/controls/OrbitControls.js", "vendor/pathtracer/pathtracer.js", "vendor/three/addons/postprocessing/GTAOPass.js"):
            self.assertTrue(os.path.exists(os.path.join(self.dist, f)), f)

    def test_download_buttons_for_three_systems(self):
        page = self.read("play.html")
        for name in ("HumanLang-Play-windows.exe", "HumanLang-Play-mac.dmg", "HumanLang-Play-linux.AppImage"):
            self.assertIn("/releases/latest/download/" + name, page)

    def test_desktop_workflow_makes_those_files(self):
        wf = open(os.path.join(ROOT, ".github", "workflows", "desktop.yml")).read()
        rel = open(os.path.join(ROOT, ".github", "workflows", "release.yml")).read()
        for name in ("HumanLang-Play-windows.exe", "HumanLang-Play-mac.dmg", "HumanLang-Play-linux.AppImage"):
            self.assertIn(name, wf)
        self.assertIn("desktop.yml", rel)
        self.assertIn("desktop]", rel)

    def test_nav_has_play(self):
        self.assertIn('href="play.html"', self.read("index.html"))

    def test_every_import_in_the_editor_is_mapped_or_relative(self):
        import re
        for f in ("play/play.js", "play/stage.js"):
            for spec in re.findall(r'from "([^"]+)"', self.read(f)):
                self.assertTrue(spec.startswith("./") or spec == "three" or spec.startswith("three/addons/"), (f, spec))
                if spec.startswith("three/addons/"):
                    self.assertTrue(os.path.exists(os.path.join(self.dist, "vendor", "three", spec.replace("three/", "", 1))), spec)


try:
    from playwright.sync_api import sync_playwright
except Exception:  # pragma: no cover
    sync_playwright = None


@unittest.skipUnless(sync_playwright, "playwright is not installed")
class Browser(unittest.TestCase):
    """The real editor in a real (software-drawn) browser: a project opens, the 3D picture is not blank, a game plays, a movie renders."""

    @classmethod
    def setUpClass(cls):
        cls.dist = tempfile.mkdtemp()
        subprocess.run(["python3", os.path.join(ROOT, "website", "build.py"), "--out", cls.dist], check=True, capture_output=True)
        h = functools.partial(http.server.SimpleHTTPRequestHandler, directory=cls.dist)
        h.log_message = lambda *a, **k: None
        cls.srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), type("H", (http.server.SimpleHTTPRequestHandler,), {"log_message": lambda *a, **k: None, "__init__": lambda self, *a, **k: http.server.SimpleHTTPRequestHandler.__init__(self, *a, directory=cls.dist, **k)}))
        threading.Thread(target=cls.srv.serve_forever, daemon=True).start()
        cls.pw = sync_playwright().start()
        try:
            cls.br = cls.pw.chromium.launch(args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"])
        except Exception as e:  # no browser installed here
            cls.pw.stop(); cls.srv.shutdown()
            raise unittest.SkipTest(str(e))

    @classmethod
    def tearDownClass(cls):
        cls.br.close(); cls.pw.stop(); cls.srv.shutdown(); shutil.rmtree(cls.dist, ignore_errors=True)

    def open(self, kind, tpl):
        pg = self.br.new_page(viewport={"width": 1280, "height": 800})
        self.errors = []
        pg.on("pageerror", lambda e: self.errors.append(str(e)))
        pg.goto(f"http://127.0.0.1:{self.srv.server_port}/play.html")
        pg.wait_for_function("window.__studioReady")
        pg.evaluate("([k,t])=>{const p=HLStudioCore.newProject('T',k,t);p.id='x';__studioApi.openProject(p,true)}", [kind, tpl])
        pg.wait_for_timeout(1500)
        return pg

    def test_project_gate_comes_first(self):
        pg = self.br.new_page()
        pg.goto(f"http://127.0.0.1:{self.srv.server_port}/play.html")
        pg.wait_for_function("window.__studioReady")
        self.assertTrue(pg.is_visible("#gate"))
        self.assertTrue(pg.is_hidden("#app"))
        pg.click("#b-new")
        self.assertTrue(pg.is_visible(".kind.game") and pg.is_visible(".kind.movie"))
        pg.close()

    def test_game_workspace_and_play(self):
        pg = self.open("game", "coins")
        self.assertEqual(pg.evaluate("document.body.dataset.kind"), "game")
        self.assertTrue(pg.is_visible("#b-play"))
        self.assertTrue(pg.is_hidden("#tl-play") if pg.query_selector("#tl-play") else True)
        lit = pg.evaluate("""()=>{const c=__studio.stage.renderer.domElement,t=document.createElement('canvas');t.width=64;t.height=64;const x=t.getContext('2d');x.drawImage(c,0,0,64,64);const d=x.getImageData(0,0,64,64).data;const s=new Set();for(let i=0;i<d.length;i+=4)s.add(d[i]+','+d[i+1]+','+d[i+2]);return s.size}""")
        self.assertGreater(lit, 20)
        pg.evaluate("__studioApi.togglePlay()")
        pg.keyboard.down("KeyW"); pg.wait_for_timeout(1200); pg.keyboard.up("KeyW")
        z = pg.evaluate("__studio.stage.play.pos.z")
        self.assertLess(z, -0.2)
        pg.evaluate("__studioApi.togglePlay()")
        self.assertEqual(self.errors, [])
        pg.close()

    def test_movie_workspace_and_video(self):
        pg = self.open("movie", "showcase")
        self.assertEqual(pg.evaluate("document.body.dataset.kind"), "movie")
        self.assertTrue(pg.is_visible("#tl-play"))
        self.assertTrue(pg.query_selector("#b-play") is None)
        r = pg.evaluate("""async()=>{const s=__studio.project.settings;s.width=320;s.height=180;s.fps=10;s.duration=1;await __studioApi.renderMovie('video',()=>false,()=>{});return __studio.renderedLast}""")
        self.assertEqual(r["frames"], 10)
        self.assertGreater(r["size"], 1000)
        self.assertEqual(self.errors, [])
        pg.close()

    def test_cinematic_is_only_in_the_desktop_app(self):
        pg = self.open("movie", "showcase")                       # a plain browser
        self.assertFalse(pg.evaluate("__studioApi.CINE"))
        self.assertIsNone(pg.query_selector("#b-pt"))
        pg.close()

    def test_cinematic_path_tracing_and_ultra(self):
        pg = self.br.new_page(viewport={"width": 1100, "height": 700})
        errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.goto(f"http://127.0.0.1:{self.srv.server_port}/play.html?cinematic=1")
        pg.wait_for_function("window.__studioReady")
        pg.evaluate("()=>{const p=HLStudioCore.newProject('T','movie','showcase');p.id='c';p.settings.quality='ultra';__studioApi.openProject(p,true)}")
        pg.wait_for_timeout(1500)
        self.assertTrue(pg.evaluate("__studio.stage.ultra && __studio.stage.gtao.enabled"))
        self.assertIsNotNone(pg.query_selector("#b-pt"))
        r = pg.evaluate("""async()=>{const st=__studio.stage;st.setSize(240,135,1);await st.ptRenderFrame(8,()=>{},()=>false);
          const t=document.createElement('canvas');t.width=60;t.height=34;const x=t.getContext('2d');x.drawImage(st.renderer.domElement,0,0,60,34);
          const d=x.getImageData(0,0,60,34).data;const s=new Set();for(let i=0;i<d.length;i+=4)s.add((d[i]>>3)+','+(d[i+1]>>3)+','+(d[i+2]>>3));return {samples:st.ptSamples,colours:s.size}}""")
        self.assertGreaterEqual(r["samples"], 8)
        self.assertGreater(r["colours"], 25)
        self.assertEqual(errs, [])
        pg.close()

    def test_exported_game_runs_on_its_own(self):
        pg = self.open("game", "coins")
        html = pg.evaluate("__studioApi.buildGameHTML()")
        pg.close()
        with tempfile.TemporaryDirectory() as d:
            f = os.path.join(d, "game.html")
            open(f, "w", encoding="utf-8").write(html)
            p2 = self.br.new_page(viewport={"width": 800, "height": 500})
            errs = []
            p2.on("pageerror", lambda e: errs.append(str(e)))
            p2.goto("file://" + f)
            p2.wait_for_timeout(3500)
            self.assertIn("Coins: 0 / 5", p2.inner_text("body"))
            self.assertEqual(errs, [])
            p2.close()


if __name__ == "__main__":
    unittest.main()
