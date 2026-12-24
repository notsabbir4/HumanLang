/* HumanLang Play: physics. Rigid bodies, stacks, rolling balls, a character that walks on slopes and steps up kerbs.
   It uses Rapier (a physics engine written in Rust, running as WebAssembly). */
import * as THREE from "three";
import RAPIER from "rapier";

let loading = null;
export function loadPhysics() { return loading || (loading = RAPIER.init().then(() => RAPIER)); }

const V = (a) => ({ x: a[0], y: a[1], z: a[2] });

/** a collider shape that fits an object, from its type and scale (and its mesh for models) */
function shapeFor(R, o, g, kind) {
  const s = o.scale, ph = o.physics || {};
  const sh = ph.shape && ph.shape !== "auto" ? ph.shape : ({ cube: "box", sphere: "sphere", plane: "box", cylinder: "cylinder", cone: "cone", torus: "sphere", model: "hull", mesh: "hull", terrain: "terrain" }[o.type] || "box");
  let d;
  if (o.type === "model" || o.type === "mesh" || sh === "hull" || sh === "mesh") {
    const pts = [], idx = [], bb = new THREE.Box3(), v = new THREE.Vector3(), inv = new THREE.Matrix4().copy(g.matrixWorld).invert();
    g.updateMatrixWorld(true);
    g.traverse(m => { if (m.isMesh && !m.userData.helper && m.geometry.attributes.position) { const p = m.geometry.attributes.position, mt = new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld); for (let i = 0; i < p.count; i += Math.max(1, Math.floor(p.count / 4000))) { v.fromBufferAttribute(p, i).applyMatrix4(mt); pts.push(v.x * 1, v.y, v.z); } } });
    // points are in the object's own space, so the object scale has to be applied here (the group's own matrix is not part of `inv`)
    const P = new Float32Array(pts.length); for (let i = 0; i < pts.length; i += 3) { P[i] = pts[i] * s[0]; P[i + 1] = pts[i + 1] * s[1]; P[i + 2] = pts[i + 2] * s[2]; }
    d = P.length >= 12 ? R.ColliderDesc.convexHull(P) : null;
    if (d) return d;
  }
  if (sh === "sphere") return R.ColliderDesc.ball(Math.max(Math.abs(s[0]), Math.abs(s[1]), Math.abs(s[2])) * (o.type === "torus" ? 0.52 : 0.5));
  if (sh === "cylinder") return R.ColliderDesc.cylinder(Math.abs(s[1]) / 2, Math.max(Math.abs(s[0]), Math.abs(s[2])) / 2);
  if (sh === "cone") return R.ColliderDesc.cone(Math.abs(s[1]) / 2, Math.max(Math.abs(s[0]), Math.abs(s[2])) / 2);
  if (sh === "capsule") { const r = Math.max(Math.abs(s[0]), Math.abs(s[2])) / 2; return R.ColliderDesc.capsule(Math.max(0.01, Math.abs(s[1]) / 2 - r), r); }
  if (o.type === "plane") return R.ColliderDesc.cuboid(Math.abs(s[0]) / 2, 2, Math.abs(s[2]) / 2).setTranslation(0, -2, 0);   // a deep slab under the surface (4 m), so nothing tunnels through even when the frame rate drops
  return R.ColliderDesc.cuboid(Math.abs(s[0]) / 2, Math.abs(s[1]) / 2, Math.abs(s[2]) / 2);
}

export class World {
  /** objects: [{o, g}] project object and its 3D node. gravity in metres per second squared. */
  constructor(R, gravity) {
    this.R = R; this.world = new R.World({ x: 0, y: -gravity, z: 0 });
    this.world.timestep = 1 / 120; this.items = []; this.byId = new Map(); this.player = null; this.events = new R.EventQueue(true);
  }

