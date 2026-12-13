/* Particles: fire, smoke, sparks, snow, rain, magic. Simulated on the CPU, drawn as soft round points. */
import * as THREE from "three";

export const PRESETS = {
  fire:   { name: "Fire",   rate: 60,  life: 1.1, size: 0.7,  speed: 1.6, spread: 0.25, gravity: -2.5, color: "#ffb02e", color2: "#d02000", additive: true,  radius: 0.2, fade: 1 },
  smoke:  { name: "Smoke",  rate: 25,  life: 3.5, size: 1.4,  speed: 0.9, spread: 0.2,  gravity: -0.6, color: "#8a8f99", color2: "#2a2d33", additive: false, radius: 0.2, fade: 1 },
  sparks: { name: "Sparks", rate: 40,  life: 0.9, size: 0.12, speed: 5,   spread: 0.9,  gravity: 9,    color: "#fff1a0", color2: "#ff7a1a", additive: true,  radius: 0.05, fade: 1 },
  snow:   { name: "Snow",   rate: 120, life: 8,   size: 0.14, speed: 0.4, spread: 0.3,  gravity: 0.8,  color: "#ffffff", color2: "#dfe9ff", additive: false, radius: 12,  fade: 0, box: 1, height: 12 },
  rain:   { name: "Rain",   rate: 500, life: 1.2, size: 0.07, speed: 0,   spread: 0,    gravity: 22,   color: "#a8c4ff", color2: "#7fa0e8", additive: false, radius: 12,  fade: 0, box: 1, height: 14 },
  magic:  { name: "Magic",  rate: 50,  life: 1.8, size: 0.25, speed: 1.2, spread: 0.8,  gravity: -0.6, color: "#a98bff", color2: "#4ee1ff", additive: true,  radius: 0.4, fade: 1 },
};

export function defaults(preset) { return Object.assign({ preset: preset || "fire", max: 1500, playing: true }, PRESETS[preset || "fire"]); }

let SPRITE = null;
function sprite() {
  if (SPRITE) return SPRITE;
  const c = document.createElement("canvas"); c.width = c.height = 64; const x = c.getContext("2d"), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(0.4, "rgba(255,255,255,0.6)"); g.addColorStop(1, "rgba(255,255,255,0)"); x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  SPRITE = new THREE.CanvasTexture(c); return SPRITE;
}

export class Particles {
  constructor() {
    this.group = new THREE.Group(); this.max = 0; this.t = 0; this.acc = 0; this.seed = 1; this.cfg = null;
    this.mat = new THREE.PointsMaterial({ map: sprite(), transparent: true, depthWrite: false, vertexColors: true, sizeAttenuation: true, size: 1 });
    this.points = null; this.fresh = true;
  }
  rnd() { this.seed = (this.seed * 16807) % 2147483647; return this.seed / 2147483647; }
  configure(cfg) {
    this.cfg = cfg; const m = Math.max(10, Math.min(20000, cfg.max | 0 || 1500));
    if (m !== this.max) {
      this.max = m;
      if (this.points) { this.group.remove(this.points); this.points.geometry.dispose(); }
      const g = new THREE.BufferGeometry(); this.pos = new Float32Array(m * 3); this.col = new Float32Array(m * 3);
      this.vel = new Float32Array(m * 3); this.age = new Float32Array(m).fill(-1); this.life = new Float32Array(m); this.sz = new Float32Array(m);
      g.setAttribute("position", new THREE.BufferAttribute(this.pos, 3)); g.setAttribute("color", new THREE.BufferAttribute(this.col, 3));
      this.points = new THREE.Points(g, this.mat); this.points.frustumCulled = false; this.group.add(this.points);
    }
    this.mat.blending = cfg.additive ? THREE.AdditiveBlending : THREE.NormalBlending;
    this.mat.size = Math.max(0.01, cfg.size); this.mat.needsUpdate = true;
    this.c1 = new THREE.Color(cfg.color); this.c2 = new THREE.Color(cfg.color2);
  }
  spawn(i) {
    const c = this.cfg, r = this.rnd.bind(this), a = r() * Math.PI * 2, rad = Math.sqrt(r()) * (c.radius || 0);
    this.pos[i * 3] = Math.cos(a) * rad; this.pos[i * 3 + 1] = c.box ? (c.height || 10) * (0.5 + r() * 0.5) : 0; this.pos[i * 3 + 2] = Math.sin(a) * rad;
    const s = c.speed * (0.6 + r() * 0.8), sp = c.spread, ax = (r() - 0.5) * 2 * sp, az = (r() - 0.5) * 2 * sp;
    this.vel[i * 3] = ax * s; this.vel[i * 3 + 1] = (c.gravity < 0 || c.preset === "magic" ? 1 : (c.box ? -0.2 : 1)) * s * (c.box ? 1 : 1); this.vel[i * 3 + 2] = az * s;
    if (c.preset === "sparks") this.vel[i * 3 + 1] = s * (0.5 + r() * 0.7);
    this.age[i] = 0; this.life[i] = c.life * (0.7 + r() * 0.6);
  }
  step(dt) {
    const c = this.cfg; if (!c) return;
    const n = this.max; let want = c.playing === false ? 0 : (this.acc += c.rate * dt);
    for (let i = 0; i < n && want >= 1; i++) if (this.age[i] < 0) { this.spawn(i); want--; this.acc -= 1; }
    if (this.acc > 5) this.acc = 0;
    const g = c.gravity * dt, t1 = this.c1, t2 = this.c2;
    for (let i = 0; i < n; i++) {
      if (this.age[i] < 0) { this.col[i * 3] = this.col[i * 3 + 1] = this.col[i * 3 + 2] = 0; this.pos[i * 3 + 1] = -9999; continue; }
      this.age[i] += dt; const k = this.age[i] / this.life[i];
      if (k >= 1) { this.age[i] = -1; this.pos[i * 3 + 1] = -9999; continue; }
      this.vel[i * 3 + 1] -= g; this.pos[i * 3] += this.vel[i * 3] * dt; this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt; this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      if (c.box && this.pos[i * 3 + 1] < 0) { this.age[i] = -1; this.pos[i * 3 + 1] = -9999; continue; }
      const f = c.fade ? 1 - k * k : 1, m = k;
      this.col[i * 3] = (t1.r + (t2.r - t1.r) * m) * f; this.col[i * 3 + 1] = (t1.g + (t2.g - t1.g) * m) * f; this.col[i * 3 + 2] = (t1.b + (t2.b - t1.b) * m) * f;
      if (!c.additive && c.fade) { /* smoke: normal blending uses colour only; shrink brightness to fade */ }
    }
    this.points.geometry.attributes.position.needsUpdate = true; this.points.geometry.attributes.color.needsUpdate = true; this.t += dt;
  }
  reset() { if (this.age) this.age.fill(-1); this.acc = 0; this.seed = 1; this.t = 0; }
  /** same picture every time at time t: for movies */
  seek(t) { this.reset(); const T = Math.min(Math.max(t, 0), 30), n = Math.ceil(T / 0.04); for (let i = 0; i < n; i++) this.step(T / n); }
  dispose() { if (this.points) this.points.geometry.dispose(); this.mat.dispose(); }
}
