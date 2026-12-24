/* HumanLang Play: the stage. Builds the 3D scene from a project and draws it (PBR, shadows, sky, bloom, anti-aliasing).
   The editor, the movie renderer and the exported games all use this same file, so they look the same. */
import * as THREE from "three";
import { ProbeGI } from "./gi.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { GTAOPass } from "three/addons/postprocessing/GTAOPass.js";
import { FullScreenQuad } from "three/addons/postprocessing/Pass.js";
import { Sky } from "three/addons/objects/Sky.js";
import { Sound } from "./audio.js";
import { Logic } from "./logic.js";
import { makeCar, Vehicles } from "./vehicle.js";
import { buffers as meshBuffers } from "./meshedit.js";
import { applyRig } from "./meshrig.js";
import { GameUI } from "./ui.js";
import { Particles } from "./particles.js";
import { makeMannequin, Rig } from "./anim.js";
import { makeWater, waveHeight } from "./water.js";
import { GraphRunner } from "./animgraph.js";
import * as MG from "./matgraph.js";
import { applyPBR, hasMaps } from "./pbr.js";
import { buildModelRig, skelSig, listParts } from "./modelrig.js";
import { Ragdoll } from "./ragdoll.js";
import { scatterSig, terrainSig, makeTerrain, makeScatter, updateTerrainLOD, updateScatterLOD, autoLOD } from "./world.js";
import * as SkeletonUtils from "three/addons/utils/SkeletonUtils.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { OBJLoader } from "three/addons/loaders/OBJLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";

const C = self.HLStudioCore;
const LENS_SHADER = {   // depth of field, motion blur (from camera movement) and screen-space reflections, all from one depth picture
  uniforms: { tDiffuse: { value: null }, tDepth: { value: null }, res: { value: new THREE.Vector2(1280, 720) }, near: { value: 0.1 }, far: { value: 1000 }, dof: { value: 0 }, focus: { value: 0 }, motion: { value: 0 }, ssr: { value: 0 },
    invVP: { value: new THREE.Matrix4() }, prevVP: { value: new THREE.Matrix4() }, VP: { value: new THREE.Matrix4() }, camPos: { value: new THREE.Vector3() } },
  vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
  fragmentShader: `#include <packing>
    uniform sampler2D tDiffuse, tDepth; uniform vec2 res; uniform float near, far, dof, focus, motion, ssr; uniform mat4 invVP, prevVP, VP; uniform vec3 camPos; varying vec2 vUv;
    float rawDepth(vec2 uv){ return unpackRGBAToDepth(texture2D(tDepth, uv)); }
    float dist(float d){ return -perspectiveDepthToViewZ(d, near, far); }
    vec3 worldAt(vec2 uv, float d){ vec4 w = invVP * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0); return w.xyz / w.w; }
    void main(){
      vec3 col = texture2D(tDiffuse, vUv).rgb; float d0 = rawDepth(vUv); bool sky = d0 > 0.99999;
      // reflections: march a ray through the depth picture, for surfaces that face up (floors, water, wet ground)
      if (ssr > 0.0 && !sky) {
        vec3 P = worldAt(vUv, d0); vec3 px = worldAt(vUv + vec2(1.0 / res.x, 0.0), rawDepth(vUv + vec2(1.0 / res.x, 0.0))), py = worldAt(vUv + vec2(0.0, 1.0 / res.y), rawDepth(vUv + vec2(0.0, 1.0 / res.y)));
        vec3 N = normalize(cross(py - P, px - P)); if (N.y < 0.0) N = -N;
        if (N.y > 0.75) {
          vec3 V = normalize(P - camPos), R = reflect(V, N); float fres = pow(1.0 - clamp(dot(-V, N), 0.0, 1.0), 3.0) * 0.9 + 0.04; vec3 hit = vec3(0.0); float found = 0.0;
          float stepLen = max(0.05, dist(d0) * 0.04); vec3 q = P + N * 0.03;
          for (int i = 0; i < 40; i++) { q += R * stepLen; stepLen *= 1.08; vec4 c = VP * vec4(q, 1.0); if (c.w <= 0.0) break; vec3 ndc = c.xyz / c.w; vec2 uv = ndc.xy * 0.5 + 0.5; if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) break;
            float sd = rawDepth(uv); float sceneDist = dist(sd), rayDist = dist(ndc.z * 0.5 + 0.5); if (rayDist > sceneDist && rayDist - sceneDist < stepLen * 2.5 + 0.2) { hit = texture2D(tDiffuse, uv).rgb; float edge = smoothstep(0.0, 0.1, min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y))); found = edge; break; } }
          col = mix(col, hit, found * fres * ssr);
        }
      }
      // motion blur: where this point was on screen last frame
      if (motion > 0.0 && !sky) {
        vec4 pc = prevVP * vec4(worldAt(vUv, d0), 1.0); vec2 pu = pc.xy / pc.w * 0.5 + 0.5; vec2 v = (vUv - pu) * motion; float len = length(v); if (len > 0.06) v *= 0.06 / len;
        vec3 acc = col; for (int i = 1; i < 8; i++) { float k = float(i) / 7.0 - 0.5; acc += texture2D(tDiffuse, vUv + v * k).rgb; } col = acc / 8.0;
      }
      // depth of field: blur by how far a point is from the focus distance (focus 0 = whatever is in the middle of the picture)
      if (dof > 0.0) {
        float f = focus > 0.0 ? focus : dist(rawDepth(vec2(0.5)));
        float dd = sky ? far : dist(d0); float coc = clamp(abs(dd - f) / max(f, 0.5) * dof * 0.03, 0.0, 0.03);
        if (coc > 0.0008) { vec3 acc = col; float wsum = 1.0; for (int i = 0; i < 20; i++) { float a = float(i) * 2.399963, r = sqrt((float(i) + 0.5) / 20.0) * coc; vec2 o = vec2(cos(a), sin(a) * res.x / res.y) * r;
            float sd = rawDepth(vUv + o); float sdist = sd > 0.99999 ? far : dist(sd); float w = (sdist < dd - 0.5 && abs(sdist - f) / max(f, 0.5) * dof * 0.03 < length(o)) ? 0.0 : 1.0; acc += texture2D(tDiffuse, vUv + o).rgb * w; wsum += w; } col = acc / wsum; }
      }
      gl_FragColor = vec4(col, 1.0);
    }`
};
const GRADE_SHADER = {   // the last touch of a film look, after tone mapping: gentle contrast, vignette, a little grain
  uniforms: { tDiffuse: { value: null }, time: { value: 0 }, vignette: { value: 0.32 }, grain: { value: 0.018 }, contrast: { value: 1.06 }, saturation: { value: 1.06 }, warmth: { value: 0 }, chroma: { value: 0 }, pixel: { value: 0 }, scan: { value: 0 }, res: { value: new THREE.Vector2(1280, 720) } },
  vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
  fragmentShader: `uniform sampler2D tDiffuse; uniform float time, vignette, grain, contrast, saturation, warmth, chroma, pixel, scan; uniform vec2 res; varying vec2 vUv;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)) + time) * 43758.5453); }
    void main(){ vec2 uv0 = vUv; if (pixel > 0.5) { vec2 cell = res / pixel; uv0 = (floor(vUv * cell) + 0.5) / cell; }
      vec4 c = texture2D(tDiffuse, uv0); vec3 col = c.rgb;
      if (chroma > 0.0) { vec2 o = (vUv - 0.5) * chroma; col.r = texture2D(tDiffuse, uv0 + o).r; col.b = texture2D(tDiffuse, uv0 - o).b; }
      col.r *= 1.0 + warmth * 0.14; col.b *= 1.0 - warmth * 0.14;
      if (scan > 0.0) col *= 1.0 - scan * 0.35 * (0.5 + 0.5 * sin(vUv.y * res.y * 3.14159));
      col = (col - 0.5) * contrast + 0.5; float l = dot(col, vec3(0.2126,0.7152,0.0722)); col = mix(vec3(l), col, saturation);
      vec2 d = vUv - 0.5; col *= 1.0 - vignette * smoothstep(0.25, 0.85, length(d) * 1.25);
      col += (hash(vUv * 1200.0) - 0.5) * grain; gl_FragColor = vec4(clamp(col, 0.0, 1.0), c.a); }`
};
const PRESENT_SHADER = {   // shows a path-traced picture with the same film colours as the real-time view
  vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
  fragmentShader: `uniform sampler2D map; uniform float vignette, grain, contrast, saturation; varying vec2 vUv;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
    void main(){ vec3 col = texture2D(map, vUv).rgb;
      gl_FragColor = vec4(col, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      col = gl_FragColor.rgb; col = (col - 0.5) * contrast + 0.5; float l = dot(col, vec3(0.2126,0.7152,0.0722)); col = mix(vec3(l), col, saturation);
      vec2 d = vUv - 0.5; col *= 1.0 - vignette * smoothstep(0.25, 0.85, length(d) * 1.25); col += (hash(vUv * 1200.0) - 0.5) * grain;
      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0); }`
};
const SKY_GAIN = 0.35;   // the sky shader is very bright; this keeps it (and the light taken from it) in a pleasant range
function dimSky(sky) { sky.material.fragmentShader = sky.material.fragmentShader.replace(/gl_FragColor\s*=\s*vec4\(\s*retColor\s*,\s*1\.0\s*\)\s*;/, "gl_FragColor = vec4( retColor * " + SKY_GAIN.toFixed(3) + ", 1.0 );"); sky.material.needsUpdate = true; }
const DEG = Math.PI / 180;
// the path tracer expects newer three.js scenes, which have these two rotations; give older scenes the same
["backgroundRotation", "environmentRotation"].forEach(k => {
  if (!(k in THREE.Scene.prototype)) Object.defineProperty(THREE.Scene.prototype, k, { configurable: true,
    get() { const v = new THREE.Euler(); Object.defineProperty(this, k, { value: v, writable: true, configurable: true }); return v; },
    set(v) { Object.defineProperty(this, k, { value: v, writable: true, configurable: true }); } });
});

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

