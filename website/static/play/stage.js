/* HumanLang Play: the stage. Builds the 3D scene from a project and draws it (PBR, shadows, sky, bloom, anti-aliasing).
   The editor, the movie renderer and the exported games all use this same file, so they look the same. */
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { Sky } from "three/addons/objects/Sky.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { OBJLoader } from "three/addons/loaders/OBJLoader.js";

const C = self.HLStudioCore;
const SKY_GAIN = 0.35;   // the sky shader is very bright; this keeps it (and the light taken from it) in a pleasant range
function dimSky(sky) { sky.material.fragmentShader = sky.material.fragmentShader.replace(/gl_FragColor\s*=\s*vec4\(\s*retColor\s*,\s*1\.0\s*\)\s*;/, "gl_FragColor = vec4( retColor * " + SKY_GAIN.toFixed(3) + ", 1.0 );"); sky.material.needsUpdate = true; }
const DEG = Math.PI / 180;

function geometryFor(type) {
  switch (type) {
    case "sphere": return new THREE.SphereGeometry(0.5, 64, 40);
    case "plane": { const g = new THREE.PlaneGeometry(1, 1, 1, 1); g.rotateX(-Math.PI / 2); return g; }
    case "cylinder": return new THREE.CylinderGeometry(0.5, 0.5, 1, 64);
    case "cone": return new THREE.ConeGeometry(0.5, 1, 64);
    case "torus": return new THREE.TorusGeometry(0.4, 0.12, 32, 96);
    default: return new THREE.BoxGeometry(1, 1, 1);
  }
}

