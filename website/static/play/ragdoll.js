/* HumanLang Play: ragdolls. A character goes limp: every limb becomes a rigid body, joined like a skeleton, and physics moves the bones.
   Works with any rigged model (the built-in person, imported .glb files, and shapes you rigged yourself). */
import * as THREE from "three";
import { findBone } from "./rigik.js";

const norm = s => String(s).toLowerCase().replace(/[^a-z]/g, "");
const LINE = ["spine", "chest", "neck", "head", "lowerarm", "forearm", "hand", "lowerleg", "calf", "shin", "foot"];
const V = v => ({ x: v.x, y: v.y, z: v.z });

/** The segments of a skeleton: one per bone that leads somewhere. [{bone, end:Vector3(world), parent index}] */
export function segmentsOf(rig) {
  rig.root.updateMatrixWorld(true);
  const bones = rig.bones, isB = o => o && o.isBone, kids = b => b.children.filter(isB);
  const pos = b => b.getWorldPosition(new THREE.Vector3()), out = [], idx = new Map();
  const walk = (b, parentIdx, dirIn) => {
    const ch = kids(b), p = pos(b); let end, next = ch;
    if (ch.length) {
      const pick = ch.find(c => LINE.some(w => norm(c.name).includes(w))) || ch[0]; end = pos(pick);
      if (end.distanceTo(p) < 0.02) end = p.clone().addScaledVector(dirIn || new THREE.Vector3(0, 1, 0), 0.12);
    } else {
      const n = norm(b.name), len = /head/.test(n) ? 0.22 : /foot|toe/.test(n) ? 0.12 : 0.1;
      const dir = /foot/.test(n) ? new THREE.Vector3(0, 0, 1).applyQuaternion(b.getWorldQuaternion(new THREE.Quaternion())) : (dirIn || new THREE.Vector3(0, 1, 0));
      end = p.clone().addScaledVector(dir, len);
    }
    const i = out.length; out.push({ bone: b, start: p, end, parent: parentIdx }); idx.set(b, i);
    const d = end.clone().sub(p).normalize();
    ch.forEach(c => walk(c, i, d));
  };
  const roots = bones.filter(b => !isB(b.parent)); roots.forEach(b => walk(b, -1, null));
  return out;
}