function checkerTexture() { const c = document.createElement("canvas"); c.width = c.height = 512; const x = c.getContext("2d"); for (let i = 0; i < 16; i++) for (let j = 0; j < 16; j++) { x.fillStyle = (i + j) % 2 ? "#c9ced6" : "#5b6472"; x.fillRect(i * 32, j * 32, 32, 32); } x.fillStyle = "#e0555c"; x.font = "bold 48px sans-serif"; x.fillText("↑ V", 20, 70); x.fillStyle = "#4aa3ff"; x.fillText("U →", 20, 500); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }
export class Stage {
  constructor(host, project, opts) {
    opts = opts || {};
    this.host = host; this.project = project; this.opts = opts;
    this.nodes = new Map(); this.geoms = {}; this.textures = new Map(); this.models = new Map();
    this.dirty = true; this.playing = false; this.helpers = true; this.selectedId = null; this.worldKey = "";
    const r = this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, powerPreference: "high-performance" });
    r.debug.onShaderError = (gl, program, vs, fs) => {   // your own shader code has a mistake: say where, instead of a silent black object
      const log = String(gl.getShaderInfoLog(fs) || "") + "\n" + String(gl.getShaderInfoLog(vs) || "");
      this.shaderError = log.split("\n").filter(l => /ERROR|WARNING/.test(l)).slice(0, 4).map(l => l.replace(/^ERROR: 0:(\d+):/, "line $1 of the generated shader:")).join("\n") || "The shader could not be built.";
      if (this.onShaderError) this.onShaderError(this.shaderError);
    };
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
    this.composer.addPass(this.renderPass); this.composer.addPass(this.bloom);
    this.lens = new ShaderPass(LENS_SHADER); this.lens.enabled = false; this.composer.addPass(this.lens); this.composer.addPass(new OutputPass());
    this.depthRT = null; this.depthMat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); this.prevVP = new THREE.Matrix4(); this.havePrev = false;
    this.grade = new ShaderPass(GRADE_SHADER); this.grade.enabled = false; this.composer.addPass(this.grade);
    this.ultra = false; this.ptActive = false;
    this.physP = import("./physics.js").then(m => { this.physMod = m; return m.loadPhysics(); }).then(R => { this.R = R; }).catch(() => { this.R = null; });
    this.sync();
  }

  invalidate() { this.dirty = true; }

  setSize(w, h, pr) {
    pr = pr || 1; this.size = { w, h, pr };
    this.renderer.setPixelRatio(pr); this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(pr); this.composer.setSize(w, h); if (this.grade) this.grade.uniforms.res.value.set(w * pr, h * pr);
    this.editCam.aspect = w / h; this.editCam.updateProjectionMatrix();
    this.otherCam.aspect = w / h; this.otherCam.updateProjectionMatrix();
    this.dirty = true;
  }

  setHelpers(on) { this.helpers = on; this.scene.traverse(o => { if (o.userData.helper) o.visible = on; }); this.dirty = true; }

  // ---- building the scene from the project ----------------------------------------------------------
  sync() {
    const p = this.project, seen = new Set(); this._animMats = false;
    p.objects.forEach(o => {
      seen.add(o.id);
      let n = this.nodes.get(o.id);
      if (n && n.userData.type !== o.type) { this.removeNode(o.id); n = null; }
      if (!n) { n = this.makeNode(o); this.nodes.set(o.id, n); this.scene.add(n); }
      this.updateNode(n, o);
    });
    Array.from(this.nodes.keys()).forEach(id => { if (!seen.has(id)) this.removeNode(id); });
    this.applyParents();
    if (this.invalidateScatter) { this.invalidateScatter = false; p.objects.forEach(o => { if (o.type === "scatter") { const n = this.nodes.get(o.id); if (n) this.updateNode(n, o); } }); }
    this.applyWorld();
    this.setHelpers(this.helpers && !this.playing);
    this.select(this.selectedId, this.extraSel);
    this.dirty = true; this.ptInvalidate && this.ptInvalidate();
  }

  removeNode(id) {
    const n = this.nodes.get(id); if (!n) return; if (n.userData.fx) n.userData.fx.dispose();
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
    } else if (o.type === "group") {   // an empty holder: things attached to it move together (only drawn in the editor)
      const pick = new THREE.Mesh(new THREE.OctahedronGeometry(0.22), new THREE.MeshBasicMaterial({ color: 0x8fd0ff, wireframe: true }));
      pick.userData.helper = true; pick.castShadow = false; g.add(pick); g.userData.gizmo = pick;
    } else if (o.type === "particles") {
      const pick = new THREE.Mesh(new THREE.IcosahedronGeometry(0.25, 0), new THREE.MeshBasicMaterial({ color: 0xffb02e, wireframe: true }));
      pick.userData.helper = true; pick.castShadow = false; g.add(pick); g.userData.gizmo = pick;
      g.userData.fx = new Particles(g, this.fxCtx());
    } else if (o.type === "terrain" || o.type === "scatter" || o.type === "water") {
      const holder = new THREE.Group(); g.add(holder); g.userData.holder = holder;
    } else if (o.type === "model") {
      const holder = new THREE.Group(); g.add(holder); g.userData.holder = holder;
    } else {
      const m = new THREE.Mesh(o.type === "mesh" ? new THREE.BufferGeometry() : this.geom(o.type), new THREE.MeshStandardMaterial());
      g.add(m); g.userData.mesh = m;
    }
    return g;
  }

  updateNode(g, o) {
    g.visible = o.visible !== false && this.levelOk(o);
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
    if (o.type === "group") { this.dirty = true; return; }
    if (o.type === "particles") {
      const k = JSON.stringify(o.particles || {}), f = g.userData.fx; f.root.visible = g.visible; f.ownerName = o.name; if (g.userData.fkey !== k) { g.userData.fkey = k; f.configure(o.particles); f.sT = undefined; if (this.project.kind === "movie") f.seek(this.curT || 0); }
      this.dirty = true; return;
    }
    if (o.type === "terrain") {
      const key = terrainSig(o.terrain);
      if (g.userData.tkey !== key) {
        g.userData.tkey = key; const h = g.userData.holder; h.clear(); const t = makeTerrain(o); h.add(t); g.userData.heights = t.userData.heights; g.userData.heightAt = t.userData.heightAt; g.userData.terrainGroup = t; this.invalidateScatter = true;
      }
      const m = (g.userData.terrainGroup.userData.terrain || {}).mat, d = o.material || C.material(); if (m) { m.color.set(d.color === "#cfd3dc" ? "#ffffff" : d.color); m.roughness = Math.max(0.5, d.roughness); m.envMapIntensity = s.environment; this.applyGraph(m, d); }
      g.userData.terrainGroup.children.forEach(c => { c.castShadow = !!(o.castShadow && s.shadows); c.receiveShadow = !!(o.receiveShadow && s.shadows); });
      return;
    }
    if (o.type === "water") {
      const key = JSON.stringify(o.water || {}); if (g.userData.wkey !== key) { g.userData.wkey = key; const h = g.userData.holder; h.clear(); const w = makeWater(o); h.add(w); g.userData.waterGroup = w; g.userData.skey = null; }
      { const tr = this.groundFor({ scatter: {} }), sk = key + "|" + (tr ? tr.key : "none") + o.position.join(","); if (g.userData.skey !== sk && g.userData.waterGroup.userData.bakeShore) { g.userData.skey = sk; g.userData.waterGroup.userData.bakeShore(o.position[0], o.position[2], o.position[1], tr ? tr.fn : (x, z) => this.floorAt(x, z, o.position[1])); this.dirty = true; } }
      g.position.set(o.position[0], o.position[1], o.position[2]); g.scale.set(1, 1, 1); g.rotation.set(0, o.rotation[1] * Math.PI / 180, 0); const wg = g.userData.waterGroup; if (wg) { wg.userData.water.mat.envMapIntensity = s.environment * 1.5; wg.userData.water.mesh.receiveShadow = !!s.shadows; } this.dirty = true; return;
    }
    if (o.type === "scatter") {
      const terr = this.groundFor(o), key = JSON.stringify([scatterSig(o.scatter), o.position, terr ? terr.key : ""]);
      if (g.userData.skey !== key) { g.userData.skey = key; const h = g.userData.holder; h.clear(); const grp = makeScatter(o, terr ? terr.fn : null); h.add(grp); g.userData.scatterGroup = grp; g.userData.noShadowToggle = 1; }
      g.position.set(o.position[0], o.position[1], o.position[2]); g.scale.set(1, 1, 1); g.rotation.set(0, 0, 0);
      const gp = g.userData.scatterGroup; if (gp) gp.traverse(c => { if (c.isInstancedMesh) { c.material.envMapIntensity = s.environment; c.receiveShadow = !!s.shadows; } });
      return;
    }
    if (o.type === "model") {
      const holder = g.userData.holder, key = o.asset, akey = (key === "builtin:car" ? key + "|" + ((o.behaviour && o.behaviour.color) || "") + "|" + ((o.behaviour && o.behaviour.style) || "car") : key) + (o.skel && o.skel.bones && o.skel.bones.length ? "|skel" + skelSig(o.skel) : "");
      if (g.userData.assetKey !== akey) {
        g.userData.assetKey = akey; holder.clear(); g.userData.rig = null;
        if (key && (key.startsWith("builtin:") || this.project.assets[key])) this.loadModel(key).then(m => {
          if (g.userData.assetKey !== akey) return;
          holder.clear(); let inst = key === "builtin:mannequin" ? makeMannequin() : key === "builtin:car" ? makeCar(o.behaviour && o.behaviour.color, o.behaviour && o.behaviour.style) : { scene: SkeletonUtils.clone(m.scene), clips: m.clips };
          inst.scene.userData.modelRoot = true;
          if (o.skel && o.skel.bones && o.skel.bones.length && key !== "builtin:mannequin" && key !== "builtin:car") { try { const r = buildModelRig(inst.scene, inst.clips, o.skel); inst = r; if (r.helper) { inst.scene.add(r.helper); r.helper.visible = this.helpers && this.selectedId === o.id; g.userData.skelHelper = r.helper; if (this.boneMark && this.boneMark.id === o.id) r.helper.userData.draw(this.boneMark.name); } } catch (e) { console.warn("skeleton failed", e); } } else g.userData.skelHelper = null;
          holder.add(inst.scene); g.userData.rig = new Rig(inst.scene, inst.clips); autoLOD(inst.scene).then(r => { if (r && r.length) { this.styleModel(holder, o); this.dirty = true; } }); this.styleModel(holder, o); this.refreshRig(g, o); this.dirty = true; this.ptInvalidate(); if (this.onRig) this.onRig(o.id);
        }).catch(() => {});
      }
      this.styleModel(holder, o); this.refreshRig(g, o);
      return;
    }
    let m = g.userData.mesh, mt = m.material; const d = o.material || C.material();
    if (o.type === "mesh" && o.mesh) {
      const sig = o.mesh.rev + ":" + o.mesh.v.length + ":" + o.mesh.f.length + ":" + (o.mesh.smooth || 0) + (o.mesh.subsurf || 0) + (o.mesh.solidify || 0) + (o.mesh.mirror || []).join("") + (o.mesh.array ? o.mesh.array.count : "") + (o.mesh.mods ? JSON.stringify(o.mesh.mods) : "");
      if (m.userData.msig !== sig) { m.userData.msig = sig; const b = meshBuffers(o.mesh, o.mesh.smooth != null ? o.mesh.smooth : 35), ge = new THREE.BufferGeometry(); ge.setAttribute("position", new THREE.BufferAttribute(b.pos, 3)); ge.setAttribute("normal", new THREE.BufferAttribute(b.nor, 3)); ge.setAttribute("uv", new THREE.BufferAttribute(b.uv, 2)); if (b.col) ge.setAttribute("color", new THREE.BufferAttribute(b.col, 3)); if (b.skinIndex) { ge.setAttribute("skinIndex", new THREE.BufferAttribute(b.skinIndex, 4)); ge.setAttribute("skinWeight", new THREE.BufferAttribute(b.skinWeight, 4)); } if (!!b.col !== !!mt.vertexColors) { mt.vertexColors = !!b.col; mt.needsUpdate = true; } ge.setIndex(new THREE.BufferAttribute(b.idx, 1)); ge.computeBoundingSphere(); ge.computeBoundingBox(); const old = m.geometry; m.geometry = ge; if (old) old.dispose(); const had = m.userData.msig; m = applyRig(g, o, ge); m.userData.msig = had; this.dirty = true; if (g.userData.rig) this.rigChanged = true; }
    }
    if (o.type === "mesh" && o.mesh && o.mesh.checker) { if (!this._checker) this._checker = checkerTexture(); if (mt.map !== this._checker) { mt.map = this._checker; mt.needsUpdate = true; } m.userData.tex = "__checker"; } else if (m.userData.tex === "__checker") { m.userData.tex = null; mt.map = null; mt.needsUpdate = true; }
    mt.color.set(d.color); mt.metalness = d.metalness; mt.roughness = d.roughness;
    mt.emissive.set(d.emissive); mt.emissiveIntensity = d.emissiveIntensity;
    const aMap = !!(d.maps && d.maps.opacity); mt.opacity = d.opacity; mt.transparent = d.opacity < 1 || (aMap && !d.cutout); mt.alphaTest = aMap && d.cutout ? 0.5 : 0; mt.envMapIntensity = s.environment;
    this.applyGraph(mt, d);
    const tk = o.type === "mesh" && o.mesh && o.mesh.checker ? "__checker" : d.texture;
    if (tk === "__checker") mt.userData._pbr = null; else applyPBR(this, mt, d);
    m.userData.tex = tk;
    m.castShadow = !!(o.castShadow && s.shadows && d.opacity >= 1); m.receiveShadow = !!(o.receiveShadow && s.shadows);
    if (o.type === "mesh" && g.userData.rig) this.refreshRig(g, o);
  }

  /** the terrain (if any) a scatter sits on: its height function in world space */
  groundFor(o) {
    const want = (o.scatter && o.scatter.terrain) || "", t = this.project.objects.filter(x => x.type === "terrain" && x.visible !== false && (want ? x.id === want : true))[0];
    if (!t) return null; const g = this.nodes.get(t.id); if (!g || !g.userData.heightAt) { this.invalidateScatter = true; return null; }
    const px = t.position[0], py = t.position[1], pz = t.position[2], half = (t.terrain && t.terrain.size || 200) / 2;
    return { key: t.id + terrainSig(t.terrain) + t.position.join(","), fn: (x, z) => (Math.abs(x - px) > half || Math.abs(z - pz) > half) ? null : g.userData.heightAt(x - px, z - pz) + py };
  }
  /** height of the ground at x, z (null if there is none), for placing things */
  /** the top of the water at x, z in world space (null when there is none there): used for swimming */
  waterAt(x, z) {
    let best = null; const t = (performance.now() / 1000) % 3600;
    this.project.objects.forEach(o => { if (o.type !== "water" || o.visible === false) return; const w = o.water || {}, half = (w.size || 400) / 2; if (Math.abs(x - o.position[0]) > half || Math.abs(z - o.position[2]) > half) return; const p = Object.assign({ waves: 0.35, scale: 0.12, speed: 1 }, w), y = o.position[1] + waveHeight(p, x, z, t); if (best == null || y > best) best = y; });
    return best;
  }
  groundAt(x, z) { const t = this.groundFor({ scatter: {} }); return t ? t.fn(x, z) : null; }
  /** the standing height at x, z for foot IK: land first, then the tops of solid boxes a step or less above refY */
  floorAt(x, z, refY) {
    const t = this.groundAt(x, z); if (t != null) return t;
    const st = this.play; if (!st) return null; let best = null;
    st.solids.forEach(b => { if (x >= b.min.x && x <= b.max.x && z >= b.min.z && z <= b.max.z && b.max.y <= refY + 0.7 && (best == null || b.max.y > best)) best = b.max.y; });
    return best;
  }
  /** a point in the world from a name: "player", "camera" or an object's name */
  targetPoint(name, out) {
    const st = this.play; if (!name) return null; const n = String(name).toLowerCase();
    if (n === "player") return st && st.player ? out.copy(st.player.g.position).add(new THREE.Vector3(0, 1.5, 0)) : null;
    if (n === "camera") return this.camera.getWorldPosition(out);
    const o = this.project.objects.find(x => x.name.toLowerCase() === n && x.visible !== false), g = o && this.nodes.get(o.id);
    return g ? g.getWorldPosition(out) : null;
  }
  /** each frame while playing: feed the animation graphs and the IK (feet, hands, looking) of every rigged object */
  driveRigs(dt) {
    const st = this.play; if (!st || !st.rigs) return; const pl = st.player, tmp = new THREE.Vector3();
    st.rigs.forEach(e => {
      const { o, g, r } = e; if (!r || !g.visible) return;
      const p = g.getWorldPosition(new THREE.Vector3()), dx = p.x - e.prev.x, dz = p.z - e.prev.z; e.prev.copy(p);
      const sp = dt > 0 ? Math.hypot(dx, dz) / dt : 0; e.speed += (Math.min(sp, 60) - e.speed) * Math.min(1, dt * 12);
      const isP = pl && pl.o === o, n = this.logic && this.logic.npcs && this.logic.npcs.find(m => m.g === g), rag = st.rd && st.rd.get(o.id);
      if (r.graph) {
        const P = r.graph.params, k = st.keys || {}, air = isP ? !st.ground : false;
        P.speed = e.speed; P.moving = e.speed > 0.15; P.running = isP ? !!(k.ShiftLeft || k.ShiftRight) && e.speed > 0.15 : e.speed > 3.5;
        P.grounded = !air; P.jumping = air && st.vy > 0 && !st.swimming; P.falling = air && st.vy <= 0 && !st.swimming; P.swimming = isP ? !!st.swimming : false;
        P.dead = !!(n && n.dead) || !!rag; P.hurt = !!(n && n.flashT > 0);
      }
      const ik = o.ik;
      if (ik && !rag) {
        const refY = p.y, feet = ik.feet && ik.feet.on, look = ik.look || {}, hands = ik.hands || [];
        const lt = (st.lookAt && st.lookAt[o.id]) || (look.on ? look.target : "");
        let lp = null, lw = 0;
        if (lt && !(isP && String(lt).toLowerCase() === "player")) { lp = this.targetPoint(lt, tmp.clone()); if (lp) { const d = lp.distanceTo(p), range = look.range || 12; lw = (look.weight == null ? 1 : look.weight) * Math.max(0, Math.min(1, (range - d) / Math.max(1, range * 0.3))); } }
        const targets = hands.map(h => { const tp = h.target ? this.targetPoint(h.target, new THREE.Vector3()) : null; return tp ? { side: h.side, kind: "arm", target: tp, weight: h.weight == null ? 1 : h.weight } : null; }).filter(Boolean);
        r.ik = (feet || lp || targets.length) ? { feet: feet ? { weight: ik.feet.weight == null ? 1 : ik.feet.weight } : null, ground: (x, z) => this.floorAt(x, z, refY), hands: targets, look: lp ? { target: lp, weight: lw, limit: look.limit == null ? 70 : look.limit } : null } : null;
      } else r.ik = null;
    });
  }
  /** make an object go limp (a ragdoll). opt: {impulse: Vector3, velocity: Vector3} */
  startRagdoll(id, opt) {
    const st = this.play; if (!st || !this.R || !this.physMod) return false;
    const g = this.nodes.get(id), r = g && g.userData.rig; if (!r) return false; st.rd = st.rd || new Map(); if (st.rd.has(id)) return true;
    if (!st.W) {   // no physics in this game yet: make a world with the solid things in it
      const W = st.W = new this.physMod.World(this.R, this.project.settings.gravity || 24); st.lazyW = true;
      this.project.objects.forEach(o => { const gg = this.nodes.get(o.id); if (!gg || o.visible === false || o.id === id) return; const k = o.behaviour && o.behaviour.kind; if (k === "solid" || k === "door" || o.type === "terrain") W.add(o, gg, "solid"); else if (o.physics && o.physics.body && o.physics.body !== "none") W.add(o, gg, null); });
    }
    const o = this.project.objects.find(x => x.id === id); r.ik = null;
    try { st.rd.set(id, new Ragdoll(this.R, st.W, r, g, o, opt)); } catch (e) { console.warn("ragdoll failed", e); r.frozen = false; return false; }
    if (st.player && st.player.o.id === id) st.ragdollP = true;
    return true;
  }
  stopRagdoll(id) {
    const st = this.play, rd = st && st.rd && st.rd.get(id); if (!rd) return; rd.free(); st.rd.delete(id);
    if (st.player && st.player.o.id === id) { st.ragdollP = false; st.pos.copy(st.player.g.position); st.vy = 0; if (st.item) st.item.rb.setTranslation({ x: st.pos.x, y: st.pos.y, z: st.pos.z }, true); }
  }
  isRagdoll(id) { const st = this.play; return !!(st && st.rd && st.rd.has(id)); }
  stepRagdolls() { const st = this.play; if (!st || !st.rd) return; st.rd.forEach((rd, id) => { rd.apply(); if (st.ragdollP && st.player && st.player.o.id === id) { st.pos.copy(st.player.g.position); } }); }
  /** node material: turn the graph into shader code on this material (rebuilt only when the graph changes) */
  applyGraph(mt, d) {
    const gr = d.graph && MG.count(d.graph) > 0 ? d.graph : null, key = gr ? MG.sig(gr) : "";
    if (!this.hlTime) this.hlTime = { value: 0 };
    if (gr) { const f = MG.features(gr); if (f.time) this._animMats = true; }
    if (mt.userData.hlKey === key) return; mt.userData.hlKey = key; this.shaderError = null;
    if (!gr) { mt.onBeforeCompile = () => { }; mt.customProgramCacheKey = () => ""; mt.needsUpdate = true; return; }
    const S = MG.surface(gr), T = this.hlTime;
    mt.onBeforeCompile = sh => {
      sh.uniforms.hlTime = T;
      sh.vertexShader = sh.vertexShader.replace("void main() {", "varying vec3 hlP; varying vec3 hlW; varying vec3 hlNrm; varying vec2 hlUV;\nvoid main() {")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nhlP = position; hlNrm = normal; hlUV = uv; hlW = (modelMatrix * vec4(position, 1.0)).xyz;");
      let fs = sh.fragmentShader.replace("void main() {", S.pars + "\nvoid main() {");
      fs = fs.replace("#include <color_fragment>", "#include <color_fragment>\nHLOut hl = hlEval(); if (hl.color.x >= 0.0) diffuseColor.rgb = hl.color; if (hl.alpha >= 0.0) diffuseColor.a *= hl.alpha;");
      fs = fs.replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nif (hl.rough >= 0.0) roughnessFactor = clamp(hl.rough, 0.04, 1.0);");
      fs = fs.replace("#include <metalnessmap_fragment>", "#include <metalnessmap_fragment>\nif (hl.metal >= 0.0) metalnessFactor = clamp(hl.metal, 0.0, 1.0);");
      fs = fs.replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\nif (hl.glow.x >= 0.0) totalEmissiveRadiance = hl.glow;");
      if (S.bump) fs = fs.replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\n{ vec2 dh = vec2(dFdx(hl.height), dFdy(hl.height)); vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition); vec3 r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1); vec3 grad = sign(det) * (dh.x * r1 + dh.y * r2); normal = normalize(abs(det) * normal - 0.6 * grad); }");
      sh.fragmentShader = fs;
    };
    mt.customProgramCacheKey = () => key; if (S.alpha) mt.transparent = true; mt.needsUpdate = true;
  }
  /** the full-screen post-process graph (Project > Post-process) */
  applyPostGraph(post) {
    const g = post && post.graph, key = g && MG.count(g) ? MG.sig(g) : "", pass = this.grade;
    if (!this.hlTime) this.hlTime = { value: 0 };
    if (pass._gkey === key) return; pass._gkey = key;
    const base = GRADE_SHADER.fragmentShader, sc = key ? MG.screen(g) : null;
    pass.material.fragmentShader = sc ? base.replace("void main(){", sc.pars + "void main(){").replace("gl_FragColor = vec4(clamp(col, 0.0, 1.0), c.a); }", "vec3 hlScene = clamp(col, 0.0, 1.0); vec3 hlR = " + sc.expr + "; gl_FragColor = vec4(clamp(hlR, 0.0, 1.0), c.a); }") : base;
    pass.material.uniforms.hlTime = this.hlTime; pass.material.needsUpdate = true; pass._graph = !!sc;
  }
  /** the picture of depth that depth of field, motion blur and reflections read */
  lensPrepare() {
    const u = this.lens.uniforms, r = this.renderer, w = Math.max(2, Math.round(this.size.w * this.size.pr)), h = Math.max(2, Math.round(this.size.h * this.size.pr));
    if (!this.depthRT || this.depthRT.width !== w || this.depthRT.height !== h) { if (this.depthRT) this.depthRT.dispose(); this.depthRT = new THREE.WebGLRenderTarget(w, h, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); }
    const hidden = []; this.scene.traverse(o => { if ((o.userData.helper || o.isLine || o.isPoints || o === this.sky) && o.visible) { hidden.push(o); o.visible = false; } });
    const bg = this.scene.background, ov = this.scene.overrideMaterial; this.scene.background = null; this.scene.overrideMaterial = this.depthMat;
    const old = r.getRenderTarget(); r.setRenderTarget(this.depthRT); r.setClearColor(0xffffff, 1); r.clear(); r.render(this.scene, this.camera); r.setRenderTarget(old);
    this.scene.overrideMaterial = ov; this.scene.background = bg; hidden.forEach(o => { o.visible = true; });
    const cam = this.camera; cam.updateMatrixWorld(); const VP = u.VP.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    u.invVP.value.copy(VP).invert(); u.prevVP.value.copy(this.havePrev ? this.prevVP : VP); u.tDepth.value = this.depthRT.texture; u.near.value = cam.near; u.far.value = cam.far; u.res.value.set(w, h); u.camPos.value.copy(cam.getWorldPosition(new THREE.Vector3()));
  }
  /** film look and post-process effects (Project > Post-process). Always on when switched on; Ultra turns on a gentle default. */
  applyPost(s) {
    const p = s && s.post, pass = this.grade, u = pass.uniforms, on = !!(p && p.on);
    pass.enabled = on || !!this.ultra;
    const D = { vignette: 0.32, grain: 0.018, contrast: 1.06, saturation: 1.06, warmth: 0, chroma: 0, pixel: 0, scan: 0 };
    Object.keys(D).forEach(k => { u[k].value = on && p[k] != null ? p[k] : (on ? (k === "vignette" || k === "grain" || k === "contrast" || k === "saturation" ? D[k] : 0) : D[k]); });
    const L = this.lens.uniforms; L.dof.value = on && p.dof > 0 ? p.dof : 0; L.focus.value = on && p.focus > 0 ? p.focus : 0; L.motion.value = on && p.motion > 0 ? p.motion : 0; L.ssr.value = on && p.reflections > 0 ? p.reflections : 0;
    this.lens.enabled = L.dof.value > 0 || L.motion.value > 0 || L.ssr.value > 0; this.havePrev = false;
    this.applyPostGraph(on ? p : null); this._animMats = this._animMats || !!(on && pass._graph); this.dirty = true;
  }
  updateLODs() {
    const cp = this.camera.getWorldPosition(new THREE.Vector3());
    const wt = (performance.now() / 1000) % 3600; this.nodes.forEach(g => { if (g.userData.type === "water" && g.userData.waterGroup && g.visible) { g.userData.waterGroup.userData.waterTick(wt); this.dirty = true; } });
    this.nodes.forEach(g => { if (g.userData.type === "terrain" && g.userData.terrainGroup) updateTerrainLOD(g.userData.terrainGroup, cp); else if (g.userData.type === "scatter" && g.userData.scatterGroup) updateScatterLOD(g.userData.scatterGroup, cp); });
  }

  styleModel(holder, o) {
    const s = this.project.settings;
    holder.traverse(c => {
      if (c.isMesh) {
        c.castShadow = !!(o.castShadow && s.shadows); c.receiveShadow = !!(o.receiveShadow && s.shadows);
        (Array.isArray(c.material) ? c.material : [c.material]).forEach(mt => { if (mt && "envMapIntensity" in mt) mt.envMapIntensity = s.environment; });
        if (o.material && o.material.mapsOn && hasMaps(o.material)) {   // the person's own PBR maps replace the model's materials
          if (!c.userData._own) { c.material = Array.isArray(c.material) ? c.material.map(x => x.clone()) : c.material.clone(); c.userData._own = 1; }
          const dd = o.material; (Array.isArray(c.material) ? c.material : [c.material]).forEach(mt => { if (mt && mt.isMeshStandardMaterial) { mt.color.set(dd.color || "#ffffff"); mt.metalness = dd.maps && dd.maps.metalness ? 1 : dd.metalness; mt.roughness = dd.maps && dd.maps.roughness ? 1 : dd.roughness; applyPBR(this, mt, dd); } });
        }
        const gd = o.material && o.material.graph && MG.count(o.material.graph) > 0 ? o.material : null;   // a node material on a model: every part gets it
        if (gd || c.userData._gm) {
          if (!c.userData._gm) { c.material = Array.isArray(c.material) ? c.material.map(x => x.clone()) : c.material.clone(); c.userData._gm = 1; }
          (Array.isArray(c.material) ? c.material : [c.material]).forEach(mt => { if (mt && mt.isMeshStandardMaterial) this.applyGraph(mt, gd || {}); });
        }
      }
    });
  }

  loadTexture(key, linear) {
    const ck = (linear ? "L:" : "") + key;
    if (this.textures.has(ck)) return this.textures.get(ck);
    const pr = new Promise((res, rej) => {
      new THREE.TextureLoader().load(this.project.assets[key].data, t => {
        t.colorSpace = linear ? THREE.NoColorSpace : THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = this.maxAniso; res(t);
      }, undefined, rej);
    });
    this.textures.set(ck, pr); return pr;
  }

  loadModel(key) {
    if (this.models.has(key)) return this.models.get(key);
    if (key === "builtin:car") { const pr = Promise.resolve(makeCar()); this.models.set(key, pr); return pr; }
    if (key === "builtin:mannequin") { const pr = Promise.resolve(makeMannequin()); this.models.set(key, pr); return pr; }
    const a = this.project.assets[key];
    const pr = fetch(a.data).then(r => r.arrayBuffer()).then(buf => new Promise((res, rej) => {
      if (a.kind === "obj") {
        const root = new OBJLoader().parse(new TextDecoder().decode(buf));
        root.traverse(c => { if (c.isMesh) { c.material = new THREE.MeshStandardMaterial({ color: 0xcfd3dc, roughness: 0.6, metalness: 0.1 }); if (!c.geometry.attributes.normal) c.geometry.computeVertexNormals(); } });
        res({ scene: root, clips: [] });
      } else new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parse(buf, "", g => res({ scene: g.scene, clips: g.animations || [] }), rej);
    }));
    this.models.set(key, pr); return pr;
  }

  /** the size of an imported model, to scale it to a sensible size when it is added */
  async measureModel(key) {
    const tpl = (await this.loadModel(key)).scene, b = new THREE.Box3().setFromObject(tpl), v = new THREE.Vector3(); b.getSize(v);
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
    this.bloom.strength = s.bloom; this.bloom.enabled = s.bloom > 0.001; this.applyPost(s);
    this.nodes.forEach((g, id) => { if (g.userData.type !== "light" && g.userData.type !== "camera") { /* env intensity handled in updateNode */ } });
  }

  /** names of the clips a model has (for the editor) */
  /** which part of model `id` is under the screen point (clientX, clientY)? { part, point (in the model's own space), distance } or null */
  pickModelPart(id, clientX, clientY) {
    const g = this.nodes.get(id); if (!g) return null; const r = this.renderer.domElement.getBoundingClientRect(), v = new THREE.Vector2((clientX - r.left) / r.width * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    const rc = new THREE.Raycaster(); rc.setFromCamera(v, this.camera); { const rt = this.modelRoot(id); if (rt) listParts(rt); } const meshes = []; g.traverse(c => { if (c.isMesh && !c.userData.helper && c.visible) meshes.push(c); });
    const hit = rc.intersectObjects(meshes, false)[0]; if (!hit) return null; let root = hit.object; while (root && !root.userData.modelRoot) root = root.parent;
    const local = root ? root.worldToLocal(hit.point.clone()) : hit.point.clone();
    return { part: hit.object.userData._partName || hit.object.name, point: local.toArray(), distance: hit.distance };
  }
  /** the model's own scene root (where bones and parts live) */
  modelRoot(id) { const g = this.nodes.get(id); let r = null; g && g.traverse(c => { if (!r && c.userData && c.userData.modelRoot) r = c; }); return r; }
  /** show a part in a different colour for a moment (when the person hovers it in a list) */
  tintPart(id, partName, on) {
    const root = this.modelRoot(id); if (!root) return; listParts(root);
    root.traverse(c => { if (!c.isMesh || c.userData._partName == null) return;
      if (on && c.userData._partName === partName && !c.userData._m0) { c.userData._m0 = c.material; const t = x => { const y = x.clone(); if (y.emissive) { y.emissive.setHex(0xff8800); y.emissiveIntensity = 0.8; } return y; }; c.material = Array.isArray(c.material) ? c.material.map(t) : t(c.material); }
      else if ((!on || c.userData._partName !== partName) && c.userData._m0) { c.material = c.userData._m0; c.userData._m0 = null; } });
    this.dirty = true;
  }
  /** redraw which bone is highlighted */
  markBone(id, name) { this.boneMark = { id, name }; const g = this.nodes.get(id), sh = g && g.userData.skelHelper; if (sh && sh.userData.draw) { sh.userData.draw(name); this.dirty = true; } }
  clipNames(id) { const g = this.nodes.get(id), r = g && g.userData.rig; return r ? r.names() : []; }
  bonesOf(id) { const g = this.nodes.get(id), r = g && g.userData.rig; return r ? r.bones : []; }
  /** hand pose and (in the editor) a looping preview of the chosen clip */
  refreshRig(g, o) {
    const r = g.userData.rig; if (!r) return;
    r.pose = Object.assign({}, o.pose || {});
    if (this.project.kind === "movie") { this.applyPose(this.curT || 0); return; }
    if (!this.playing && !this.ptActive) {
      const name = o.anim && (o.anim.clip || o.anim.idle);   // in the editor a character stands in its idle pose (or loops the clip you chose)
      if (name && this.previewAnim !== false && r.action(name)) r.play(name, { speed: o.anim.speed, loop: o.anim.loop !== false, fade: 0 }); else { r.stop(); r.pose = Object.assign({}, o.pose || {}); r.applyPose(); }
    }
    this.dirty = true;
  }
  fxCtx() {
    return { scene: this.scene, dirty: () => { this.dirty = true; }, colliders: self => this.fxColliders(self), terrainTex: () => this.fxTerrainTex(), texture: id => this.project.assets[id] ? this.loadTexture(id) : Promise.resolve(null), mesh: name => { const o = this.project.objects.find(x => x.name === name && x.type !== "particles"); return o ? this.nodes.get(o.id) : null; } };
  }
  /** things particles can bounce off: terrain, shapes (boxes/spheres) and models (their bounding box) */
  fxColliders(self) {
    const out = [], box = new THREE.Box3(), inv = new THREE.Matrix4();
    for (const o of this.project.objects) {
      if (o.visible === false || o.type === "particles" || o.type === "light" || o.type === "camera" || o.type === "scatter" || o.type === "group") continue;
      const k = o.behaviour && o.behaviour.kind; if (k === "player" || k === "zone" || k === "marker" || k === "goal" || k === "pickup" || k === "npc") continue;
      const g = this.nodes.get(o.id); if (!g) continue; g.updateWorldMatrix(true, false);
      if (o.type === "terrain") { if (g.userData.heightAt) { const px = o.position[0], py = o.position[1], pz = o.position[2], half = ((o.terrain && o.terrain.size) || 100) / 2; out.push({ k: "terrain", fn: (x, z) => (Math.abs(x - px) > half || Math.abs(z - pz) > half) ? null : g.userData.heightAt(x - px, z - pz) + py }); } continue; }
      if (o.type === "model") { let n = 0; g.traverse(m => { if (!m.isMesh || m.userData.helper || n >= 24 || !m.geometry) return; if (!m.geometry.boundingBox) m.geometry.computeBoundingBox(); const bb = m.geometry.boundingBox; if (!bb || bb.isEmpty()) return; m.updateWorldMatrix(true, false); const c = bb.getCenter(new THREE.Vector3()), sz = bb.getSize(new THREE.Vector3()); n++; out.push({ k: "box", inv: m.matrixWorld.clone().invert(), nm: new THREE.Matrix3().getNormalMatrix(m.matrixWorld), cx: c.x, cy: c.y, cz: c.z, hx: Math.max(0.01, sz.x / 2), hy: Math.max(0.01, sz.y / 2), hz: Math.max(0.01, sz.z / 2) }); }); continue; }
      inv.copy(g.matrixWorld).invert(); const nm = new THREE.Matrix3().getNormalMatrix(g.matrixWorld);
      if (o.type === "sphere") out.push({ k: "sphere", inv: inv.clone(), nm, cx: 0, cy: 0, cz: 0 });
      else if (o.type === "cylinder") out.push({ k: "cyl", inv: inv.clone(), nm, cx: 0, cy: 0, cz: 0 });
      else if (o.type === "cone") out.push({ k: "cone", inv: inv.clone(), nm, cx: 0, cy: 0, cz: 0 });
      else if (o.type === "plane") out.push({ k: "box", inv: inv.clone(), nm, cx: 0, cy: 0, cz: 0, hx: 0.5, hy: 0.03, hz: 0.5 });
      else if (o.type === "torus") out.push({ k: "box", inv: inv.clone(), nm, cx: 0, cy: 0, cz: 0, hx: 0.52, hy: 0.12, hz: 0.52 });
      else out.push({ k: "box", inv: inv.clone(), nm, cx: 0, cy: 0, cz: 0, hx: 0.5, hy: 0.5, hz: 0.5 });
      if (out.length > 60) break;
    }
    return out;
  }
  /** the first terrain as a picture of heights, so graphics-card particles can land on hills */
  fxTerrainTex() {
    const o = this.project.objects.find(x => x.type === "terrain" && x.visible !== false), g = o && this.nodes.get(o.id); if (!g || !g.userData.heightAt) return null;
    const key = terrainSig(o.terrain) + o.position.join(","); if (this._terK === key && this._terT) return this._terT;
    const N = 192, size = (o.terrain && o.terrain.size) || 100, x0 = o.position[0] - size / 2, z0 = o.position[2] - size / 2, data = new Float32Array(N * N);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) data[j * N + i] = g.userData.heightAt(((i + 0.5) / N - 0.5) * size, ((j + 0.5) / N - 0.5) * size) + o.position[1];
    const tex = new THREE.DataTexture(data, N, N, THREE.RedFormat, THREE.FloatType); tex.minFilter = tex.magFilter = THREE.NearestFilter; tex.needsUpdate = true; this._terK = key; return (this._terT = { tex, x0, z0, size });
  }
  fxPrepare() {
    let soft = false; this.nodes.forEach(g => { const f = g.userData.fx; if (f && g.visible && f.c.soft > 0) soft = true; });
    const depth = soft ? this.fxDepthPass() : null;
    this.nodes.forEach(g => { const f = g.userData.fx; if (f && g.visible) f.prepare(this.camera, depth); });
  }
  /** a depth picture of the scene (without effects), so particles can fade out where they touch surfaces */
  fxDepthPass() {
    const r = this.renderer, sz = r.getDrawingBufferSize(new THREE.Vector2()), w = Math.max(2, sz.x >> 1), h = Math.max(2, sz.y >> 1);
    if (!this._dRT || this._dRT.width !== w || this._dRT.height !== h) { if (this._dRT) this._dRT.dispose(); this._dRT = new THREE.WebGLRenderTarget(w, h, { depthBuffer: true, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); }
    if (!this._dMat) this._dMat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    const hid = []; this.scene.traverse(o => { if ((o.userData.helper || o.userData.fxRoot || o.isLight || o === this.sky) && o.visible) { hid.push(o); o.visible = false; } });
    const oc = new THREE.Color(); r.getClearColor(oc); const oa = r.getClearAlpha(), ob = this.scene.background, bg = this.scene.background; this.scene.background = null; const ofog = this.scene.fog; this.scene.fog = null;
    r.setClearColor(0xffffff, 1); this.scene.overrideMaterial = this._dMat; const rt = r.getRenderTarget(); r.setRenderTarget(this._dRT); r.clear(); r.render(this.scene, this.camera); r.setRenderTarget(rt);
    this.scene.overrideMaterial = null; r.setClearColor(oc, oa); this.scene.background = ob; this.scene.fog = ofog; hid.forEach(o => { o.visible = true; });
    return { tex: this._dRT.texture, w: sz.x, h: sz.y };
  }
  fxByName(name) { const o = this.project.objects.find(x => x.type === "particles" && x.name === name); const g = o && this.nodes.get(o.id); return g && g.userData.fx; }
  /** advance particle effects (editor and play); movies use seek instead */
  tickFx(dt) {
    if (this.project.kind === "movie") return false; let any = false;
    this.nodes.forEach(g => { const f = g.userData.fx; if (f && g.visible) { f.update(dt); any = true; } });
    if (any) this.dirty = true; return any;
  }
  fxSeek(t) { this.nodes.forEach(g => { const f = g.userData.fx; if (f && g.visible && f.cfg) f.seek(t); }); }
  tickAnim(dt) {
    if (this.project.kind === "movie" || this.playing) return false;
    let any = this.tickFx(dt);
    this.project.objects.forEach(o => { const g = this.nodes.get(o.id), r = g && g.userData.rig; if (r && r.cur && g.visible && this.previewAnim !== false) { r.update(dt); any = true; } });
    if (any) this.dirty = true; return any;
  }

  // ---- animation (movies) -------------------------------------------------------------------------------------
  applyPose(t) {
    this.curT = t; this.fxSeek && this.fxSeek(t);
    this.curT = t;
    this.project.objects.forEach(o => {
      const g = this.nodes.get(o.id); if (!g) return;
      this.poseRig(g, o, t);
      if (!C.propsOf(this.project.anim, o.id).length) return;
      const p = C.poseAt(this.project.anim, o, t);
      g.position.fromArray(p.position); g.rotation.set(p.rotation[0] * DEG, p.rotation[1] * DEG, p.rotation[2] * DEG, "XYZ");
      if (o.type !== "light" && o.type !== "camera") g.scale.fromArray(p.scale);
    });
    this.scene.updateMatrixWorld(true);
    this.project.objects.forEach(o => { const g = this.nodes.get(o.id), r = g && g.userData.rig; if (r && o.ik) this.movieIK(r, g, o, t); });
    this.scene.updateMatrixWorld(true);
    this.dirty = true; this.ptInvalidate();
  }
  /** IK in a movie: feet on the ground, hands reaching, the head looking at "camera" or an object. Keys "ik:look", "ik:feet" fade each one. */
  movieIK(r, g, o, t) {
    const ik = o.ik, A = this.project.anim, tmp = new THREE.Vector3(), p = g.getWorldPosition(new THREE.Vector3()), refY = p.y;
    const key = (name, d) => { const v = C.trackAt(A, o.id, "ik:" + name, t); return v ? v[0] : d; };
    const point = name => { if (String(name).toLowerCase() === "camera") { const cid = C.cameraAt(this.project, t), cg = cid && this.nodes.get(cid); return cg ? cg.getWorldPosition(new THREE.Vector3()) : null; } return this.targetPoint(name, new THREE.Vector3()); };
    const look = ik.look || {}, lp = look.on ? point(look.target) : null, lw = look.on ? key("look", look.weight == null ? 1 : look.weight) : 0;
    const hands = (ik.hands || []).map((h, i) => { const tp = h.target ? point(h.target) : null; return tp ? { side: h.side, kind: "arm", target: tp, weight: key("hand" + i, h.weight == null ? 1 : h.weight) } : null; }).filter(Boolean);
    const feet = ik.feet && ik.feet.on ? { weight: key("feet", ik.feet.weight == null ? 1 : ik.feet.weight) } : null;
    r.ik = { feet, ground: (x, z) => this.floorAt(x, z, refY), hands, look: lp ? { target: lp, weight: lw, limit: look.limit == null ? 70 : look.limit } : null };
    r.solveIK(); r.ik = null;
  }

  /** a character at movie time t: the clip that is playing on the timeline, plus any keyed bone poses */
  poseRig(g, o, t) {
    const r = g.userData.rig; if (!r) return;
    const A = this.project.anim, list = (A.clips || []).filter(c => c.id === o.id).sort((a, b) => a.t - b.t); let use = null; list.forEach(c => { if (c.t <= t + 1e-6) use = c; });
    r.pose = Object.assign({}, o.pose || {});
    C.propsOf(A, o.id).forEach(k => { if (k.indexOf("bone:") === 0) { const v = C.trackAt(A, o.id, k, t); if (v) r.pose[k.slice(5)] = v; } });
    if (use && r.action(use.clip)) r.setTime(use.clip, Math.max(0, t - use.t) * (use.speed || 1), use.loop !== false);
    else if (!use && o.anim && o.anim.clip && r.action(o.anim.clip)) r.setTime(o.anim.clip, t * (o.anim.speed || 1), o.anim.loop !== false);
    else { r.stop(); r.pose = Object.assign({}, r.pose); }
    r.applyPose();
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

  /** objects with a parent follow it: their numbers are relative to the parent */
  applyParents() {
    const objs = this.project.objects; let any = false; for (const o of objs) if (o.parent) { any = true; break; } if (!any) return;
    const byId = new Map(objs.map(o => [o.id, o])), depth = o => { let d = 0, x = o; while (x && x.parent && d < 50) { x = byId.get(x.parent); d++; } return d; };
    const list = objs.filter(o => o.parent && byId.has(o.parent)).map(o => [depth(o), o]).sort((a, b) => a[0] - b[0]);
    const L = new THREE.Matrix4(), M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), sc = new THREE.Vector3(), D = Math.PI / 180;
    for (const [, o] of list) {
      const n = this.nodes.get(o.id), pn = this.nodes.get(o.parent); if (!n || !pn || (this.frozen && this.frozen.has(o.id))) continue;
      pn.updateMatrix(); const pm = pn.parent && pn.parent.matrixWorld ? M.multiplyMatrices(pn.parent.matrixWorld, pn.matrix) : pn.matrix.clone();
      e.set(o.rotation[0] * D, o.rotation[1] * D, o.rotation[2] * D); q.setFromEuler(e); L.compose(p.set(o.position[0], o.position[1], o.position[2]), q, sc.set(o.scale[0], o.scale[1], o.scale[2]));
      L.premultiply(pm); L.decompose(n.position, n.quaternion, n.scale); n.updateMatrix();
    }
  }
  select(id, extra) {
    this.selectedId = id; this.extraSel = extra || this.extraSel || [];
    this.nodes.forEach((n, nid) => { const sh = n.userData.skelHelper; if (sh) sh.visible = !!this.helpers && nid === id; });
    if (this.box) { this.scene.remove(this.box); this.box.dispose && this.box.dispose(); this.box = null; }
    (this.boxes || []).forEach(b => { this.scene.remove(b); b.dispose && b.dispose(); }); this.boxes = [];
    const g = id && this.nodes.get(id);
    if (g && !this.playing) { this.box = new THREE.BoxHelper(g, 0xffb02e); this.box.userData.helper = true; this.box.visible = this.helpers; this.scene.add(this.box); }
    if (!this.playing) this.extraSel.forEach(x => { const n = this.nodes.get(x); if (!n) return; const b = new THREE.BoxHelper(n, 0xffd98a); b.userData.helper = true; b.visible = this.helpers; this.scene.add(b); this.boxes.push(b); });
    this.dirty = true;
  }

  render() {
    if (this.ptActive && this.pt) {
      if (this.ptLive) this.liveWatch();
      if (this.ptNeedsBuild) this.ptBuild();
      if (this.pt.samples < this.ptTarget) this.pt.renderSample(); else if (!this.ptDone) { this.pt.renderSample(); this.ptDone = true; }
      this.dirty = !this.ptDone || !!this.ptLive; return;
    }
    this.updateLODs();
    if (this.grade.enabled) this.grade.uniforms.time.value = (performance.now() % 1000) / 1000;
    if (this.hlTime) this.hlTime.value = (performance.now() / 1000) % 3600;
    if (this.gtao) this.gtao.camera = this.camera;
    if (this.gi && this.gi.enabled) this.giTick();
    this.applyParents();
    if (this.box) this.box.update(); if (this.boxes) this.boxes.forEach(b => b.update());
    this.renderPass.camera = this.camera; this.fxPrepare();
    if (this.lens.enabled) this.lensPrepare();
    this.composer.render();
    if (this.lens.enabled) { this.prevVP.copy(this.lens.uniforms.VP.value); this.havePrev = true; this.dirty = true; }
    this.dirty = (this.grade.enabled && this.playing) || !!(this._animMats && this.hlTime) || !!(this.gi && this.gi.enabled && (this.playing || this.giFrame < 400));
  }

  dispose() { this.stopPlay(); this.renderer.dispose(); if (this.renderer.domElement.parentNode) this.renderer.domElement.parentNode.removeChild(this.renderer.domElement); }


  // ---- Ultra (real-time) and Cinematic (path tracing): the desktop app's top quality ---------------------------------------
  /** Ultra: ambient occlusion that darkens creases and contact points, plus a film grade. Costs more GPU time. */
  setUltra(on) {
    this.ultra = !!on;
    if (on && !this.gtao) {
      this.gtao = new GTAOPass(this.scene, this.camera, this.size.w * this.size.pr, this.size.h * this.size.pr);
      this.gtao.updateGtaoMaterial({ radius: 0.6, distanceExponent: 1.4, thickness: 1.5, scale: 1.2, samples: 16, distanceFallOff: 1, screenSpaceRadius: false });
      this.gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 16 });
      this.gtao.blendIntensity = 1;
      this.composer.insertPass(this.gtao, 1);
    }
    if (this.gtao) this.gtao.enabled = !!on;
    this.applyPost(this.project.settings);
    this.dirty = true;
  }

  /** live global illumination from a grid of light probes (see gi.js) */
  setGI(on, gain, epic) {
    if (on && !this.gi) { try { this.gi = new ProbeGI(this.renderer); } catch (e) { this.gi = null; throw e; } }
    if (!this.gi) return;
    const wasEpic = this.gi.epic; this.gi.epic = !!epic; this.gi.enabled = !!on; this.gi.gain = gain == null ? 1 : gain; this.giFrame = 0; if (wasEpic !== this.gi.epic) this.gi.res = [0, 0, 0];
    if (on) { this.gi.fit(this.scene, o => o === this.sky || o === this.grid); this.gi.patchScene(this.scene); }
    this.gi.uniforms.giGain.value = on ? this.gi.gain : 0;
    this.dirty = true;
  }
  giTick() {
    const gi = this.gi, sc = this.scene; this.giFrame = (this.giFrame || 0) + 1;
    if (this.giFrame % 45 === 1) { gi.patchScene(sc); }
    if (this.giFrame % 150 === 0 && !this.playing) { gi.fit(sc, o => o === this.sky || o === this.grid); }
    const hide = [];
    gi.update(sc, this.camera, () => {
      this._giSaved = { bg: sc.background, env: sc.environment, fog: sc.fog, sky: this.sky.visible, grid: this.grid.visible };
      sc.background = null; sc.environment = null; sc.fog = null; this.sky.visible = false; this.grid.visible = false;
      sc.traverse(o => { if ((o.userData.helper || o.isTransformControls || o.isBoxHelper) && o.visible) { o.visible = false; hide.push(o); } });
    }, () => { const v = this._giSaved; sc.background = v.bg; sc.environment = v.env; sc.fog = v.fog; this.sky.visible = v.sky; this.grid.visible = v.grid; hide.forEach(o => { o.visible = true; }); }, gi.epic ? (this.playing ? 10 : 8) : (this.playing ? 3 : 2));
  }

  async loadPT() {
    if (this.ptMod) return this.ptMod;
    this.ptMod = await import(new URL("../vendor/pathtracer/pathtracer.js", import.meta.url).href);
    return this.ptMod;
  }

  /** Cinematic: a GPU path tracer. Light really bounces: soft shadows from every light, colour bleeding, true reflections and glass, depth of field. */
  async ptStart() {
    const M = await this.loadPT();
    if (!this.pt) {
      const pt = this.pt = new M.WebGLPathTracer(this.renderer);
      pt.renderDelay = 0; pt.minSamples = 1; pt.fadeDuration = 0; pt.rasterizeScene = false; pt.dynamicLowRes = false; pt.synchronizeRenderSize = true; pt.textureSize.set(2048, 2048);
      pt.renderToCanvasCallback = (target, renderer) => this.ptPresent(target, renderer);
      this.denoiser = new M.DenoiseMaterial({ map: null }); this.denoiseQuad = new FullScreenQuad(this.denoiser);
      this.presentMat = new THREE.ShaderMaterial({ uniforms: { map: { value: null }, vignette: { value: 0.28 }, grain: { value: 0.0 }, contrast: { value: 1.05 }, saturation: { value: 1.05 } }, vertexShader: PRESENT_SHADER.vertexShader, fragmentShader: PRESENT_SHADER.fragmentShader, toneMapped: true, depthTest: false, depthWrite: false });
      this.presentQuad = new FullScreenQuad(this.presentMat);
      this.denoiseRT = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType });
    }
    this.ptActive = true; this.ptBuild();
  }

  /** (re)reads the scene into the path tracer. Needed after the scene changes, not when the camera moves. */
  ptBuild() {
    const M = this.ptMod, s = this.project.settings, cin = this.cinematic(), sc = this.scene, pt = this.pt;
    const hidden = []; // objects under a hidden parent must not be traced
    const walk = (o, off) => { const hid = off || o.visible === false; if (hid && !off && false) { } if (off && o.visible) { o.visible = false; hidden.push(o); } o.children.forEach(c => walk(c, hid)); };
    sc.children.forEach(c => walk(c, c.visible === false));
    const saved = { sky: this.sky.visible, grid: this.grid.visible, box: this.box && this.box.visible, tc: [] };
    this.sky.visible = false; this.grid.visible = false; if (this.box) this.box.visible = false;
    this.nodes.forEach(g => g.traverse(o => { if (o.userData.helper && o.visible) { o.visible = false; hidden.push(o); } }));
    sc.traverse(o => { if (o.isTransformControls && o.visible) { o.visible = false; hidden.push(o); } });
    // light from the sky: draw the sky into a cube picture the tracer can use
    this.ptDisposeEnv();
    const rt = this.ptEnvRT = new THREE.WebGLCubeRenderTarget(512, { type: THREE.HalfFloatType });
    if (s.background === "sky") {
      const tmp = new THREE.Scene(), sk = new Sky(); sk.scale.setScalar(2000); dimSky(sk);
      const u = sk.material.uniforms; ["turbidity", "rayleigh", "mieCoefficient", "mieDirectionalG"].forEach(k => { u[k].value = this.sky.material.uniforms[k].value; });
      u.sunPosition.value.copy(this.sky.material.uniforms.sunPosition.value); tmp.add(sk);
      const cc = new THREE.CubeCamera(0.1, 5000, rt); const tm = this.renderer.toneMapping; this.renderer.toneMapping = THREE.NoToneMapping; cc.update(this.renderer, tmp); this.renderer.toneMapping = tm;
      sc.background = rt.texture; sc.environment = rt.texture; sc.environmentIntensity = Math.max(0.2, s.environment * 1.7); sc.backgroundIntensity = 1;
    } else {
      const g = this.ptGradient = new M.GradientEquirectTexture(16); g.topColor.set(s.skyColor); g.bottomColor.set(s.skyColor); g.update();
      sc.background = new THREE.Color(s.skyColor); sc.environment = g; sc.environmentIntensity = Math.max(0.05, s.environment); sc.backgroundIntensity = 1;
    }
    sc.fog = null;
    pt.bounces = this.ptLive ? Math.min(cin.bounces, 3) : cin.bounces; pt.renderScale = this.ptLive ? (cin.liveScale || 0.5) : 1; pt.filterGlossyFactor = 0.4; pt.multipleImportanceSampling = true; pt.transmissiveBounces = 6;
    pt.tiles.set(cin.tiles, cin.tiles);
    this.ptSetCamera();
    this.nodes.forEach(g => { if (g.userData.fx && g.visible) { g.userData.fx.prepare(this.camera, null); g.userData.fx.ptBegin(); } });
    try { pt.setScene(sc, this.ptCam); } finally { this.nodes.forEach(g => { if (g.userData.fx) g.userData.fx.ptEnd(); }); }
    hidden.forEach(o => { o.visible = true; });
    this.sky.visible = saved.sky; this.grid.visible = saved.grid; if (this.box) this.box.visible = saved.box;
    this.ptNeedsBuild = false; this.ptTarget = this.ptLive ? 24 : cin.samples; this.ptDone = false; this._ptBuiltAt = performance.now();
  }

  /** Live trace while playing (desktop app, strong graphics card): the path tracer draws every frame at reduced size and
   *  with few bounces; the camera follows you at once, moving objects are re-read about twice a second. */
  async toggleLive() {
    if (!this.playing || !this.canLive || this._liveBusy) return false;
    this._liveBusy = true;
    try {
      if (this.ptLive) { this.ptStop(); this.setHelpers(false); this.dirty = true; return false; }
      this.ptLive = true; this._sig = ""; await this.ptStart(); this.ptCameraMoved(); this.dirty = true; return true;
    } catch (e) { this.ptLive = false; this.ptStop(); throw e; } finally { this._liveBusy = false; }
  }
  liveWatch() {
    const c = this.camera; c.updateMatrixWorld(true);
    const e = c.matrixWorld.elements; let cs = 0; for (let i = 0; i < 16; i++) cs += e[i] * (i + 1);
    if (cs !== this._camSig) { this._camSig = cs; this.ptCameraMoved(); }
    let sg = 0; this.nodes.forEach(g => { const m = g.position, q = g.quaternion; sg += m.x * 3 + m.y * 5 + m.z * 7 + q.x + q.y * 2 + q.z * 3; });
    if (sg !== this._sceneSig) { this._sceneSig = sg; this._sceneMoved = true; }
    if (this._sceneMoved && performance.now() - (this._ptBuiltAt || 0) > 500) { this._sceneMoved = false; this.ptNeedsBuild = true; }
  }

  ptDisposeEnv() { if (this.ptEnvRT) { this.ptEnvRT.dispose(); this.ptEnvRT = null; } if (this.ptGradient) { this.ptGradient.dispose(); this.ptGradient = null; } }

  cinematic() { return Object.assign({ samples: 256, bounces: 6, tiles: 1, dof: false, fstop: 2.8, focus: 10 }, this.project.settings.cinematic || {}); }

  /** copy the active camera (editor or movie camera) into the path tracer's camera */
  ptSetCamera() {
    const M = this.ptMod, cin = this.cinematic(), src = this.camera;
    if (!this.ptCam || this.ptCamDof !== cin.dof) { this.ptCamDof = cin.dof; this.ptCam = cin.dof ? new M.PhysicalCamera() : new THREE.PerspectiveCamera(); }
    const c = this.ptCam; src.updateMatrixWorld(true);
    c.position.copy(src.position); c.quaternion.copy(src.quaternion); c.fov = src.fov; c.aspect = src.aspect; c.near = src.near; c.far = src.far; c.zoom = src.zoom;
    if (cin.dof) { c.fStop = cin.fstop; c.focusDistance = cin.focus; c.apertureBlades = 6; }
    c.updateProjectionMatrix(); c.updateMatrixWorld(true);
  }
  ptCameraMoved() { if (!this.ptActive || !this.pt) return; this.ptSetCamera(); this.pt.setCamera(this.ptCam); this.ptDone = false; this.dirty = true; }
  ptInvalidate() { if (this.ptActive) { this.ptNeedsBuild = true; this.dirty = true; } }
  get ptSamples() { return this.pt ? Math.floor(this.pt.samples) : 0; }

  ptPresent(target, renderer) {
    const cin = this.cinematic(); let tex = target.texture;
    const { w, h, pr } = this.size, W = Math.round(w * pr), H = Math.round(h * pr);
    if (cin.denoise !== false) {
      if (this.denoiseRT.width !== W || this.denoiseRT.height !== H) this.denoiseRT.setSize(W, H);
      this.denoiser.map = tex; this.denoiser.sigma = 3; this.denoiser.threshold = 0.05; this.denoiser.kSigma = 1;
      renderer.setRenderTarget(this.denoiseRT); this.denoiseQuad.render(renderer); renderer.setRenderTarget(null); tex = this.denoiseRT.texture;
    }
    this.presentMat.uniforms.map.value = tex;
    const ac = renderer.autoClear; renderer.autoClear = true; renderer.setRenderTarget(null); this.presentQuad.render(renderer); renderer.autoClear = ac;
  }

  ptStop() {
    if (!this.ptActive) return;
    this.ptLive = false; if (this.pt) this.pt.renderScale = 1;
    this.ptActive = false; this.ptDisposeEnv(); this.worldKey = ""; this.scene.environmentIntensity = 1; this.applyWorld(); this.dirty = true;
  }

  /** draw one finished picture with the path tracer at an exact size; resolves when `samples` is reached */
  async ptRenderFrame(samples, progress, cancelled) {
    if (!this.ptActive) await this.ptStart(); else { this.ptSetCamera(); this.ptBuild(); }
    const pt = this.pt; let guard = 0;
    while (pt.isCompiling && guard++ < 4000) await new Promise(r => setTimeout(r, 10));
    let i = 0;
    while (pt.samples < samples && i < samples * 40) {
      if (cancelled && cancelled()) return false;
      pt.renderSample(); i++;
      if (i % 3 === 0) { this.renderer.getContext().finish(); if (progress) progress(Math.floor(pt.samples), samples); await new Promise(r => setTimeout(r, 0)); }
    }
    pt.renderSample();
    return true;
  }

  // ---- playing a game -----------------------------------------------------------------------------------------------
  startPlay(cb, keepLevel) {
    if (!keepLevel) { this.curLevel = null; this.carryState = null; }
    const tok = this._tok = (this._tok || 0) + 1;
    return Promise.all([this.physP || Promise.resolve(), this.modelsReady()]).then(() => { if (tok === this._tok) this._startPlay(cb); });
  }
  /** wait until every model in the scene is loaded and attached, so the player's size (collision, touching) is measured on the real model and not on an empty holder */
  modelsReady() {
    const keys = new Set(); (this.project.objects || []).forEach(o => { if (o.type === "model" && o.asset && o.visible !== false && (String(o.asset).startsWith("builtin:") || this.project.assets[o.asset])) keys.add(o.asset); });
    return Promise.all([...keys].map(k => this.loadModel(k).catch(() => null))).then(() => new Promise(r => setTimeout(r, 0)));
  }

  _startPlay(cb) {
    this.stopPlay(); cb = cb || {}; this.playCb = cb;
    const p = this.project, S = p.settings, self = this;
    // levels: objects that belong to another level are switched off while this level plays
    const lv = p.levels || []; this.curLevel = lv.length ? (lv.indexOf(this.curLevel) >= 0 ? this.curLevel : (lv.indexOf(S.startLevel) >= 0 ? S.startLevel : lv[0])) : "";
    const withL = String((p.levelWith || {})[this.curLevel] || "").split(",").map(x => x.trim().toLowerCase()).filter(Boolean); (p.streaming || []).forEach(v => { if (v && v.level) withL.push(String(v.level).toLowerCase()); }); this._lvOff = lv.length ? p.objects.filter(o => o.level && o.level !== this.curLevel && withL.indexOf(String(o.level).toLowerCase()) < 0 && o.visible !== false) : []; this._lvOff.forEach(o => { o.visible = false; });
    if (this._lvOff.length) this.sync();
    if (this._fade) { this._fade.remove(); this._fade = null; } if (this._fadeIn) { this._fadeIn = false; this.fadeOverlay(1, 0).then(() => this.fadeOverlay(0, 500)); }
    this.playing = true; this.setHelpers(false); this.select(this.selectedId, this.extraSel);
    this.scene.updateMatrixWorld(true);
    const solids = [], pickups = [], hazards = [], goals = [], movers = [], doors = [], solidOf = new Map();
    let player = null;
    p.objects.forEach(o => {
      const g = this.nodes.get(o.id); if (!g || o.visible === false || !o.behaviour) return;
      const k = o.behaviour.kind, b = o.behaviour;
      const box = () => new THREE.Box3().setFromObject(g);
      if (k === "player" && !player) player = { o, g };
      else if (k === "solid") { const bx = box(); if (bx.max.y - bx.min.y < 0.4) bx.min.y = bx.max.y - 0.6; solids.push(bx); solidOf.set(o.id, bx); }
      else if (k === "door") { const bx = box(); solids.push(bx); solidOf.set(o.id, bx); doors.push({ o, g, box: bx, open: false, y0: g.position.y }); }
      else if (k === "pickup") { pickups.push({ g, taken: false }); movers.push({ g, spin: 100, bob: 0.12, base: g.position.y }); }
      else if (k === "goal") goals.push({ g });
      else if (k === "hazard") hazards.push({ g, static: true, box: box() });
      else if (k === "spinner") { hazards.push({ g, static: false }); movers.push({ g, spin: b.speed || 90, axis: b.axis || "y" }); }
      else if (k === "spin") movers.push({ g, spin: b.speed || 90, axis: b.axis || "y" });
      else if (k === "bounce") movers.push({ g, bob: b.distance || 1, rate: b.speed || 90, base: g.position.y });
    });
    const rigs = [];
    p.objects.forEach(o => { const g = this.nodes.get(o.id), r = g && g.userData.rig; if (!r) return; r.pose = Object.assign({}, o.pose || {}); r.graph = null; r.ik = null; r.frozen = false;
      if (o.animGraph && o.animGraph.states && o.animGraph.states.length) { try { r.graph = new GraphRunner(o.animGraph, r); } catch (e) { console.warn("animation graph failed", e); } }
      rigs.push({ o, g, r, prev: g.getWorldPosition(new THREE.Vector3()), speed: 0 });
      if (r.graph) return; if (player && o === player.o) { r.play(o.anim.idle || r.names()[0] || "", { fade: 0 }); } else if (o.anim && o.anim.clip) r.play(o.anim.clip, { speed: o.anim.speed, loop: o.anim.loop, fade: 0 }); });
    const cam = this.otherCam; cam.fov = 60; cam.near = 0.1; cam.far = 4000; cam.aspect = this.size.w / this.size.h; cam.updateProjectionMatrix();
    this.camera = cam;
    const st = this.play = {
      solids, pickups, hazards, goals, movers, doors, solidOf, player, t: 0, score: 0, state: "run", yaw: 0.0, pitch: 0.38, dist: 7.5, keys: {}, vy: 0, ground: false, deaths: 0,
      first: S.cameraMode === "first", mode: S.cameraMode, minY: -30, rigs
    };
    solids.forEach(b => { st.minY = Math.min(st.minY, b.min.y - 25); });
    this.hud = document.createElement("div");
    this.hud.style.cssText = "position:absolute;inset:0;pointer-events:none;font:600 16px/1.3 system-ui,sans-serif;color:#fff;text-shadow:0 1px 4px #000a";
    this.hud.innerHTML = '<div data-h="score" style="position:absolute;left:16px;top:12px;font-size:20px"></div><div data-h="title" style="position:absolute;left:0;right:0;top:12px;text-align:center;opacity:.9"></div>' +
      '<div data-h="msg" style="position:absolute;left:0;right:0;top:40%;text-align:center;font-size:34px"></div>' +
      '<div data-h="help" style="position:absolute;left:0;right:0;bottom:12px;text-align:center;font-size:13px;opacity:.8">W A S D / arrows move &middot; Space jump &middot; drag the mouse (or Q / E) to look &middot; wheel zooms &middot; R restarts ' + (this.canLive ? '&middot; T live path tracing ' : '') + '&middot; Esc ' + (cb.onExit ? "goes back to the editor" : "frees the mouse") + '</div>';
    this.host.appendChild(this.hud);
    this.hudEl = k => this.hud.querySelector('[data-h="' + k + '"]');
    this.hudEl("title").textContent = S.title || p.name;
    if (p.ui && p.ui.screens && p.ui.screens.length) {
      this.ui = new GameUI(p.ui, this.host, {
        image: id => (p.assets[id] && p.assets[id].data) || null,
        get: k => { const L = self.logic; if (L && L.vars.has(k)) return L.vars.get(k); if (k === "health") return L ? Math.round(L.php) : null; if (k === "score") return st.score; if (k === "time") return Math.floor(st.t); return null; },
        health: () => { const L = self.logic; return L && L.pmax ? [Math.max(0, L.php), L.pmax] : null; },
        click: name => { const L = self.logic; if (L) L.fire("click", h => String(h.name || "").toLowerCase() === String(name).toLowerCase()); },
        asset: id => p.assets[id] || null,
        set: (k, v) => { const L = self.logic; if (L) { L.vars.set(k, v); return true; } return false; },
        sound: n => { try { if (self.snd) self.snd.play(String(n).indexOf(":") >= 0 ? n : "builtin:" + n, { volume: 1, pos: null }); } catch (e) { } },
        change: name => { const L = self.logic; if (L) L.fire("change", h => String(h.name || "").toLowerCase() === String(name).toLowerCase()); },
        hasSave: () => self.hasSave("main"), save: () => self.saveGame("main"), load: () => self.loadGame("main"),
        restart: () => self.restartPlay(), quit: () => self.quitPlay()
      });
    }
    this.updateHud();
    if (!player) { this.hudEl("msg").textContent = "Give one object the behaviour \"Player\" to play."; st.state = "nop"; }
    else { if (this.carryState && !this.carryState.pos && this.curLevel) { const mk = p.objects.find(o => o.level === this.curLevel && /^start/i.test(o.name) && o.visible !== false); if (mk) player.g.position.set(mk.position[0], mk.position[1], mk.position[2]); }
      st.start = player.g.position.clone(); const b = new THREE.Box3().setFromObject(player.g), sz = new THREE.Vector3(); b.getSize(sz); st.half = sz.multiplyScalar(0.5); st.off = b.getCenter(new THREE.Vector3()).sub(player.g.position); st.pos = player.g.position.clone(); }
    if (this.R && this.physMod && player) {
      const W = st.W = new this.physMod.World(this.R, S.gravity); W.waterAt = (x, z) => this.waterAt(x, z);
      p.objects.forEach(o => {
        const g = this.nodes.get(o.id); if (!g || o.visible === false || o === player.o) return;
        const k = o.behaviour && o.behaviour.kind;
        if (k === "solid" || k === "door" || o.type === "terrain") W.add(o, g, "solid"); else if (o.physics && o.physics.body && o.physics.body !== "none") W.add(o, g, null);
      });
      const it = W.add(player.o, player.g, "player"); if (it) { st.pc = W.makeCharacter(it); st.item = it; } else { st.W = null; W.dispose(); }
      st.W && st.W.world.step();
    } else if (this.R && this.physMod) {   // no player: still let physics objects fall (a physics toy)
      const W = st.W = new this.physMod.World(this.R, S.gravity); W.waterAt = (x, z) => this.waterAt(x, z);
      p.objects.forEach(o => { const g = this.nodes.get(o.id); if (g && o.visible !== false && o.physics && o.physics.body && o.physics.body !== "none") W.add(o, g, null); else if (g && o.visible !== false && ((o.behaviour && (o.behaviour.kind === "solid" || o.behaviour.kind === "door")) || o.type === "terrain")) W.add(o, g, "solid"); });
    }
    this._streamSetup(st);
    this.snd = new Sound(p); try { this.snd.resume(); this.snd.startWorld(this.nodes); } catch (e) { }
    this.vehicles = null; try { const vh = new Vehicles(this); if (vh.list.length) this.vehicles = vh; } catch (e) { console.warn("vehicles failed", e); }
    this.logic = null; if (player && (p.logic || (p.ui && p.ui.screens && p.ui.screens.length) || lv.length || p.objects.some(o => o.behaviour && /^(npc|item|door|zone|marker|container)$/.test(o.behaviour.kind)))) { try { this.logic = new Logic(this); } catch (e) { console.warn("Play logic failed to start:", e); } }
    const kd = e => {
      if (this.snd) this.snd.resume();
      if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
      st.keys[e.code] = true; if (self.logic && !e.repeat) self.logic.key(e.code);
      if (e.code === "KeyF" && !e.repeat && self.vehicles) self.vehicles.fPress = true;
      if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].indexOf(e.code) >= 0) e.preventDefault();
      if (e.code === "KeyR") { self.startPlay(cb); }
      if (e.code === "KeyT" && self.canLive) { self.toggleLive().then(on => { const h = self.hudEl("msg"); if (h) { h.textContent = on ? "Live path tracing on (T turns it off)" : "Live path tracing off"; clearTimeout(self._mt); self._mt = setTimeout(() => { h.textContent = ""; }, 1800); } }).catch(() => {}); }
      if (e.code === "Escape") { if (document.pointerLockElement) document.exitPointerLock(); if (cb.onExit) cb.onExit(); }
    };
    const ku = e => { st.keys[e.code] = false; if (self.logic) self.logic.keyUp(e.code); };
    const mm = e => { if (self.ui && self.ui.paused) return; if (st.mode === "top" || st.mode === "side") return; if (document.pointerLockElement === dom || (e.buttons & 1)) { st.yaw -= e.movementX * 0.005; st.pitch = Math.max(-0.2, Math.min(1.35, st.pitch + e.movementY * 0.004)); } };
    const wh = e => { st.dist = Math.max(2.5, Math.min(22, st.dist * (1 + Math.sign(e.deltaY) * 0.1))); e.preventDefault(); };
    const dom = this.renderer.domElement;
    const md = e => { if (self.ui && self.ui.paused) return; if (st.mode !== "top" && st.mode !== "side" && dom.requestPointerLock && !document.pointerLockElement) { try { dom.requestPointerLock(); } catch (e) {} } if (self.logic && e && e.button === 0) self.logic.shoot(); };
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

  emit(name) { if (this.snd) this.snd.event(name); if (this.playCb && this.playCb.onEvent) this.playCb.onEvent(name); }

  updateHud() {
    const st = this.play; if (!st) return;
    const total = st.pickups.length;
    this.hudEl("score").textContent = total ? "Coins: " + st.score + " / " + total : "";
  }

  /** streaming volumes: a level in `project.streaming` sleeps (hidden, no collision, no physics) until the player comes within its radius */
  _streamSetup(st) {
    const p = this.project, vols = (p.streaming || []).filter(v => v && v.level && (p.levels || []).indexOf(v.level) >= 0 && v.level !== this.curLevel);
    st.stream = vols.map(v => ({ level: v.level, x: +v.x || 0, z: +v.z || 0, r: Math.max(1, +v.r || 30), awake: true, objs: p.objects.filter(o => o.level === v.level) }));
    st.streamLog = [];
    this._streamTick(true);
  }
  _streamSet(st, v, awake) {
    v.awake = awake; st.streamLog.push((awake ? "wake " : "sleep ") + v.level);
    v.objs.forEach(o => {
      const g = this.nodes.get(o.id); if (!g || o.visible === false) return;
      g.visible = awake;
      const bx = st.solidOf.get(o.id); if (bx) { const i = st.solids.indexOf(bx); if (awake && i < 0) st.solids.push(bx); else if (!awake && i >= 0) st.solids.splice(i, 1); }
      const it = st.W && st.W.byId && st.W.byId.get(o.id); if (it && it.rb && it.rb.setEnabled) { try { it.rb.setEnabled(awake); } catch (e) { } }
    });
  }
  _streamTick(first) {
    const st = this.play; if (!st || !st.stream || !st.stream.length || !st.player) return; const pp = st.player.g.position;
    st.stream.forEach(v => { const d = Math.hypot(pp.x - v.x, pp.z - v.z); if (v.awake && d > v.r * 1.2) this._streamSet(st, v, false); else if (!v.awake && d < v.r) this._streamSet(st, v, true); else if (first && v.awake && d >= v.r) this._streamSet(st, v, false); });
  }
  stepPlay(dt) {
    const st = this.play, S = this.project.settings; if (!st) return;
    if (st.stream) this._streamTick();
    if (this.ui) { this.ui.update(); if (this.ui.paused) dt = 0; }
    { const L = this.logic, d = L && L.dbg; if (d && d.state !== "run") { if (d.state === "frozen" && d.stepFrames > 0) { d.stepFrames--; dt = 1 / 60; } else dt = 0; } }
    this.tickFx(dt); st.t += dt; if (this.snd) this.snd.listen(this.camera);
    const D = Math.PI / 180;
    st.movers.forEach(m => {
      if (m.spin) { const ax = m.axis || "y"; m.g.rotation[ax] += m.spin * D * dt; }
      if (m.bob) m.g.position.y = m.base + Math.sin(st.t * (m.rate || 180) * D) * m.bob * (m.rate ? 0.5 : 1);
    });
    this.driveRigs(dt);
    this.nodes.forEach((g, id) => { if (g.userData.rig && g.visible) g.userData.rig.update(dt); });
    if (st.state === "nop") { if (st.W) st.W.step(dt); this.stepRagdolls(); this.camera.position.set(0, 8, 14); this.camera.lookAt(0, 0, 0); return; }
    if (st.lazyW && st.W) st.W.step(dt);
    this.stepRagdolls();
    const k = st.keys, pl = st.player;
    if (st.state === "run") {
      const driving = st.ragdollP ? true : (this.vehicles ? this.vehicles.update(dt, k, st, pl) : false);
      if (!driving) {
      if (st.mode !== "top" && st.mode !== "side") { if (k.KeyQ) st.yaw += 1.8 * dt; if (k.KeyE) st.yaw -= 1.8 * dt; }
      const f = st.mode === "side" ? 0 : (k.KeyW || k.ArrowUp ? 1 : 0) - (k.KeyS || k.ArrowDown ? 1 : 0), r = (k.KeyD || k.ArrowRight ? 1 : 0) - (k.KeyA || k.ArrowLeft ? 1 : 0);
      const wl = this.waterAt(st.pos.x, st.pos.z), depth = wl == null ? 0 : wl - st.pos.y, swim = depth > 1.1, wade = depth > 0.25; st.swimming = swim; this.inWater = swim;
      const spd = S.speed * (swim ? 0.55 : wade ? 0.8 : 1);
      let mx = -Math.sin(st.yaw) * f + Math.cos(st.yaw) * r, mz = -Math.cos(st.yaw) * f - Math.sin(st.yaw) * r;
      const len = Math.hypot(mx, mz); if (len > 0) { mx /= len; mz /= len; const want = Math.atan2(mx, mz); let d = want - pl.g.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d)); pl.g.rotation.y += d * Math.min(1, dt * 14); }
      if (swim) { const target = k.Space ? 3 : -0.5; st.vy += (target - st.vy) * Math.min(1, dt * 4); }
      if (!st.W && k.Space && st.ground && !swim) { st.vy = S.jump; st.ground = false; this.emit("jump"); }
      if (!st.W && !swim) { st.vy -= S.gravity * dt; if (st.vy < -50) st.vy = -50; }
      if (st.W && st.pc) {
        if (st.pc.grounded && st.vy < 0) st.vy = 0;
        if (k.Space && st.pc.grounded && !swim) { st.vy = S.jump; this.emit("jump"); }
        if (!swim) { st.vy -= S.gravity * dt; if (st.vy < -50) st.vy = -50; }
        const m = st.W.moveCharacter({ x: mx * spd * dt, y: st.vy * dt, z: mz * spd * dt });
        if (m.grounded && st.vy < 0) st.vy = 0;
        if (Math.abs(m.y) < 1e-5 && st.vy > 0) st.vy = 0;   // bumped a ceiling
        st.ground = m.grounded; st.W.step(dt);
        const t = st.item.rb.translation(); st.pos.set(t.x, t.y, t.z);
      } else {
        this.moveAxis(0, mx * spd * dt); this.moveAxis(2, mz * spd * dt); this.moveAxis(1, st.vy * dt);
      }
      pl.g.position.copy(st.pos);
      { const r = pl.g.userData.rig, a = pl.o.anim || {}; if (r && !r.graph) { const moving = len > 0, air = !st.ground; const want = air ? (st.vy > 0 ? (a.jump || a.walk) : (a.fall || a.jump || a.idle)) : moving ? ((k.ShiftLeft || k.ShiftRight) && a.run ? a.run : a.walk) : a.idle; if (want) r.play(want, { speed: moving && !air ? ((k.ShiftLeft || k.ShiftRight) && a.run ? 1 : 1) : 1, fade: 0.18 }); } }
      } else if (st.W) st.W.step(dt);
      const pb = new THREE.Box3().setFromCenterAndSize(st.pos.clone().add(st.off), st.half.clone().multiplyScalar(2));
      st.pickups.forEach(c => { if (!c.taken && pb.intersectsBox(new THREE.Box3().setFromObject(c.g).expandByScalar(0.25))) { c.taken = true; c.g.visible = false; st.score++; this.updateHud(); this.emit("pickup"); if (this.playCb.onScore) this.playCb.onScore(st.score); } });
      let won = false;
      const L = this.logic && this.logic.active;
      if (!L) { st.goals.forEach(gl => { if (pb.intersectsBox(new THREE.Box3().setFromObject(gl.g))) won = true; }); if (!st.goals.length && st.pickups.length && st.score >= st.pickups.length) won = true; }
      if (won) { st.state = "won"; this.hudEl("msg").textContent = "You win!  Press R to play again"; this.emit("win"); if (this.playCb.onWin) this.playCb.onWin(); }
      st.hazards.forEach(h => { const hb = h.static ? h.box : new THREE.Box3().setFromObject(h.g); if (st.state === "run" && pb.intersectsBox(hb.clone().expandByScalar(-0.05))) this.respawn("Ouch!"); });
      if (st.pos.y < st.minY) this.respawn("Fell off!");
    }
    if (this.logic) this.logic.update(dt);
    if (this.vehicles && this.vehicles.driving) { const vh = this.vehicles.driving; st.pos.set(vh.g.position.x, vh.g.position.y + 0.1, vh.g.position.z); }
    // camera
    const tgt = st.pos.clone().add(st.off); const c = this.camera;
    if (st.first) { pl.g.visible = false; c.position.copy(tgt).add(new THREE.Vector3(0, st.half.y * 0.7, 0)); const lp = Math.cos(st.pitch - 0.38); c.lookAt(c.position.x - Math.sin(st.yaw) * lp, c.position.y - Math.sin(st.pitch - 0.38), c.position.z - Math.cos(st.yaw) * lp); }
    else if (st.mode === "top") { pl.g.visible = !(this.vehicles && this.vehicles.driving); st.yaw = 0; c.position.set(tgt.x, tgt.y + st.dist * 1.9 + 4, tgt.z + st.dist * 0.5 + 1); c.lookAt(tgt); }
    else if (st.mode === "side") { pl.g.visible = !(this.vehicles && this.vehicles.driving); st.yaw = 0; c.position.set(tgt.x, tgt.y + 1.8, tgt.z + st.dist * 1.7 + 3); c.lookAt(tgt.x, tgt.y + 1, tgt.z); }
    else { pl.g.visible = !(this.vehicles && this.vehicles.driving); tgt.y += st.half.y * 0.4; c.position.set(tgt.x + Math.sin(st.yaw) * Math.cos(st.pitch) * st.dist, tgt.y + Math.sin(st.pitch) * st.dist, tgt.z + Math.cos(st.yaw) * Math.cos(st.pitch) * st.dist); c.lookAt(tgt); }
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
    const st = this.play; if (this.vehicles && this.vehicles.driving) this.vehicles.exit(true); st.pos.copy(st.start); st.vy = 0; st.deaths++; if (st.item) st.item.rb.setTranslation({ x: st.start.x, y: st.start.y, z: st.start.z }, true); this.emit("hurt");
    this.hudEl("msg").textContent = msg; clearTimeout(this._mt); this._mt = setTimeout(() => { if (this.play && this.play.state === "run") this.hudEl("msg").textContent = ""; }, 900);
  }

  restartPlay() { const cb = this.playCb; if (cb) this.startPlay(cb); }
  settingsKey() { return "hlplay:" + (this.project.name || "game") + ":settings"; }
  saveKey(slot) { return "hlplay:" + (this.project.name || "game") + ":save:" + (slot || "main"); }
  hasSave(slot) { try { return !!localStorage.getItem(this.saveKey(slot)); } catch (e) { return false; } }
  saveGame(slot) { if (!this.logic) return false; try { localStorage.setItem(this.saveKey(slot), JSON.stringify(this.logic.snapshot(true))); this.logic.say && this.logic.say("Game saved", 1.6); return true; } catch (e) { return false; } }
  loadGame(slot) { let d = null; try { d = JSON.parse(localStorage.getItem(this.saveKey(slot)) || "null"); } catch (e) { } if (!d || !this.playCb) return false; this.carryState = d; this.curLevel = d.level; this.startPlay(this.playCb, true); return true; }
  changeLevel(name, carry) { const lv = this.project.levels || []; const n = lv.find(x => x.toLowerCase() === String(name).toLowerCase()); if (!n || !this.playCb) return false; this.fadeOverlay(1, 250, n).then(() => { this.carryState = carry; this.curLevel = n; this._fadeIn = true; this.startPlay(this.playCb, true); }); return true; }
  setViewLevel(l) { this.viewLevel = l || ""; this.sync(); }
  fadeOverlay(to, ms, text) { if (!this.host) return Promise.resolve(); let e = this._fade; if (!e) { e = this._fade = document.createElement("div"); e.style.cssText = "position:absolute;inset:0;background:#000;opacity:0;pointer-events:none;z-index:9;display:flex;align-items:center;justify-content:center;color:#fff;font:600 28px system-ui,sans-serif;transition:opacity .25s"; this.host.appendChild(e); } e.textContent = text || ""; e.style.transition = "opacity " + ms + "ms"; e.style.pointerEvents = to ? "auto" : "none"; void e.offsetWidth; e.style.opacity = String(to); return new Promise(r => setTimeout(r, ms)); }
  levelOk(o) { const L = this.playing ? "" : this.viewLevel; return !L || !o.level || o.level === L; }
  quitPlay() { const cb = this.playCb || {}; if (cb.onExit) cb.onExit(); else if (typeof location !== "undefined") location.reload(); }
  stopPlay() {
    this._tok = (this._tok || 0) + 1; if (this.ui) { this.ui.dispose(); this.ui = null; }
    if (this._playOff) { this._playOff(); this._playOff = null; }
    this.vehicles = null;
    if (this.logic) { this.logic.dispose(); this.logic = null; }
    if (this.snd) { this.snd.stop(); this.snd = null; }
    if (this.play && this.play.W) { this.play.W.dispose(); }
    if (this.ptLive) this.ptStop();
    cancelAnimationFrame(this._raf); clearTimeout(this._mt);
    if (this.hud) { this.hud.remove(); this.hud = null; }
    if (this._lvOff) { this._lvOff.forEach(o => { o.visible = true; }); this._lvOff = null; }
    const was = this.playing; this.playing = false; this.play = null; this.playState = null;
    if (was) { this.camera = this.editCam; this.sync(); }
  }
}