export class Stage {
  constructor(host, project, opts) {
    opts = opts || {};
    this.host = host; this.project = project; this.opts = opts;
    this.nodes = new Map(); this.geoms = {}; this.textures = new Map(); this.models = new Map();
    this.dirty = true; this.playing = false; this.helpers = true; this.selectedId = null; this.worldKey = "";
    const r = this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, powerPreference: "high-performance" });
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.toneMapping = THREE.ACESFilmicToneMapping; r.outputColorSpace = THREE.SRGBColorSpace;
    r.domElement.style.cssText = "display:block;width:100%;height:100%";
    host.appendChild(r.domElement);
    this.maxAniso = r.capabilities.getMaxAnisotropy();
    this.scene = new THREE.Scene();
    this.editCam = new THREE.PerspectiveCamera(50, 1, 0.1, 4000); this.editCam.position.set(9, 7, 11);
    this.otherCam = new THREE.PerspectiveCamera(50, 1, 0.1, 4000);
    this.camera = this.editCam;
    this.pmrem = new THREE.PMREMGenerator(r);
    this.sky = new Sky(); this.sky.scale.setScalar(2000); dimSky(this.sky);
    const u = this.sky.material.uniforms; u.turbidity.value = 3.5; u.rayleigh.value = 1.4; u.mieCoefficient.value = 0.004; u.mieDirectionalG.value = 0.82;
    this.scene.add(this.sky);
    this.grid = new THREE.GridHelper(60, 60, 0x8a93a6, 0x4b5366); this.grid.material.transparent = true; this.grid.material.opacity = 0.45; this.grid.userData.helper = true;
    this.scene.add(this.grid);
    this.target = new THREE.Object3D(); this.scene.add(this.target);
    this.box = null;
    this.size = { w: 640, h: 360, pr: 1 };
    const rt = new THREE.WebGLRenderTarget(640, 360, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(r, rt);
    this.renderPass = new RenderPass(this.scene, this.camera);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(640, 360), 0.25, 0.6, 1.0);
    this.composer.addPass(this.renderPass); this.composer.addPass(this.bloom); this.composer.addPass(new OutputPass());
    this.sync();
  }

  invalidate() { this.dirty = true; }

  setSize(w, h, pr) {
    pr = pr || 1; this.size = { w, h, pr };
    this.renderer.setPixelRatio(pr); this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(pr); this.composer.setSize(w, h);
    this.editCam.aspect = w / h; this.editCam.updateProjectionMatrix();
    this.otherCam.aspect = w / h; this.otherCam.updateProjectionMatrix();
    this.dirty = true;
  }

  setHelpers(on) { this.helpers = on; this.scene.traverse(o => { if (o.userData.helper) o.visible = on; }); this.dirty = true; }

  // ---- building the scene from the project ----------------------------------------------------------
  sync() {
    const p = this.project, seen = new Set();
    p.objects.forEach(o => {
      seen.add(o.id);
      let n = this.nodes.get(o.id);
      if (n && n.userData.type !== o.type) { this.removeNode(o.id); n = null; }
      if (!n) { n = this.makeNode(o); this.nodes.set(o.id, n); this.scene.add(n); }
      this.updateNode(n, o);
    });
    Array.from(this.nodes.keys()).forEach(id => { if (!seen.has(id)) this.removeNode(id); });
    this.applyWorld();
    this.setHelpers(this.helpers && !this.playing);
    this.select(this.selectedId);
    this.dirty = true;
  }

  removeNode(id) {
    const n = this.nodes.get(id); if (!n) return;
    if (n.userData.light && n.userData.light.shadow && n.userData.light.shadow.map) n.userData.light.shadow.map.dispose();
    this.scene.remove(n); this.nodes.delete(id);
  }

  geom(type) { return this.geoms[type] || (this.geoms[type] = geometryFor(type)); }

  makeNode(o) {
    const g = new THREE.Group(); g.userData = { id: o.id, type: o.type };
    if (o.type === "light") {
      const pick = new THREE.Mesh(new THREE.OctahedronGeometry(0.28), new THREE.MeshBasicMaterial({ color: 0xffffff }));
      pick.userData.helper = true; pick.castShadow = false; g.add(pick); g.userData.gizmo = pick;
      let L;
      if (o.light.kind === "sun") L = new THREE.DirectionalLight(0xffffff, 3);
      else if (o.light.kind === "spot") L = new THREE.SpotLight(0xffffff, 60, 0, 0.6, 0.4, 2);
      else L = new THREE.PointLight(0xffffff, 40, 0, 2);
      g.add(L); g.userData.light = L; g.userData.lightKind = o.light.kind;
      if (L.target) { this.scene.add(L.target); }
    } else if (o.type === "camera") {
      const cam = new THREE.PerspectiveCamera(45, 16 / 9, 0.3, 2.2);
      const helper = new THREE.CameraHelper(cam); helper.userData.helper = true; g.userData.camHelper = helper; g.userData.cam = cam;
      cam.rotation.y = Math.PI; g.add(cam);
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.35, 0.7), new THREE.MeshBasicMaterial({ color: 0x222833 }));
      body.userData.helper = true; g.add(body); g.userData.gizmo = body;
      g.add(helper);
      helper.matrixAutoUpdate = true;
    } else if (o.type === "model") {
      const holder = new THREE.Group(); g.add(holder); g.userData.holder = holder;
    } else {
      const m = new THREE.Mesh(this.geom(o.type), new THREE.MeshStandardMaterial());
      g.add(m); g.userData.mesh = m;
    }
    return g;
  }

  updateNode(g, o) {
    g.visible = o.visible !== false;
    g.position.set(o.position[0], o.position[1], o.position[2]);
    g.rotation.set(o.rotation[0] * DEG, o.rotation[1] * DEG, o.rotation[2] * DEG, "XYZ");
    g.scale.set(o.scale[0], o.scale[1], o.scale[2]);
    const s = this.project.settings;
    if (o.type === "light") {
      const L = g.userData.light, d = o.light;
      if (g.userData.lightKind !== d.kind) { this.removeNode(o.id); const n = this.makeNode(o); this.nodes.set(o.id, n); this.scene.add(n); this.updateNode(n, o); return; }
      L.color.set(d.color); L.intensity = d.intensity;
      g.userData.gizmo.material.color.set(d.color);
      g.scale.set(1, 1, 1);
      if (d.kind === "spot") { L.angle = Math.max(2, Math.min(80, d.angle)) * DEG; L.distance = d.distance || 0; }
      if (d.kind === "point") L.distance = d.distance || 0;
      L.castShadow = !!(o.castShadow && s.shadows);
      if (L.castShadow) {
        const sh = L.shadow;
        if (d.kind === "sun") { const q = 32; Object.assign(sh.camera, { left: -q, right: q, top: q, bottom: -q, near: 0.5, far: 120 }); sh.mapSize.set(4096, 4096); sh.bias = -0.0003; sh.normalBias = 0.03; sh.radius = 3; }
        else { sh.mapSize.set(2048, 2048); sh.bias = -0.0005; sh.normalBias = 0.02; sh.camera.near = 0.3; sh.camera.far = 80; sh.radius = 3; }
        sh.camera.updateProjectionMatrix();
      }
      return;
    }
    if (o.type === "camera") {
      g.userData.cam.fov = o.camera.fov; g.userData.cam.updateProjectionMatrix(); g.userData.camHelper.update();
      g.scale.set(1, 1, 1);
      return;
    }
    if (o.type === "model") {
      const holder = g.userData.holder, key = o.asset;
      if (g.userData.assetKey !== key) {
        g.userData.assetKey = key; holder.clear();
        if (key && this.project.assets[key]) this.loadModel(key).then(tpl => {
          if (g.userData.assetKey !== key) return;
          holder.clear(); holder.add(tpl.clone(true)); this.styleModel(holder, o); this.dirty = true;
        }).catch(() => {});
      }
      this.styleModel(holder, o);
      return;
    }
    const m = g.userData.mesh, mt = m.material, d = o.material || C.material();
    mt.color.set(d.color); mt.metalness = d.metalness; mt.roughness = d.roughness;
    mt.emissive.set(d.emissive); mt.emissiveIntensity = d.emissiveIntensity;
    mt.opacity = d.opacity; mt.transparent = d.opacity < 1; mt.envMapIntensity = s.environment;
    const tk = d.texture;
    if (tk !== m.userData.tex) {
      m.userData.tex = tk;
      if (!tk || !this.project.assets[tk]) { mt.map = null; mt.needsUpdate = true; }
      else this.loadTexture(tk).then(t => { if (m.userData.tex === tk) { mt.map = t; mt.needsUpdate = true; this.dirty = true; } });
    }
    m.castShadow = !!(o.castShadow && s.shadows && d.opacity >= 1); m.receiveShadow = !!(o.receiveShadow && s.shadows);
  }

  styleModel(holder, o) {
    const s = this.project.settings;
    holder.traverse(c => {
      if (c.isMesh) {
        c.castShadow = !!(o.castShadow && s.shadows); c.receiveShadow = !!(o.receiveShadow && s.shadows);
        (Array.isArray(c.material) ? c.material : [c.material]).forEach(mt => { if (mt && "envMapIntensity" in mt) mt.envMapIntensity = s.environment; });
      }
    });
  }

  loadTexture(key) {
    if (this.textures.has(key)) return this.textures.get(key);
    const pr = new Promise((res, rej) => {
      new THREE.TextureLoader().load(this.project.assets[key].data, t => {
        t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = this.maxAniso; res(t);
      }, undefined, rej);
    });
    this.textures.set(key, pr); return pr;
  }

  loadModel(key) {
    if (this.models.has(key)) return this.models.get(key);
    const a = this.project.assets[key];
    const pr = fetch(a.data).then(r => r.arrayBuffer()).then(buf => new Promise((res, rej) => {
      if (a.kind === "obj") {
        const root = new OBJLoader().parse(new TextDecoder().decode(buf));
        root.traverse(c => { if (c.isMesh) { c.material = new THREE.MeshStandardMaterial({ color: 0xcfd3dc, roughness: 0.6, metalness: 0.1 }); if (!c.geometry.attributes.normal) c.geometry.computeVertexNormals(); } });
        res(root);
      } else new GLTFLoader().parse(buf, "", g => res(g.scene), rej);
    }));
    this.models.set(key, pr); return pr;
  }

  /** the size of an imported model, to scale it to a sensible size when it is added */
  async measureModel(key) {
    const tpl = await this.loadModel(key), b = new THREE.Box3().setFromObject(tpl), v = new THREE.Vector3(); b.getSize(v);
    return { size: [v.x, v.y, v.z], min: [b.min.x, b.min.y, b.min.z] };
  }

  // ---- the world: sky, light from the sky, fog, bloom ------------------------------------------------------
  applyWorld() {
    const s = this.project.settings, sc = this.scene;
    const sunObj = this.project.objects.filter(o => o.type === "light" && o.light.kind === "sun" && o.visible)[0];
    let dir;
    if (sunObj) { const p = new THREE.Vector3().fromArray(sunObj.position); dir = p.length() > 0.01 ? p.normalize() : new THREE.Vector3(0, 1, 0); }
    else { const el = s.sunElevation * DEG, az = s.sunAzimuth * DEG; dir = new THREE.Vector3(Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az)); }
    const key = [s.background, s.skyColor, dir.x.toFixed(3), dir.y.toFixed(3), dir.z.toFixed(3)].join("|");
    if (key !== this.worldKey) {
      this.worldKey = key;
      if (this.envRT) this.envRT.dispose();
      if (s.background === "sky") {
        this.sky.material.uniforms.sunPosition.value.copy(dir);
        const tmp = new THREE.Scene(); const sk = new Sky(); sk.scale.setScalar(2000); dimSky(sk);
        sk.material.uniforms.turbidity.value = 3.5; sk.material.uniforms.rayleigh.value = 1.4; sk.material.uniforms.mieCoefficient.value = 0.004; sk.material.uniforms.mieDirectionalG.value = 0.82;
        sk.material.uniforms.sunPosition.value.copy(dir); tmp.add(sk);
        this.envRT = this.pmrem.fromScene(tmp, 0.02);
        sc.background = null;
      } else {
        this.envRT = this.pmrem.fromScene(new RoomEnvironment(), 0.04);
        sc.background = new THREE.Color(s.skyColor);
      }
      sc.environment = this.envRT.texture;
    }
    this.sky.visible = s.background === "sky";
    if (s.background !== "sky") sc.background = new THREE.Color(s.skyColor);
    this.renderer.toneMappingExposure = s.exposure;
    sc.fog = s.fog > 0 ? new THREE.FogExp2(s.background === "sky" ? 0xb4c8dc : new THREE.Color(s.skyColor), s.fog * 0.03) : null;
    this.bloom.strength = s.bloom; this.bloom.enabled = s.bloom > 0.001;
    this.nodes.forEach((g, id) => { if (g.userData.type !== "light" && g.userData.type !== "camera") { /* env intensity handled in updateNode */ } });
  }

  // ---- animation (movies) -------------------------------------------------------------------------------------
  applyPose(t) {
    this.project.objects.forEach(o => {
      const g = this.nodes.get(o.id); if (!g) return;
      const tr = this.project.anim.tracks[o.id]; if (!tr) return;
      const p = C.poseAt(this.project.anim, o, t);
      g.position.fromArray(p.position); g.rotation.set(p.rotation[0] * DEG, p.rotation[1] * DEG, p.rotation[2] * DEG, "XYZ");
      if (o.type !== "light" && o.type !== "camera") g.scale.fromArray(p.scale);
    });
    this.scene.updateMatrixWorld(true);
    this.dirty = true;
  }

  /** look through a camera object (movie view). Returns false if there is none. */
  useMovieCamera(id, aspect) {
    const g = id && this.nodes.get(id); if (!g || !g.userData.cam) { this.camera = this.editCam; return false; }
    g.updateMatrixWorld(true);
    const o = this.otherCam; o.fov = g.userData.cam.fov; o.aspect = aspect; o.near = 0.1; o.far = 4000; o.updateProjectionMatrix();
    g.matrixWorld.decompose(o.position, o.quaternion, new THREE.Vector3());
    o.updateMatrixWorld(true);
    this.camera = o; this.dirty = true; return true;
  }
  useEditCamera() { this.camera = this.editCam; this.dirty = true; }

  // ---- picking and selection --------------------------------------------------------------------------------------
  pick(ndcX, ndcY) {
    const rc = new THREE.Raycaster(); rc.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.camera);
    const list = []; this.nodes.forEach(g => { if (g.visible) list.push(g); });
    const hits = rc.intersectObjects(list, true);
    for (const h of hits) {
      if (h.object.userData.helper && !this.helpers) continue;
      if (h.object.type === "LineSegments" || h.object.isCameraHelper) continue;
      let n = h.object; while (n && !n.userData.id) n = n.parent;
      if (n) return n.userData.id;
    }
    return null;
  }

  select(id) {
    this.selectedId = id;
    if (this.box) { this.scene.remove(this.box); this.box.dispose && this.box.dispose(); this.box = null; }
    const g = id && this.nodes.get(id);
    if (g && !this.playing) { this.box = new THREE.BoxHelper(g, 0xffb02e); this.box.userData.helper = true; this.box.visible = this.helpers; this.scene.add(this.box); }
    this.dirty = true;
  }

  render() {
    if (this.box) this.box.update();
    this.renderPass.camera = this.camera;
    this.composer.render();
    this.dirty = false;
  }

  dispose() { this.stopPlay(); this.renderer.dispose(); if (this.renderer.domElement.parentNode) this.renderer.domElement.parentNode.removeChild(this.renderer.domElement); }

  // ---- playing a game -----------------------------------------------------------------------------------------------
  startPlay(cb) {
    this.stopPlay(); cb = cb || {}; this.playCb = cb;
    const p = this.project, S = p.settings, self = this;
    this.playing = true; this.setHelpers(false); this.select(this.selectedId);
    this.scene.updateMatrixWorld(true);
    const solids = [], pickups = [], hazards = [], goals = [], movers = [];
    let player = null;
    p.objects.forEach(o => {
      const g = this.nodes.get(o.id); if (!g || o.visible === false || !o.behaviour) return;
      const k = o.behaviour.kind, b = o.behaviour;
      const box = () => new THREE.Box3().setFromObject(g);
      if (k === "player" && !player) player = { o, g };
      else if (k === "solid") { const bx = box(); if (bx.max.y - bx.min.y < 0.4) bx.min.y = bx.max.y - 0.6; solids.push(bx); }
      else if (k === "pickup") { pickups.push({ g, taken: false }); movers.push({ g, spin: 100, bob: 0.12, base: g.position.y }); }
      else if (k === "goal") goals.push({ g });
      else if (k === "hazard") hazards.push({ g, static: true, box: box() });
      else if (k === "spinner") { hazards.push({ g, static: false }); movers.push({ g, spin: b.speed || 90, axis: b.axis || "y" }); }
      else if (k === "spin") movers.push({ g, spin: b.speed || 90, axis: b.axis || "y" });
      else if (k === "bounce") movers.push({ g, bob: b.distance || 1, rate: b.speed || 90, base: g.position.y });
    });
    const cam = this.otherCam; cam.fov = 60; cam.near = 0.1; cam.far = 4000; cam.aspect = this.size.w / this.size.h; cam.updateProjectionMatrix();
    this.camera = cam;
    const st = this.play = {
      solids, pickups, hazards, goals, movers, player, t: 0, score: 0, state: "run", yaw: 0.0, pitch: 0.38, dist: 7.5, keys: {}, vy: 0, ground: false, deaths: 0,
      first: S.cameraMode === "first", minY: -30
    };
    solids.forEach(b => { st.minY = Math.min(st.minY, b.min.y - 25); });
    this.hud = document.createElement("div");
    this.hud.style.cssText = "position:absolute;inset:0;pointer-events:none;font:600 16px/1.3 system-ui,sans-serif;color:#fff;text-shadow:0 1px 4px #000a";
    this.hud.innerHTML = '<div data-h="score" style="position:absolute;left:16px;top:12px;font-size:20px"></div><div data-h="title" style="position:absolute;left:0;right:0;top:12px;text-align:center;opacity:.9"></div>' +
      '<div data-h="msg" style="position:absolute;left:0;right:0;top:40%;text-align:center;font-size:34px"></div>' +
      '<div data-h="help" style="position:absolute;left:0;right:0;bottom:12px;text-align:center;font-size:13px;opacity:.8">W A S D / arrows move &middot; Space jump &middot; drag the mouse (or Q / E) to look &middot; wheel zooms &middot; R restarts &middot; Esc ' + (cb.onExit ? "goes back to the editor" : "frees the mouse") + '</div>';
    this.host.appendChild(this.hud);
    this.hudEl = k => this.hud.querySelector('[data-h="' + k + '"]');
    this.hudEl("title").textContent = S.title || p.name;
    this.updateHud();
    if (!player) { this.hudEl("msg").textContent = "Give one object the behaviour \"Player\" to play."; st.state = "nop"; }
    else { st.start = player.g.position.clone(); const b = new THREE.Box3().setFromObject(player.g), sz = new THREE.Vector3(); b.getSize(sz); st.half = sz.multiplyScalar(0.5); st.off = b.getCenter(new THREE.Vector3()).sub(player.g.position); st.pos = player.g.position.clone(); }
    const kd = e => {
      if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
      st.keys[e.code] = true;
      if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].indexOf(e.code) >= 0) e.preventDefault();
      if (e.code === "KeyR") { self.startPlay(cb); }
      if (e.code === "Escape") { if (document.pointerLockElement) document.exitPointerLock(); if (cb.onExit) cb.onExit(); }
    };
    const ku = e => { st.keys[e.code] = false; };
    const mm = e => { if (document.pointerLockElement === dom || (e.buttons & 1)) { st.yaw -= e.movementX * 0.005; st.pitch = Math.max(-0.2, Math.min(1.35, st.pitch + e.movementY * 0.004)); } };
    const wh = e => { st.dist = Math.max(2.5, Math.min(22, st.dist * (1 + Math.sign(e.deltaY) * 0.1))); e.preventDefault(); };
    const dom = this.renderer.domElement;
    const md = () => { if (dom.requestPointerLock && !document.pointerLockElement) { try { dom.requestPointerLock(); } catch (e) {} } };
    window.addEventListener("keydown", kd); window.addEventListener("keyup", ku); window.addEventListener("mousemove", mm); dom.addEventListener("wheel", wh, { passive: false }); dom.addEventListener("mousedown", md);
    this._playOff = () => { window.removeEventListener("keydown", kd); window.removeEventListener("keyup", ku); window.removeEventListener("mousemove", mm); dom.removeEventListener("wheel", wh); dom.removeEventListener("mousedown", md); if (document.pointerLockElement === dom) document.exitPointerLock(); };
    let last = performance.now();
    const loop = now => {
      if (!this.playing) return;
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      this.stepPlay(dt); this.render();
      this._raf = requestAnimationFrame(loop);
    };
    this._raf = requestAnimationFrame(loop);
    // a hook for tests and for the editor
    this.playState = st;
  }

  updateHud() {
    const st = this.play; if (!st) return;
    const total = st.pickups.length;
    this.hudEl("score").textContent = total ? "Coins: " + st.score + " / " + total : "";
  }

  stepPlay(dt) {
    const st = this.play, S = this.project.settings; if (!st) return;
    st.t += dt;
    const D = Math.PI / 180;
    st.movers.forEach(m => {
      if (m.spin) { const ax = m.axis || "y"; m.g.rotation[ax] += m.spin * D * dt; }
      if (m.bob) m.g.position.y = m.base + Math.sin(st.t * (m.rate || 180) * D) * m.bob * (m.rate ? 0.5 : 1);
    });
    if (st.state === "nop") { this.camera.position.set(0, 8, 14); this.camera.lookAt(0, 0, 0); return; }
    const k = st.keys, pl = st.player;
    if (st.state === "run") {
      if (k.KeyQ) st.yaw += 1.8 * dt; if (k.KeyE) st.yaw -= 1.8 * dt;
      const f = (k.KeyW || k.ArrowUp ? 1 : 0) - (k.KeyS || k.ArrowDown ? 1 : 0), r = (k.KeyD || k.ArrowRight ? 1 : 0) - (k.KeyA || k.ArrowLeft ? 1 : 0);
      let mx = -Math.sin(st.yaw) * f + Math.cos(st.yaw) * r, mz = -Math.cos(st.yaw) * f - Math.sin(st.yaw) * r;
      const len = Math.hypot(mx, mz); if (len > 0) { mx /= len; mz /= len; const want = Math.atan2(mx, mz); let d = want - pl.g.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d)); pl.g.rotation.y += d * Math.min(1, dt * 14); }
      if (k.Space && st.ground) { st.vy = S.jump; st.ground = false; }
      st.vy -= S.gravity * dt; if (st.vy < -50) st.vy = -50;
      this.moveAxis(0, mx * S.speed * dt); this.moveAxis(2, mz * S.speed * dt); this.moveAxis(1, st.vy * dt);
      pl.g.position.copy(st.pos);
      const pb = new THREE.Box3().setFromCenterAndSize(st.pos.clone().add(st.off), st.half.clone().multiplyScalar(2));
      st.pickups.forEach(c => { if (!c.taken && pb.intersectsBox(new THREE.Box3().setFromObject(c.g).expandByScalar(0.25))) { c.taken = true; c.g.visible = false; st.score++; this.updateHud(); if (this.playCb.onScore) this.playCb.onScore(st.score); } });
      let won = false;
      st.goals.forEach(gl => { if (pb.intersectsBox(new THREE.Box3().setFromObject(gl.g))) won = true; });
      if (!st.goals.length && st.pickups.length && st.score >= st.pickups.length) won = true;
      if (won) { st.state = "won"; this.hudEl("msg").textContent = "You win!  Press R to play again"; if (this.playCb.onWin) this.playCb.onWin(); }
      st.hazards.forEach(h => { const hb = h.static ? h.box : new THREE.Box3().setFromObject(h.g); if (st.state === "run" && pb.intersectsBox(hb.clone().expandByScalar(-0.05))) this.respawn("Ouch!"); });
      if (st.pos.y < st.minY) this.respawn("Fell off!");
    }
    // camera
    const tgt = st.pos.clone().add(st.off); const c = this.camera;
    if (st.first) { pl.g.visible = false; c.position.copy(tgt).add(new THREE.Vector3(0, st.half.y * 0.7, 0)); const lp = Math.cos(st.pitch - 0.38); c.lookAt(c.position.x - Math.sin(st.yaw) * lp, c.position.y - Math.sin(st.pitch - 0.38), c.position.z - Math.cos(st.yaw) * lp); }
    else { pl.g.visible = true; tgt.y += st.half.y * 0.4; c.position.set(tgt.x + Math.sin(st.yaw) * Math.cos(st.pitch) * st.dist, tgt.y + Math.sin(st.pitch) * st.dist, tgt.z + Math.cos(st.yaw) * Math.cos(st.pitch) * st.dist); c.lookAt(tgt); }
  }

  moveAxis(ax, d) {
    const st = this.play, pos = st.pos, half = st.half, off = st.off, A = ["x", "y", "z"][ax];
    pos[A] += d; if (ax === 1) st.ground = false;
    const eps = 1e-4;
    for (let i = 0; i < st.solids.length; i++) {
      const b = st.solids[i];
      const lo = pos.clone().add(off).sub(half), hi = pos.clone().add(off).add(half);
      if (lo.x < b.max.x && hi.x > b.min.x && lo.y < b.max.y && hi.y > b.min.y && lo.z < b.max.z && hi.z > b.min.z) {
        if (d > 0) pos[A] = b.min[A] - half[A] - off[A] - eps;
        else if (d < 0) { pos[A] = b.max[A] + half[A] - off[A] + eps; if (ax === 1) st.ground = true; }
        if (ax === 1) st.vy = 0;
      }
    }
  }

  respawn(msg) {
    const st = this.play; st.pos.copy(st.start); st.vy = 0; st.deaths++;
    this.hudEl("msg").textContent = msg; clearTimeout(this._mt); this._mt = setTimeout(() => { if (this.play && this.play.state === "run") this.hudEl("msg").textContent = ""; }, 900);
  }

  stopPlay() {
    if (this._playOff) { this._playOff(); this._playOff = null; }
    cancelAnimationFrame(this._raf); clearTimeout(this._mt);
    if (this.hud) { this.hud.remove(); this.hud = null; }
    const was = this.playing; this.playing = false; this.play = null; this.playState = null;
    if (was) { this.camera = this.editCam; this.sync(); }
  }
}
