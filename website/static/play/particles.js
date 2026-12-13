/* Play particles: a real effects system (sprites, stretched sprites, 3D mesh particles; emitter shapes incl. mesh surfaces;
   forces, turbulence, vortex, attractors; collisions with the ground, objects and terrain; sub-emitters; colour/size over life;
   emitter light; sorting; bursts; movies get the same picture every time). Simulated on the CPU (fast up to ~20,000). */
import * as THREE from "three";

export const DEFAULT = {
  preset: "fire", max: 2000, playing: true, prewarm: false,
  shape: "cone", radius: 0.15, boxX: 1, boxY: 0.1, boxZ: 1, angle: 10, edge: false, meshOf: "",
  rate: 60, burst: 0, burstEvery: 0, duration: 0, loop: true,
  life: 1, lifeVar: 0.3, speed: 1.5, speedVar: 0.3, inherit: 0,
  size: 0.5, sizeEnd: 0.2, sizeVar: 0.3, spin: 0, spinVar: 0, stretch: 0,
  c0: "#ffffff", c1: "#ffffff", c2: "#ffffff", a0: 1, a1: 1, a2: 0,
  gravity: 0, drag: 0, windX: 0, windY: 0, windZ: 0, turb: 0, turbScale: 1, turbSpeed: 0.6, attract: 0, swirl: 0,
  collide: "none", groundY: 0, bounce: 0.4, friction: 0.2, hitLife: 0,
  sub: "none", subOn: "collide", subCount: 3, subSpeed: 2, subSize: 0.05, subLife: 0.5, subColor: "#ffffff",
  render: "sprite", tex: "soft", blend: "add", meshShape: "cube", lit: true, sort: true,
  light: 0, lightColor: "#ffb060", flicker: 0.4
};

const J = (o) => Object.assign({}, DEFAULT, o);
export const PRESETS = {
  fire: { name: "Fire", cfg: J({ preset: "fire", shape: "cone", angle: 8, radius: 0.18, rate: 110, life: 1.0, speed: 1.6, size: 0.75, sizeEnd: 0.12, c0: "#ffe9a0", c1: "#ff8a1f", c2: "#6a1000", a0: 0.15, a1: 1, a2: 0, gravity: -2.2, drag: 0.4, turb: 1.6, turbScale: 1.4, tex: "flame", blend: "add", light: 8, spin: 40 }) },
  smoke: { name: "Smoke", cfg: J({ preset: "smoke", shape: "disc", radius: 0.2, rate: 18, life: 4.5, speed: 0.7, size: 0.5, sizeEnd: 2.6, c0: "#7a7f88", c1: "#565a62", c2: "#2b2d32", a0: 0, a1: 0.38, a2: 0, gravity: -0.5, drag: 0.25, turb: 0.7, turbScale: 0.7, spin: 18, spinVar: 20, tex: "puff", blend: "alpha" }) },
  sparks: { name: "Sparks", cfg: J({ preset: "sparks", shape: "cone", angle: 55, radius: 0.05, rate: 0, burst: 40, burstEvery: 1.2, life: 0.9, speed: 6, speedVar: 0.6, size: 0.07, sizeEnd: 0.02, stretch: 1.2, c0: "#fff4b8", c1: "#ffa030", c2: "#ff3000", a0: 1, a1: 1, a2: 0, gravity: 9.8, drag: 0.1, collide: "ground", bounce: 0.5, friction: 0.25, tex: "spark", blend: "add", render: "stretch" }) },
  explosion: { name: "Explosion", cfg: J({ preset: "explosion", shape: "sphere", radius: 0.3, rate: 0, burst: 160, burstEvery: 3, life: 1.1, speed: 6, speedVar: 0.5, size: 0.8, sizeEnd: 1.9, c0: "#fff0b0", c1: "#ff7a10", c2: "#2a1208", a0: 0.6, a1: 0.45, a2: 0, gravity: -0.6, drag: 2.2, turb: 2, tex: "flame", blend: "add", light: 20, spin: 60, sub: "sparks", subOn: "death", subCount: 1, subSpeed: 3, subSize: 0.06, subLife: 0.7, subColor: "#ffc060" }) },
  debris: { name: "Debris (chunks)", cfg: J({ preset: "debris", shape: "sphere", radius: 0.2, rate: 0, burst: 30, burstEvery: 3, life: 3, speed: 6, speedVar: 0.7, size: 0.18, sizeEnd: 0.18, sizeVar: 0.7, spin: 300, spinVar: 200, c0: "#8b857a", c1: "#8b857a", c2: "#8b857a", a0: 1, a1: 1, a2: 1, gravity: 9.8, drag: 0.05, collide: "world", bounce: 0.35, friction: 0.5, render: "mesh", meshShape: "shard", blend: "alpha", lit: true }) },
  snow: { name: "Snow", cfg: J({ preset: "snow", shape: "box", boxX: 28, boxY: 0.2, boxZ: 28, rate: 260, life: 10, speed: 0.1, speedVar: 0.5, size: 0.11, sizeEnd: 0.11, sizeVar: 0.5, c0: "#ffffff", c1: "#ffffff", c2: "#eaf1ff", a0: 0.9, a1: 0.9, a2: 0.9, gravity: 0.8, drag: 0.55, turb: 0.9, turbScale: 0.35, tex: "flake", blend: "alpha", collide: "ground", hitLife: 1, prewarm: true, spin: 40, spinVar: 60 }) },
  rain: { name: "Rain", cfg: J({ preset: "rain", shape: "box", boxX: 30, boxY: 0.2, boxZ: 30, rate: 1100, life: 1.6, speed: 0, size: 0.045, sizeEnd: 0.045, stretch: 2.4, c0: "#b8d0ff", c1: "#b8d0ff", c2: "#b8d0ff", a0: 0.55, a1: 0.55, a2: 0.55, gravity: 26, drag: 0.02, windX: 1.5, tex: "drop", blend: "alpha", render: "stretch", collide: "ground", hitLife: 1, prewarm: true, sub: "splash", subOn: "collide", subCount: 1, subSpeed: 1.6, subSize: 0.03, subLife: 0.3, subColor: "#cfe0ff" }) },
  leaves: { name: "Falling leaves", cfg: J({ preset: "leaves", shape: "box", boxX: 14, boxY: 0.2, boxZ: 14, rate: 14, life: 9, speed: 0.2, size: 0.22, sizeEnd: 0.22, sizeVar: 0.4, c0: "#d6862b", c1: "#9aa23a", c2: "#7a4a1d", a0: 1, a1: 1, a2: 1, gravity: 1.2, drag: 1.4, turb: 2.2, turbScale: 0.5, spin: 180, spinVar: 120, render: "mesh", meshShape: "leaf", blend: "alpha", collide: "ground", bounce: 0.05, friction: 0.9, prewarm: true }) },
  fireflies: { name: "Fireflies", cfg: J({ preset: "fireflies", shape: "sphere", radius: 6, rate: 7, life: 6, speed: 0.1, size: 0.12, sizeEnd: 0.12, c0: "#d8ff7a", c1: "#fff7a0", c2: "#d8ff7a", a0: 0, a1: 1, a2: 0, gravity: 0, drag: 0.5, turb: 1.4, turbScale: 0.4, tex: "soft", blend: "add", prewarm: true, light: 0 }) },
  magic: { name: "Magic dust", cfg: J({ preset: "magic", shape: "sphere", radius: 0.5, rate: 70, life: 2, speed: 0.3, size: 0.22, sizeEnd: 0, c0: "#ffffff", c1: "#a98bff", c2: "#4ee1ff", a0: 1, a1: 0.9, a2: 0, gravity: -0.4, drag: 0.4, turb: 1.4, swirl: 2.2, attract: 0.6, tex: "star", blend: "add", light: 4, lightColor: "#a98bff", spin: 90 }) }
};
export const PRESET_LIST = Object.keys(PRESETS).map(k => [k, PRESETS[k].name]);
export function defaults(preset) { return Object.assign({}, (PRESETS[preset] || PRESETS.fire).cfg); }
export function normalize(c) { return Object.assign({}, DEFAULT, c || {}); }

