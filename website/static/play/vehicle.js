/* HumanLang Play: vehicles. A built-in car, drivable cars (arcade driving with grip and drifting, bumping into walls,
   hills on terrain, getting in and out with F) and cars that drive themselves to a place (autopilot, round walls). */
import * as THREE from "three";

const lerpAngle = (a, b, t) => { let d = b - a; d = Math.atan2(Math.sin(d), Math.cos(d)); return a + d * t; };

/** A little car, about 4.2 long, 1.9 wide. Faces +z, wheels on y = 0. Parts named Wheel_FL/FR/RL/RR so they can spin and steer. */
export function makeCar(color) {
  const root = new THREE.Group(), col = new THREE.Color(color || "#c0392b");
  const paint = new THREE.MeshStandardMaterial({ color: col, metalness: 0.55, roughness: 0.32 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x1b2430, metalness: 0.8, roughness: 0.08 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x15161a, roughness: 0.8 });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xcfd3da, metalness: 1, roughness: 0.2 });
  const add = (geo, mat, x, y, z, name) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); if (name) m.name = name; m.castShadow = true; m.receiveShadow = true; root.add(m); return m; };
  add(new THREE.BoxGeometry(1.8, 0.55, 4.1), paint, 0, 0.62, 0, "Body");
  add(new THREE.BoxGeometry(1.64, 0.2, 1.3), paint, 0, 0.92, 1.35, "Bonnet");
  add(new THREE.BoxGeometry(1.5, 0.52, 1.9), glass, 0, 1.13, -0.25, "Cabin");
  add(new THREE.BoxGeometry(1.56, 0.06, 1.7), paint, 0, 1.42, -0.25, "Roof");
  add(new THREE.BoxGeometry(1.86, 0.18, 0.2), dark, 0, 0.42, 2.0, "FrontBumper");
  add(new THREE.BoxGeometry(1.86, 0.18, 0.2), dark, 0, 0.42, -2.0, "RearBumper");
  [-0.62, 0.62].forEach(x => { const h = add(new THREE.BoxGeometry(0.3, 0.14, 0.06), new THREE.MeshStandardMaterial({ color: 0xfff6d0, emissive: 0xfff2b0, emissiveIntensity: 1.4 }), x, 0.72, 2.06, "Headlight"); const t = add(new THREE.BoxGeometry(0.3, 0.12, 0.06), new THREE.MeshStandardMaterial({ color: 0x990000, emissive: 0xaa0000, emissiveIntensity: 0.8 }), x, 0.72, -2.06, "Taillight"); });
  const wg = new THREE.CylinderGeometry(0.38, 0.38, 0.28, 20); wg.rotateZ(Math.PI / 2);
  const hub = new THREE.CylinderGeometry(0.2, 0.2, 0.3, 10); hub.rotateZ(Math.PI / 2);
  [["FL", 0.92, 1.3], ["FR", -0.92, 1.3], ["RL", 0.92, -1.3], ["RR", -0.92, -1.3]].forEach(([n, x, z]) => {
    const w = new THREE.Group(); w.name = "Wheel_" + n; w.position.set(x, 0.38, z);
    const spin = new THREE.Group(); spin.name = "Spin"; w.add(spin);
    const tyre = new THREE.Mesh(wg, dark); tyre.castShadow = true; spin.add(tyre); spin.add(new THREE.Mesh(hub, chrome)); root.add(w);
  });
  return { scene: root, clips: [] };
}

export const VEHICLE_DEFAULTS = { top: 26, accel: 11, brake: 22, turn: 1.9, grip: 6, color: "#c0392b" };