  /** Who is a rigid body? Objects with physics set to dynamic, fixed or kinematic. Solids (floors, walls) are fixed automatically. */
  add(o, g, role) {
    const R = this.R, ph = o.physics || { body: "none" };
    let body = ph.body;
    if (role === "solid" && body === "none") body = "fixed";
    if (role === "player") body = "character";
    if (!body || body === "none") return null;
    g.updateMatrixWorld(true);
    const q = new THREE.Quaternion().setFromEuler(g.rotation), p = g.position;
    let desc = body === "dynamic" ? R.RigidBodyDesc.dynamic() : body === "character" || body === "kinematic" ? R.RigidBodyDesc.kinematicPositionBased() : R.RigidBodyDesc.fixed();
    desc.setTranslation(p.x, p.y, p.z).setRotation({ x: q.x, y: q.y, z: q.z, w: q.w });
    if (body === "dynamic") desc.setLinearDamping(ph.damping == null ? 0.05 : ph.damping).setAngularDamping(0.2).setCcdEnabled(true);
    const rb = this.world.createRigidBody(desc);
    let cd;
    if (o.type === "terrain" && g.userData.heights) {
      const h = g.userData.heights, n = h.n;
      if (h.holes && h.holes.length) {   // a land with holes (cave mouths) is a mesh, so you can fall in
        const half = h.size / 2, V = new Float32Array(n * n * 3), I = []; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const k = (j * n + i) * 3; V[k] = -half + h.size * i / (n - 1); V[k + 1] = h.data[i * n + j]; V[k + 2] = -half + h.size * j / (n - 1); }
        const inH = (x, z) => h.holes.some(q => Math.hypot(x - q.x, z - q.z) < q.r);
        for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) { if (inH(-half + h.size * (i + 0.5) / (n - 1), -half + h.size * (j + 0.5) / (n - 1))) continue; const a = j * n + i, b = a + 1, c = a + n, d = c + 1; I.push(a, c, b, b, c, d); }
        cd = R.ColliderDesc.trimesh(V, new Uint32Array(I));
      } else cd = R.ColliderDesc.heightfield(n - 1, n - 1, h.data, { x: h.size, y: 1, z: h.size });
    } else if (role === "player" && o.type === "model") {   // a walking character: a capsule around its body
      const bb = new THREE.Box3().setFromObject(g); bb.min.y = Math.max(bb.min.y, g.position.y);   // the feet are the object's origin: a pose that dips below it (imported models) must not put the capsule inside the floor
      const c = bb.getCenter(new THREE.Vector3()).sub(g.position), sz = bb.getSize(new THREE.Vector3()), r = Math.max(0.1, Math.min(sz.x, sz.z) / 2 * 0.9);
      cd = R.ColliderDesc.capsule(Math.max(0.02, sz.y / 2 - r), r).setTranslation(c.x, c.y + 0.05, c.z);
    } else cd = shapeFor(R, o, g, body);
    if (!cd) return null;
    if (body === "dynamic") { const vol = Math.abs(o.scale[0] * o.scale[1] * o.scale[2]) || 1; cd.setMass(ph.mass > 0 ? ph.mass : vol); }
    cd.setFriction(ph.friction == null ? 0.7 : ph.friction).setRestitution(ph.bounce == null ? 0.2 : ph.bounce);
    cd.setActiveEvents(R.ActiveEvents.COLLISION_EVENTS);
    const col = this.world.createCollider(cd, rb);
    const it = { o, g, rb, col, body, role };
    this.items.push(it); this.byId.set(o.id, it);
    return it;
  }

  /** the walking character: a body that slides along walls, climbs small steps and slopes, and stands on moving things */
  makeCharacter(it) {
    const c = this.world.createCharacterController(0.02);
    c.setUp({ x: 0, y: 1, z: 0 }); c.enableAutostep(0.45, 0.15, true); c.enableSnapToGround(0.25); c.setMaxSlopeClimbAngle(55 * Math.PI / 180); c.setMinSlopeSlideAngle(60 * Math.PI / 180);
    c.setApplyImpulsesToDynamicBodies(true); c.setCharacterMass(it.o.physics && it.o.physics.mass || 60);
    this.player = { it, c, grounded: false, vy: 0 };
    return this.player;
  }

  /** move the character by `d` (a Vector3) and report whether it stands on something */
  moveCharacter(d) {
    const P = this.player, p = P.it.rb.translation();
    P.c.computeColliderMovement(P.it.col, { x: d.x, y: d.y, z: d.z });
    const m = P.c.computedMovement(); P.grounded = P.c.computedGrounded();
    P.it.rb.setNextKinematicTranslation({ x: p.x + m.x, y: p.y + m.y, z: p.z + m.z });
    return { x: m.x, y: m.y, z: m.z, grounded: P.grounded };
  }

  step(dt) {
    const sub = Math.max(1, Math.ceil(dt / (1 / 120)));
    for (let i = 0; i < sub; i++) { if (this.waterAt) this.buoyancy(1 / 120); this.world.step(this.events); }
    this.events.drainCollisionEvents(() => {});
    this.items.forEach(it => {
      if (it.body === "fixed") return;
      const t = it.rb.translation(), r = it.rb.rotation();
      it.g.position.set(t.x, t.y, t.z); if (it.role !== "player") it.g.quaternion.set(r.x, r.y, r.z, r.w);
    });
  }

  /** things that fall into water float: the more is under the surface, the more it is pushed up (physics.buoyancy: 0 sinks, 1.6 floats half out, 3 bobs on top) */
  buoyancy(dt) {
    const g = Math.abs(this.world.gravity.y);
    this.items.forEach(it => {
      if (it.body !== "dynamic") return; const ph = it.o.physics || {}, b = ph.buoyancy == null ? 1.6 : ph.buoyancy; if (b <= 0) return;
      const t = it.rb.translation(), surf = this.waterAt(t.x, t.z); if (surf == null) return;
      const half = Math.max(0.15, Math.abs(it.o.scale[1]) * 0.5), f = Math.max(0, Math.min(1, (surf - t.y + half) / (2 * half))); if (f <= 0) return;
      const m = it.rb.mass(), v = it.rb.linvel(), up = m * g * b * f * dt, damp = 1 - Math.min(0.9, 2.5 * f * dt);
      it.rb.applyImpulse({ x: 0, y: up, z: 0 }, true); it.rb.setLinvel({ x: v.x * (1 - 0.6 * f * dt), y: v.y * damp, z: v.z * (1 - 0.6 * f * dt) }, true); const w = it.rb.angvel(); it.rb.setAngvel({ x: w.x * (1 - 1.5 * f * dt), y: w.y * (1 - 1.5 * f * dt), z: w.z * (1 - 1.5 * f * dt) }, true);
    });
  }
  /** is a body moving? (used when baking a movie) */
  speed(it) { const v = it.rb.linvel(); return Math.hypot(v.x, v.y, v.z); }

  /** give an object a push: impulse in world directions */
  push(id, v) { const it = this.byId.get(id); if (it && it.body === "dynamic") it.rb.applyImpulse({ x: v[0], y: v[1], z: v[2] }, true); }

  /** is anything of `id` touching a point inside this box? Simple overlap test for triggers. */
  dispose() { try { this.world.free(); } catch (e) { } this.items = []; }
}