// ---- textures made in code ----
const TEX = {};
function canvasTex(draw) { const c = document.createElement("canvas"); c.width = c.height = 128; const x = c.getContext("2d"); draw(x, 128); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }
function radial(x, s, stops) { const g = x.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2); stops.forEach(a => g.addColorStop(a[0], a[1])); x.fillStyle = g; x.fillRect(0, 0, s, s); }
function blobs(x, s, n, seed, a) { let k = seed; const r = () => (k = (k * 16807) % 2147483647) / 2147483647; for (let i = 0; i < n; i++) { const px = s * (0.3 + 0.4 * r()), py = s * (0.3 + 0.4 * r()), rr = s * (0.12 + 0.18 * r()); const g = x.createRadialGradient(px, py, 0, px, py, rr); g.addColorStop(0, "rgba(255,255,255," + a + ")"); g.addColorStop(1, "rgba(255,255,255,0)"); x.fillStyle = g; x.fillRect(0, 0, s, s); } }
const MAKE = {
  soft: () => canvasTex((x, s) => radial(x, s, [[0, "rgba(255,255,255,1)"], [0.35, "rgba(255,255,255,0.55)"], [1, "rgba(255,255,255,0)"]])),
  puff: () => canvasTex((x, s) => { blobs(x, s, 22, 7, 0.28); const g = x.createRadialGradient(s / 2, s / 2, s * 0.15, s / 2, s / 2, s / 2); g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(1, "rgba(0,0,0,1)"); x.globalCompositeOperation = "destination-out"; x.fillStyle = g; x.fillRect(0, 0, s, s); }),
  flame: () => canvasTex((x, s) => { x.save(); x.translate(s / 2, s / 2); x.scale(0.62, 1); x.translate(-s / 2, -s / 2); radial(x, s, [[0, "rgba(255,255,255,1)"], [0.3, "rgba(255,255,255,0.7)"], [0.7, "rgba(255,255,255,0.18)"], [1, "rgba(255,255,255,0)"]]); x.restore(); blobs(x, s, 6, 3, 0.18); }),
  spark: () => canvasTex((x, s) => { radial(x, s, [[0, "rgba(255,255,255,1)"], [0.18, "rgba(255,255,255,0.9)"], [0.5, "rgba(255,255,255,0.15)"], [1, "rgba(255,255,255,0)"]]); }),
  drop: () => canvasTex((x, s) => { const g = x.createLinearGradient(0, 0, 0, s); g.addColorStop(0, "rgba(255,255,255,0)"); g.addColorStop(0.5, "rgba(255,255,255,0.9)"); g.addColorStop(1, "rgba(255,255,255,0)"); x.fillStyle = g; x.fillRect(s * 0.42, 0, s * 0.16, s); }),
  flake: () => canvasTex((x, s) => radial(x, s, [[0, "rgba(255,255,255,1)"], [0.5, "rgba(255,255,255,0.85)"], [1, "rgba(255,255,255,0)"]])),
  ring: () => canvasTex((x, s) => radial(x, s, [[0.5, "rgba(255,255,255,0)"], [0.7, "rgba(255,255,255,1)"], [0.85, "rgba(255,255,255,0)"]])),
  star: () => canvasTex((x, s) => { radial(x, s, [[0, "rgba(255,255,255,1)"], [0.25, "rgba(255,255,255,0.5)"], [1, "rgba(255,255,255,0)"]]); x.fillStyle = "rgba(255,255,255,0.85)"; x.fillRect(s * 0.47, s * 0.08, s * 0.06, s * 0.84); x.fillRect(s * 0.08, s * 0.47, s * 0.84, s * 0.06); })
};
export const TEXTURES = [["soft", "Soft dot"], ["puff", "Smoke puff"], ["flame", "Flame"], ["spark", "Spark"], ["drop", "Rain streak"], ["flake", "Snow flake"], ["ring", "Ring"], ["star", "Star"]];
function tex(k) { return TEX[k] || (TEX[k] = (MAKE[k] || MAKE.soft)()); }