export class Ragdoll {
  /** R: Rapier, W: the physics World wrapper, rig: a Rig, node: the object's group (moved to follow the hips), o: project object */
  constructor(R, W, rig, node, o, opt) {
    opt = opt || {};
    this.R = R; this.W = W; this.rig = rig; this.node = node; this.parts = []; this.joints = []; this.t = 0; this.on = true; this.minTime = 0;
    rig.frozen = true; if (rig.mixer) rig.mixer.stopAllAction();
    const segs = segmentsOf(rig), world = W.world, groups = ((0x0002 << 16) | 0xFFFD) >>> 0;
    const vel = opt.velocity || new THREE.Vector3();
    segs.forEach((s, i) => {
      const len = Math.max(0.05, s.start.distanceTo(s.end)), r = Math.min(0.12, Math.max(0.035, len * 0.2)), center = s.start.clone().add(s.end).multiplyScalar(0.5);
      const dir = s.end.clone().sub(s.start).normalize(), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      const rb = world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(center.x, center.y, center.z).setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }).setLinearDamping(0.25).setAngularDamping(1.2).setCcdEnabled(true).setLinvel(vel.x, vel.y, vel.z));
      const cd = R.ColliderDesc.capsule(Math.max(0.005, len / 2 - r), r).setDensity(1).setFriction(0.8).setRestitution(0.05).setCollisionGroups(groups);
      const col = world.createCollider(cd, rb);
      const bq = s.bone.getWorldQuaternion(new THREE.Quaternion()), off = q.clone().invert().multiply(bq), bp = s.bone.getWorldPosition(new THREE.Vector3()), offPos = bp.clone().sub(center).applyQuaternion(q.clone().invert());
      this.parts.push({ s, rb, col, q0: q, off, offPos, parent: s.parent, center });
    });
    this.parts.forEach((pt, i) => {   // a ball joint at each bone's start, tying it to its parent segment
      if (pt.parent < 0) return; const par = this.parts[pt.parent], J = pt.s.start;
      const loc = (p) => { const t = p.rb.translation(), r = p.rb.rotation(), inv = new THREE.Quaternion(r.x, r.y, r.z, r.w).invert(); const v = J.clone().sub(new THREE.Vector3(t.x, t.y, t.z)).applyQuaternion(inv); return V(v); };
      this.joints.push(world.createImpulseJoint(R.JointData.spherical(loc(par), loc(pt)), par.rb, pt.rb, true));
    });
    this.floor = null;
    // make sure there is something under the character to land on
    try { const c = this.parts[0].center, hit = world.castRay(new R.Ray({ x: c.x, y: c.y + 0.5, z: c.z }, { x: 0, y: -1, z: 0 }), 200, true); if (!hit) this.addFloor(node.getWorldPosition(new THREE.Vector3()).y); } catch (e) { this.addFloor(node.getWorldPosition(new THREE.Vector3()).y); }
    if (opt.impulse) this.push(opt.impulse);
    this.hipsPart = this.parts.find(p => p.parent < 0) || this.parts[0];
  }
  addFloor(y) { const rb = this.W.world.createRigidBody(this.R.RigidBodyDesc.fixed().setTranslation(0, y - 0.5, 0)); this.W.world.createCollider(this.R.ColliderDesc.cuboid(500, 0.5, 500).setFriction(0.8), rb); this.floor = rb; }
  /** shove the whole body (world directions) */
  push(v) { const n = this.parts.length || 1; this.parts.forEach(p => p.rb.applyImpulse({ x: v.x / n * 3, y: v.y / n * 3, z: v.z / n * 3 }, true)); }
  /** how fast the body is moving */
  speed() { let m = 0; this.parts.forEach(p => { const v = p.rb.linvel(); m = Math.max(m, Math.hypot(v.x, v.y, v.z)); }); return m; }
  /** copy the bodies onto the bones (call after the physics step) */
  apply() {
    const tq = new THREE.Quaternion(), pq = new THREE.Quaternion();
    this.parts.forEach(pt => {
      const r = pt.rb.rotation(), b = pt.s.bone; tq.set(r.x, r.y, r.z, r.w).multiply(pt.off);
      b.parent.updateWorldMatrix(true, false); b.parent.getWorldQuaternion(pq);
      b.quaternion.copy(pq.invert().multiply(tq)); b.updateMatrixWorld(true);
    });
    this.limitHinges();
    // the object follows the hips
    const hp = this.hipsPart, t = hp.rb.translation(), r = hp.rb.rotation(), q = new THREE.Quaternion(r.x, r.y, r.z, r.w);
    const want = hp.offPos.clone().applyQuaternion(q).add(new THREE.Vector3(t.x, t.y, t.z)), cur = hp.s.bone.getWorldPosition(new THREE.Vector3());
    const d = want.sub(cur); const pw = this.node.parent ? this.node.parent.getWorldQuaternion(new THREE.Quaternion()).invert() : new THREE.Quaternion();
    this.node.position.add(d.applyQuaternion(pw)); this.node.updateMatrixWorld(true);
  }
  /** stop the ragdoll and give the skeleton back to its animations */
  /** knees and elbows bend one way only: keep their turn on one axis, never backwards */
  limitHinges() {
    const rig = this.rig, root = rig.root, rq = root.getWorldQuaternion(new THREE.Quaternion()), fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(rq);
    this.parts.forEach(pt => {
      const n = norm(pt.s.bone.name), leg = /lowerleg|calf|shin|^leg[lr]$/.test(n), arm = /lowerarm|forearm/.test(n); if (!leg && !arm) return;
      const b = pt.s.bone, rest = rig.rest[b.name]; if (!rest) return;
      const rel = rest.clone().invert().multiply(b.quaternion), ang = 2 * Math.acos(Math.min(1, Math.abs(rel.w))), s = Math.sqrt(Math.max(1e-9, 1 - rel.w * rel.w));
      if (ang < 1e-3) return; const axis = new THREE.Vector3(rel.x, rel.y, rel.z).multiplyScalar(rel.w < 0 ? -1 / s : 1 / s);
      const lim = Math.min(ang, 2.5), make = sg => rest.clone().multiply(new THREE.Quaternion().setFromAxisAngle(axis, sg * lim));
      const test = sg => { b.quaternion.copy(make(sg)); b.updateMatrixWorld(true); const kid = b.children.find(c => c.isBone) || b; const d = kid.getWorldPosition(new THREE.Vector3()).sub(b.getWorldPosition(new THREE.Vector3())); return d.dot(fwd); };
      // legs fold so the foot goes behind the knee; arms fold so the hand goes in front of the elbow
      const a = test(1), c = test(-1), want = leg ? Math.min : Math.max, pick = want(a, c) === a ? 1 : -1;
      b.quaternion.copy(make(pick)); b.updateMatrixWorld(true);
    });
  }
  free() {
    const w = this.W.world;
    const from = {}; this.rig.bones.forEach(b => { from[b.name] = b.quaternion.clone(); });
    try { const hp = this.hipsPart.s.bone.getWorldPosition(new THREE.Vector3()), hit = w.castRay(new this.R.Ray({ x: hp.x, y: hp.y + 0.3, z: hp.z }, { x: 0, y: -1, z: 0 }), 50, true); if (hit) { const toi = hit.timeOfImpact != null ? hit.timeOfImpact : hit.toi; this.node.position.y += (hp.y + 0.3 - toi) - this.node.getWorldPosition(new THREE.Vector3()).y + 0.02; } } catch (e) { }
    this.rig.blendFrom = from; this.rig.blendT = 0; this.parts.forEach(p => { try { w.removeRigidBody(p.rb); } catch (e) { } }); if (this.floor) try { w.removeRigidBody(this.floor); } catch (e) { }
    this.parts = []; this.joints = []; this.rig.frozen = false; this.on = false;
    this.rig.bones.forEach(b => { if (this.rig.rest[b.name]) b.quaternion.copy(this.rig.rest[b.name]); });
  }
}