/** Simulate dynamic objects of a movie and return keyframes for each: {id: {position:[[t,[x,y,z]]...], rotation:[[t,[deg]]...]}} */
export async function bakeMovie(project, nodes, fps, duration) {
  const R = await loadPhysics(), W = new World(R, project.settings.gravity || 24), out = {};
  project.objects.forEach(o => {
    const g = nodes.get(o.id); if (!g || o.visible === false) return;
    const ph = o.physics || { body: "none" };
    if (o.type === "light" || o.type === "camera") return;
    if (ph.body === "dynamic" || ph.body === "fixed" || (o.behaviour && o.behaviour.kind === "solid")) { const it = W.add(o, g, o.behaviour && o.behaviour.kind === "solid" ? "solid" : null); if (it && it.body === "dynamic") out[o.id] = { position: [], rotation: [], it }; }
  });
  const e = new THREE.Euler(), n = Math.max(1, Math.round(duration * fps)), D = 180 / Math.PI;
  for (let f = 0; f <= n; f++) {
    const t = f / fps;
    Object.keys(out).forEach(id => { const it = out[id].it, tr = it.rb.translation(), r = it.rb.rotation(); e.setFromQuaternion(new THREE.Quaternion(r.x, r.y, r.z, r.w), "XYZ"); out[id].position.push([t, [tr.x, tr.y, tr.z]]); out[id].rotation.push([t, [e.x * D, e.y * D, e.z * D]]); });
    for (let i = 0; i < Math.round(120 / fps); i++) W.world.step();
  }
  W.dispose(); Object.keys(out).forEach(id => delete out[id].it);
  return out;
}