function meshGeom(k) {
  switch (k) {
    case "sphere": return new THREE.SphereGeometry(0.5, 12, 8);
    case "shard": { const g = new THREE.TetrahedronGeometry(0.6, 0); g.scale(1, 0.55, 0.8); return g; }
    case "leaf": { const g = new THREE.PlaneGeometry(0.6, 0.9, 1, 2); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setX(i, p.getX(i) * (1 - Math.abs(y) * 0.9)); p.setZ(i, Math.abs(p.getX(i)) * 0.5); } g.computeVertexNormals(); return g; }
    case "cone": return new THREE.ConeGeometry(0.4, 1, 8);
    default: return new THREE.BoxGeometry(1, 1, 1);
  }
}

const VS = `attribute vec3 iPos; attribute float iSize; attribute float iRot; attribute vec4 iCol; attribute vec3 iVel; uniform float uStretch; varying vec2 vUv; varying vec4 vCol;
void main(){ vUv=uv; vCol=iCol; vec4 mv=viewMatrix*vec4(iPos,1.0); vec2 c=position.xy;
 if(uStretch>0.0){ vec2 d=(viewMatrix*vec4(iVel,0.0)).xy; float L=length(d); vec2 ax=L>1e-4? d/L : vec2(0.0,1.0); vec2 pe=vec2(-ax.y,ax.x); float len=iSize*(1.0+uStretch*length(iVel)*0.18); mv.xy+=pe*c.x*iSize+ax*c.y*len; }
 else { float cs=cos(iRot), sn=sin(iRot); mv.xy+=vec2(c.x*cs-c.y*sn,c.x*sn+c.y*cs)*iSize; }
 gl_Position=projectionMatrix*mv; }`;
const FS = `uniform sampler2D map; uniform float uAdd; varying vec2 vUv; varying vec4 vCol;
void main(){ vec4 t=texture2D(map,vUv); float a=t.a*vCol.a; if(a<0.004) discard; vec3 col=vCol.rgb*t.rgb; gl_FragColor=vec4(uAdd>0.5? col*a : col, uAdd>0.5? a : a); }`;

const _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _s = new THREE.Vector3(), _e = new THREE.Euler(), _c = new THREE.Color();
const STEP = 1 / 45;