export class Vehicles {
  constructor(stage) {
    this.S = stage; this.list = []; this.driving = null; this._f = false; this.nearHint = null;
    const st = stage.play;
    stage.project.objects.forEach(o => {
      const b = o.behaviour; if (!b || b.kind !== "vehicle" || o.visible === false) return;
      const g = stage.nodes.get(o.id); if (!g) return;
      const P = Object.assign({}, VEHICLE_DEFAULTS, { top: b.top > 0 ? b.top : undefined, accel: b.accel > 0 ? b.accel : undefined, turn: b.turn > 0 ? b.turn : undefined, grip: b.grip > 0 ? b.grip : undefined });
      Object.keys(P).forEach(k => P[k] === undefined && delete P[k]);
      this.list.push({ o, g, P: Object.assign({}, VEHICLE_DEFAULTS, P), vel: new THREE.Vector3(), speed: 0, yaw: g.rotation.y, steer: 0, vy: 0, ai: null, path: null, wheels: null, spin: 0 });
    });
    this.fire = (k, name) => { const L = stage.logic; if (L) L.fire(k, f => !f.name || String(f.name).toLowerCase() === String(name || "").toLowerCase() || /^(a|any|the)?\s*(car|vehicle)$/i.test(f.name)); };
  }
  find(name) { const n = String(name || "").toLowerCase(); return this.list.find(v => v.o.name.toLowerCase() === n) || null; }
  wheelsOf(v) { if (!v.wheels) { v.wheels = []; v.g.traverse(c => { if (c.name && c.name.indexOf("Wheel_") === 0) v.wheels.push({ n: c.name.slice(6), g: c, spin: c.getObjectByName("Spin") }); }); } return v.wheels; }
  groundY(v, x, z, y) {
    const S = this.S; let h = -1e9; const tg = S.groundAt ? S.groundAt(x, z) : null; if (tg != null) h = tg;
    for (const b of S.play.solids) { if (b.isEmpty()) continue; if (x > b.min.x && x < b.max.x && z > b.min.z && z < b.max.z && b.max.y <= y + 0.5 && b.max.y > h) h = b.max.y; }
    return h;
  }
  blocked(x, z, y) {
    const S = this.S.play, lo = y + 0.35, hi = y + 1.2, r = 0.85;
    for (const b of S.solids) { if (b.isEmpty()) continue; if (x + r > b.min.x && x - r < b.max.x && z + r > b.min.z && z - r < b.max.z && hi > b.min.y && lo < b.max.y) return true; }
    return false;
  }
  enter(v) { if (this.driving === v) return; if (this.driving) this.exit(); this.driving = v; v.ai = null; this.S.emit && this.S.emit("door"); this.fire("getIn", v.o.name); }
  exit(force) {
    const v = this.driving; if (!v) return; const st = this.S.play, fx = Math.sin(v.yaw), fz = Math.cos(v.yaw), y = v.g.position.y;
    let spot = null; for (const side of [1, -1, 0]) { const x = v.g.position.x + fz * 2.3 * side + (side ? 0 : -fx * 3.2), z = v.g.position.z - fx * 2.3 * side + (side ? 0 : -fz * 3.2); if (!this.blocked(x, z, y - 0.2)) { spot = [x, z]; break; } }
    if (!spot && !force) return false; spot = spot || [v.g.position.x + fz * 2.3, v.g.position.z - fx * 2.3];
    st.pos.set(spot[0], y + 0.05, spot[1]); st.vy = 0; this.driving = null; v.speed *= 0.5;
    if (st.item && st.item.rb) st.item.rb.setTranslation({ x: st.pos.x, y: st.pos.y, z: st.pos.z }, true);
    st.player.g.visible = true; this.fire("getOut", v.o.name); return true;
  }
  // true while the player is driving
  update(dt, k, st, pl) {
    const edge = !!this.fPress; this.fPress = false;
    if (edge && st.state === "run" && dt > 0) {
      if (this.driving) this.exit();
      else { let best = null, bd = 4.2; this.list.forEach(v => { const d = Math.hypot(v.g.position.x - st.pos.x, v.g.position.z - st.pos.z); if (d < bd && Math.abs(v.g.position.y - st.pos.y) < 3) { bd = d; best = v; } }); if (best) this.enter(best); }
    }
    this.list.forEach(v => this.step(v, dt, v === this.driving ? k : null, st));
    if (st.state === "run") this.hint(this.hintNear(st) + (this.driving ? "   (W A S D drive, Space handbrake)" : ""));
    if (this.driving) {
      const v = this.driving; st.pos.set(v.g.position.x, v.g.position.y + 0.1, v.g.position.z); st.vy = 0; pl.g.position.copy(st.pos); pl.g.visible = false;
      if (st.item && st.item.rb) st.item.rb.setTranslation({ x: st.pos.x, y: st.pos.y, z: st.pos.z }, true);
      if (st.mode !== "top" && st.mode !== "side" && dt > 0) { const want = v.yaw + Math.PI; if (Math.abs(v.speed) > 1) st.yaw = lerpAngle(st.yaw, want, Math.min(1, dt * (v.speed > 0 ? 2.2 : 0.6))); }
      return true;
    }
    return false;
  }
  hint(t) {
    const hud = this.S.hud; if (!hud) return; if (!this.eHint) { const d = document.createElement("div"); d.style.cssText = "position:absolute;left:0;right:0;bottom:92px;text-align:center;font-size:17px;font-weight:700;text-shadow:0 1px 4px #000;pointer-events:none"; hud.appendChild(d); this.eHint = d; }
    if (this._h !== t) { this._h = t; this.eHint.textContent = t; }
  }
  hintNear(st) { if (this.driving) return "Press F to get out"; let near = false; this.list.forEach(v => { if (Math.hypot(v.g.position.x - st.pos.x, v.g.position.z - st.pos.z) < 4.2) near = true; }); return near ? "Press F to drive" : ""; }
  step(v, dt, k, st) {
    if (dt <= 0) return; const P = v.P, g = v.g;
    let thr = 0, str = 0, hand = false;
    if (k) { thr = (k.KeyW || k.ArrowUp ? 1 : 0) - (k.KeyS || k.ArrowDown ? 1 : 0); str = (k.KeyA || k.ArrowLeft ? 1 : 0) - (k.KeyD || k.ArrowRight ? 1 : 0); hand = !!k.Space; }
    else if (v.ai) {
      const L = this.S.logic, goal = v.ai, d = Math.hypot(goal.x - g.position.x, goal.z - g.position.z);
      if (d < 3.2) { v.ai = null; v.path = null; this.fire("arrived", v.o.name); }
      else {
        const tgt = L && L.steer ? L.steer(v, goal, dt) : goal, want = Math.atan2(tgt.x - g.position.x, tgt.z - g.position.z); let da = want - v.yaw; da = Math.atan2(Math.sin(da), Math.cos(da));
        str = Math.max(-1, Math.min(1, da * 2.2)); thr = Math.abs(da) > 1.1 ? 0.35 : 1; if (d < 9) thr = Math.min(thr, 0.5); if (v.speed > P.top * 0.6) thr = Math.min(thr, 0.7);
      }
    }
    // speed along the car
    const topF = P.top * (k ? 1 : 0.7);
    if (thr > 0) v.speed += (v.speed < 0 ? P.brake : P.accel) * thr * dt; else if (thr < 0) v.speed -= (v.speed > 0 ? P.brake : P.accel * 0.7) * -thr * dt; else v.speed -= Math.sign(v.speed) * Math.min(Math.abs(v.speed), (2.2 + Math.abs(v.speed) * 0.08) * dt);
    if (hand) v.speed -= Math.sign(v.speed) * Math.min(Math.abs(v.speed), P.brake * 0.5 * dt);
    v.speed = Math.max(-P.top * 0.4, Math.min(topF, v.speed));
    v.steer += (str - v.steer) * Math.min(1, dt * 7);
    v.yaw += v.steer * P.turn * dt * Math.max(-1, Math.min(1, v.speed / 5)) * (hand ? 1.5 : 1);
    const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw), grip = hand ? 1.6 : P.grip;
    v.vel.x += (fx * v.speed - v.vel.x) * Math.min(1, grip * dt); v.vel.z += (fz * v.speed - v.vel.z) * Math.min(1, grip * dt);
    // move one axis at a time so we slide along walls
    const y = g.position.y; let hit = 0;
    for (const A of ["x", "z"]) { const d = v.vel[A] * dt; if (!d) continue; const old = g.position[A]; g.position[A] += d; if (this.blocked(g.position.x + fx * 1.2, g.position.z + fz * 1.2, y) || this.blocked(g.position.x - fx * 1.2, g.position.z - fz * 1.2, y)) { g.position[A] = old; hit = Math.max(hit, Math.abs(v.vel[A])); v.vel[A] *= -0.25; } }
    if (hit > 0) { if (hit > 6 && k && this.S.emit) this.S.emit("hurt"); v.speed *= hit > 4 ? 0.3 : 0.85; if (v.ai && hit > 0.5) v.path = null; }
    // up and down: hills, kerbs and falling
    const gy = this.groundY(v, g.position.x, g.position.z, y);
    if (gy > -1e8 && gy >= g.position.y - 0.05) { g.position.y += (gy - g.position.y) * Math.min(1, dt * 14); v.vy = 0; }
    else { v.vy -= 25 * dt; g.position.y += v.vy * dt; if (gy > -1e8 && g.position.y < gy) { g.position.y = gy; v.vy = 0; } }
    if (g.position.y < st.minY) { g.position.set(v.o.position[0], v.o.position[1], v.o.position[2]); v.vy = 0; v.speed = 0; v.vel.set(0, 0, 0); }
    // lean with the ground
    let pitch = 0, roll = 0; const sx = this.S.groundAt ? this.S.groundAt(g.position.x, g.position.z) : null;
    if (sx != null) { const gf = this.S.groundAt(g.position.x + fx * 1.4, g.position.z + fz * 1.4), gb = this.S.groundAt(g.position.x - fx * 1.4, g.position.z - fz * 1.4), gl = this.S.groundAt(g.position.x + fz, g.position.z - fx), gr = this.S.groundAt(g.position.x - fz, g.position.z + fx); if (gf != null && gb != null) pitch = Math.atan2(gf - gb, 2.8); if (gl != null && gr != null) roll = Math.atan2(gl - gr, 2); }
    g.rotation.order = "YXZ"; g.rotation.y = v.yaw; g.rotation.x += (-pitch - g.rotation.x) * Math.min(1, dt * 6); g.rotation.z += (roll - g.rotation.z) * Math.min(1, dt * 6);
    v.spin += (v.vel.x * fx + v.vel.z * fz) * dt / 0.38;
    this.wheelsOf(v).forEach(w => { if (w.spin) w.spin.rotation.x = v.spin; if (w.n[0] === "F") w.g.rotation.y = v.steer * 0.5; });
  }
}
