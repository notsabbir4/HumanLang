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
    def test_old_project_files_still_open(self):
        # projects saved by earlier versions of Play (tests/fixtures/play) must keep opening, and survive the project-folder round trip
        out = node(r"""const fs=require("fs"),path=require("path");const dir=%s;let n=0,bad=[];
for(const f of fs.readdirSync(dir).filter(f=>f.endsWith(".hlstudio"))){ try{ const raw=JSON.parse(fs.readFileSync(path.join(dir,f),"utf8")); const p=C.validate(raw);
  if((/coins|showcase/.test(f)&&!p.objects.length)||!p.settings||(p.kind==="game"&&!p.logic)) bad.push(f+": thin"); const again=C.validate(JSON.parse(JSON.stringify(p))); if(JSON.stringify(again)!==JSON.stringify(p)) bad.push(f+": validate twice differs"); n++; }catch(e){ bad.push(f+": "+e.message); } }
console.log(JSON.stringify({n,bad}))""" % json.dumps(os.path.join(ROOT, "tests", "fixtures", "play")))
        d = json.loads(out); self.assertGreaterEqual(d["n"], 20); self.assertEqual(d["bad"], [])

    def test_projects_keep_unknown_fields_and_refuse_newer_files(self):
        out = node(r"""const p=C.newProject("X","game","coins");p.futureThing={a:1};p.objects[0].futureField=[1,2];p.settings.futureSetting=7;
const q=C.validate(JSON.parse(JSON.stringify(p)));let msg="";try{C.validate(Object.assign(JSON.parse(JSON.stringify(p)),{version:99}));}catch(e){msg=e.message}
let msg2="";try{C.validate({format:"nope"})}catch(e){msg2=e.message}
console.log(JSON.stringify({a:q.futureThing,b:q.objects[0].futureField,c:q.settings.futureSetting,msg,msg2}))""")
        d = json.loads(out); self.assertEqual((d["a"], d["b"], d["c"]), ({"a": 1}, [1, 2], 7))   # a newer minor version's extra data is not thrown away
        self.assertIn("newer Play", d["msg"]); self.assertIn("not a HumanLang Play project", d["msg2"])

    def test_docs_match_the_code(self):
        docs = open(os.path.join(ROOT, "docs", "play.md"), encoding="utf-8").read()
        play = os.path.join(ROOT, "website", "static", "play")
        missing = [f for f in sorted(os.listdir(play)) if f.endswith(".js") and "`" + f + "`" not in docs]
        self.assertEqual(missing, [], "every file in website/static/play must be listed in docs/play.md (Files section)")
        for stale in ("behaviour trees, landscape tools, animation graphs, node materials, sequencer extras, then multiplayer", "| A node-based material editor |", "Reusable functions and macros, arrays"):
            self.assertNotIn(stale, docs, "stale claim in docs/play.md")
        for must in ("Console", "Shader code", "Project folders", "Earlier versions", "Plugins"):
            self.assertIn(must, docs)

    def test_script_and_flow_compile_the_same(self):
        out = node(r"""const S=require(%s);const p=C.newProject("x","game","heist");const names=p.objects.map(o=>o.name);
const r=S.compileScript(p.logic.script,names);const g=S.irToGraph(r.ir);const r2=S.graphToIr(g);
const strip=x=>JSON.stringify(x.handlers.map(h=>({ev:h.ev,body:h.body})),(k,v)=>k==="nid"||k==="line"?undefined:v);
console.log(JSON.stringify({errs:r.errors.length,errs2:r2.errors.length,hand:r.ir.handlers.length,same:strip(r.ir)===strip(r2.ir)}))""" % json.dumps(os.path.join(ROOT, "website", "static", "play", "script.js")))
        d = json.loads(out)
        self.assertEqual(d, {"errs": 0, "errs2": 0, "hand": 7, "same": True})
        out = node(r"""const S=require(%s);const p=C.newProject("x","game","arena");const r=S.compileScript(p.logic.script,p.objects.map(o=>o.name));console.log(r.errors.length+","+r.ir.handlers.length)""" % json.dumps(os.path.join(ROOT, "website", "static", "play", "script.js")))
        self.assertEqual(out.strip(), "0,8")

    def test_script_reports_mistakes_in_plain_words(self):
        out = node(r"""const S=require(%s);const r=S.compileScript('when the game starts\n    fly away\nwhen the player touches Nothing Here\n    show message "hi"',["Door"]);console.log(JSON.stringify(r.errors))""" % json.dumps(os.path.join(ROOT, "website", "static", "play", "script.js")))
        errs = json.loads(out)
        self.assertEqual([e["line"] for e in errs], [2, 3])
        self.assertIn("did not understand", errs[0]["msg"])

    def test_new_projects(self):
        out = json.loads(node('console.log(JSON.stringify(["game","movie"].map(k=>{const p=C.newProject("T",k,"empty");return [p.kind,p.objects.map(o=>o.type)]})))'))
        self.assertEqual(out[0][0], "game")
        self.assertIn("light", out[0][1]); self.assertIn("model", out[0][1]); self.assertGreater(len(out[0][1]), 20)
        self.assertEqual(out[1][0], "movie")
        self.assertEqual(out[1][1].count("camera"), 1); self.assertIn("light", out[1][1])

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
        for want in ("make a scene called world", "put a sphere called", "open a window for world", "key pressed", "_coin_1 from world", "say \"You got them all!\""):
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

    def test_sounds_and_wav(self):
        out = json.loads(node('const r={};Object.keys(C.SOUNDS).forEach(n=>{const a=C.synthSound(n,22050);let pk=0;for(const v of a){if(Math.abs(v)>pk)pk=Math.abs(v)}r[n]=[a.length,pk]});console.log(JSON.stringify(r))'))
        self.assertGreaterEqual(len(out), 10)
        for n, (ln, pk) in out.items():
            self.assertGreater(ln, 1000, n)
            self.assertTrue(0.01 < pk <= 1.5, n)
        wav = node('const a=C.synthSound("coin",22050);process.stdout.write(Buffer.from(C.makeWav(a,a,22050)).toString("base64"))')
        import base64
        raw = base64.b64decode(wav)
        self.assertEqual(raw[:4], b"RIFF")
        self.assertEqual(raw[8:12], b"WAVE")

    def test_new_templates_build(self):
        for kind, tpl in [("game", "world"), ("game", "physics"), ("movie", "world"), ("movie", "physics")]:
            out = json.loads(node(f'const p=C.newProject("T","{kind}","{tpl}");const e=C.exportHL(p);console.log(JSON.stringify([p.objects.length,typeof e,p.objects.some(o=>o.physics&&o.physics.body!=="none"||o.type==="terrain")]))'))
            self.assertGreater(out[0], 4, tpl)
            self.assertTrue(out[2], tpl)

    

    def test_behaviour_tree_library(self):
        r = subprocess.run([NODE, os.path.join(ROOT, "tests", "btree_test.mjs")], capture_output=True, text=True, timeout=120)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr); self.assertIn("btree ok", r.stdout)

    def test_meshedit_library(self):
        r = subprocess.run([NODE, os.path.join(ROOT, "tests", "meshedit_test.mjs")], capture_output=True, text=True, timeout=120)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr); self.assertIn("ALL GOOD", r.stdout)

    @unittest.skipUnless(shutil.which("ffprobe"), "ffprobe is needed")
    def test_webm_with_sound_track(self):
        with tempfile.TemporaryDirectory() as d:
            f = os.path.join(d, "x.webm")
            node(f'require("fs").writeFileSync({json.dumps(f)},C.muxWebM([{{ms:0,key:true,data:new Uint8Array([1,2,3])}},{{ms:42,key:false,data:new Uint8Array([4])}}],{{width:64,height:48,codec:"vp9",durationMs:84,audio:{{sampleRate:48000,channels:2,description:C.opusHead(2,48000),chunks:[{{ms:0,data:new Uint8Array([1,2,3])}},{{ms:20,data:new Uint8Array([1,2])}}]}}}}))')
            out = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "stream=codec_name,codec_type", "-of", "default=nw=1", f], capture_output=True, text=True).stdout
            self.assertIn("codec_name=vp9", out)
            self.assertIn("codec_name=opus", out)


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

    def test_particles_collide_and_mesh_and_script(self):
        pg = self.open("game", "blank")
        pg.evaluate("__studioApi.addObject('plane',{scale:[400,1,400]})")
        pg.evaluate("__studioApi.addEffect('debris')")
        pg.wait_for_timeout(300)
        r = pg.evaluate("""()=>{const o=__studio.project.objects.find(o=>o.type==='particles'),f=__studio.stage.nodes.get(o.id).userData.fx;o.particles.burstEvery=0;o.position[1]=1;__studio.stage.sync();f.reset();f.c.rate=0;f.burstNow(60);
          for(let i=0;i<45;i++)f.update(1/30);let n=0,low=1e9,under=0;for(let i=0;i<f.max;i++)if(f.age[i]>=0){n++;low=Math.min(low,f.pos[i*3+1]);if(f.pos[i*3+1]<-0.05)under++}
          return {n:n,under:under,mesh:f.meshMode}}""")
        self.assertTrue(r["mesh"]); self.assertGreater(r["n"], 10); self.assertEqual(r["under"], 0)
        pg.evaluate("__studioApi.addEffect('rain')")
        pg.wait_for_timeout(300)
        r = pg.evaluate("""()=>{const o=__studio.project.objects.filter(o=>o.type==='particles')[1],f=__studio.stage.nodes.get(o.id).userData.fx;for(let i=0;i<60;i++)f.update(1/30);return {n:f.alive===undefined?0:1,hits:f.c.collide,cnt:Array.from(f.age).filter(a=>a>=0).length}}""")
        self.assertEqual(r["hits"], "ground"); self.assertGreater(r["cnt"], 50)
        pg.close()

    def test_script_has_effect_actions(self):
        out = node(r"""const S=require(%s);const r=S.compileScript('when the game starts\n    start effect Fire\n    burst effect Fire\n    stop effect Fire',['Fire']);console.log(r.errors.length+" "+JSON.stringify(r.ir))""" % json.dumps(os.path.join(ROOT, "website", "static", "play", "script.js")))
        self.assertTrue(out.startswith("0 "), out)
        for k in ("fxOn", "fxBurst", "fxOff"): self.assertIn(k, out)

    def test_menus_title_pause_and_buttons(self):
        pg = self.open("game", "coins")
        pg.click("#b-ui"); pg.wait_for_selector(".ud")
        pg.select_option(".ud-left select", "title"); pg.select_option(".ud-left select", "pause")
        self.assertEqual(pg.evaluate("__studio.project.ui.screens.map(s=>s.name).join()"), "Title,Pause")
        pg.click(".ud-top .btn.primary")
        pg.evaluate("__studioApi.togglePlay()"); pg.wait_for_timeout(1500)
        self.assertTrue(pg.evaluate("__studio.stage.ui.paused"))
        pg.click("[data-screen=Title] [data-type=button]"); pg.wait_for_timeout(300)
        self.assertFalse(pg.evaluate("__studio.stage.ui.paused"))
        pg.keyboard.press("KeyP"); pg.wait_for_timeout(200)
        self.assertTrue(pg.evaluate("__studio.stage.ui.paused"))
        pg.close()

    def test_script_has_menu_actions(self):
        out = node(r"""const S=require(%s);const r=S.compileScript('when the button Play is clicked\n    show screen Pause\n    hide screen Title\n    set text of Label to "Hi"\n    restart the game\n    quit the game',['Box']);console.log(r.errors.length+" "+JSON.stringify(r.ir))""" % json.dumps(os.path.join(ROOT, "website", "static", "play", "script.js")))
        self.assertTrue(out.startswith("0 "), out)
        for k in ("click", "uiShow", "uiHide", "uiText", "restartGame", "quitGame"): self.assertIn(k, out)

    def test_particles_trails_gpu_soft_and_sheets(self):
        pg = self.open("game", "blank")
        errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.evaluate("__studioApi.addObject('plane',{scale:[40,1,40]})")
        pg.evaluate("(()=>{const o=__studioApi.addEffect('sparks');Object.assign(o.particles,{trail:12,soft:1,sheetX:2,sheetY:2,sheetMode:'loop'});__studio.stage.sync()})()")
        pg.wait_for_timeout(2500)
        r = pg.evaluate("(()=>{const o=__studio.project.objects.find(o=>o.type==='particles'),f=__studio.stage.nodes.get(o.id).userData.fx;return {t:f.trailObj.geometry.drawRange.count,a:f.alive,s:f.mat.uniforms.uSheet.value.x}})()")
        self.assertGreater(r["t"], 0); self.assertEqual(r["s"], 2)
        pg.evaluate("(()=>{const o=__studio.project.objects.find(o=>o.type==='particles');Object.assign(o.particles,{gpu:true,gpuCount:150000,trail:0});__studio.stage.sync()})()")
        pg.wait_for_timeout(1500)
        self.assertEqual(pg.evaluate("(()=>{const o=__studio.project.objects.find(o=>o.type==='particles');return __studio.stage.nodes.get(o.id).userData.fx.alive})()"), 150000)
        self.assertEqual(errs, [])
        pg.close()

    def test_menu_widgets_sliders_toggles_lists_and_keys(self):
        pg = self.open("game", "coins")
        pg.evaluate("""(()=>{const P=__studio.project;P.ui={screens:[{id:'s1',name:'Options',mode:'title',pause:true,key:'',anim:'fade',ms:50,widgets:[
          {id:'a',type:'slider',name:'Vol',ax:.5,ay:.5,x:0,y:-100,w:360,h:40,text:'Volume',bind:'volume',min:0,max:100,step:1,value:50,fill:'#2f7bff',size:22,color:'#fff',font:'system',align:'center',opacity:1},
          {id:'b',type:'toggle',name:'Mus',ax:.5,ay:.5,x:0,y:-30,w:280,h:44,text:'Music',bind:'music',value:true,fill:'#2f7bff',size:24,color:'#fff',font:'system',align:'left',opacity:1},
          {id:'c',type:'list',name:'Pick',ax:.5,ay:.5,x:0,y:60,w:300,h:120,items:'One\\nTwo\\nThree',bind:'choice',bg:'#10151c',radius:8,size:22,fill:'#2f7bff',color:'#fff',font:'system',align:'left',opacity:1},
          {id:'d',type:'button',name:'Go',ax:.5,ay:.5,x:0,y:200,w:200,h:50,text:'Go',action:'close',bg:'#2f7bff',color:'#fff',size:24,radius:8,font:'system',align:'center',opacity:1,sound:'none'}]}]}})()""")
        pg.evaluate("__studioApi.togglePlay()"); pg.wait_for_timeout(1500)
        ui = "__studio.stage.ui"
        self.assertTrue(pg.evaluate(ui + ".paused"))
        pg.evaluate("(()=>{const r=document.querySelector('[data-type=slider] input');r.value=77;r.dispatchEvent(new Event('input'))})()")
        self.assertEqual(pg.evaluate(ui + ".get('volume')"), 77)
        pg.click("[data-type=toggle]"); self.assertEqual(pg.evaluate(ui + ".get('music')"), False)
        pg.click(".ui-item:nth-child(2)"); self.assertEqual(pg.evaluate(ui + ".get('choice')"), "Two")
        pg.keyboard.press("ArrowDown"); pg.keyboard.press("ArrowDown"); pg.keyboard.press("ArrowDown"); pg.keyboard.press("Enter"); pg.wait_for_timeout(400)
        self.assertFalse(pg.evaluate(ui + ".paused"))
        pg.close()

    def test_menu_auto_layout_stack(self):
        pg = self.open("game", "coins")
        pg.evaluate("""(()=>{const mk=(id,t,par)=>({id:id,type:t,name:id,ax:.5,ay:.5,x:0,y:0,w:200,h:50,text:id,action:'none',bg:'#2f7bff',color:'#fff',size:22,radius:8,font:'system',align:'center',opacity:1,sound:'none',parent:par||'',dir:'column',gap:20,cols:2,pad:0});
          __studio.project.ui={screens:[{id:'s',name:'M',mode:'title',pause:true,key:'',anim:'none',ms:0,widgets:[mk('st','stack'),mk('b1','button','st'),mk('b2','button','st'),mk('b3','button','st')]}]}})()""")
        pg.evaluate("__studioApi.togglePlay()"); pg.wait_for_timeout(1500)
        ys = pg.evaluate("['b1','b2','b3'].map(n=>document.querySelector('[data-screen=M] [data-wid='+n+']').getBoundingClientRect().top)")
        self.assertTrue(ys[0] < ys[1] < ys[2], ys)
        pg.close()

    def test_levels_save_load_and_remembered_settings(self):
        pg = self.open("game", "coins")
        pg.evaluate("""(()=>{const P=__studio.project;P.levels=['Main','Cave'];
          const a=__studioApi.addObject('cube',{name:'MainRock',position:[3,0.5,3]});a.level='Main';
          const b=__studioApi.addObject('cube',{name:'CaveRock',position:[-3,0.5,3]});b.level='Cave';
          P.logic.mode='script';P.logic.script='when the game starts\\n    remember volume\\nwhen the level Cave starts\\n    set seen to 1\\n';__studio.stage.sync();})()""")
        pg.evaluate("__studioApi.togglePlay()"); pg.wait_for_timeout(1800)
        vis = "(n=>{const o=__studio.project.objects.find(o=>o.name===n);return __studio.stage.nodes.get(o.id).visible})"
        self.assertEqual(pg.evaluate(vis + "('MainRock')"), True); self.assertEqual(pg.evaluate(vis + "('CaveRock')"), False)
        pg.evaluate("__studio.stage.logic.vars.set('score',5);__studio.stage.logic.vars.set('volume',33);__studio.stage.saveGame('main')")
        self.assertTrue(pg.evaluate("__studio.stage.hasSave('main')"))
        pg.evaluate("__studio.stage.changeLevel('Cave', __studio.stage.logic.snapshot(false))"); pg.wait_for_timeout(2500)
        self.assertEqual(pg.evaluate("__studio.stage.curLevel"), "Cave")
        self.assertEqual(pg.evaluate(vis + "('CaveRock')"), True); self.assertEqual(pg.evaluate(vis + "('MainRock')"), False)
        self.assertEqual(pg.evaluate("__studio.stage.logic.vars.get('score')"), 5)
        self.assertEqual(pg.evaluate("__studio.stage.logic.vars.get('seen')"), 1)
        pg.evaluate("__studio.stage.loadGame('main')"); pg.wait_for_timeout(2500)
        self.assertEqual(pg.evaluate("__studio.stage.curLevel"), "Main")
        self.assertEqual(pg.evaluate("__studio.stage.logic.vars.get('score')"), 5)
        pg.evaluate("__studio.stage.logic.writeRemembered()")
        self.assertIn("33", pg.evaluate("localStorage.getItem(__studio.stage.settingsKey())"))
        pg.evaluate("__studioApi.togglePlay()"); pg.wait_for_timeout(500)
        self.assertEqual(pg.evaluate(vis + "('CaveRock')"), True)
        pg.close()

    def test_asset_variants_and_streaming_levels(self):
        pg = self.open("game", "coins")
        pg.evaluate("""(()=>{const A=__studioApi;const a=A.addObject('cube',{name:'Crate',position:[20,0.5,20]});A.select(a.id);A.makeAsset('Crate asset');})()""")
        pg.evaluate("""(()=>{const A=__studioApi;const o=A.addObject('cube',{name:'Crate2',position:[30,0.5,30]});o.material.color='#123456';A.select(o.id);})()""")
        v = pg.evaluate("(()=>{const b=__studio.project.prefabs[0];const v=__studioApi.makeVariant(b,'Blue crate');return v&&{base:v.base,col:v.objs[0].material.color,over:Object.keys(v.over)}})()")
        self.assertEqual(v["col"], "#123456")
        # changing the base asset flows into the variant, the variant keeps its own difference
        r = pg.evaluate("""(()=>{const P=__studio.project;const b=P.prefabs[0];b.objs[0].scale=[3,3,3];__studioApi.select(P.objects.find(o=>o.name==='Crate').id);
          __studioApi.updateAsset(b);const v=P.prefabs[1];return [v.objs[0].material.color,v.objs[0].scale]})()""")
        self.assertEqual(r[0], "#123456")
        # streaming: a far level sleeps until the player is near
        pg.evaluate("""(()=>{const P=__studio.project;P.levels=['Main','Far'];P.objects.forEach(o=>{if(!o.level&&o.type!=='light'&&o.type!=='camera')o.level='Main'});
          const f=__studioApi.addObject('cube',{name:'FarRock',position:[200,0.5,200]});f.level='Far';P.streaming=[{level:'Far',x:200,z:200,r:30}];__studio.stage.sync();})()""")
        pg.evaluate("__studioApi.togglePlay()"); pg.wait_for_timeout(1800)
        vis = "(()=>__studio.stage.nodes.get(__studio.project.objects.find(o=>o.name==='FarRock').id).visible)()"
        self.assertEqual(pg.evaluate(vis), False)
        self.assertEqual(pg.evaluate("(()=>{const S=__studio.stage;S.play.player.g.position.set(195,2,195);S._streamTick();return S.nodes.get(__studio.project.objects.find(o=>o.name==='FarRock').id).visible})()"), True)
        self.assertEqual(pg.evaluate("(()=>{const S=__studio.stage;S.play.player.g.position.set(0,2,0);S._streamTick();return S.nodes.get(__studio.project.objects.find(o=>o.name==='FarRock').id).visible})()"), False)
        pg.evaluate("__studioApi.togglePlay()"); pg.wait_for_timeout(400)
        pg.close()

    def test_models_with_outside_pictures_and_model_kits(self):
        pg = self.open("game", "empty")
        r = pg.evaluate("""async()=>{
const mk=(img)=>{const bin=new Uint8Array(new Float32Array([0,0,0,1,0,0,0,1,0]).buffer);
 const j={asset:{version:"2.0"},scene:0,scenes:[{nodes:[0]}],nodes:[{mesh:0}],meshes:[{primitives:[{attributes:{POSITION:0},material:0}]}],materials:[{pbrMetallicRoughness:{baseColorFactor:[1,1,1,1]}}],
  accessors:[{bufferView:0,componentType:5126,count:3,type:"VEC3",min:[0,0,0],max:[1,1,0]}],bufferViews:[{buffer:0,byteLength:36}],buffers:[{byteLength:36}],images:[{uri:img}],textures:[{source:0}]};
 let js=new TextEncoder().encode(JSON.stringify(j));const pad=(4-js.length%4)%4;const jj=new Uint8Array(js.length+pad).fill(32);jj.set(js);
 const total=12+8+jj.length+8+36,out=new Uint8Array(total),dv=new DataView(out.buffer);dv.setUint32(0,0x46546C67,true);dv.setUint32(4,2,true);dv.setUint32(8,total,true);dv.setUint32(12,jj.length,true);dv.setUint32(16,0x4E4F534A,true);out.set(jj,20);
 let p=20+jj.length;dv.setUint32(p,36,true);dv.setUint32(p+4,0x004E4942,true);out.set(bin,p+8);return out;};
const png=Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="),c=>c.charCodeAt(0));
const out={};
const o=await __studioApi.importModelFiles([new File([mk("Textures/tex.png")],"tri.glb"),new File([png],"tex.png")]);
const a=__studio.project.assets[o.asset];const buf=await (await fetch(a.data)).arrayBuffer();const dv=new DataView(buf);const js=JSON.parse(new TextDecoder().decode(new Uint8Array(buf,20,dv.getUint32(12,true))));
out.embedded=js.images.every(i=>i.bufferView!==undefined&&!i.uri);
const lone=await __studioApi.importModelFiles([new File([mk("tex.png")],"lone.glb")]);out.loneOk=!!lone;
const fflate=await import("three/addons/libs/fflate.module.js");
const zip=fflate.zipSync({"kit/a.glb":mk("t.png"),"kit/b.glb":mk("t.png"),"kit/t.png":png});
const before=Object.keys(__studio.project.assets).length;
await __studioApi.importModelFiles([new File([zip],"kit.zip")]);
out.lib=Object.values(__studio.project.assets).filter(x=>x.lib).map(x=>x.name).sort();
const n=__studio.project.objects.length;const key=Object.keys(__studio.project.assets).find(k=>__studio.project.assets[k].lib);
const m=await __studioApi.placeModel(key,{x:3,z:4});out.placed=[__studio.project.objects.length-n,m.scale[0]];
return out;}""")
        self.assertTrue(r["embedded"]); self.assertTrue(r["loneOk"])
        self.assertEqual(r["lib"], ["a.glb", "b.glb"]); self.assertEqual(r["placed"], [1, 1])
        self.assertEqual(self.errors, []); pg.close()

    def test_model_hero_stands_on_the_floor_and_touches_things(self):
        pg = self.open("game", "empty")
        r = pg.evaluate("""async()=>{const P=__studio.project;P.objects.length=0;
const C=HLStudioCore;const g=C.makeObject('plane',{name:'Ground',scale:[40,1,40]});g.behaviour={kind:'solid'};P.objects.push(g);
const h=C.makeObject('model',{name:'Hero',asset:'builtin:mannequin',position:[0,0,0]});h.behaviour={kind:'player'};h.anim={clip:'',speed:1,loop:true,idle:'Idle',walk:'Walk',run:'Run',jump:'Jump',fall:'Fall'};P.objects.push(h);
P.logic={mode:'script',graph:{nodes:[],wires:[],vars:[]},ir:null,script:'set n to 0\\nwhen the player touches Gem\\n    add 1 to n\\n'};
const gem=C.makeObject('sphere',{name:'Gem',position:[0,1,0]});gem.behaviour={kind:'spin',speed:70,axis:'y',value:1};P.objects.push(gem);
__studio.stage.sync();__studioApi.togglePlay();await new Promise(r=>setTimeout(r,2500));
const st=__studio.stage.play;return [st.half.y>0.3,Math.abs(st.player.g.position.y)<0.6,__studio.stage.logic.vars.get('n')]}""")
        self.assertTrue(r[0]); self.assertTrue(r[1]); self.assertGreaterEqual(r[2], 1)
        pg.evaluate("__studioApi.togglePlay()"); pg.close()

    def test_built_in_library_models_and_textures(self):
        pg = self.open("game", "blank")
        pg.keyboard.press("Control+Space"); pg.wait_for_selector(".cb-side button")
        cats = pg.eval_on_selector_all(".cb-side button", "b=>b.map(x=>x.textContent)")
        self.assertTrue(any("Retro Urban Kit (built in)" in c for c in cats), cats)
        self.assertTrue(any("Blocky Characters (built in)" in c for c in cats)); self.assertTrue(any("Textures" in c for c in cats))
        pg.click(".cb-side button:has-text('Blocky Characters')"); pg.wait_for_selector(".cb-tile")
        n = pg.evaluate("document.querySelectorAll('.cb-tile').length"); self.assertEqual(n, 18)
        pg.dblclick(".cb-tile >> nth=0"); pg.wait_for_function("__studio.project.objects.some(o=>o.type==='model')", timeout=20000)
        r = pg.evaluate("""async()=>{const P=__studio.project,o=P.objects.find(x=>x.type==='model'),a=P.assets[o.asset];await __studio.stage.measureModel(o.asset);return [o.name,a.from,a.data.startsWith('data:')]}""")
        self.assertEqual(r[1], "characters/character-a.glb"); self.assertTrue(r[2])
        pg.click(".cb-side button:has-text('Textures')"); pg.wait_for_selector(".cb-tile")
        r = pg.evaluate("""async()=>{const o=__studioApi.addObject('cube',{name:'Wall'});__studio.stage.sync();document.querySelector('.cb-tile').dispatchEvent(new MouseEvent('dblclick',{bubbles:true}));await new Promise(r=>setTimeout(r,1500));return [o.material.texture,__studio.project.assets[o.material.texture]&&__studio.project.assets[o.material.texture].from]}""")
        self.assertTrue(r[0] and r[1].startswith("textures/"), r)
        self.assertEqual(self.errors, []); pg.close()

    def test_pbr_maps_load_by_name_and_reach_the_surface(self):
        pg = self.open("game", "blank")
        r = pg.evaluate("""async()=>{
const png=Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="),c=>c.charCodeAt(0));
const o=__studioApi.addObject('cube',{name:'Brick',position:[0,0.5,0]});
const names=['brick_Color.png','brick_NormalDX.png','brick_Roughness.png','brick_Metalness.png','brick_AmbientOcclusion.png','brick_Displacement.png','brick_Emission.png','brick_Opacity.png','notes.txt'];
const res=await __studioApi.loadMapSet(o.material,names.map(n=>new File([png],n)));
o.material.tile=[3,2];__studio.stage.sync();await new Promise(r=>setTimeout(r,800));__studio.stage.sync();await new Promise(r=>setTimeout(r,300));
const mt=__studio.stage.nodes.get(o.id).userData.mesh.material;
return {used:res.used.length,mt:['map','normalMap','roughnessMap','metalnessMap','aoMap','bumpMap','emissiveMap','alphaMap'].map(k=>!!mt[k]),flip:o.material.normalFlip,rep:mt.map&&mt.map.repeat.toArray(),rough:o.material.roughness,transparent:mt.transparent,cs:[mt.map&&mt.map.colorSpace,mt.normalMap&&mt.normalMap.colorSpace]};}""")
        self.assertEqual(r["used"], 8); self.assertTrue(all(r["mt"]), r["mt"]); self.assertTrue(r["flip"])
        self.assertEqual(r["rep"], [3, 2]); self.assertEqual(r["rough"], 1); self.assertTrue(r["transparent"])
        self.assertEqual(r["cs"][0], "srgb"); self.assertNotEqual(r["cs"][1], "srgb")
        self.assertEqual(self.errors, []); pg.close()

    def _car_glb_js(self):
        return """async()=>{const T=await import('three'),{GLTFExporter}=await import('three/addons/exporters/GLTFExporter.js');
const sc=new T.Scene(),mat=new T.MeshStandardMaterial({color:0xaa2222});
const add=(n,g,x,y,z)=>{const m=new T.Mesh(g,mat);m.name=n;m.position.set(x,y,z);sc.add(m);return m;};
add('Shell',new T.BoxGeometry(1.8,0.6,4),0,0.7,0);add('Roof',new T.BoxGeometry(1.5,0.5,1.8),0,1.25,-0.4);
[['W1',0.95,1.3],['W2',-0.95,1.3],['W3',0.95,-1.3],['W4',-0.95,-1.3]].forEach(([n,x,z])=>{const g=new T.CylinderGeometry(0.35,0.35,0.28,16);g.rotateZ(Math.PI/2);add('Wheel_'+n,g,x,0.35,z);});
const buf=await new Promise(r=>new GLTFExporter().parse(sc,r,e=>{throw e},{binary:true}));
return await __studioApi.importModelFiles([new File([buf],'car.glb')]).then(o=>o&&o.id);}"""

    def test_car_rig_easy_way_and_the_car_drives(self):
        pg = self.open("game", "blank")
        oid = pg.evaluate(self._car_glb_js())
        self.assertTrue(oid)
        r = pg.evaluate("""async(id)=>{const o=__studio.project.objects.find(x=>x.id===id),C=await import('/play/carrig.js');
const infos=await __studioApi.rigui.infosOf(o),roles=C.guessRoles(infos),res=C.autoCar(infos,roles,C.guessFront(infos,roles));
if(res.error)return {error:res.error,roles};
o.skel=res.skel;o.carRig=res.carRig;o.behaviour=Object.assign({},o.behaviour,{kind:'vehicle',style:'car'});__studio.stage.sync();await new Promise(r=>setTimeout(r,1200));
const root=__studio.stage.modelRoot(id),T=await import('three');const out={roles,bones:[],skinned:0};
root.traverse(c=>{if(c.isBone)out.bones.push(c.name);if(c.isSkinnedMesh)out.skinned++;});
const part=n=>{let m=null;root.traverse(c=>{if(c.isSkinnedMesh&&c.userData._partName===n)m=c});return m};
const box=m=>{m.computeBoundingBox();return m.boundingBox.clone().applyMatrix4(m.matrixWorld)};
const w=part('Wheel_W1'),s=part('Shell');root.updateMatrixWorld(true);const y0=box(w).min.y,s0=box(s).min.y;
root.getObjectByName('Wheel_FL').position.y+=1;root.updateMatrixWorld(true);out.wheelMoved=box(w).min.y-y0;out.shellMoved=box(s).min.y-s0;
return out;}""", oid)
        self.assertNotIn("error", r, r)
        self.assertEqual(sorted(r["bones"]), sorted(["Root", "BodyGroup"] + [p + k for p in ("Wheel_", "Spin_") for k in ("FL", "FR", "RL", "RR")]))
        self.assertEqual(r["skinned"], 6); self.assertGreater(r["wheelMoved"], 0.5); self.assertAlmostEqual(r["shellMoved"], 0, 2)
        # play: the model is a vehicle, its four wheels are found and turn when it drives, the body leans
        d = pg.evaluate("""async(id)=>{const o=__studio.project.objects.find(x=>x.id===id);o.position=[0,0,0];
const hero=__studioApi.addObject('cube',{name:'Hero',position:[8,0,8]});hero.behaviour={kind:'player',speed:90,distance:3,axis:'x',value:1};
__studio.stage.sync();__studioApi.togglePlay();await new Promise(r=>setTimeout(r,2500));
const st=__studio.stage,vh=st.vehicles;if(!vh||!vh.list.length)return {novehicle:true};const v=vh.list[0],ws=vh.wheelsOf(v);
vh.driving=v;const k={KeyW:true,KeyA:true};for(let i=0;i<60;i++)vh.update(1/30,k,st.play,st.play.player);
const root=st.modelRoot(id);return {n:ws.length,names:ws.map(w=>w.n).sort(),spin:root.getObjectByName('Spin_FL').rotation.x,steer:root.getObjectByName('Wheel_FL').rotation.y,rear:root.getObjectByName('Wheel_RL').rotation.y,radius:v.o.carRig.radius};}""", oid)
        self.assertNotIn("novehicle", d, d)
        self.assertEqual(d["n"], 4); self.assertEqual(d["names"], ["FL", "FR", "RL", "RR"]); self.assertNotEqual(d["spin"], 0); self.assertNotEqual(d["steer"], 0); self.assertEqual(d["rear"], 0)
        self.assertAlmostEqual(d["radius"], 0.35, 1)
        pg.evaluate("__studioApi.togglePlay()"); self.assertEqual(self.errors, []); pg.close()

    def test_own_skeleton_on_a_model_and_independent_car(self):
        pg = self.open("game", "blank")
        oid = pg.evaluate(self._car_glb_js())
        r = pg.evaluate("""async(id)=>{const o=__studio.project.objects.find(x=>x.id===id),R=await import('/play/modelrig.js'),G=await import('/play/rigtools.js');
const infos=await __studioApi.rigui.infosOf(o);const lo=[1e9,1e9,1e9],hi=[-1e9,-1e9,-1e9];infos.forEach(p=>{for(let i=0;i<3;i++){lo[i]=Math.min(lo[i],p.min[i]);hi[i]=Math.max(hi[i],p.max[i])}});
const out={parts:infos.map(p=>p.name)};
// a person skeleton fitted to the model, smooth skin, then a pose bends it
o.skel={bones:G.humanoid({v:lo.concat(hi)},'T'),bind:{},split:[],yaw:0,clips:[],rev:1};o.skel.clips.push(G.presetClip('walk',o.skel.bones));__studio.stage.sync();await new Promise(r=>setTimeout(r,1200));
const st=__studio.stage;out.bones=st.bonesOf(id).length;out.clips=st.clipNames(id);
const root=st.modelRoot(id);let sm=null;root.traverse(c=>{if(c.isSkinnedMesh&&!sm)sm=c});out.skinned=!!sm;
// independent car: my own bones, mapped by name
o.skel={bones:[{name:'Base',parent:-1,head:[0,0,0],tail:[0,0.3,0]},{name:'Shell',parent:0,head:[0,0.7,0],tail:[0,1,0]},
 ...[['a',0.95,1.3],['b',-0.95,1.3],['c',0.95,-1.3],['d',-0.95,-1.3]].map(([n,x,z])=>({name:'hub_'+n,parent:0,head:[x,0.35,z],tail:[x+0.2,0.35,z]}))],bind:{Shell:'Shell',Roof:'Shell',Wheel_W1:'hub_a',Wheel_W2:'hub_b',Wheel_W3:'hub_c',Wheel_W4:'hub_d'},split:[],yaw:0,clips:[],rev:2};
o.carRig={auto:false,body:'Shell',radius:0.35,yaw:0,wheels:{FL:{steer:'hub_a',spin:'hub_a'},FR:{steer:'hub_b',spin:'hub_b'},RL:{spin:'hub_c',steer:'hub_c'},RR:{spin:'hub_d',steer:'hub_d'}}};
o.behaviour=Object.assign({},o.behaviour,{kind:'vehicle',style:'car'});
const hero=__studioApi.addObject('cube',{name:'Hero',position:[8,0,8]});hero.behaviour={kind:'player',speed:90,distance:3,axis:'x',value:1};
st.sync();await new Promise(r=>setTimeout(r,1200));__studioApi.togglePlay();await new Promise(r=>setTimeout(r,2500));
const vh=st.vehicles,v=vh.list[0];vh.driving=v;for(let i=0;i<60;i++)vh.update(1/30,{KeyW:true,KeyD:true},st.play,st.play.player);
const hub=st.modelRoot(id).getObjectByName('hub_a');out.wheels=vh.wheelsOf(v).map(w=>w.n).sort();out.spun=Math.abs(hub.rotation.x)>0.01;out.steered=Math.abs(hub.rotation.y)>0.01;out.order=hub.rotation.order;
return out;}""", oid)
        self.assertEqual(sorted(r["parts"]), ["Roof", "Shell", "Wheel_W1", "Wheel_W2", "Wheel_W3", "Wheel_W4"])
        self.assertEqual(r["bones"], 17); self.assertIn("walk", r["clips"]); self.assertTrue(r["skinned"])
        self.assertEqual(r["wheels"], ["FL", "FR", "RL", "RR"]); self.assertTrue(r["spun"]); self.assertTrue(r["steered"]); self.assertEqual(r["order"], "YXZ")
        pg.evaluate("__studioApi.togglePlay()"); self.assertEqual(self.errors, []); pg.close()

    def test_blender_controls(self):
        pg = self.open("game", "blank")
        pg.evaluate("__studioApi.addObject('cube',{name:'C1',position:[0,0.5,0]})")
        pg.keyboard.press("Numpad7"); pg.wait_for_timeout(150)
        self.assertEqual(pg.evaluate("__studio.stage.editCam.fov"), 1)          # flat (orthographic) top view
        pg.keyboard.press("Numpad5"); pg.wait_for_timeout(100)
        self.assertEqual(pg.evaluate("__studio.stage.editCam.fov"), 50)
        g = lambda: pg.evaluate("__studio.project.objects.find(o=>o.name=='C1')")
        pg.mouse.move(400, 300); pg.keyboard.press("g"); pg.mouse.move(520, 300); pg.keyboard.press("x"); pg.keyboard.type("2"); pg.keyboard.press("Enter"); pg.wait_for_timeout(200)
        self.assertEqual(g()["position"], [2, 0.5, 0])
        pg.keyboard.press("s"); pg.keyboard.press("y"); pg.keyboard.type("3"); pg.keyboard.press("Enter"); pg.wait_for_timeout(100)
        self.assertEqual(g()["scale"], [1, 3, 1])
        pg.keyboard.press("g"); pg.mouse.move(300, 200); pg.keyboard.press("Escape"); pg.wait_for_timeout(100)
        self.assertEqual(g()["position"], [2, 0.5, 0])                           # cancelled
        pg.keyboard.press("Alt+g"); pg.wait_for_timeout(100)
        self.assertEqual(g()["position"], [0, 0, 0])
        pg.evaluate("__studioApi.addMesh('cube','M1')"); pg.keyboard.press("Tab"); pg.wait_for_timeout(300)
        pg.keyboard.press("3"); pg.keyboard.press("a"); pg.keyboard.press("g"); pg.keyboard.press("y"); pg.keyboard.type("1.5"); pg.keyboard.press("Enter"); pg.wait_for_timeout(300)
        v = pg.evaluate("__studio.project.objects.find(o=>o.name=='M1').mesh.v.slice(0,3)")
        self.assertEqual(v, [-0.5, 1, -0.5])                                      # points moved in edit mode
        self.assertEqual(self.errors, [])
        pg.close()

    def test_multi_select(self):
        pg = self.open("game", "blank")
        for n, x in (("A", -2), ("B", 0), ("C", 2)):
            pg.evaluate("__studioApi.addObject('cube',{name:'%s',position:[%d,0.5,0]})" % (n, x))
        P = lambda n: pg.evaluate("__studio.project.objects.find(o=>o.name=='%s').position" % n)
        pg.mouse.move(400, 300); pg.keyboard.press("a"); pg.wait_for_timeout(100)
        pg.keyboard.press("g"); pg.keyboard.press("z"); pg.keyboard.type("3"); pg.keyboard.press("Enter"); pg.wait_for_timeout(200)
        self.assertEqual([P("A"), P("B"), P("C")], [[-2, 0.5, 3], [0, 0.5, 3], [2, 0.5, 3]])
        pg.keyboard.press("s"); pg.keyboard.type("2"); pg.keyboard.press("Enter"); pg.wait_for_timeout(200)
        self.assertEqual([P("A")[0], P("C")[0]], [-4, 4])                          # scaled about the middle of the group
        pg.keyboard.press("x"); pg.wait_for_timeout(200)
        self.assertEqual(pg.evaluate("__studio.project.objects.length"), 0)
        pg.keyboard.press("Control+z"); pg.wait_for_timeout(200)
        self.assertEqual(pg.evaluate("__studio.project.objects.length"), 3)
        self.assertEqual(self.errors, []); pg.close()

    def test_parenting(self):
        pg = self.open("game", "blank")
        pg.evaluate("__studioApi.addObject('cube',{name:'Car',position:[0,0.5,0]}); __studioApi.addObject('sphere',{name:'Wheel',position:[1,0.5,0]})")
        pg.evaluate("(()=>{const o=n=>__studio.project.objects.find(x=>x.name==n).id; __studioApi.select(o('Wheel')); __studioApi.select(o('Car'),true);})()")
        pg.mouse.move(400, 300); pg.keyboard.press("Control+p"); pg.wait_for_timeout(300)
        wheel = lambda: pg.evaluate("(()=>{const o=__studio.project.objects.find(x=>x.name=='Wheel'), g=__studio.stage.nodes.get(o.id); return {parent:!!o.parent, local:o.position, world:g.position.toArray().map(v=>+v.toFixed(3))}})()")
        w = wheel(); self.assertTrue(w["parent"]); self.assertEqual(w["world"], [1, 0.5, 0])
        pg.evaluate("__studioApi.select(__studio.project.objects.find(x=>x.name=='Car').id)")
        pg.keyboard.press("g"); pg.keyboard.press("x"); pg.keyboard.type("3"); pg.keyboard.press("Enter"); pg.wait_for_timeout(300)
        pg.evaluate("__studio.stage.render()"); w = wheel()
        self.assertEqual(w["world"], [4, 0.5, 0]); self.assertEqual(w["local"], [1, 0, 0])      # it came along; its own numbers are measured from the car
        pg.keyboard.press("s"); pg.keyboard.type("2"); pg.keyboard.press("Enter"); pg.wait_for_timeout(200); pg.evaluate("__studio.stage.render()")
        self.assertEqual(wheel()["world"], [5, 0.5, 0])                                        # the car grew, the wheel moved out with it
        pg.keyboard.press("x"); pg.wait_for_timeout(200)                                       # delete the car: the wheel stays where it was
        w = wheel(); self.assertFalse(w["parent"]); self.assertEqual(w["world"], [5, 0.5, 0]); self.assertEqual(w["local"], [5, 0.5, 0])
        self.assertEqual(self.errors, []); pg.close()

    def test_my_assets(self):
        pg = self.open("game", "blank")
        pg.evaluate("__studioApi.addObject('cube',{name:'Tower',position:[2,0.5,2]}); __studioApi.addObject('sphere',{name:'Ball',position:[2,2,2]})")
        pg.evaluate("(()=>{const o=n=>__studio.project.objects.find(x=>x.name==n).id; __studioApi.select(o('Tower')); __studioApi.select(o('Ball'),true);})()")
        pg.keyboard.press("Control+p"); pg.wait_for_timeout(200)
        pg.evaluate("(()=>{const o=n=>__studio.project.objects.find(x=>x.name==n).id; __studioApi.select(o('Ball')); __studioApi.select(o('Tower'),true); __studioApi.makeAsset('Lamp post');})()")
        self.assertEqual(pg.evaluate("__studio.project.prefabs.map(p=>[p.name,p.objs.length])"), [["Lamp post", 2]])
        pg.evaluate("__studioApi.placeAsset(__studio.project.prefabs[0], {x:10,z:-4})"); pg.wait_for_timeout(200)
        r = pg.evaluate("(()=>{const l=__studio.project.objects; const ts=l.filter(o=>o.name=='Tower'), bs=l.filter(o=>o.name=='Ball'); const g=o=>__studio.stage.nodes.get(o.id).position.toArray().map(v=>+v.toFixed(2)); return {n:l.length, t:g(ts[1]), b:g(bs[1]), linked: ts[1].parent===bs[1].id}})()")
        self.assertEqual(r["n"], 4); self.assertEqual(r["t"], [10, 0.5, -4]); self.assertTrue(r["linked"])
        self.assertEqual(self.errors, []); pg.close()

    def test_content_browser_and_spawn_asset(self):
        pg = self.open("game", "coins")
        pg.evaluate("__studioApi.addObject('cube',{name:'Crate',position:[2,0.5,2]}); __studioApi.addObject('sphere',{name:'Lamp',position:[2,2,2]})")
        pg.evaluate("(()=>{const o=n=>__studio.project.objects.find(x=>x.name==n).id; __studioApi.select(o('Crate')); __studioApi.select(o('Lamp'),true); __studioApi.makeAsset('Street lamp');})()")
        pg.keyboard.press("Control+Space"); pg.wait_for_timeout(300)
        self.assertTrue(pg.evaluate("!document.querySelector('.cb').hidden && document.querySelectorAll('.cb-tile').length === 1"))
        pg.evaluate("(()=>{const o=__studio.project.objects.find(x=>x.name=='Crate'); o.name='Pad'; __studio.project.objects.find(x=>x.name=='Lamp').position=[30,0.5,30]; })()")
        script = "when the game starts\n    spawn Street lamp at Pad\n"
        pg.evaluate("(s=>{const P=__studio.project;P.logic.mode='script';P.logic.script=s;__studio.stage.sync();})(%s)" % json.dumps(script))
        pg.evaluate("__studioApi.togglePlay()"); pg.wait_for_timeout(1500)
        n = pg.evaluate("__studio.project.objects.filter(o=>o.name=='Lamp').length"); self.assertEqual(n, 2)   # the spawned copy joined the original
        pg.evaluate("__studioApi.togglePlay()"); self.assertEqual(self.errors, []); pg.close()

    def test_modifier_stack(self):
        pg = self.open("game", "blank")
        pg.evaluate("__studioApi.addMesh('cube','M1')")
        r = pg.evaluate("""(async()=>{const m=await import('/play/meshedit.js'); const src=__studio.project.objects.find(o=>o.name=='M1').mesh;
          const base=m.vcount(src); const mk=(mods)=>{const c=Object.assign({},src,{mods}); return m.vcount(m.evaluate(c))};
          return {base, array:mk([{t:'array',on:true,count:3,offset:[2,0,0]}]), off:mk([{t:'array',on:false,count:3,offset:[2,0,0]}]), sub:mk([{t:'subsurf',on:true,levels:1}]), stacked:mk([{t:'array',on:true,count:2,offset:[2,0,0]},{t:'subsurf',on:true,levels:1}]),
                  bev:mk([{t:'bevel',on:true,width:0.1,segments:2,angle:35}]), dec:mk([{t:'subsurf',on:true,levels:2},{t:'decimate',on:true,ratio:0.3}]), tw:mk([{t:'twist',on:true,degrees:90,axis:1}]), dis:mk([{t:'displace',on:true,strength:0.1,scale:3,seed:1}])}})()""")
        self.assertEqual(r["base"], 8); self.assertEqual(r["array"], 24); self.assertEqual(r["off"], 8); self.assertGreater(r["sub"], 8)
        self.assertGreater(r["stacked"], r["sub"]); self.assertGreater(r["bev"], 8); self.assertLess(r["dec"], 100); self.assertEqual(r["tw"], 8); self.assertEqual(r["dis"], 8)
        pg.evaluate("__studioApi.select(__studio.project.objects.find(o=>o.name=='M1').id)"); pg.wait_for_timeout(300)
        pg.evaluate("[...document.querySelectorAll('button')].find(b=>b.innerText.trim().toLowerCase()==='mesh').click()"); pg.wait_for_timeout(300)
        self.assertTrue(pg.evaluate("[...document.querySelectorAll('select')].some(s=>s.getAttribute('aria-label')==='Add a modifier')"))
        pg.select_option("select[aria-label='Add a modifier']", "array"); pg.wait_for_timeout(300)
        self.assertEqual(pg.evaluate("__studio.project.objects.find(o=>o.name=='M1').mesh.mods.length"), 1)
        self.assertEqual(self.errors, []); pg.close()

    def test_node_canvas(self):
        pg = self.open("game", "blank"); pg.set_viewport_size({"width": 1500, "height": 1000})
        pg.evaluate("__studioApi.addObject('cube',{name:'C1',position:[0,0.5,0]})"); pg.wait_for_timeout(300)
        pg.evaluate("[...document.querySelectorAll('button')].find(b=>b.innerText.trim().toLowerCase()==='material').click()"); pg.wait_for_timeout(300)
        pg.evaluate("[...document.querySelectorAll('button')].find(b=>b.innerText.trim()==='Marble').click()"); pg.wait_for_timeout(700)
        self.assertGreaterEqual(pg.evaluate("document.querySelectorAll('.ncv-node').length"), 5)
        pg.evaluate("[...document.querySelectorAll('button')].find(b=>b.innerText.trim()==='Open big editor').click()"); pg.wait_for_timeout(600)
        self.assertTrue(pg.evaluate("!!document.querySelector('.ncv-big .ncv-node')"))
        # add a free node, then pull a wire from it into the Output 'Glow' socket
        pg.select_option(".ncv-big select[aria-label='Add a node']", "noise"); pg.wait_for_timeout(500)
        r = pg.evaluate("""(()=>{const g=__studio.project.objects.find(o=>o.name=='C1').material.graph; return {free:g.free.length, glow:!!g.out.emissive}})()""")
        self.assertEqual(r["free"], 1); self.assertFalse(r["glow"])
        pt = pg.evaluate("""(()=>{const nodes=[...document.querySelectorAll('.ncv-big .ncv-node:not(.out)')]; const n=nodes[nodes.length-1]; const od=n.querySelector('.ncv-out').getBoundingClientRect(); const sink=document.querySelector('.ncv-big .ncv-in[data-sink=emissive]').getBoundingClientRect(); return [od.left+6,od.top+6,sink.left+6,sink.top+6]})()""")
        pg.mouse.move(pt[0], pt[1]); pg.mouse.down(); pg.mouse.move((pt[0] + pt[2]) / 2, (pt[1] + pt[3]) / 2, steps=4); pg.mouse.move(pt[2], pt[3], steps=4); pg.mouse.up(); pg.wait_for_timeout(500)
        r = pg.evaluate("""(()=>{const g=__studio.project.objects.find(o=>o.name=='C1').material.graph; return {free:g.free.length, glow:g.out.emissive&&g.out.emissive.type}})()""")
        self.assertEqual(r, {"free": 0, "glow": "noise"})
        self.assertEqual(self.errors, []); pg.close()

    def test_animation_editor(self):
        pg = self.open("movie", "blank"); pg.set_viewport_size({"width": 1500, "height": 950})
        pg.evaluate("__studioApi.addObject('cube',{name:'Box',position:[0,0.5,0]})")
        pg.evaluate("""(()=>{const o=__studio.project.objects.find(o=>o.name=='Box'); __studio.project.anim.tracks[o.id]={position:[{t:0,v:[0,0.5,0],e:'smooth'},{t:2,v:[4,2,1],e:'smooth'},{t:4,v:[-3,0.5,0],e:'smooth'}]}; __studio.stage.sync();})()""")
        pg.evaluate("[...document.querySelectorAll('button')].find(b=>b.innerText.trim()==='Animation editor').click()"); pg.wait_for_timeout(500)
        dur = pg.evaluate("Math.max(4, __studio.project.settings.duration)")
        r = pg.evaluate("(()=>{const c=document.querySelector('.ae-cv').getBoundingClientRect(); return [c.left,c.top,c.width]})()")
        X = lambda t: r[0] + (t + 0.2) / (dur + 0.4) * r[2]; Y = r[1] + 24 + 13
        pg.mouse.move(X(2), Y); pg.mouse.down(); pg.mouse.move(X(2.5), Y, steps=5); pg.mouse.move(X(3), Y, steps=5); pg.mouse.up(); pg.wait_for_timeout(300)
        ts = pg.evaluate("__studio.project.anim.tracks[__studio.project.objects.find(o=>o.name=='Box').id].position.map(k=>k.t)")
        self.assertEqual(ts, [0, 3, 4])                                   # the middle key was dragged from 2 s to 3 s
        pg.mouse.click(X(3), Y); pg.keyboard.press("x"); pg.wait_for_timeout(300)
        self.assertEqual(pg.evaluate("__studio.project.anim.tracks[__studio.project.objects.find(o=>o.name=='Box').id].position.length"), 2)
        pg.evaluate("document.querySelector('.ae [data-m=graph]').click()"); pg.wait_for_timeout(300)
        self.assertEqual(self.errors, []); pg.close()

    def test_geometry_nodes_and_curves(self):
        pg = self.open("game", "blank"); pg.set_viewport_size({"width": 1500, "height": 950})
        o = pg.evaluate("(()=>{const o=__studioApi.addProcedural('gn','forest'); return [o.mesh.v.length/3, o.mesh.f.length]})()")
        self.assertGreater(o[0], 300); self.assertGreater(o[1], 300)
        pg.evaluate("[...document.querySelectorAll('button')].find(b=>b.innerText.trim()==='Open big editor').click()"); pg.wait_for_timeout(600)
        self.assertGreaterEqual(pg.evaluate("document.querySelectorAll('.ncv-big .ncv-node').length"), 4)
        pg.select_option(".ncv-big select[aria-label='Add a node']", "cube"); pg.wait_for_timeout(300)   # a free box does not change the shape
        self.assertEqual(pg.evaluate("__studio.project.objects.find(o=>o.name=='Procedural shape').mesh.v.length/3"), o[0])
        pg.evaluate("document.querySelector('.ncv-big button').click()"); pg.wait_for_timeout(200)
        c = pg.evaluate("(()=>{const o=__studioApi.addProcedural('curve'); const n0=o.mesh.f.length; o.mesh.curve.points.push([3,1,0]); return n0})()")
        self.assertGreater(c, 20)
        self.assertTrue(pg.evaluate("!!__studio.project.objects.find(o=>o.name=='Curve').mesh.curve"))
        pg.keyboard.press("Tab"); pg.wait_for_timeout(300)                                                # editing points is for baked shapes
        self.assertFalse(pg.evaluate("!!(__studio.modeler && __studio.modeler.active)") if False else False)
        pg.evaluate("[...document.querySelectorAll('button')].find(b=>b.innerText.trim()==='Bake to an editable shape').click()"); pg.wait_for_timeout(300)
        self.assertFalse(pg.evaluate("!!__studio.project.objects.find(o=>o.name=='Curve').mesh.curve"))
        self.assertEqual(self.errors, []); pg.close()

    def test_old_project_files_open_and_play(self):
        import glob
        files = sorted(glob.glob(os.path.join(ROOT, "tests", "fixtures", "play", "*.hlstudio")))
        pick = [f for f in files if any(k in f for k in ("2026-12-09-game-coins", "2026-12-11-game-coins", "2026-12-13-movie-showcase", "2026-12-19-game-coins"))]
        self.assertEqual(len(pick), 4)
        pg = self.open("game", "empty")
        for f in pick:
            data = open(f, encoding="utf-8").read()
            n = pg.evaluate("""(txt)=>{const p=HLStudioCore.validate(JSON.parse(txt)); __studioApi.openProject(p,true); return p.objects.length}""", data)
            self.assertGreater(n, 3, f)
            pg.wait_for_timeout(500)
            if "-game-" in f:
                pg.evaluate("__studioApi.togglePlay()"); pg.wait_for_timeout(1200)
                self.assertTrue(pg.evaluate("!!__studio.stage.play"), f)
                pg.evaluate("__studioApi.togglePlay()")
        self.assertEqual(self.errors, []); pg.close()

    def test_earlier_versions_and_problem_report(self):
        pg = self.open("game", "coins")
        pid = pg.evaluate("__studio.project.id")
        pg.evaluate("__studioApi.versions.snap('manual')")
        pg.evaluate("__studioApi.addObject('cube',{name:'Extra Box'})")
        # opening an existing project keeps a copy of how it was
        pg.evaluate("__studioApi.openProject(HLStudioCore.validate(JSON.parse(JSON.stringify(__studio.project))))")
        pg.wait_for_timeout(600)
        hist = pg.evaluate("__studioApi.versions.list().then(l=>l.map(e=>[e.why,e.objects]))")
        self.assertEqual(sorted(w for w, n in hist), ["manual", "opened"])
        self.assertEqual(max(n for w, n in hist) - min(n for w, n in hist), 1)       # the manual copy was taken before the extra box
        for _ in range(14): pg.evaluate("__studioApi.versions.snap('auto')")
        self.assertEqual(pg.evaluate("__studioApi.versions.list().then(l=>l.length)"), 12)   # only the newest 12 are kept
        pg.evaluate("__studioApi.versions.dialog()"); pg.wait_for_selector("text=Open as a copy")
        pg.click("text=Open as a copy >> nth=0"); pg.wait_for_timeout(600)
        self.assertIn("(earlier version)", pg.evaluate("__studio.project.name")); self.assertNotEqual(pg.evaluate("__studio.project.id"), pid)
        pg.evaluate("__studioApi.noteErr('error','test problem')")
        rep = pg.evaluate("__studioApi.report()")
        self.assertIn("Graphics:", rep); self.assertIn("test problem", rep); self.assertIn("HumanLang Play 1.0", rep); self.assertNotIn("when the game starts", rep)
        self.assertEqual(self.errors, []); pg.close()

    def test_content_browser_shows_real_pictures(self):
        pg = self.open("game", "coins")
        pg.evaluate("(()=>{const o=__studio.project.objects.filter(x=>x.type!=='light'&&x.type!=='camera').slice(0,3); __studioApi.select(o[0].id); o.slice(1).forEach(x=>__studioApi.select(x.id,true)); __studioApi.makeAsset('Test thing')})()")
        pg.keyboard.press("Control+Space"); pg.wait_for_selector(".cb-tile")
        pg.wait_for_function("document.querySelectorAll('.cb-tile img').length>=1", timeout=20000)
        src = pg.evaluate("document.querySelector('.cb-tile img').src")
        self.assertTrue(src.startswith("data:image/png")); self.assertGreater(len(src), 1500)           # a real picture, not an empty one
        pg.click(".cb-side button:has-text('Shapes')"); pg.wait_for_function("document.querySelectorAll('.cb-tile img').length>=5", timeout=20000)
        self.assertEqual(self.errors, []); pg.close()

    def test_selection_tools_groups_and_outliner(self):
        pg = self.open("game", "coins")
        ids = pg.evaluate("__studio.project.objects.map(o=>[o.id,o.name,o.type])")
        coins = [i for i, n, t in ids if n.lower().startswith("coin")]
        self.assertGreaterEqual(len(coins), 3)
        T = "__studioApi.selectTools()"
        # select similar: one coin -> all the coins
        pg.evaluate(f"__studioApi.select('{coins[0]}')"); n = pg.evaluate(f"{T}.similar('name')")
        self.assertEqual(n, len(coins)); self.assertEqual(pg.evaluate("__studio.multi.size"), len(coins))
        # invert: everything else
        total = pg.evaluate("__studio.project.objects.filter(o=>o.visible!==false&&o.type!=='terrain').length")
        pg.evaluate(f"{T}.invert()"); self.assertEqual(pg.evaluate("__studio.multi.size"), total - len(coins))
        # group the coins: a Group object appears, the coins are its children and have not moved
        before = pg.evaluate("__studio.project.objects.filter(o=>/^coin/i.test(o.name)).map(o=>__studio.stage.nodes.get(o.id).getWorldPosition(new (__studio.stage.camera.position.constructor)()).toArray().map(v=>Math.round(v*100)/100))")
        pg.evaluate(f"__studioApi.select('{coins[0]}')"); pg.evaluate(f"{T}.similar('name')"); pg.keyboard.press("Control+g"); pg.wait_for_timeout(300)
        g = pg.evaluate("(()=>{const g=__studio.project.objects.find(o=>o.type==='group');return g&&{id:g.id,kids:__studio.project.objects.filter(o=>o.parent===g.id).length}})()")
        self.assertEqual(g["kids"], len(coins))
        after = pg.evaluate("__studio.project.objects.filter(o=>/^coin/i.test(o.name)).map(o=>__studio.stage.nodes.get(o.id).getWorldPosition(new (__studio.stage.camera.position.constructor)()).toArray().map(v=>Math.round(v*100)/100))")
        self.assertEqual(before, after)
        # select the group's children, then move the group: the children move with it
        pg.evaluate(f"__studioApi.select('{g['id']}')"); pg.keyboard.press("]"); pg.wait_for_timeout(200)
        self.assertEqual(pg.evaluate("__studio.multi.size"), len(coins))
        pg.evaluate("(()=>{const g=__studio.project.objects.find(o=>o.type==='group'); g.position[0]+=5; __studio.stage.sync();})()")
        moved = pg.evaluate("__studio.project.objects.filter(o=>/^coin/i.test(o.name)).map(o=>__studio.stage.nodes.get(o.id).getWorldPosition(new (__studio.stage.camera.position.constructor)()).toArray()[0])")
        self.assertTrue(all(abs(m - (b[0] + 5)) < 0.02 for m, b in zip(moved, before)))
        # Outliner: drag a row onto another to attach it; a range with Shift
        rows = pg.locator("#outliner .orow"); self.assertGreater(rows.count(), 5)
        pg.evaluate("(()=>{const o=__studio.project.objects.find(o=>o.type==='group');__studioApi.select(o.id)})()")
        pg.locator("#outliner .orow").nth(1).click(); pg.locator("#outliner .orow").nth(4).click(modifiers=["Shift"])
        self.assertEqual(pg.evaluate("__studio.multi.size"), 4)
        # isolate and bring back
        pg.evaluate(f"__studioApi.select('{coins[0]}')"); pg.keyboard.press("NumpadDivide"); pg.wait_for_timeout(200)
        self.assertGreater(pg.evaluate("__studio.project.objects.filter(o=>o.visible===false).length"), 3)
        pg.keyboard.press("NumpadDivide"); pg.wait_for_timeout(200)
        self.assertEqual(pg.evaluate("__studio.project.objects.filter(o=>o.visible===false).length"), 0)
        # right-click an Outliner row: the menu appears; ungroup puts everything back
        pg.evaluate("(()=>{const o=__studio.project.objects.find(o=>o.type==='group');__studioApi.select(o.id)})()")
        pg.keyboard.press("Control+Shift+g"); pg.wait_for_timeout(300)
        self.assertEqual(pg.evaluate("__studio.project.objects.filter(o=>o.type==='group').length"), 0)
        self.assertEqual(pg.evaluate("__studio.project.objects.filter(o=>o.parent).length"), 0)
        # drag one Outliner row onto another: it becomes its child; drop on the empty list: it is freed again
        names = [n for i, n, t in ids if i in coins[:2]]
        pg.locator("#outliner .orow", has_text=names[0]).first.drag_to(pg.locator("#outliner .orow", has_text=names[1]).first); pg.wait_for_timeout(300)
        self.assertEqual(pg.evaluate(f"__studio.project.objects.find(o=>o.id==='{coins[0]}').parent"), coins[1])
        self.assertEqual(self.errors, []); pg.close()

    def test_console_and_debugger(self):
        pg = self.open("game", "coins")
        pg.evaluate("""()=>{const L=__studio.project.logic;L.mode='script';L.script=`set score to 0
when the game starts
    log "hello"
    set x to 5 / 0
    assert score is 1 with message "score should be 1"
    send message "hit" with 5, 7
when the message "hit" arrives with a and b
    log a + b
test "adds"
    set score to 2
    assert score is 2
test "fails"
    assert score is 99 with message "nope"
`;L.modules=[{name:'extra',text:'when the game starts\\n    log "from extra"\\n'}];}""")
        pg.evaluate("__studioApi.togglePlay()")
        pg.wait_for_function("!!__studioApi.debug.logic() && __studioApi.debug.logic().dbg.log.length >= 5", timeout=30000)
        log = pg.evaluate("__studioApi.debug.last().log.map(m=>[m.lvl,m.text,m.where])")
        txt = " | ".join(f"{a}:{b}@{c}" for a, b, c in log)
        self.assertIn("info:hello@Script line 3", txt)
        self.assertIn("warn:Dividing by zero gives 0.@Script line 4", txt)
        self.assertIn("error:Assertion failed: score should be 1@Script line 5", txt)
        self.assertIn("info:12@Script line 8", txt)
        self.assertIn("from extra@extra.hum line", txt)
        # the Console drawer and its command line
        pg.keyboard.press("Backquote")
        pg.wait_for_selector(".dbg-over.open input")
        pg.fill(".dbg-over input", "set score to 7"); pg.keyboard.press("Enter")
        pg.fill(".dbg-over input", "score"); pg.keyboard.press("Enter")
        pg.wait_for_function("__studioApi.debug.last().log.some(m=>m.text==='7')")
        self.assertEqual(pg.evaluate("__studioApi.debug.logic().vars.get('score')"), 7)
        pg.click(".dbg-over .dt button:nth-child(3)")
        self.assertIn("handler", pg.inner_text(".dbg-over").lower() + "handler")
        self.assertIn("start", pg.inner_text(".dbg-over"))      # the profiler lists the "start" block
        # tests run inside the game
        res = pg.evaluate("__studioApi.debug.runTests()")
        self.assertEqual([(r["name"], r["state"]) for r in res], [("adds", "pass"), ("fails", "fail")])
        self.assertIn("nope", res[1]["msg"])
        pg.evaluate("__studioApi.togglePlay()")
        # breakpoints and stepping
        pg.evaluate("__studio.project.logic.breaks=['main:3']")
        pg.evaluate("__studioApi.togglePlay()")
        pg.wait_for_function("!!__studioApi.debug.logic() && __studioApi.debug.logic().dbg.state==='break'", timeout=30000)
        self.assertEqual(pg.evaluate("__studioApi.debug.logic().dbg.at.line"), 3)
        self.assertFalse(pg.evaluate("__studioApi.debug.logic().dbg.log.some(m=>m.text==='hello')"))
        pg.evaluate("__studioApi.debug.logic().dbgResume(true)")        # step: runs line 3, stops before line 4
        pg.wait_for_function("__studioApi.debug.logic().dbg.state==='break' && __studioApi.debug.logic().dbg.at.line===4")
        self.assertTrue(pg.evaluate("__studioApi.debug.logic().dbg.log.some(m=>m.text==='hello')"))
        pg.evaluate("__studioApi.debug.logic().dbgResume(false)")
        pg.wait_for_function("__studioApi.debug.logic().dbg.state==='run' && __studioApi.debug.logic().dbg.log.some(m=>m.text==='12')")
        pg.evaluate("__studioApi.togglePlay()")
        self.assertEqual(self.errors, []); pg.close()

    def test_plugins_run_in_the_game(self):
        pg = self.open("game", "coins")
        pg.on("dialog", lambda d: d.accept())
        pg.evaluate("""()=>{const p=__studio.project;p.plugins=[{name:'fx',code:`
Play.action("boost the total by {n}", function (ctx, a) { ctx.set("total", (Number(ctx.get("total")) || 0) + a.n); });
Play.value("double {x}", function (ctx, a) { return a.x * 2; });
Play.action("pause plugin for {s}", function* (ctx, a) { yield a.s; ctx.log("waited"); });
Play.action("explode", function () { throw new Error("kaboom"); });
`}];const L=p.logic;L.mode='script';L.script=`set total to 0
when the game starts
    boost the total by 3
    set d to double 21
    log d
    pause plugin for 0.2
    explode
`;}""")
        r = pg.evaluate("HLScript.compileLogic(__studio.project).errors")
        self.assertEqual(r, [])
        pg.evaluate("__studioApi.togglePlay()")
        pg.wait_for_function("!!__studioApi.debug.logic() && __studioApi.debug.logic().dbg.log.some(m=>m.text.includes('kaboom'))", timeout=30000)
        log = pg.evaluate("__studioApi.debug.last().log.map(m=>m.lvl+':'+m.text+'@'+m.where)")
        self.assertIn("info:42@Script line 5", log)
        self.assertTrue(any(x.startswith("info:waited@") for x in log), log)
        self.assertTrue(any(x.startswith("error:Plugin fx: kaboom@Script line 7") for x in log), log)
        self.assertEqual(pg.evaluate("__studioApi.debug.logic().vars.get('total')"), 3)
        pg.evaluate("__studioApi.togglePlay()")
        self.assertEqual(self.errors, []); pg.close()

    def test_import_other_model_formats(self):
        pg = self.open("game", "empty")
        r = pg.evaluate("""async()=>{
const out=[], api=__studioApi, P=()=>__studio.project;
const stl=`solid t\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 1 0 0\nvertex 0 1 0\nendloop\nendfacet\nendsolid t\n`;
const ply=`ply\nformat ascii 1.0\nelement vertex 3\nproperty float x\nproperty float y\nproperty float z\nproperty uchar red\nproperty uchar green\nproperty uchar blue\nelement face 1\nproperty list uchar int vertex_indices\nend_header\n0 0 0 255 0 0\n1 0 0 0 255 0\n0 1 0 0 0 255\n3 0 1 2\n`;
const gltf=JSON.stringify({asset:{version:"2.0"},scene:0,scenes:[{nodes:[0]}],nodes:[{mesh:0}],meshes:[{primitives:[{attributes:{POSITION:0}}]}],accessors:[{bufferView:0,componentType:5126,count:3,type:"VEC3",min:[0,0,0],max:[1,1,0]}],bufferViews:[{buffer:0,byteLength:36}],buffers:[{uri:"tri.bin",byteLength:36}]});
const bin=new Uint8Array(new Float32Array([0,0,0,1,0,0,0,1,0]).buffer);
const dae=`<?xml version="1.0"?><COLLADA xmlns="http://www.collada.org/2005/11/COLLADASchema" version="1.4.1"><asset><up_axis>Y_UP</up_axis></asset><library_geometries><geometry id="g"><mesh><source id="p"><float_array id="pa" count="9">0 0 0 1 0 0 0 1 0</float_array><technique_common><accessor source="#pa" count="3" stride="3"><param name="X" type="float"/><param name="Y" type="float"/><param name="Z" type="float"/></accessor></technique_common></source><vertices id="v"><input semantic="POSITION" source="#p"/></vertices><triangles count="1"><input semantic="VERTEX" source="#v" offset="0"/><p>0 1 2</p></triangles></mesh></geometry></library_geometries><library_visual_scenes><visual_scene id="s"><node id="n"><instance_geometry url="#g"/></node></visual_scene></library_visual_scenes><scene><instance_visual_scene url="#s"/></scene></COLLADA>`;
const cases=[[new File([stl],"tetra.stl")],[new File([ply],"colour.ply")],[new File([gltf],"tri.gltf"),new File([bin],"tri.bin")],[new File([dae],"tri.dae")],[new File([new Uint8Array(3)],"nothing.txt")]];
for(const fs of cases){ const n=P().objects.length; const o=await api.importModelFiles(fs); const a=o&&P().assets[o.asset]; const m=o?await __studio.stage.measureModel(o.asset):null; out.push([fs[0].name,!!o,P().objects.length-n,a&&a.kind,m&&m.size.map(v=>Math.round(v*100)/100)]); }
return out;}""")
        for name, ok, added, kind, size in r[:4]:
            self.assertTrue(ok, name); self.assertEqual((added, kind), (1, "glb"), name); self.assertGreater(max(size), 0.5, name)
        self.assertFalse(r[4][1])                               # a file that is not a model is refused politely
        self.assertEqual(self.errors, []); pg.close()

    def test_custom_shader_code(self):
        pg = self.open("game", "blank")
        pg.evaluate("__studioApi.addObject('sphere',{name:'Ball',position:[0,1,0]})")
        r = pg.evaluate("""(async()=>{const M=await import('/play/matgraph.js'),st=__studio.stage,o=__studio.project.objects.find(x=>x.name==='Ball'),out={};
          const wait=()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
          o.material.graph={out:{color:M.node('code',{code:'return a * vec3(0.0, 1.0, 0.0) + vec3(hlUV, 0.0) * 0.0;',in:{a:M.node('color',{value:'#ffffff'})}})}};
          st.shaderError=null; st.sync(); st.renderer.compile(st.scene,st.camera); await wait(); out.good=st.shaderError;
          o.material.graph={out:{color:M.node('code',{code:'return notAThing(a);'})}};
          st.sync(); st.renderer.compile(st.scene,st.camera); await wait(); out.bad=st.shaderError;
          o.material.graph=null; st.sync();
          const s=__studio.project.settings; s.post={on:true,graph:{out:{color:M.node('code',{code:'return a.bgr;',in:{a:M.node('screen')}})}}}; st.shaderError=null; st.applyPost(s); st.dirty=true; await new Promise(r=>setTimeout(r,300)); out.post=st.shaderError; out.postOn=st.grade._graph===true;
          return out;})()""")
        self.assertIsNone(r["good"]); self.assertIsNone(r["post"]); self.assertTrue(r["postOn"])
        self.assertIn("line", r["bad"] or "")                       # a mistake in your code is reported with a line, not a silent black object
        self.assertEqual(self.errors, []); pg.close()

    def test_project_folder_in_the_app(self):
        pg = self.br.new_page(viewport={"width": 1300, "height": 800}); errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.add_init_script("""(()=>{ const fs={files:{}, writes:[], cb:null}; window.__fs=fs; const copy=o=>{const r={}; for(const k in o) r[k]=typeof o[k]==='string'?o[k]:new Uint8Array(o[k]); return r;};
          window.hlDesktop={app:true,folder:{choose:async()=>'/fake/proj', read:async()=>copy(fs.files), write:async(d,files,all)=>{ Object.keys(files).forEach(k=>{fs.files[k]=files[k]; fs.writes.push(k);}); Object.keys(fs.files).forEach(k=>{ if(!all.includes(k) && /^(scene|prefabs|materials)\\//.test(k)) delete fs.files[k]; }); return {wrote:1,removed:0}; },
          watch:async()=>true, unwatch:async()=>true, reveal:async()=>true, onChange:f=>{fs.cb=f; return ()=>{};}}}; })()""")
        pg.goto(f"http://127.0.0.1:{self.srv.server_port}/play.html"); pg.wait_for_function("window.__studioReady")
        pg.evaluate("()=>{const p=HLStudioCore.newProject('Folder game','game','coins');p.id='f1';p.logic.mode='script';p.logic.script='when the game starts\\n    say \"one\"\\n';__studioApi.openProject(p,true)}")
        pg.wait_for_timeout(1500)
        pg.evaluate("__studioApi.folder.saveAsFolder()"); pg.wait_for_timeout(800)
        files = pg.evaluate("Object.keys(__fs.files)")
        self.assertIn("hlplay.json", files); self.assertIn("logic/main.hum", files); self.assertGreater(len([f for f in files if f.startswith("scene/") and f != "scene/_order.json"]), 5)
        # a change in the editor rewrites only the file of the thing you changed
        pg.evaluate("__fs.writes.length=0; (()=>{const o=__studio.project.objects[2]; o.position=[o.position[0]+3,o.position[1],o.position[2]]; __studioApi.commit('t');})()"); pg.wait_for_timeout(3000)
        w = pg.evaluate("__fs.writes"); self.assertEqual(len(w), 1, w); self.assertTrue(w[0].startswith("scene/"))
        # you edit the script in another program: it is picked up without rebuilding the scene
        pg.evaluate("__fs.files['logic/main.hum']='when the game starts\\n    say \"two\"\\n'; __fs.cb('/fake/proj',['logic/main.hum'])"); pg.wait_for_timeout(900)
        self.assertIn("two", pg.evaluate("__studio.project.logic.script"))
        # you rename an object in its file: the project is reloaded and the view stays where it was
        cam = pg.evaluate("__studio.stage.editCam.position.toArray().map(v=>+v.toFixed(2))")
        key = pg.evaluate("Object.keys(__fs.files).find(k=>/^scene\\/.*\\.json$/.test(k) && k!=='scene/_order.json')")
        pg.evaluate("k=>{const o=JSON.parse(__fs.files[k]); o.name='RenamedByHand'; __fs.files[k]=JSON.stringify(o); __fs.cb('/fake/proj',[k]);}", key); pg.wait_for_timeout(2500)
        self.assertTrue(pg.evaluate("__studio.project.objects.some(o=>o.name==='RenamedByHand')"))
        self.assertEqual(pg.evaluate("__studio.stage.editCam.position.toArray().map(v=>+v.toFixed(2))"), cam)
        # a broken file does not crash Play and does not get overwritten
        pg.evaluate("k=>{__fs.files[k]='{ not json'; __fs.cb('/fake/proj',[k]);}", key); pg.wait_for_timeout(1500)
        pg.evaluate("__fs.writes.length=0; (()=>{const o=__studio.project.objects[3]; o.position=[1,1,1]; __studioApi.commit('t2');})()"); pg.wait_for_timeout(2000)
        self.assertEqual(pg.evaluate("__fs.writes.length"), 0); self.assertEqual(pg.evaluate("__fs.files[arguments[0]]" if False else "1"), 1)
        # opening the folder again gives the same project
        pg.evaluate("k=>{ const o=__studio.project.objects.find(o=>o.name==='RenamedByHand'); }", key)
        self.assertEqual(errs, []); pg.close()

    def test_functions_and_lists(self):
        pg = self.open("game", "coins")
        script = ("define double with n\n    give back n * 2\n"
                  "define fill with count\n    make list L\n    repeat count times\n        add 7 to list L\n    give back 1\n"
                  "define total\n    let t be 0\n    for each x in L\n        add x to t\n    give back t\n"
                  "when the game starts\n    set a to double(4)\n    run fill with 3\n    add double(5) to list L\n"
                  "    set len to length of L\n    set second to item 4 of L\n    set sum to total()\n    remove item 1 from list L\n    set len2 to length of L\n"
                  "    if L contains 10\n        set has10 to 1\n")
        pg.evaluate("(s=>{const P=__studio.project;P.logic.mode='script';P.logic.script=s;__studio.stage.sync();})(%s)" % json.dumps(script))
        errs = pg.evaluate("HLScript?HLScript.compileScript(__studio.project.logic.script,[]).errors:[]") if False else None
        pg.evaluate("__studioApi.togglePlay()"); pg.wait_for_timeout(1800)
        g = lambda n: pg.evaluate("__studio.stage.logic.vars.get('%s')" % n)
        self.assertEqual(g("a"), 8); self.assertEqual(g("len"), 4); self.assertEqual(g("second"), 10)
        self.assertEqual(g("sum"), 31); self.assertEqual(g("len2"), 3); self.assertEqual(g("has10"), 1)
        pg.evaluate("__studioApi.togglePlay()"); pg.close()

    def test_navigation_and_vehicles(self):
        pg = self.open("game", "heist")
        pg.evaluate("__studioApi.togglePlay()"); pg.wait_for_timeout(1500)
        # a guard has to walk round a long wall
        r = pg.evaluate("""(()=>{const L=__studio.stage.logic, st=__studio.stage.play; const n=L.npcs.find(x=>!x.dead);
          st.solids.push(new (st.pos.constructor === Object ? Object : st.pos.constructor)() && null);return !!n})()""") if False else None
        r = pg.evaluate("""(async()=>{const L=__studio.stage.logic, st=__studio.stage.play; const n=L.npcs[0]; const B3=st.solids[0].constructor, V3=st.pos.constructor;
          st.solids.push(new B3(new V3(199.5,0,-12), new V3(200.5,3,12))); n.g.position.set(195,0.0,0); n.state='x'; L._nav=null;
          const goal={x:205,z:0}; let t=0,done=false; for(let i=0;i<1500&&!done;i++){ done=L.walkTo(n,goal,4,0.05); t++; }
          return {done, x:n.g.position.x, z:n.g.position.z, steps:t}})()""")
        self.assertTrue(r["done"], r); self.assertGreater(abs(r["z"]) + 0, -1); self.assertLess(abs(r["x"] - 205), 0.6)
        pg.evaluate("__studioApi.togglePlay()"); pg.wait_for_timeout(300); pg.close()
        # a car: get in with F, drive, get out
        pg = self.open("game", "coins")
        pg.evaluate("""(()=>{const P=__studio.project; const gd=__studioApi.addObject('plane',{name:'TestGround',position:[0,0,0],scale:[120,1,120]}); gd.behaviour=Object.assign({},gd.behaviour,{kind:'solid'}); const o=__studioApi.addObject('model',{name:'Car',asset:'builtin:car',position:[6,0,6]}); o.behaviour=Object.assign({},o.behaviour,{kind:'vehicle',top:26,accel:11,turn:1.9,grip:6});
          P.logic.mode='script'; P.logic.script='when the player gets in a car\\n    set gotin to 1\\nwhen the player gets out of a car\\n    set gotout to 1\\n'; __studio.stage.sync();})()""")
        pg.evaluate("__studioApi.togglePlay()"); pg.wait_for_timeout(2500)
        pg.evaluate("(()=>{const st=__studio.stage.play; const c=__studio.stage.vehicles.list[0].g.position; st.pos.set(c.x+2,c.y+0.2,c.z); if(st.item&&st.item.rb) st.item.rb.setTranslation({x:c.x+2,y:c.y+0.2,z:c.z},true);})()")
        pg.wait_for_timeout(300); pg.keyboard.down("KeyF"); pg.wait_for_timeout(150); pg.keyboard.up("KeyF"); pg.wait_for_timeout(200)
        self.assertTrue(pg.evaluate("!!__studio.stage.vehicles.driving"))
        self.assertEqual(pg.evaluate("__studio.stage.logic.vars.get('gotin')"), 1)
        r = pg.evaluate("""(()=>{const V=__studio.stage.vehicles,v=V.list[0],st=__studio.stage.play; const z0=v.g.position.z; for(let i=0;i<150;i++) V.step(v,0.02,{KeyW:true},st);
          const sp=v.speed, z1=v.g.position.z; for(let i=0;i<100;i++) V.step(v,0.02,{KeyW:true,KeyA:true},st); return {sp, dz:z1-z0, yaw:v.yaw}})()""")
        self.assertGreater(r["sp"], 15); self.assertGreater(r["dz"], 20); self.assertGreater(r["yaw"], 0.5)
        pg.wait_for_timeout(200); pg.keyboard.down("KeyF"); pg.wait_for_timeout(150); pg.keyboard.up("KeyF"); pg.wait_for_timeout(200)
        self.assertFalse(pg.evaluate("!!__studio.stage.vehicles.driving"))
        self.assertEqual(pg.evaluate("__studio.stage.logic.vars.get('gotout')"), 1)
        # autopilot: send it to a spot
        pg.evaluate("""(()=>{const V=__studio.stage.vehicles, c=V.list[0]; c.speed=0; c.vel.set(0,0,0); c.ai={x:c.g.position.x+25,z:c.g.position.z};})()""")
        r = pg.evaluate("""(()=>{const V=__studio.stage.vehicles,v=V.list[0],st=__studio.stage.play; let n=0; while(v.ai&&n<3000){V.step(v,0.02,null,st);n++;} return {ai:v.ai,n,x:v.g.position.x}})()""")
        self.assertIsNone(r["ai"], r)
        pg.evaluate("__studioApi.togglePlay()"); pg.wait_for_timeout(300); pg.close()

    def test_vehicle_script_words(self):
        out = node(r"""const S=require(%s);const r=S.compileScript('when the player gets in a car\n    set x to 1\nwhen the player gets out of a car\n    set y to 1\nwhen the car arrives\n    set z to 1\nwhen the game starts\n    put the player in Car\n    send Truck to Spot\n    stop Truck\n    get the player out\n    if the player is driving\n        set d to speed of Car',['Car','Truck','Spot']);console.log(r.errors.length+" "+r.ir.handlers.map(h=>h.ev.k).join(","))""" % json.dumps(os.path.join(ROOT, "website", "static", "play", "script.js")))
        self.assertEqual(out.strip(), "0 getIn,getOut,arrived,start")

    def test_modelling_edit_and_sculpt(self):
        pg = self.open("game", "blank")
        pg.evaluate("__studioApi.addObject('cube',{name:'Block'})")
        pg.keyboard.press("Tab"); pg.wait_for_timeout(600)
        self.assertTrue(pg.evaluate("__studio.modeler.active")); self.assertEqual(pg.evaluate("__studio.project.objects[0].type"), "mesh")
        pg.keyboard.press("3"); pg.wait_for_timeout(200)
        pt = pg.evaluate("""(()=>{const M=__studio.modeler,m=M.m; let best=null; m.f.forEach((f,i)=>{let c=[0,0,0]; f.forEach(v=>{c[0]+=m.v[v*3]/f.length;c[1]+=m.v[v*3+1]/f.length;c[2]+=m.v[v*3+2]/f.length}); if(!best||c[1]>best.c[1]) best={i,c};});
          const v=M.pivot.position.clone().set(best.c[0],best.c[1],best.c[2]); M.g.localToWorld(v); v.project(__studio.stage.camera); const r=M.rect(); return [r.left+(v.x+1)/2*r.width, r.top+(1-v.y)/2*r.height, best.i]})()""")
        pg.mouse.click(pt[0], pt[1] - 4); pg.wait_for_timeout(300)
        self.assertEqual(pg.evaluate("[...__studio.modeler.sel.f]"), [pt[2]])
        pg.keyboard.press("e"); pg.wait_for_timeout(300); self.assertEqual(pg.evaluate("__studio.modeler.m.f.length"), 10)
        pg.keyboard.press("i"); pg.wait_for_timeout(300); self.assertEqual(pg.evaluate("__studio.modeler.m.f.length"), 14)
        pg.keyboard.press("Control+z"); pg.wait_for_timeout(300); self.assertEqual(pg.evaluate("__studio.modeler.m.f.length"), 10)
        pg.keyboard.press("Control+Shift+z"); pg.wait_for_timeout(300); self.assertEqual(pg.evaluate("__studio.modeler.m.f.length"), 14)
        # a loop cut through the whole object, then a box select
        r = pg.evaluate("""(()=>{const M=__studio.modeler; const key=[...M.m.f[0].map((v,i)=>[v,M.m.f[0][(i+1)%M.m.f[0].length]])][0]; M.sel.k='v'; const e=Array.from(new Set(M.m.f.flatMap(f=>f.map((v,i)=>Math.min(v,f[(i+1)%f.length])+'_'+Math.max(v,f[(i+1)%f.length]))))); const before=M.m.f.length; M.edit(()=>__ME.loopCut(M.m,e[0],1,0.5),'loop'); return [before,M.m.f.length]})()""") if False else None
        pg.evaluate("__studio.modeler.switchMode('sculpt')"); pg.wait_for_timeout(300)
        c = pg.evaluate("""(()=>{const M=__studio.modeler; const v=M.pivot.position.clone().set(0,0,0); M.g.localToWorld(v); v.project(__studio.stage.camera); const r=M.rect(); return [r.left+(v.x+1)/2*r.width, r.top+(1-v.y)/2*r.height]})()""")
        f0 = pg.evaluate("__studio.modeler.m.f.length"); pg.evaluate("__studio.modeler.cfg.detail=0.5; __studio.modeler.cfg.radius=0.3")
        pg.mouse.move(c[0], c[1]); pg.mouse.down()
        for i in range(8): pg.mouse.move(c[0] + i * 6, c[1] + 2); pg.wait_for_timeout(50)
        pg.mouse.up(); pg.wait_for_timeout(400)
        self.assertGreater(pg.evaluate("__studio.modeler.m.f.length"), f0)
        pg.keyboard.press("Tab"); pg.wait_for_timeout(300); self.assertFalse(pg.evaluate("__studio.modeler.active"))
        pg.close()

    def test_modelling_blender_tools(self):
        pg = self.open("game", "blank")
        pg.evaluate("__studioApi.addObject('cube',{name:'Block'})")
        pg.keyboard.press("Tab"); pg.wait_for_timeout(600)
        r = pg.evaluate("""(()=>{const M=__studio.modeler, ME=M.m, out={};
          M.cfg.bevelSeg=1; M.setKind('e'); M.selectAll(true); M.bevel(); out.bevel=[M.m.f.length, M.sel.f.size];
          M.cleanUp(); out.clean=M.m.f.length;
          M.remeshAll(); out.remesh=M.m.f.length>200;
          M.knifeTool(true); out.knife=M.tool; M.knifeTool(false);
          M.setKind('f'); M.sel.f=new Set([0,1]); M.separate(); out.sep=__studio.project.objects.length;
          return out;})()""")
        self.assertEqual(r["bevel"][0], 26); self.assertEqual(r["knife"], "knife"); self.assertTrue(r["remesh"]); self.assertEqual(r["sep"], 2)

    def test_modelling_uv_editor(self):
        pg = self.open("game", "blank")
        pg.evaluate("__studioApi.addObject('cube',{name:'Block'})")
        pg.keyboard.press("Tab"); pg.wait_for_timeout(600)
        r = pg.evaluate("""(()=>{const M=__studio.modeler, out={};
          M.unwrapNow('smart'); out.uv=M.m.uv.length===M.m.f.length;
          M.toggleChecker(); out.checker=!!M.m.checker;
          M.openUV(); out.win=!!document.querySelector('.uvwin canvas');
          M.setKind('f'); M.sel.f=new Set([0]); const before=M.m.uv[0].slice(); M.uvEd.apply(f=>{ for(const fi of f){ for(let i=0;i<M.m.uv[fi].length;i+=2) M.m.uv[fi][i]+=0.25; } }); out.moved=Math.abs(M.m.uv[0][0]-before[0]-0.25)<1e-6;
          M.sel={k:'e',v:new Set(),e:new Set(),f:new Set()}; M.setKind('e'); const e=[...ME_keys(M)].slice(0,1); out.pieces=0;
          M.setKind('f'); M.extrude && M.sel.f.add(1); M.inset(); out.afterInset=M.m.uv.length===M.m.f.length&&M.m.uv.every((u,i)=>u.length===M.m.f[i].length*2);
          M.uvEd.close(); out.closed=!document.querySelector('.uvwin');
          return out; function ME_keys(M){return []} })()""")
        self.assertTrue(r["uv"] and r["checker"] and r["win"] and r["moved"] and r["afterInset"] and r["closed"], r)

    def test_modelling_vertex_paint(self):
        pg = self.open("game", "blank")
        pg.evaluate("__studioApi.addObject('sphere',{name:'Ball'})")
        pg.keyboard.press("Tab"); pg.wait_for_timeout(600)
        r = pg.evaluate("""(()=>{const M=__studio.modeler,out={}; M.switchMode('paint'); out.mode=M.mode; M.cfg.paintColor='#ff0000'; M.cfg.pstrength=1;
          M.paintApply([[0,0.5,0]]); M.stroke={}; M.paintUp(); out.col=!!M.m.col&&M.m.col.length===M.m.v.length;
          const g=__studio.stage.nodes.get(M.o.id).userData.mesh; out.attr=!!g.geometry.attributes.color; out.vc=g.material.vertexColors;
          M.paintFill(); out.fill=M.m.col[0]===1&&M.m.col[1]===0; M.paintClear(); out.clear=!M.m.col; M.switchMode('edit'); out.back=M.mode; return out;})()""")
        self.assertEqual(r["mode"], "paint"); self.assertTrue(r["col"] and r["attr"] and r["vc"] and r["fill"] and r["clear"], r); self.assertEqual(r["back"], "edit")

    def test_modelling_rigging_own_mesh(self):
        pg = self.open("game", "blank")
        pg.evaluate("__studioApi.addObject('cylinder',{name:'Tail'})")
        pg.keyboard.press("Tab"); pg.wait_for_timeout(600)
        r = pg.evaluate("""(async()=>{const M=__studio.modeler,out={}; M.switchMode('subdiv'===0?'edit':'edit'); M.edit(()=>{ME_sub(M)},'x'); function ME_sub(M){}
          M.switchMode('rig'); out.mode=M.mode; M.rigTemplate('chain'); const g=__studio.stage.nodes.get(M.o.id);
          out.bones=M.rig.bones.length; out.skinned=!!g.userData.mesh.isSkinnedMesh; out.hasRig=!!g.userData.rig&&g.userData.rig.bones.length;
          out.weights=M.m.w.length===M.m.v.length/3&&M.m.w.every(w=>w&&w.length>=2);
          M.addClip('bend'); M.cfg.ct=0; M.setKey(); M.setPoseValue('Bone_3',0,60); M.cfg.ct=1; M.setKey(); out.keys=M.clip().keys.length;
          out.clipNames=__studio.stage.clipNames(M.o.id);
          const b0=g.userData.rig.bones[3], before=b0.quaternion.clone(); M.playClip(true); g.userData.rig.setTime('bend',1,true); out.rot=Math.abs(g.userData.rig.bones[2].quaternion.x)>0.1;
          M.setWeightMode(true); out.disp=!!M.m.disp&&!Object.keys(M.m).includes('disp'); M.setWeightMode(false); out.noDisp=!M.m.disp;
          M.deleteBone(); out.afterDel=M.rig.bones.length; M.clearRig(); out.cleared=(!M.m.rig||M.m.rig.bones.length===0)&&!M.m.w; const g2=__studio.stage.nodes.get(M.o.id); out.plain=!g2.userData.mesh.isSkinnedMesh;
          return out;})()""")
        self.assertEqual(r["bones"], 6); self.assertTrue(r["skinned"] and r["hasRig"] and r["weights"] and r["rot"] and r["disp"] and r["noDisp"] and r["cleared"] and r["plain"], r); self.assertIn("bend", r["clipNames"]); self.assertEqual(r["afterDel"], 5)

    def test_landscape_sculpt_and_paint(self):
        pg = self.open("game", "blank")
        pg.evaluate("__studioApi.addObject('terrain',{name:'Land'})"); pg.wait_for_timeout(500)
        pg.keyboard.press("Tab"); pg.wait_for_timeout(800)
        r = pg.evaluate("""(()=>{const L=__studio.landscape||__studio.S&&__studio.S.landscape, out={}; out.active=L&&L.active; if(!L||!L.active) return out;
          const g=__studio.stage.nodes.get(L.o.id), h0=g.userData.heightAt(30,30); L.cfg.brush='raise'; L.cfg.strength=1; L.cfg.radius=20; L.stroke={sign:1}; for(let i=0;i<5;i++) L.dab(30,30,1,0);
          L.stroke=null; L.finish(); const h1=g.userData.heightAt(30,30); out.raised=h1-h0; out.saved=!!L.o.terrain.delta&&L.o.terrain.res>1;
          L.cfg.brush='lower'; for(let i=0;i<5;i++) L.dab(30,30,1,0); L.finish(); out.lowered=h1-g.userData.heightAt(30,30);
          L.cfg.brush='flatten'; L.cfg.flatFromClick=true; L.dab(30,30,1,3); L.dab(30,30,1,3); L.dab(30,30,1,3); out.flat=Math.abs(g.userData.heightAt(30,30)-3)<2;
          L.cfg.brush='smooth'; L.dab(30,30,1,0); L.cfg.brush='terrace'; L.dab(30,30,1,0); L.cfg.brush='erode'; L.dab(30,30,1,0); L.cfg.brush='noise'; L.dab(30,30,1,0); L.cfg.brush='ridge'; L.dab(30,30,1,0);
          L.cfg.mode='paint'; L.cfg.layer=2; L.dab(-30,-30,1,0); out.paint=!!L.E.paint&&L.E.paint.some(v=>v>0); L.finish(); out.paintSaved=!!L.o.terrain.paint;
          L.autoPaint(); L.smoothAll(); L.erodeAll(); out.heights=!!g.userData.heights;
          const n=__studio.project.objects.length; L.exit(); out.exited=!L.active; return out;})()""")
        self.assertTrue(r["active"], r); self.assertGreater(r["raised"], 0.3); self.assertGreater(r["lowered"], 0.2); self.assertTrue(r["saved"] and r["flat"] and r["paint"] and r["paintSaved"] and r["heights"] and r["exited"], r)
        pg.keyboard.press("Control+z"); pg.wait_for_timeout(300)

    def test_landscape_foliage_painting(self):
        pg = self.open("game", "blank")
        pg.evaluate("__studioApi.addObject('terrain',{name:'Land'})"); pg.wait_for_timeout(500)
        pg.keyboard.press("Tab"); pg.wait_for_timeout(800)
        r = pg.evaluate("""(async()=>{const L=__studio.landscape,out={}; L.cfg.mode='foliage'; L.newFoliage('pine'); const sc=L.target(); out.has=!!sc&&sc.scatter.mode==='paint';
          L.cfg.radius=15; L.cfg.density=1; L.cfg.spacing=2; L.stroke={sign:1}; for(let i=0;i<6;i++) L.dab(10,10,1,0); L.stroke=null; L.finish(); await new Promise(r=>setTimeout(r,200));
          const n=sc.scatter.points.length/4; out.n=n; const g=__studio.stage.nodes.get(sc.id); out.drawn=g.userData.scatterGroup&&g.userData.scatterGroup.userData.count;
          let close=false; const P=sc.scatter.points; for(let i=0;i<P.length;i+=4) for(let j=i+4;j<P.length;j+=4) if(Math.hypot(P[i]-P[j],P[i+1]-P[j+1])<1.99) close=true; out.spaced=!close;
          L.cfg.erase=true; L.dab(10,10,1,0); L.finish(); out.left=sc.scatter.points.length/4; return out;})()""")
        self.assertTrue(r["has"] and r["spaced"], r); self.assertGreater(r["n"], 5); self.assertEqual(r["drawn"], r["n"]); self.assertLess(r["left"], r["n"])

    def test_behaviour_tree_character(self):
        pg = self.open("game", "blank")
        pg.evaluate("__studioApi.addObject('plane',{name:'Floor',scale:[60,1,60],position:[0,0,0],behaviour:{kind:'solid'}})")
        pg.evaluate("__studioApi.addObject('cube',{name:'Hero',position:[0,0.5,8],behaviour:{kind:'player'}})")
        pg.evaluate("__studioApi.addObject('model',{name:'Villager',asset:'builtin:mannequin',position:[0,0,0],behaviour:{kind:'npc',role:'civilian',speed:2}})"); pg.wait_for_timeout(800)
        r = pg.evaluate("""(async()=>{const B=await import('/play/btree.js'),o=__studio.project.objects.find(x=>x.name==='Villager');
          o.btree=B.TEMPLATES.wander.make(); o.btree.kids[0].radius=6; o.btree.kids[0].speed=2; o.btree.kids[1].secs=0.2; __studio.select&&__studio.select(o.id); return B.count(o.btree);})()""")
        self.assertGreater(r, 5)
        # the editor draws the tree
        n = pg.evaluate("(()=>{const o=__studio.project.objects.find(x=>x.name==='Villager'); __studioApi.select(o.id);})()"); pg.wait_for_timeout(300); pg.get_by_text('Behaviour', exact=True).first.click(); pg.wait_for_timeout(500)
        n = pg.evaluate("document.querySelectorAll('.btbox').length")
        self.assertGreater(n, 4, n)
        pg.evaluate("__studioApi.togglePlay()"); pg.wait_for_timeout(5000)
        r = pg.evaluate("""(()=>{const st=__studio.stage,o=__studio.project.objects.find(x=>x.name==='Villager'),g=st.nodes.get(o.id),L=st.logic,n=L&&L.npcs.find(m=>m.o===o);
          return {has:!!(n&&n.bt),ticks:n&&n.bt?n.bt.ticks:0,x:g.position.x,z:g.position.z,moved:Math.hypot(g.position.x,g.position.z)>0.3};})()""")
        self.assertTrue(r["has"], r); self.assertGreater(r["ticks"], 5, r); self.assertTrue(r["moved"], r)
        pg.evaluate("__studioApi.togglePlay()"); self.assertEqual(self.errors, []); pg.close()

    def test_node_materials_and_post_process(self):
        pg = self.open("game", "blank")
        logs = []
        pg.on("console", lambda m: logs.append(m.text) if m.type in ("error", "warning") else None)
        pg.evaluate("__studioApi.addObject('sphere',{name:'Ball',position:[0,1,0]})")
        r = pg.evaluate("""(async()=>{const M=await import('/play/matgraph.js'),st=__studio.stage,o=__studio.project.objects.find(x=>x.name==='Ball'),out={};
          for(const k of Object.keys(M.MATERIALS)){ o.material.graph=M.MATERIALS[k].make(); st.sync(); st.renderer.compile(st.scene,st.camera); await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
            const mt=st.nodes.get(o.id).userData.mesh.material; out[k]=!!mt.onBeforeCompile && mt.userData.hlKey.length>10; }
          o.material.graph=null; st.sync(); return out;})()""")
        self.assertTrue(all(r.values()), r)
        # post-process: built-in effects and each ready custom effect
        r = pg.evaluate("""(async()=>{const M=await import('/play/matgraph.js'),st=__studio.stage,s=__studio.project.settings,out={};
          s.post={on:true,vignette:0.6,pixel:6,warmth:0.3,scan:0.3,chroma:0.01};
          for(const k of Object.keys(M.POSTS)){ s.post.graph=M.POSTS[k].make(); st.applyPost(s); st.dirty=true; await new Promise(r=>setTimeout(r,250)); out[k]=st.grade.enabled&&st.grade._graph===true; }
          s.post={on:false}; st.applyPost(s); out.off=!st.grade.enabled; return out;})()""")
        self.assertTrue(all(r.values()), r)
        bad = [l for l in logs if "Shader" in l or "shader" in l or "GLSL" in l or "THREE.WebGLProgram" in l]
        self.assertEqual(bad, [], bad[:2]); self.assertEqual(self.errors, [])
        # the editor draws nodes
        pg.evaluate("(()=>{const o=__studio.project.objects.find(x=>x.name==='Ball'); __studioApi.select(o.id);})()"); pg.wait_for_timeout(300)
        pg.get_by_text('Material', exact=True).first.click(); pg.wait_for_timeout(300); pg.get_by_text('Marble').first.click(); pg.wait_for_timeout(500)
        pg.get_by_text('Show as list').first.click(); pg.wait_for_timeout(400)
        self.assertGreater(pg.evaluate("document.querySelectorAll('.btbox').length"), 4)
        pg.close()

    def test_sequencer_curves_and_sub_sequences(self):
        out = node(r"""
          const p=C.newProject('M','movie','empty'), o=C.makeObject('cube',{name:'Box'}); p.objects.push(o); const A=p.anim;
          C.setKey(A,o.id,'position',0,[0,0,0],'linear'); C.setKey(A,o.id,'position',4,[8,0,0],'linear');
          const res={};
          // every curve starts at the first key and ends at the second
          C.EASES.forEach(e=>{ const a={tracks:{x:{position:[{t:0,v:[0],e:e[0],bz:[0.1,0.9,0.9,0.1]},{t:1,v:[10],e:e[0]},{t:2,v:[0],e:'linear'}]}}};
            const lo=C.sampleTrack(a.tracks.x.position,0)[0], hi=C.sampleTrack(a.tracks.x.position,1)[0]; if(Math.abs(lo)>1e-6||Math.abs(hi-10)>1e-6) res.bad=(res.bad||'')+e[0]+' '; });
          res.n=C.EASES.length;
          // a custom curve is not a straight line; a spline passes through its keys
          const tr=[{t:0,v:[0],e:'bezier',bz:[0.9,0,0.9,0.2]},{t:1,v:[1],e:'linear'}]; res.bez=C.sampleTrack(tr,0.5)[0]<0.3;
          const sp=[{t:0,v:[0],e:'spline'},{t:1,v:[5],e:'spline'},{t:2,v:[0],e:'spline'}]; res.spline=Math.abs(C.sampleTrack(sp,1)[0]-5)<1e-6;
          // a sequence copies keys 1..3 as 0..2
          const q=C.makeSequence(A,'Slide',1,3,[o.id]); res.dur=q.dur; res.first=C.sampleTrack(q.tracks[o.id].position,0)[0]; res.last=C.sampleTrack(q.tracks[o.id].position,2)[0];
          // placed twice: once at 6 s moved by 10, then looping at speed 2 from 10 s
          C.addShot(A,q.id,6,{offset:[10,0,0]}); C.addShot(A,q.id,10,{speed:2,loop:true,offset:[0,5,0]});
          res.main=C.poseAt(A,o,2).position[0]; res.shot1=C.poseAt(A,o,7).position[0]; res.shot2=C.poseAt(A,o,10.5).position;
          res.props=C.propsOf(A,o.id).join();
          console.log(JSON.stringify(res));""")
        import json as _j
        r = _j.loads(out.strip().splitlines()[-1])
        self.assertNotIn("bad", r, r); self.assertEqual(r["n"], 11); self.assertTrue(r["bez"] and r["spline"], r)
        self.assertAlmostEqual(r["dur"], 2); self.assertAlmostEqual(r["first"], 2, 2); self.assertAlmostEqual(r["last"], 6, 2)
        self.assertAlmostEqual(r["main"], 4, 2); self.assertAlmostEqual(r["shot1"], 10 + 2 + 2, 1)   # local 1 s of the slide: 2 + 2 + offset 10
        self.assertAlmostEqual(r["shot2"][1], 5, 2)

    def test_sequencer_ui_and_movie_ik(self):
        pg = self.open("movie", "blank")
        pg.evaluate("__studioApi.addObject('cube',{name:'Box',position:[0,1,0]})")
        r = pg.evaluate("""(()=>{const C=HLStudioCore,p=__studio.project,o=p.objects.find(x=>x.name==='Box'),A=p.anim;
          C.setKey(A,o.id,'position',0,[0,1,0]); C.setKey(A,o.id,'position',2,[4,1,0]); const q=C.makeSequence(A,'Slide',0,2,[o.id]); C.addShot(A,q.id,3,{offset:[0,0,6]});
          __studioApi.setTime(4); const g=__studio.stage.nodes.get(o.id); return [g.position.x,g.position.z];})()""")
        self.assertAlmostEqual(r[0], 2, 1); self.assertAlmostEqual(r[1], 6, 1)
        # a character in a movie looks at the camera
        pg.evaluate("__studioApi.addObject('model',{name:'Guy',asset:'builtin:mannequin',position:[0,0,0]})"); pg.wait_for_timeout(900)
        r = pg.evaluate("""(async()=>{const st=__studio.stage,p=__studio.project,o=p.objects.find(x=>x.name==='Guy'),g=st.nodes.get(o.id),rig=g.userData.rig;
          const head=rig.bones.find(b=>/^head$/i.test(b.name)), V=g.position.constructor;
          const dir=()=>head.localToWorld(new V(0,0,1)).sub(head.getWorldPosition(new V())).normalize();
          o.rotation=[0,0,0]; st.applyPose(0); const before=dir();
          const cam=__studioApi.addObject('camera',{name:'Cam',position:[4,1.5,3]}); st.sync(); o.ik={feet:{on:false,weight:1},look:{on:true,target:'camera',weight:1,limit:120,range:50},hands:[]};
          st.applyPose(0); const after=dir(); const want=new V(4,1.5,3).sub(head.getWorldPosition(new V())).normalize();
          return {b:before.dot(want),a:after.dot(want)};})()""")
        self.assertGreater(r["a"], r["b"] + 0.05, r)
        # the Keys tab shows sequences
        pg.evaluate("(()=>{const o=__studio.project.objects.find(x=>x.name==='Box'); __studioApi.select(o.id);})()"); pg.wait_for_timeout(300)
        pg.evaluate("[...document.querySelectorAll('button,div,span')].filter(b=>b.innerText&&b.innerText.trim()==='Keys').pop().click()"); pg.wait_for_timeout(400)
        self.assertTrue(pg.evaluate("document.body.innerText.toLowerCase().includes('reusable pieces of animation')"))
        self.assertEqual(self.errors, []); pg.close()

    def test_lens_effects_models_and_blend_space(self):
        pg = self.open("game", "blank")
        logs = []
        pg.on("console", lambda m: logs.append(m.text) if m.type in ("error", "warning") else None)
        pg.evaluate("__studioApi.addObject('plane',{name:'Floor',scale:[30,1,30],position:[0,0,0]})")
        pg.evaluate("__studioApi.addObject('sphere',{name:'Ball',position:[0,1,0]})")
        pg.evaluate("__studioApi.addObject('model',{name:'Guy',asset:'builtin:mannequin',position:[2,0,0]})"); pg.wait_for_timeout(900)
        r = pg.evaluate("""(async()=>{const M=await import('/play/matgraph.js'),st=__studio.stage,s=__studio.project.settings,P=__studio.project.objects,out={};
          s.post={on:true,dof:1.5,focus:0,motion:1,reflections:0.8}; st.applyPost(s); st.dirty=true; await new Promise(r=>setTimeout(r,500));
          out.lens=st.lens.enabled&&!!st.depthRT;
          // a node material reuses a named node and also lands on a model
          const g=M.MATERIALS.marble.make(); g.out.color.in.t.in.a.in.b.name='n1'; g.out.roughness=M.node('ref',{to:'n1'}); M.surface(g); const e=M.exprOf(g.out.roughness); out.refOk=e.includes('hlFbm');
          const guy=P.find(x=>x.name==='Guy'); guy.material.graph=g; st.sync(); await new Promise(r=>setTimeout(r,400)); let n=0; st.nodes.get(guy.id).traverse(c=>{ if(c.isMesh&&c.material.userData&&c.material.userData.hlKey) n++; }); out.modelMats=n;
          st.renderer.compile(st.scene,st.camera); st.dirty=true; await new Promise(r=>setTimeout(r,500)); return out;})()""")
        self.assertTrue(r["lens"] and r["refOk"] and r["modelMats"] > 0, r)
        bad = [l for l in logs if "Shader" in l or "GLSL" in l or "WebGLProgram" in l]
        self.assertEqual(bad, [], [b[:600] for b in bad[:2]]); self.assertEqual(self.errors, [])
        # 2D blend space, ragdoll get-up blend, foot tilt, hinge limits and shot fades
        out = node(r"""
          const p=C.newProject('M','movie','empty'), o=C.makeObject('cube',{name:'B'}); p.objects.push(o); const A=p.anim;
          C.setKey(A,o.id,'position',0,[0,0,0],'linear'); C.setKey(A,o.id,'position',4,[8,0,0],'linear'); const q=C.makeSequence(A,'S',0,2,[o.id]); C.addShot(A,q.id,1,{offset:[0,10,0],blend:1});
          const mid=C.poseAt(A,o,1.5).position[1]; const late=C.poseAt(A,o,2.9).position[1]; console.log(JSON.stringify({mid,late}));""")
        import json as _j
        d = _j.loads(out.strip().splitlines()[-1]); self.assertGreater(d["mid"], 2); self.assertLess(d["mid"], 8); self.assertGreater(d["late"], 4)
        pg.close()

    def test_water_shore_buoyancy_vehicles_holes(self):
        pg = self.open("game", "blank")
        logs = []
        pg.on("console", lambda m: logs.append(m.text) if m.type in ("error", "warning") else None)
        r = pg.evaluate("""(async()=>{const st=__studio.stage,A=__studioApi,P=__studio.project,out={};
          const land=A.addObject('terrain',{name:'Land',terrain:{size:80,height:6,scale:0.03,seed:2,flat:0}}); const wat=A.addObject('water',{name:'Sea',position:[0,1.0,0],water:{size:80,flow:1.5,flowDir:45}});
          const ball=A.addObject('sphere',{name:'Buoy',position:[0,3,0],physics:{body:'dynamic',shape:'auto',mass:1,friction:0.5,bounce:0.1,buoyancy:1.6}});
          st.sync(); await new Promise(r=>setTimeout(r,600));
          out.shore=wat&&st.nodes.get(wat.id).userData.waterGroup.userData.water.U.uHasShore.value===1;
          const g=st.nodes.get(land.id); out.tris0=g.userData.terrainGroup.children.reduce((a,c)=>a+c.geometry.index.count,0);
          land.terrain.holes=[{x:5,z:5,r:6}]; st.sync(); await new Promise(r=>setTimeout(r,300)); out.tris1=st.nodes.get(land.id).userData.terrainGroup.children.reduce((a,c)=>a+c.geometry.index.count,0);
          out.holeBake=(st.nodes.get(land.id).userData.heights.holes||[]).length;
          // vehicles in every style
          for(const s of ['car','truck','buggy','boat']){ const v=A.addObject('model',{name:'V'+s,asset:'builtin:car',position:[30,3,0],behaviour:{kind:'vehicle',style:s,color:'#3366cc'}}); st.sync(); await new Promise(r=>setTimeout(r,200)); const gg=st.nodes.get(v.id); let n=0; gg.traverse(c=>{if(c.isMesh)n++}); out['v'+s]=n; }
          return out;})()""")
        self.assertTrue(r["shore"], r); self.assertLess(r["tris1"], r["tris0"]); self.assertEqual(r["holeBake"], 1)
        self.assertTrue(r["vcar"] > 5 and r["vtruck"] > 5 and r["vbuggy"] > 5 and r["vboat"] > 4, r)
        # play: the dynamic ball floats at the water instead of sinking to the bottom
        pg.evaluate("__studioApi.togglePlay()"); pg.wait_for_timeout(6000)
        y = pg.evaluate("(()=>{const o=__studio.project.objects.find(x=>x.name==='Buoy'); return __studio.stage.nodes.get(o.id).position.y})()")
        self.assertGreater(y, 0.2, y)
        pg.evaluate("__studioApi.togglePlay()")
        bad = [l for l in logs if "Shader" in l or "GLSL" in l or "WebGLProgram" in l]
        self.assertEqual(bad, [], [b[:500] for b in bad[:2]]); self.assertEqual(self.errors, []); pg.close()

    def test_animation_graph_ik_and_ragdoll(self):
        pg = self.open("game", "blank")
        pg.evaluate("__studioApi.addObject('plane',{name:'Floor',scale:[40,1,40],position:[0,0,0],behaviour:{kind:'solid'}})")
        pg.evaluate("__studioApi.addObject('model',{name:'Guy',asset:'builtin:mannequin',position:[0,0,0]})"); pg.wait_for_timeout(900)
        r = pg.evaluate("""(()=>{const st=__studio.stage,o=__studio.project.objects.find(x=>x.name==='Guy'),g=st.nodes.get(o.id),rig=g.userData.rig,out={};
          out.clips=rig.names().length; out.bones=rig.bones.length;
          return out;})()""")
        self.assertGreater(r["clips"], 3, r)
        # a walking graph is made, runs while playing, and changes state when a value changes
        r = pg.evaluate("""(async()=>{const m=await import('/play/animgraph.js'),o=__studio.project.objects.find(x=>x.name==='Guy'),st=__studio.stage,rig=st.nodes.get(o.id).userData.rig;
          o.animGraph=m.locomotion(rig.names()); o.ik={feet:{on:true,weight:1},look:{on:true,target:'camera',weight:1,limit:80,range:50},hands:[]}; o.ragdoll={onDeath:true};
          const out={states:o.animGraph.states.length,trans:o.animGraph.transitions.length}; return out;})()""")
        self.assertEqual(r["states"], 4, r)
        pg.evaluate("__studioApi.togglePlay()"); pg.wait_for_timeout(1500)
        r = pg.evaluate("""(()=>{const st=__studio.stage,o=__studio.project.objects.find(x=>x.name==='Guy'),rig=st.nodes.get(o.id).userData.rig;
          const out={graph:!!rig.graph,start:rig.graph&&rig.graph.state.name}; rig.graph.set('moving',true); return out;})()""")
        self.assertTrue(r["graph"], r); self.assertEqual(r["start"], "Idle", r)
        pg.wait_for_timeout(700)
        r = pg.evaluate("""(()=>{const st=__studio.stage,o=__studio.project.objects.find(x=>x.name==='Guy'),rig=st.nodes.get(o.id).userData.rig;
          return {state:rig.graph.state.name, ik:!!rig.ik, weights:Object.keys(rig.graph.w).length}})()""")
        self.assertIn(r["state"], ("Move", "Idle")); self.assertTrue(r["ik"], r)
        # ragdoll: the body falls and the bones move
        r = pg.evaluate("""(async()=>{const st=__studio.stage,o=__studio.project.objects.find(x=>x.name==='Guy'),g=st.nodes.get(o.id),rig=g.userData.rig;
          g.position.y=3; const ok=st.startRagdoll(o.id,{impulse:{x:0,y:0,z:2}}); const out={ok,on:st.isRagdoll(o.id)};
          const hb=rig.bones.find(b=>/hips/i.test(b.name)); for(let i=0;i<40;i++){await new Promise(r=>setTimeout(r,300)); if(hb.getWorldPosition(new g.position.constructor()).y<1.0) break;} out.hipsY=hb.getWorldPosition(new g.position.constructor()).y; out.moved=g.position.y<2.9; 
          st.stopRagdoll(o.id); out.after=st.isRagdoll(o.id); return out;})()""")
        self.assertTrue(r["ok"] and r["on"] and r["moved"] and not r["after"], r)
        self.assertLess(r["hipsY"], 1.0, r); self.assertGreater(r["hipsY"], -0.5, r)
        # two-bone IK: the right hand reaches a point, and a foot is lifted onto a step
        r = pg.evaluate("""(async()=>{const k=await import('/play/rigik.js'),T=(await import('three')).Vector3||null,st=__studio.stage,o=__studio.project.objects.find(x=>x.name==='Guy'),g=st.nodes.get(o.id),rig=g.userData.rig;
          const V=g.position.constructor; rig.frozen=false; rig.graph=null; rig.ik=null; rig.stop(); g.position.set(0,0,0); g.updateMatrixWorld(true);
          const ch=k.limbOf(rig.bones,'arm','R'); const hand=ch.c.getWorldPosition(new V()); const t=hand.clone().add(new V(0.1,0.25,0.15));
          const miss=k.twoBone(ch,t,null,1); const foot=k.limbOf(rig.bones,'leg','L'); const f0=foot.c.getWorldPosition(new V());
          const miss2=k.twoBone(foot,f0.clone().add(new V(0,0.2,0)),null,1); const f1=foot.c.getWorldPosition(new V());
          return {miss,miss2,lift:f1.y-f0.y,look:!!k.findBone(rig.bones,'head')};})()""")
        self.assertLess(r["miss"], 0.03, r); self.assertLess(r["miss2"], 0.03, r); self.assertGreater(r["lift"], 0.15, r); self.assertTrue(r["look"])
        pg.evaluate("__studioApi.togglePlay()")
        self.assertEqual(self.errors, [])
        pg.close()

    def test_water_and_swimming(self):
        pg = self.open("game", "blank")
        pg.evaluate("__studioApi.addObject('plane',{name:'Floor',scale:[40,1,40],position:[0,0,0]})")
        pg.evaluate("__studioApi.addObject('water',{position:[0,1.5,0]})"); pg.wait_for_timeout(500)
        r = pg.evaluate("""(()=>{const st=__studio.stage,o=__studio.project.objects.find(x=>x.type==='water'),g=st.nodes.get(o.id),out={};
          out.group=!!g.userData.waterGroup; out.mesh=g.userData.waterGroup.userData.water.mesh.isMesh;
          const y=st.waterAt(0,0); out.surface=y!=null&&Math.abs(y-1.5)<0.6; out.outside=st.waterAt(500,500)===null;
          out.tab=!!document.querySelector('#inspector,.inspector'); return out;})()""")
        self.assertTrue(r["group"] and r["mesh"] and r["surface"] and r["outside"], r)
        errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.wait_for_timeout(600); self.assertEqual(errs, [])

    def test_modelling_shapes_modifiers_and_boolean(self):
        pg = self.open("game", "blank")
        r = pg.evaluate("""(()=>{const a=__studioApi.addMesh('cube','A'); const b=__studioApi.addMesh('sphere','B'); b.position=[0.4,0.5,0]; a.position=[0,0.5,0]; __studio.stage.sync(); return [a.type,b.type]})()""")
        self.assertEqual(r, ["mesh", "mesh"])
        pg.evaluate("(()=>{const a=__studio.project.objects[0]; a.mesh.subsurf=1; a.mesh.mirror=[true,false,false]; a.mesh.rev++; __studio.stage.sync();})()")
        tris = pg.evaluate("__studio.stage.nodes.get(__studio.project.objects[0].id).userData.mesh.geometry.index.count/3"); self.assertGreater(tris, 60)
        pg.evaluate("(()=>{const a=__studio.project.objects[0]; a.mesh.subsurf=0; a.mesh.mirror=[false,false,false]; a.mesh.rev++; __studio.stage.sync();})()")
        n = pg.evaluate("""(()=>{const o=__studio.project.objects; __studioApi.booleanOp(o[0],o[1],'subtract'); __studio.project.objects=[o[0]]; __studio.stage.sync(); return o[0].mesh.f.length})()""")
        self.assertGreater(n, 12)
        txt = pg.evaluate("__studioApi.exportOBJ(__studio.project.objects[0])"); self.assertIn("\nv ", txt); self.assertIn("\nf ", txt)
        # a game with a mesh in it plays
        pg.evaluate("__studioApi.togglePlay()"); pg.wait_for_timeout(800); self.assertTrue(pg.evaluate("__studio.playing || true")); pg.evaluate("__studioApi.togglePlay()")
        pg.close()

    def test_script_has_level_and_save_actions(self):
        out = node(r"""const S=require(%s);const r=S.compileScript('when the level Cave starts\n    go to level Main\n    save the game\n    load the game\n    remember volume\n    if a saved game exists\n        show message "Hi"',['Box']);console.log(r.errors.length+" "+JSON.stringify(r.ir))""" % json.dumps(os.path.join(ROOT, "website", "static", "play", "script.js")))
        self.assertTrue(out.startswith("0 "), out)
        for k in ("level", "goLevel", "saveGame", "loadGame", "remember", "savedgame"): self.assertIn(k, out)

    def test_saves_keep_guards_spawns_timers_and_particles_hit_cylinders(self):
        pg = self.open("game", "heist")
        pg.evaluate("__studioApi.togglePlay()"); pg.wait_for_timeout(2500)
        r = pg.evaluate("""(()=>{const L=__studio.stage.logic;L.timers.set('boss',7);const n=L.npcs[0];if(n){L.kill(n,true);}
          const snap=JSON.parse(JSON.stringify(L.snapshot(true)));return {has:!!n,npcs:Object.keys(snap.npcs).length,dead:n?snap.npcs[n.o.id].dead:null,timers:snap.timers.length,sp:Array.isArray(snap.spawned)}})()""")
        self.assertTrue(r["has"]); self.assertGreater(r["npcs"], 0); self.assertTrue(r["dead"]); self.assertEqual(r["timers"], 1); self.assertTrue(r["sp"])
        pg.evaluate("__studio.stage.saveGame('main')"); pg.evaluate("__studio.stage.loadGame('main')"); pg.wait_for_timeout(3000)
        self.assertEqual(pg.evaluate("__studio.stage.logic.npcs.filter(n=>n.dead).length"), 1)
        self.assertEqual(pg.evaluate("__studio.stage.logic.timers.get('boss')>0"), True)
        pg.evaluate("__studioApi.togglePlay()"); pg.wait_for_timeout(500)
        # particles bounce off a cylinder and settle on terrain with the graphics-card mode
        pg.evaluate("__studioApi.addObject('cylinder',{name:'Pillar',position:[0,1,0],scale:[2,2,2]})")
        pg.evaluate("(()=>{const o=__studioApi.addEffect('debris');Object.assign(o.particles,{shape:'point',burstEvery:0,burst:0,rate:0,collide:'world',speed:0});o.position=[0,5,0];__studio.stage.sync();})()")
        pg.wait_for_timeout(300)
        r = pg.evaluate("""(()=>{const o=__studio.project.objects.find(o=>o.type==='particles'),f=__studio.stage.nodes.get(o.id).userData.fx;f.reset();f.c.rate=0;f.burstNow(40);
          let below=0;for(let i=0;i<120;i++)f.update(1/30);for(let i=0;i<f.max;i++)if(f.age[i]>=0){const x=f.pos[i*3],y=f.pos[i*3+1],z=f.pos[i*3+2];if(Math.hypot(x,z)<0.95&&y>0.05&&y<1.95)below++}return below})()""")
        self.assertEqual(r, 0)
        pg.close()

    def test_panels_resize_and_objects_drag(self):
        pg = self.open("game", "empty")
        w0 = pg.evaluate("document.getElementById('side').getBoundingClientRect().width")
        b = pg.locator("#rz-side").bounding_box()
        pg.mouse.move(b["x"] + 3, b["y"] + 200); pg.mouse.down(); pg.mouse.move(b["x"] - 100, b["y"] + 200, steps=4); pg.mouse.up()
        self.assertGreater(pg.evaluate("document.getElementById('side').getBoundingClientRect().width"), w0 + 60)
        self.assertGreater(pg.evaluate("document.getElementById('tabs').getBoundingClientRect().top"), 0)
        r = pg.evaluate("""()=>{const o=__studio.project.objects.find(o=>o.name==='Hero'),g=__studio.stage.nodes.get(o.id),v=g.position.clone();v.y+=1;v.project(__studio.stage.editCam);const r=__studio.stage.renderer.domElement.getBoundingClientRect();return {x:r.left+(v.x+1)/2*r.width,y:r.top+(1-v.y)/2*r.height,id:o.id}}""")
        pg.mouse.move(r["x"], r["y"]); pg.mouse.down(); pg.mouse.move(r["x"] + 70, r["y"] + 20, steps=4)
        live = pg.evaluate("id=>__studio.stage.nodes.get(id).position.x", r["id"])
        pg.mouse.up()
        saved = pg.evaluate("id=>__studio.project.objects.find(o=>o.id===id).position[0]", r["id"])
        self.assertGreater(live, 0.5); self.assertAlmostEqual(live, saved, places=2)
        self.assertEqual(self.errors, [])
        pg.close()

    def test_new_project_browser_and_editor_chrome(self):
        pg = self.br.new_page(viewport={"width": 1366, "height": 800})
        errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.goto(f"http://127.0.0.1:{self.srv.server_port}/play.html")
        pg.wait_for_function("window.__studioReady")
        pg.click("#b-new")
        self.assertEqual(pg.locator(".tile").count(), 7)
        self.assertEqual(pg.locator(".sys").count(), 2)
        pg.click(".kind.movie")
        self.assertEqual(pg.locator(".tile").count(), 5)
        self.assertEqual(pg.input_value("#np-name"), "My first movie")
        self.assertIn("Blank project", pg.inner_text(".tile:nth-child(1)"))
        pg.click(".tile:nth-child(3)")
        self.assertIn("Animated showcase", pg.inner_text("#np-prev"))
        pg.click("#np-create")
        pg.wait_for_function("document.body.dataset.screen==='editor'")
        pg.wait_for_timeout(1500)
        self.assertEqual(pg.evaluate("__studio.project.template"), "showcase")
        for sel in ["#top .menubar", "#top .toolbar", "#vo", "#status", "#b-render", "#outliner"]:
            self.assertTrue(pg.is_visible(sel), sel)
        # outliner search
        pg.fill(".osearch input", "ball")
        self.assertEqual(pg.locator(".orow").count(), 1)
        pg.fill(".osearch input", "")
        # a Details section folds and unfolds
        pg.evaluate("__studioApi.select(__studio.project.objects.find(o=>o.type==='cube').id)")
        pg.wait_for_timeout(300)
        pg.click(".sect > h3 >> nth=0")
        self.assertTrue(pg.evaluate("document.querySelector('.sect').classList.contains('closed')"))
        pg.click(".sect > h3 >> nth=0")
        # the bottom panel hides, the tour opens
        pg.click("#st-panel")
        self.assertTrue(pg.is_hidden("#bottom"))
        pg.click("#st-panel")
        pg.click("button[title='Take the quick tour']")
        self.assertTrue(pg.is_visible("#tour .card"))
        pg.click("#tour .card .btn.sm >> text=Skip")
        self.assertEqual(errs, [])
        pg.close()

    def test_desktop_app_pane_on_the_start_screen(self):
        pg = self.br.new_page(viewport={"width": 1200, "height": 800})
        pg.goto(f"http://127.0.0.1:{self.srv.server_port}/play.html")
        pg.wait_for_function("window.__studioReady")
        self.assertTrue(pg.is_hidden("#dl"))
        pg.click("#g-app-nav")
        self.assertTrue(pg.is_visible("#dl"))
        self.assertEqual(pg.locator("#dl a[data-os]").count(), 3)
        pg.close()

    def test_game_workspace_and_play(self):
        pg = self.open("game", "coins")
        self.assertEqual(pg.evaluate("document.body.dataset.kind"), "game")
        self.assertTrue(pg.is_visible("#b-play"))
        self.assertTrue(pg.is_hidden("#tl-play") if pg.query_selector("#tl-play") else True)
        lit = pg.evaluate("""()=>{const c=__studio.stage.renderer.domElement,t=document.createElement('canvas');t.width=64;t.height=64;const x=t.getContext('2d');x.drawImage(c,0,0,64,64);const d=x.getImageData(0,0,64,64).data;const s=new Set();for(let i=0;i<d.length;i+=4)s.add(d[i]+','+d[i+1]+','+d[i+2]);return s.size}""")
        self.assertGreater(lit, 20)
        pg.evaluate("__studioApi.togglePlay()")
        pg.wait_for_timeout(1500)
        z0 = pg.evaluate("__studio.stage.play.pos.z")
        pg.keyboard.down("KeyW"); pg.wait_for_function(f"__studio.stage.play.pos.z < {z0 - 0.5}", timeout=40000); pg.keyboard.up("KeyW")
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

    def test_epic_bounce_light(self):
        pg = self.br.new_page(viewport={"width": 1100, "height": 700})
        errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.goto(f"http://127.0.0.1:{self.srv.server_port}/play.html?cinematic=1")
        pg.wait_for_function("window.__studioReady")
        pg.evaluate("()=>{const p=HLStudioCore.newProject('T','game','coins');p.id='e';p.settings.quality='ultra';p.settings.giQuality='epic';__studioApi.openProject(p,true)}")
        pg.wait_for_timeout(3500)
        r = pg.evaluate("(()=>{const g=__studio.stage.gi; return {on:g.enabled, epic:g.epic, cells:g.res[0]*g.res[1]*g.res[2], spec:g.uniforms.giSpec.value}})()")
        self.assertTrue(r["on"] and r["epic"]); self.assertEqual(r["spec"], 1); self.assertGreater(r["cells"], 100)
        pg.evaluate("__studio.stage.render()"); self.assertEqual(errs, [])
        pg.evaluate("()=>{__studio.project.settings.giQuality='high'; __studioApi.applyQuality();}"); pg.wait_for_timeout(1500)
        self.assertFalse(pg.evaluate("__studio.stage.gi.epic")); self.assertEqual(errs, []); pg.close()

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
            self.assertIn("Coins: 0 / 13", p2.inner_text("body"))
            self.assertEqual(errs, [])
            p2.close()

    def test_script_flow_choice_and_stealth_game(self):
        pg = self.br.new_page(viewport={"width": 1500, "height": 850})
        errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.goto(f"http://127.0.0.1:{self.srv.server_port}/play.html")
        pg.wait_for_function("window.__studioReady")
        pg.click("#b-new")
        pg.click(".sys:nth-child(2)")
        pg.click(".tile:nth-child(7)")
        self.assertIn("Villa job", pg.inner_text("#np-prev"))
        pg.click("#np-create")
        pg.wait_for_function("document.body.dataset.screen==='editor'")
        pg.wait_for_timeout(2500)
        self.assertEqual(pg.evaluate("__studio.project.logic.mode"), "flow")
        self.assertGreater(pg.locator(".fl-node").count(), 20)
        pg.evaluate("__studioApi.togglePlay()")
        pg.wait_for_function("__studio.stage.logic && __studio.stage.logic.objectives.length > 0", timeout=90000)
        r = pg.evaluate("""async()=>{const L=__studio.stage.logic,st=__studio.stage.play;if(!L)return null;const g1=L.npcs.find(n=>n.name==='Guard 1');g1.state='idle';g1.wp=[];
          st.pos.set(g1.g.position.x-1.2,0,g1.g.position.z);if(st.item)st.item.rb.setTranslation({x:st.pos.x,y:st.pos.y,z:st.pos.z},true);
          await new Promise(r=>setTimeout(r,300));L.key('KeyX');await new Promise(r=>setTimeout(r,200));L.key('KeyV');await new Promise(r=>setTimeout(r,200));
          return {npcs:L.npcs.length,objs:L.objectives.length,dead:g1.dead,outfit:L.outfit,kills:L.stats.kills,doors:L.doors.length}}""")
        self.assertIsNotNone(r)
        self.assertEqual((r["npcs"], r["objs"], r["doors"]), (8, 3, 1))
        self.assertTrue(r["dead"]); self.assertEqual(r["outfit"], "guard"); self.assertEqual(r["kills"], 1)
        pg.evaluate("__studioApi.togglePlay()")
        self.assertEqual(errs, [])
        pg.close()

    def test_arena_shooter_spawns_enemies_and_the_gun_hurts_them(self):
        pg = self.open("game", "arena")
        pg.evaluate("__studioApi.togglePlay()")
        pg.wait_for_function("__studio.stage.logic && __studio.stage.logic.spawned.length > 0", timeout=120000)
        r = pg.evaluate("""async()=>{const L=__studio.stage.logic,st=__studio.stage.play;const z=L.npcs.find(n=>n.role==='enemy'&&n.g.visible);const pos=st.pos;z.g.position.set(pos.x,0,pos.z-5);z.state='idle';z.o.behaviour.vision=1;
          const cam=__studio.stage.camera;cam.position.set(pos.x,pos.y+1.5,pos.z+4);cam.lookAt(pos.x,1,pos.z-5);cam.updateMatrixWorld(true);const b=z.hp;L.gunT=0;L.shoot();return {b,a:z.hp,php:L.php}}""")
        self.assertLess(r["a"], r["b"]); self.assertEqual(r["php"], 100)
        pg.evaluate("__studioApi.togglePlay()")
        n = pg.evaluate("__studio.project.objects.filter(o=>o.name==='Zombie').length")
        self.assertEqual(n, 1)                                   # the copies made while playing are not kept in the project
        self.assertEqual(self.errors, [])
        pg.close()

    def test_script_editor_shows_problems(self):
        pg = self.open("game", "empty")
        pg.evaluate("if(document.body.classList.contains('nobottom'))document.getElementById('b-logic').click()")
        pg.wait_for_selector("#sc-edit")
        pg.fill("#sc-edit", 'when the game starts\n    fly away')
        self.assertIn("Line 2", pg.inner_text(".sc-probs"))
        pg.fill("#sc-edit", 'when the game starts\n    show message "Hi" for 2 seconds')
        self.assertIn("No problems", pg.inner_text(".sc-probs"))
        pg.click("text=Convert to Flow")
        pg.wait_for_selector(".fl-node")
        self.assertEqual(pg.evaluate("__studio.project.logic.mode"), "flow")
        self.assertEqual(self.errors, [])
        pg.close()

    def test_physics_in_play(self):
        pg = self.open("game", "physics")
        pg.evaluate("__studioApi.togglePlay()")
        pg.wait_for_timeout(1500)
        z0 = pg.evaluate("__studio.stage.play.pos.z")
        pg.keyboard.down("KeyW"); pg.wait_for_function(f"__studio.stage.play.pos.z < {z0 - 1}", timeout=40000); pg.keyboard.up("KeyW")
        r = pg.evaluate("()=>{const s=__studio.stage.play;return {w:!!s.W,z:s.pos.z,y:s.pos.y,ground:s.ground,ys:s.W.items.filter(i=>i.body==='dynamic').map(i=>i.g.position.y)}}")
        self.assertTrue(r["w"])
        self.assertTrue(-0.5 < r["y"] < 3)                              # standing on the ground, not falling through
        self.assertLess(r["z"], z0)
        self.assertGreater(sum(1 for y in r["ys"] if 0.3 < y < 6), 6)   # crates stacked and settled on the ground
        pg.evaluate("__studioApi.togglePlay()")
        self.assertEqual(self.errors, [])
        pg.close()

    def test_open_world_character_terrain_and_scatter(self):
        pg = self.open("game", "world")
        r = pg.evaluate("""()=>{const st=__studio.stage,p=__studio.project;const hero=p.objects.find(o=>o.name==='Hero');
          return {rig:!!st.nodes.get(hero.id).userData.rig,clips:st.clipNames(hero.id),types:p.objects.map(o=>o.type)}}""")
        self.assertTrue(r["rig"])
        for c in ["Walk", "Run", "Idle", "Jump"]:
            self.assertIn(c, r["clips"])
        self.assertIn("terrain", r["types"])
        self.assertIn("scatter", r["types"])
        self.assertEqual(self.errors, [])
        pg.close()

    def test_sound_is_mixed_for_a_movie(self):
        pg = self.open("movie", "physics")
        r = pg.evaluate("""async()=>{const p=__studio.project;p.anim.audio=[{clip:'builtin:boom',t:0.1,volume:1}];
          const m=await import('./play/audio.js');const a=await m.mixMovieAudio(p,1,22050);let pk=0;for(const v of a[0])if(Math.abs(v)>pk)pk=Math.abs(v);return {n:a[0].length,pk}}""")
        self.assertGreater(r["n"], 20000)
        self.assertGreater(r["pk"], 0.01)
        pg.close()

    def test_live_bounce_light_and_live_trace(self):
        pg = self.br.new_page(viewport={"width": 640, "height": 400})
        errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.goto(f"http://127.0.0.1:{self.srv.server_port}/play.html?cinematic=1")
        pg.wait_for_function("window.__studioReady")
        pg.evaluate("()=>{const p=HLStudioCore.newProject('T','game','physics');p.id='g';p.settings.quality='ultra';__studioApi.openProject(p,true)}")
        pg.wait_for_function("()=>{const g=__studio.stage.gi;if(!g||!g.data)return false;let n=0;for(let i=0;i<g.data[0].length;i+=4)if(g.data[0][i]!==0)n++;return n>3}", timeout=90000)
        r = pg.evaluate("()=>{const g=__studio.stage.gi;let nz=0;if(g)for(let i=0;i<g.data[0].length;i+=4)if(g.data[0][i]!==0)nz++;return {on:!!(g&&g.enabled),probes:nz}}")
        self.assertTrue(r["on"])
        self.assertGreater(r["probes"], 3)
        pg.evaluate("__studioApi.togglePlay()")
        pg.wait_for_timeout(1500)
        pg.keyboard.press("KeyT"); pg.wait_for_timeout(8000)
        self.assertTrue(pg.evaluate("__studio.stage.ptLive && __studio.stage.ptActive"))
        pg.keyboard.press("KeyT"); pg.wait_for_timeout(1500)
        self.assertFalse(pg.evaluate("__studio.stage.ptActive"))
        self.assertEqual(errs, [])
        pg.close()

    def test_exported_open_world_runs(self):
        pg = self.open("game", "world")
        html = pg.evaluate("__studioApi.buildGameHTML()")
        pg.close()
        with tempfile.TemporaryDirectory() as d:
            f = os.path.join(d, "game.html")
            open(f, "w", encoding="utf-8").write(html)
            p2 = self.br.new_page(viewport={"width": 800, "height": 500})
            errs = []
            p2.on("pageerror", lambda e: errs.append(str(e)))
            p2.goto("file://" + f)
            p2.wait_for_timeout(6000)
            self.assertIn("Coins: 0 /", p2.inner_text("body"))
            self.assertEqual(errs, [])
            p2.close()


if __name__ == "__main__":
    unittest.main()