export class Particles {
  /** node: the emitter's group; ctx: { scene, colliders(), camera(), mesh(name) } */
  constructor(node, ctx) {
    this.node = node; this.ctx = ctx; this.root = new THREE.Group(); this.root.userData.fxRoot = true; this.root.frustumCulled = false; ctx.scene.add(this.root);
    this.c = normalize({}); this.max = 0; this.seed = 1; this.t = 0; this.acc = 0; this.nextBurst = 0; this.kindOfRender = ""; this.light = null; this.last = null; this.evel = new THREE.Vector3(); this.cols = []; this.msamp = null; this.msT = -9;
    this.warmed = false;
  }
  rnd() { this.seed = (this.seed * 16807) % 2147483647; return this.seed / 2147483647; }
  configure(cfg) {
    const c = this.c = normalize(cfg), m = Math.max(10, Math.min(20000, c.max | 0));
    if (m !== this.max) {
      this.max = m; this.pos = new Float32Array(m * 3); this.vel = new Float32Array(m * 3); this.age = new Float32Array(m).fill(-1); this.life = new Float32Array(m); this.sz = new Float32Array(m); this.rot = new Float32Array(m); this.spn = new Float32Array(m); this.kind = new Uint8Array(m); this.rv = new Float32Array(m);
      this.iPos = new Float32Array(m * 3); this.iVel = new Float32Array(m * 3); this.iSize = new Float32Array(m); this.iRot = new Float32Array(m); this.iCol = new Float32Array(m * 4); this.order = new Uint32Array(m); this.dist = new Float32Array(m);
      this.kindOfRender = "";
    }
    const rk = c.render === "mesh" ? "mesh:" + c.meshShape + c.lit : "sprite";
    if (rk !== this.kindOfRender) { this.buildRender(rk); this.kindOfRender = rk; }
    this.c0 = new THREE.Color(c.c0); this.c1 = new THREE.Color(c.c1); this.c2 = new THREE.Color(c.c2); this.cs = new THREE.Color(c.subColor);
    if (this.mat) { this.mat.uniforms.map.value = tex(c.tex); this.mat.uniforms.uStretch.value = c.render === "stretch" ? Math.max(0.01, c.stretch) : 0; this.mat.uniforms.uAdd.value = c.blend === "add" ? 1 : 0; this.mat.blending = c.blend === "add" ? THREE.AdditiveBlending : THREE.NormalBlending; this.mat.needsUpdate = true; }
    if (c.light > 0) { if (!this.light) { this.light = new THREE.PointLight(0xffb060, 0, 0, 2); this.root.add(this.light); } this.light.color.set(c.lightColor); } else if (this.light) { this.root.remove(this.light); this.light.dispose(); this.light = null; }
    if (c.prewarm && !this.warmed) { this.warmed = true; this.warm(); }
    this.ctx.dirty && this.ctx.dirty();
  }
  buildRender(rk) {
    if (this.obj) { this.root.remove(this.obj); this.obj.geometry && this.obj.geometry.dispose(); this.obj = null; }
    if (rk === "sprite") {
      const base = new THREE.PlaneGeometry(1, 1), g = new THREE.InstancedBufferGeometry(); g.index = base.index; g.setAttribute("position", base.attributes.position); g.setAttribute("uv", base.attributes.uv);
      this.aPos = new THREE.InstancedBufferAttribute(this.iPos, 3).setUsage(THREE.DynamicDrawUsage); this.aSize = new THREE.InstancedBufferAttribute(this.iSize, 1).setUsage(THREE.DynamicDrawUsage); this.aRot = new THREE.InstancedBufferAttribute(this.iRot, 1).setUsage(THREE.DynamicDrawUsage);
      this.aCol = new THREE.InstancedBufferAttribute(this.iCol, 4).setUsage(THREE.DynamicDrawUsage); this.aVel = new THREE.InstancedBufferAttribute(this.iVel, 3).setUsage(THREE.DynamicDrawUsage);
      g.setAttribute("iPos", this.aPos); g.setAttribute("iSize", this.aSize); g.setAttribute("iRot", this.aRot); g.setAttribute("iCol", this.aCol); g.setAttribute("iVel", this.aVel); g.instanceCount = 0;
      this.mat = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, uniforms: { map: { value: tex("soft") }, uStretch: { value: 0 }, uAdd: { value: 1 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide });
      this.obj = new THREE.Mesh(g, this.mat); this.obj.raycast = () => {}; this.obj.frustumCulled = false; this.obj.renderOrder = 5; this.meshMode = false;
    } else {
      const c = this.c; this.mat = null;
      const im = new THREE.InstancedMesh(meshGeom(c.meshShape), c.lit ? new THREE.MeshStandardMaterial({ roughness: 0.65, metalness: 0.05, side: THREE.DoubleSide }) : new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), this.max);
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.setColorAt(0, _c.set("#fff")); im.instanceColor.setUsage(THREE.DynamicDrawUsage); im.count = 0; im.raycast = () => {}; im.frustumCulled = false; im.castShadow = true; im.receiveShadow = true; this.obj = im; this.meshMode = true;
    }
    this.root.add(this.obj);
  }
  // ---- emitter placement ----
  placement() {
    this.node.updateWorldMatrix(true, false); const m = this.node.matrixWorld; m.decompose(_v, _q, _s); this.ep = _v.clone(); this.eq = _q.clone(); this.es = _s.clone(); this.em = m.clone();
    if (this.last) { this.evel.copy(this.ep).sub(this.last).multiplyScalar(1 / Math.max(this._dt, 1e-3)); if (this.evel.length() > 80) this.evel.set(0, 0, 0); } this.last = this.ep.clone();
  }
  meshSamples() {
    const name = this.c.meshOf; if (!name) return null; if (this.msamp && this.t - this.msT < 0.4) return this.msamp; this.msT = this.t;
    const n = this.ctx.mesh(name); if (!n) return (this.msamp = null);
    const tris = [], a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(); n.updateWorldMatrix(true, true);
    n.traverse(o => { if (!o.isMesh || o.userData.helper || !o.geometry.attributes.position) return; const P = o.geometry.attributes.position, I = o.geometry.index, cnt = I ? I.count / 3 : P.count / 3, step = Math.max(1, Math.floor(cnt / 3000)); for (let i = 0; i < cnt; i += step) { const i0 = I ? I.getX(i * 3) : i * 3, i1 = I ? I.getX(i * 3 + 1) : i * 3 + 1, i2 = I ? I.getX(i * 3 + 2) : i * 3 + 2; a.fromBufferAttribute(P, i0).applyMatrix4(o.matrixWorld); b.fromBufferAttribute(P, i1).applyMatrix4(o.matrixWorld); c.fromBufferAttribute(P, i2).applyMatrix4(o.matrixWorld); tris.push([a.clone(), b.clone(), c.clone()]); } });
    if (!tris.length) return (this.msamp = null);
    const cum = []; let tot = 0; tris.forEach(t => { tot += new THREE.Triangle(t[0], t[1], t[2]).getArea() + 1e-9; cum.push(tot); }); return (this.msamp = { tris, cum, tot });
  }
  spawn(i, sub, at, hn) {
    const c = this.c, r = this.rnd.bind(this); let px, py, pz, vx, vy, vz;
    if (sub) {
      const a = r() * 6.2832, u = r() * 2 - 1, s = Math.sqrt(1 - u * u), sp = c.subSpeed * (0.5 + r()); px = at[0]; py = at[1]; pz = at[2];
      vx = (s * Math.cos(a) + hn[0]) * sp; vy = (u * 0.5 + hn[1] + 0.3) * sp; vz = (s * Math.sin(a) + hn[2]) * sp;
      this.life[i] = c.subLife * (0.6 + r() * 0.8); this.sz[i] = c.subSize * (0.6 + r() * 0.8); this.kind[i] = 1;
    } else {
      let lx = 0, ly = 0, lz = 0, dx = 0, dy = 1, dz = 0; const R = c.radius, ang = Math.PI * 2 * r();
      switch (c.shape) {
        case "sphere": { const u = r() * 2 - 1, s = Math.sqrt(1 - u * u), k = c.edge ? 1 : Math.cbrt(r()); dx = s * Math.cos(ang); dy = u; dz = s * Math.sin(ang); lx = dx * R * k; ly = dy * R * k; lz = dz * R * k; break; }
        case "box": lx = (r() - 0.5) * c.boxX; ly = (r() - 0.5) * c.boxY; lz = (r() - 0.5) * c.boxZ; break;
        case "cone": { const k = Math.sqrt(r()) * R, t = (c.angle * Math.PI / 180) * r(); lx = Math.cos(ang) * k; lz = Math.sin(ang) * k; dx = Math.sin(t) * Math.cos(ang); dy = Math.cos(t); dz = Math.sin(t) * Math.sin(ang); break; }
        case "disc": { const k = (c.edge ? 1 : Math.sqrt(r())) * R; lx = Math.cos(ang) * k; lz = Math.sin(ang) * k; break; }
        case "ring": lx = Math.cos(ang) * R; lz = Math.sin(ang) * R; dx = Math.cos(ang) * 0.6; dy = 0.5; dz = Math.sin(ang) * 0.6; break;
        case "mesh": break;
        default: { const u = r() * 2 - 1, s = Math.sqrt(1 - u * u); dx = s * Math.cos(ang); dy = u; dz = s * Math.sin(ang); }
      }
      let wx, wy, wz, ndx, ndy, ndz;
      if (c.shape === "mesh") {
        const ms = this.meshSamples();
        if (ms) { const x = r() * ms.tot; let lo = 0, hi = ms.cum.length - 1; while (lo < hi) { const mid = (lo + hi) >> 1; if (ms.cum[mid] < x) lo = mid + 1; else hi = mid; } const t = ms.tris[lo]; let u = r(), v = r(); if (u + v > 1) { u = 1 - u; v = 1 - v; }
          wx = t[0].x + (t[1].x - t[0].x) * u + (t[2].x - t[0].x) * v; wy = t[0].y + (t[1].y - t[0].y) * u + (t[2].y - t[0].y) * v; wz = t[0].z + (t[1].z - t[0].z) * u + (t[2].z - t[0].z) * v;
          const n = new THREE.Vector3().crossVectors(new THREE.Vector3().subVectors(t[1], t[0]), new THREE.Vector3().subVectors(t[2], t[0])).normalize(); ndx = n.x; ndy = n.y; ndz = n.z; }
        else { wx = this.ep.x; wy = this.ep.y; wz = this.ep.z; ndx = 0; ndy = 1; ndz = 0; }
      } else {
        _v.set(lx * 1, ly, lz).multiply(this.es).applyQuaternion(this.eq); wx = this.ep.x + _v.x; wy = this.ep.y + _v.y; wz = this.ep.z + _v.z;
        _v.set(dx, dy, dz).applyQuaternion(this.eq); ndx = _v.x; ndy = _v.y; ndz = _v.z;
      }
      const sp = c.speed * (1 + (r() * 2 - 1) * c.speedVar), inh = c.inherit;
      px = wx; py = wy; pz = wz; vx = ndx * sp + this.evel.x * inh; vy = ndy * sp + this.evel.y * inh; vz = ndz * sp + this.evel.z * inh;
      this.life[i] = Math.max(0.05, c.life * (1 + (r() * 2 - 1) * c.lifeVar)); this.sz[i] = c.size * (1 + (r() * 2 - 1) * c.sizeVar); this.kind[i] = 0;
    }
    this.pos[i * 3] = px; this.pos[i * 3 + 1] = py; this.pos[i * 3 + 2] = pz; this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
    this.age[i] = 0; this.rot[i] = r() * 6.2832; this.spn[i] = (c.spin + (r() * 2 - 1) * c.spinVar) * Math.PI / 180; this.rv[i] = r() * 100;
  }
  emit(n, sub, at, hn) { let k = 0; for (let i = this.free || 0; i < this.max && k < n; i++) if (this.age[i] < 0) { this.spawn(i, sub, at, hn); k++; this.free = i + 1; } if (k < n) this.free = 0; return k; }
  burstNow(n) { this.placement(); this.free = 0; this.emit(n || this.c.burst || 30); }
  restart() { this.reset(); }
  // ---- simulation ----
  update(dt) { dt = Math.min(dt, 0.1); this._dt = dt; this.placement(); const n = Math.max(1, Math.ceil(dt / STEP)), h = dt / n; this.colls = this.c.collide !== "none" ? this.ctx.colliders(this) : []; for (let i = 0; i < n; i++) this.step(h); this.updateLight(); }
  step(dt) {
    const c = this.c, N = this.max, t = this.t; this.free = 0;
    if (c.playing !== false && (!(c.duration > 0) || c.loop || t < c.duration)) {
      this.acc += c.rate * dt; const k = Math.floor(this.acc); if (k > 0) { this.acc -= k; this.emit(k); } if (this.acc > 8) this.acc = 0;
      if (c.burst > 0 && t >= this.nextBurst) { this.emit(c.burst); this.nextBurst = c.burstEvery > 0 ? (this.nextBurst < t - 1 ? t : this.nextBurst) + c.burstEvery : 1e9; }
    }
    const g = c.gravity * dt, dr = Math.exp(-c.drag * dt), tS = c.turb, ts = c.turbScale, tt = t * c.turbSpeed, wx = c.windX * dt, wy = c.windY * dt, wz = c.windZ * dt, ex = this.ep.x, ey = this.ep.y, ez = this.ep.z, col = c.collide !== "none";
    const P = this.pos, V = this.vel, A = this.age, L = this.life;
    for (let i = 0; i < N; i++) {
      const a = A[i]; if (a < 0) continue; const j = i * 3, nage = a + dt;
      if (nage >= L[i]) { if (c.sub !== "none" && c.subOn === "death" && this.kind[i] === 0) this.emit(c.subCount, true, [P[j], P[j + 1], P[j + 2]], [0, 0, 0]); A[i] = -1; continue; }
      A[i] = nage; let vx = V[j], vy = V[j + 1], vz = V[j + 2], x = P[j], y = P[j + 1], z = P[j + 2];
      if (this.kind[i] === 1) { vy -= 9.8 * dt; } else {
        vy -= g; if (c.drag) { vx *= dr; vy *= dr; vz *= dr; } vx += wx; vy += wy; vz += wz;
        if (tS) { const s = ts, ph = this.rv[i], q = tt + ph * 0.01; vx += tS * dt * (Math.sin(y * s + q + 1.7) + Math.cos(z * s * 1.3 - q)); vy += tS * dt * (Math.sin(z * s + q) + Math.cos(x * s * 0.9 + q * 1.3)) * 0.6; vz += tS * dt * (Math.sin(x * s + q * 0.8) + Math.cos(y * s * 1.1 - q)); }
        if (c.attract) { const dx = ex - x, dy = ey - y, dz = ez - z, d = Math.sqrt(dx * dx + dy * dy + dz * dz) + 0.05, f = c.attract * dt / d; vx += dx * f; vy += dy * f; vz += dz * f; }
        if (c.swirl) { const dx = x - ex, dz = z - ez, d = Math.sqrt(dx * dx + dz * dz) + 0.05, f = c.swirl * dt / d; vx += -dz * f; vz += dx * f; }
      }
      const px = x, py = y, pz = z; x += vx * dt; y += vy * dt; z += vz * dt; this.rot[i] += this.spn[i] * dt;
      if (col) {
        const hit = this.hitTest(px, py, pz, x, y, z, vx, vy, vz);
        if (hit) {
          x = hit.x; y = hit.y; z = hit.z; const nx = hit.nx, ny = hit.ny, nz = hit.nz, vn = vx * nx + vy * ny + vz * nz;
          if (vn < 0) { const b = this.kind[i] ? 0.2 : c.bounce; vx -= (1 + b) * vn * nx; vy -= (1 + b) * vn * ny; vz -= (1 + b) * vn * nz; const f = 1 - c.friction; const vn2 = vx * nx + vy * ny + vz * nz; vx = (vx - vn2 * nx) * f + vn2 * nx; vy = (vy - vn2 * ny) * f + vn2 * ny; vz = (vz - vn2 * nz) * f + vn2 * nz; this.spn[i] *= 0.6; }
          if (this.kind[i] === 0) {
            if (c.sub !== "none" && c.subOn === "collide") this.emit(c.subCount, true, [x + nx * 0.01, y + ny * 0.01, z + nz * 0.01], [nx, ny, nz]);
            if (c.hitLife > 0) { A[i] += c.hitLife * L[i]; if (A[i] >= L[i]) { A[i] = -1; continue; } }
          } else { A[i] += L[i] * 0.5; }
        }
      }
      P[j] = x; P[j + 1] = y; P[j + 2] = z; V[j] = vx; V[j + 1] = vy; V[j + 2] = vz;
    }
    this.t += dt;
  }
  hitTest(px, py, pz, x, y, z) {
    const c = this.c, mode = c.collide; let best = null, bt = 2;
    if (mode === "ground" || mode === "both") { if (y < c.groundY && py >= c.groundY - 0.3) { const t = (py - c.groundY) / Math.max(1e-6, py - y); bt = Math.min(1, Math.max(0, t)); best = { x: px + (x - px) * bt, y: c.groundY + 0.002, z: pz + (z - pz) * bt, nx: 0, ny: 1, nz: 0 }; } }
    if (mode === "world" || mode === "both") for (const o of this.colls) {
      if (o.k === "terrain") { const h = o.fn(x, z); if (h != null && y < h && py >= h - 0.6) { const e = 0.4, hx = o.fn(x + e, z), hz = o.fn(x, z + e); const nv = _v.set(-((hx == null ? h : hx) - h) / e, 1, -((hz == null ? h : hz) - h) / e).normalize(); const t = 0.99; if (t < bt) { bt = t; best = { x, y: h + 0.002, z, nx: nv.x, ny: nv.y, nz: nv.z }; } } continue; }
      const i = o.inv.elements, ax = i[0] * px + i[4] * py + i[8] * pz + i[12] - o.cx, ay = i[1] * px + i[5] * py + i[9] * pz + i[13] - o.cy, az = i[2] * px + i[6] * py + i[10] * pz + i[14] - o.cz;
      const bx = i[0] * x + i[4] * y + i[8] * z + i[12] - o.cx, by = i[1] * x + i[5] * y + i[9] * z + i[13] - o.cy, bz = i[2] * x + i[6] * y + i[10] * z + i[14] - o.cz, dx = bx - ax, dy = by - ay, dz = bz - az;
      let t = -1, nx = 0, ny = 0, nz = 0;
      if (o.k === "sphere") { const r = 0.5, A = dx * dx + dy * dy + dz * dz, B = 2 * (ax * dx + ay * dy + az * dz), C = ax * ax + ay * ay + az * az - r * r; if (C > 0 && A > 1e-12) { const D = B * B - 4 * A * C; if (D >= 0) { const tt = (-B - Math.sqrt(D)) / (2 * A); if (tt >= 0 && tt <= 1) { t = tt; nx = ax + dx * t; ny = ay + dy * t; nz = az + dz * t; } } } }
      else {
        if (Math.abs(ax) <= o.hx && Math.abs(ay) <= o.hy && Math.abs(az) <= o.hz) {
          const pxn = o.hx - Math.abs(ax), pyn = o.hy - Math.abs(ay), pzn = o.hz - Math.abs(az); if (pxn < pyn && pxn < pzn) nx = Math.sign(ax) || 1; else if (pyn < pzn) ny = Math.sign(ay) || 1; else nz = Math.sign(az) || 1;
          t = 0; const q = o.nm.elements; const wx = q[0] * nx + q[3] * ny + q[6] * nz, wy = q[1] * nx + q[4] * ny + q[7] * nz, wz = q[2] * nx + q[5] * ny + q[8] * nz, l = Math.hypot(wx, wy, wz) || 1;
          if (t < bt) { bt = t; const d = Math.min(pxn, pyn, pzn) + 0.004; best = { x: px + (nx ? 0 : 0) + wx / l * d, y: py + wy / l * d, z: pz + wz / l * d, nx: wx / l, ny: wy / l, nz: wz / l }; }
          continue;
        }
        let t0 = 0, t1 = 1, ok = true, ax_ = -1, sg = 0; const a3 = [ax, ay, az], d3 = [dx, dy, dz], h3 = [o.hx, o.hy, o.hz];
        for (let k = 0; k < 3; k++) { if (Math.abs(d3[k]) < 1e-9) { if (Math.abs(a3[k]) > h3[k]) { ok = false; break; } } else { let ta = (-h3[k] - a3[k]) / d3[k], tb = (h3[k] - a3[k]) / d3[k], s = -1; if (ta > tb) { const q = ta; ta = tb; tb = q; s = 1; } if (ta > t0) { t0 = ta; ax_ = k; sg = s; } if (tb < t1) t1 = tb; if (t0 > t1) { ok = false; break; } } }
        if (ok && ax_ >= 0 && t0 >= 0 && t0 <= 1) { t = t0; if (ax_ === 0) nx = sg; else if (ax_ === 1) ny = sg; else nz = sg; }
      }
      if (t >= 0 && t < bt) { const e = o.nm.elements; let wx = e[0] * nx + e[3] * ny + e[6] * nz, wy = e[1] * nx + e[4] * ny + e[7] * nz, wz = e[2] * nx + e[5] * ny + e[8] * nz; const l = Math.hypot(wx, wy, wz) || 1; bt = t; best = { x: px + (x - px) * t + wx / l * 0.003, y: py + (y - py) * t + wy / l * 0.003, z: pz + (z - pz) * t + wz / l * 0.003, nx: wx / l, ny: wy / l, nz: wz / l }; }
    }
    return best;
  }
  updateLight() {
    if (!this.light) return; let n = 0; for (let i = 0; i < this.max; i++) if (this.age[i] >= 0) n++;
    const f = Math.min(1, n / Math.max(3, this.c.rate * this.c.life * 0.5 + this.c.burst * 0.3)), fl = 1 - this.c.flicker * (0.5 + 0.5 * Math.sin(this.t * 31 + Math.sin(this.t * 13) * 3));
    this.light.position.copy(this.ep).add(_v.set(0, 0.4, 0)); this.light.intensity = this.c.light * 1.2 * f * fl;
  }
  warm() { this.placement(); this.evel.set(0, 0, 0); const T = Math.min(this.c.life * 1.1, 12), n = Math.ceil(T / STEP); this.colls = this.c.collide !== "none" ? this.ctx.colliders(this) : []; for (let i = 0; i < n; i++) this.step(STEP); }
  reset() { if (this.age) this.age.fill(-1); this.acc = 0; this.seed = 1; this.t = 0; this.nextBurst = 0; this.last = null; this.free = 0; if (this.c.prewarm) this.warm(); }
  /** movies: the picture at time t (the same every time) */
  seek(t) {
    t = Math.max(0, Math.min(t, 60)); const cur = this.t - (this.c.prewarm ? 0 : 0);
    if (t < this.sT || this.sT === undefined || t - this.sT > 2) { this.reset(); this.sT = 0; }
    this.placement(); this.colls = this.c.collide !== "none" ? this.ctx.colliders(this) : [];
    while (this.sT < t - 1e-6) { const h = Math.min(STEP, t - this.sT); this._dt = h; this.step(h); this.sT += h; }
    this.sT = t; this.updateLight();
  }
  // ---- drawing ----
  prepare(camera) {
    const N = this.max; let n = 0, mx = 0, my = 0, mz = 0;
    camera.getWorldPosition(_v); const cx = _v.x, cy = _v.y, cz = _v.z, sortIt = this.c.sort && this.c.blend !== "add" && !this.meshMode;
    for (let i = 0; i < N; i++) if (this.age[i] >= 0) { this.order[n++] = i; if (sortIt) { const dx = this.pos[i * 3] - cx, dy = this.pos[i * 3 + 1] - cy, dz = this.pos[i * 3 + 2] - cz; this.dist[i] = dx * dx + dy * dy + dz * dz; } }
    if (sortIt && n > 1) { const o = Array.prototype.slice.call(this.order, 0, n).sort((a, b) => this.dist[b] - this.dist[a]); for (let k = 0; k < n; k++) this.order[k] = o[k]; }
    const c = this.c, t0 = this.c0, t1 = this.c1, t2 = this.c2, sA = c.size > 0 ? c.sizeEnd / c.size : 1;
    for (let k = 0; k < n; k++) {
      const i = this.order[k], f = this.age[i] / this.life[i], j = i * 3; let r, g, b, a, s;
      if (this.kind[i] === 1) { const cc = this.cs; r = cc.r; g = cc.g; b = cc.b; a = 1 - f; s = this.sz[i] * (1 - f * 0.5); }
      else {
        if (f < 0.5) { const u = f * 2; r = t0.r + (t1.r - t0.r) * u; g = t0.g + (t1.g - t0.g) * u; b = t0.b + (t1.b - t0.b) * u; a = c.a0 + (c.a1 - c.a0) * u; }
        else { const u = f * 2 - 1; r = t1.r + (t2.r - t1.r) * u; g = t1.g + (t2.g - t1.g) * u; b = t1.b + (t2.b - t1.b) * u; a = c.a1 + (c.a2 - c.a1) * u; }
        s = this.sz[i] * (1 + (sA - 1) * f);
      }
      if (this.meshMode) {
        _e.set(this.rot[i], this.rot[i] * 0.7 + this.rv[i], this.rot[i] * 1.3); _q.setFromEuler(_e); const fs = s * (a < 0.5 ? Math.max(0.01, a * 2) : 1); _m.compose(_v.set(this.pos[j], this.pos[j + 1], this.pos[j + 2]), _q, _s.set(fs, fs, fs)); this.obj.setMatrixAt(k, _m); _c.setRGB(r, g, b); this.obj.setColorAt(k, _c);
      } else {
        this.iPos[k * 3] = this.pos[j]; this.iPos[k * 3 + 1] = this.pos[j + 1]; this.iPos[k * 3 + 2] = this.pos[j + 2]; this.iVel[k * 3] = this.vel[j]; this.iVel[k * 3 + 1] = this.vel[j + 1]; this.iVel[k * 3 + 2] = this.vel[j + 2];
        this.iSize[k] = s; this.iRot[k] = this.rot[i]; this.iCol[k * 4] = r; this.iCol[k * 4 + 1] = g; this.iCol[k * 4 + 2] = b; this.iCol[k * 4 + 3] = a;
      }
    }
    if (this.meshMode) { this.obj.count = n; this.obj.instanceMatrix.needsUpdate = true; if (this.obj.instanceColor) this.obj.instanceColor.needsUpdate = true; }
    else { this.obj.geometry.instanceCount = n; this.aPos.needsUpdate = this.aSize.needsUpdate = this.aRot.needsUpdate = this.aCol.needsUpdate = this.aVel.needsUpdate = true; }
    this.alive = n; return n;
  }
  dispose() { this.ctx.scene.remove(this.root); if (this.obj) { this.obj.geometry.dispose(); if (this.obj.material && this.obj.material.dispose) this.obj.material.dispose(); } if (this.light) this.light.dispose(); }
}
