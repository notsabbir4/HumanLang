/* HumanLang Play: skeletons and animation. A built-in rigged character with walk / run / idle / jump clips, and the helpers
   that play clips from imported .glb files, blend between them, and pose bones by hand. */
import * as THREE from "three";
import { findBone, limbOf, twoBone, lookAt, plantFeet, lean } from "./rigik.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

const D = Math.PI / 180;

/** A friendly mannequin: a real skeleton (hips, spine, head, arms, legs) skinned to simple limbs. About 1.8 units tall, feet on y = 0. */
export function makeMannequin() {
  const bones = {}, list = [];
  function bone(name, parent, x, y, z) { const b = new THREE.Bone(); b.name = name; b.position.set(x, y, z); (parent ? parent : null) && parent.add(b); bones[name] = b; list.push(b); return b; }
  const hips = bone("Hips", null, 0, 0.95, 0), spine = bone("Spine", hips, 0, 0.12, 0), chest = bone("Chest", spine, 0, 0.22, 0), neck = bone("Neck", chest, 0, 0.3, 0), head = bone("Head", neck, 0, 0.1, 0);
  const sides = {};
  [["L", 1], ["R", -1]].forEach(([n, sx]) => {
    const sh = bone("UpperArm" + n, chest, 0.2 * sx, 0.26, 0), el = bone("LowerArm" + n, sh, 0.27 * sx, 0, 0), hd = bone("Hand" + n, el, 0.25 * sx, 0, 0);
    const hp = bone("UpperLeg" + n, hips, 0.1 * sx, -0.05, 0), kn = bone("LowerLeg" + n, hp, 0, -0.42, 0), ft = bone("Foot" + n, kn, 0, -0.42, 0);
    sides[n] = { sh, el, hd, hp, kn, ft };
  });
  hips.updateMatrixWorld(true);
  const parts = [];
  const world = b => new THREE.Vector3().setFromMatrixPosition(b.matrixWorld);
  function part(geo, boneName, at) { geo.translate(at.x, at.y, at.z); const n = geo.attributes.position.count, idx = new Uint16Array(n * 4), w = new Float32Array(n * 4), bi = list.indexOf(bones[boneName]); for (let i = 0; i < n; i++) { idx[i * 4] = bi; w[i * 4] = 1; } geo.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(idx, 4)); geo.setAttribute("skinWeight", new THREE.Float32BufferAttribute(w, 4)); geo.deleteAttribute("uv"); parts.push(geo); }
  const wp = n => world(bones[n]);
  const mid = (a, b) => world(bones[a]).add(world(bones[b])).multiplyScalar(0.5);
  part(new THREE.BoxGeometry(0.36, 0.2, 0.2), "Hips", wp("Hips"));
  part(new THREE.CapsuleGeometry(0.15, 0.12, 6, 14), "Spine", mid("Spine", "Chest").add(new THREE.Vector3(0, 0.0, 0)));
  part(new THREE.CapsuleGeometry(0.18, 0.2, 6, 14), "Chest", wp("Chest").add(new THREE.Vector3(0, 0.12, 0)));
  part(new THREE.SphereGeometry(0.13, 20, 16), "Head", wp("Head").add(new THREE.Vector3(0, 0.1, 0)));
  part(new THREE.CylinderGeometry(0.05, 0.05, 0.1, 10), "Neck", wp("Neck").add(new THREE.Vector3(0, 0.0, 0)));
  ["L", "R"].forEach(n => {
    const s = sides[n], sx = n === "L" ? 1 : -1, cap = (r, len) => new THREE.CapsuleGeometry(r, len, 5, 12);
    part(cap(0.055, 0.2).rotateZ(Math.PI / 2), "UpperArm" + n, wp("UpperArm" + n).add(new THREE.Vector3(0.135 * sx, 0, 0)));
    part(cap(0.05, 0.19).rotateZ(Math.PI / 2), "LowerArm" + n, wp("LowerArm" + n).add(new THREE.Vector3(0.125 * sx, 0, 0)));
    part(new THREE.SphereGeometry(0.06, 12, 10), "Hand" + n, wp("Hand" + n).add(new THREE.Vector3(0.03 * sx, 0, 0)));
    part(cap(0.075, 0.28), "UpperLeg" + n, wp("UpperLeg" + n).add(new THREE.Vector3(0, -0.21, 0)));
    part(cap(0.06, 0.3), "LowerLeg" + n, wp("LowerLeg" + n).add(new THREE.Vector3(0, -0.21, 0)));
    part(new THREE.BoxGeometry(0.1, 0.07, 0.24), "Foot" + n, wp("Foot" + n).add(new THREE.Vector3(0, 0.0, 0.05)));
  });
  const geo = mergeGeometries(parts.map(g => g.index ? g.toNonIndexed() : g));
  geo.computeVertexNormals();
  const mesh = new THREE.SkinnedMesh(geo, new THREE.MeshStandardMaterial({ color: 0xd9dde6, roughness: 0.55, metalness: 0.05 }));
  mesh.add(hips); mesh.bind(new THREE.Skeleton(list)); mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false;
  const root = new THREE.Group(); root.add(mesh); root.name = "Mannequin";
  return { scene: root, clips: mannequinClips() };
}

function track(bone, axis, times, degs) {
  // a rotation track around one axis, written as quaternions
  const q = [], e = new THREE.Euler(), qq = new THREE.Quaternion();
  degs.forEach(d => { e.set(axis === "x" ? d * D : 0, axis === "y" ? d * D : 0, axis === "z" ? d * D : 0); qq.setFromEuler(e); q.push(qq.x, qq.y, qq.z, qq.w); });
  return new THREE.QuaternionKeyframeTrack(bone + ".quaternion", times, q);
}
function mannequinClips() {
  const clips = [];
  // a walk or run cycle: legs and arms swing in opposite directions
  function cycle(name, dur, leg, knee, arm, lean, bob) {
    const t = [0, dur / 4, dur / 2, dur * 3 / 4, dur], tr = [];
    tr.push(track("UpperLegL", "x", t, [leg, 0, -leg, 0, leg]), track("UpperLegR", "x", t, [-leg, 0, leg, 0, -leg]));
    tr.push(track("LowerLegL", "x", t, [0, knee, 0, 0, 0]), track("LowerLegR", "x", t, [0, 0, 0, knee, 0]));
    tr.push(track("UpperArmL", "x", t, [-arm, 0, arm, 0, -arm]), track("UpperArmR", "x", t, [arm, 0, -arm, 0, arm]));
    tr.push(track("UpperArmL", "z", t, [-70, -70, -70, -70, -70].map((v, i) => v)), track("UpperArmR", "z", t, [70, 70, 70, 70, 70]));
    tr.push(track("LowerArmL", "y", t, [-30, -30, -30, -30, -30].map(v => v * lean)), track("LowerArmR", "y", t, [30, 30, 30, 30, 30].map(v => v * lean)));
    tr.push(track("Spine", "x", t, [lean * 4, lean * 5, lean * 4, lean * 5, lean * 4]), track("Spine", "y", t, [arm / 6, 0, -arm / 6, 0, arm / 6]));
    tr.push(new THREE.VectorKeyframeTrack("Hips.position", t, [0, 0.95, 0, 0, 0.95 - bob, 0, 0, 0.95, 0, 0, 0.95 - bob, 0, 0, 0.95, 0]));
    clips.push(new THREE.AnimationClip(name, dur, tr));
  }
  cycle("Walk", 1.0, 32, 28, 26, 1, 0.03);
  cycle("Run", 0.62, 52, 70, 48, 3, 0.06);
  // idle: slow breathing and a little arm sway
  const ti = [0, 1.5, 3];
  clips.push(new THREE.AnimationClip("Idle", 3, [
    track("Chest", "x", ti, [0, 3, 0]), track("Head", "x", ti, [0, -2, 0]), track("UpperArmL", "z", ti, [-72, -76, -72]), track("UpperArmR", "z", ti, [72, 76, 72]),
    new THREE.VectorKeyframeTrack("Hips.position", ti, [0, 0.95, 0, 0, 0.945, 0, 0, 0.95, 0])
  ]));
  // jump: crouch, spring up with arms raised
  const tj = [0, 0.18, 0.5, 0.9];
  clips.push(new THREE.AnimationClip("Jump", 0.9, [
    track("UpperLegL", "x", tj, [-40, 20, -25, -15]), track("UpperLegR", "x", tj, [-40, 10, -35, -15]), track("LowerLegL", "x", tj, [60, 5, 50, 30]), track("LowerLegR", "x", tj, [60, 5, 60, 30]),
    track("UpperArmL", "z", tj, [-60, -150, -140, -100]), track("UpperArmR", "z", tj, [60, 150, 140, 100]), track("Spine", "x", tj, [18, -6, 4, 6]),
    new THREE.VectorKeyframeTrack("Hips.position", tj, [0, 0.82, 0, 0, 0.98, 0, 0, 0.97, 0, 0, 0.95, 0])
  ]));
  clips.push(new THREE.AnimationClip("Fall", 1, [track("UpperArmL", "z", [0, 1], [-120, -130]), track("UpperArmR", "z", [0, 1], [120, 130]), track("UpperLegL", "x", [0, 1], [-20, -25]), track("UpperLegR", "x", [0, 1], [10, 15])]));
  // a wave, to show that clips can be anything
  const tw = [0, 0.3, 0.6, 0.9, 1.2, 1.6];
  clips.push(new THREE.AnimationClip("Wave", 1.6, [track("UpperArmR", "z", tw, [72, 150, 150, 150, 150, 72]), track("LowerArmR", "z", tw, [0, 0, 35, -35, 35, 0]), track("LowerArmR", "y", tw, [0, 0, 0, 0, 0, 0])]));
  return clips;
}

/** One animated model: plays clips, blends between them, takes bone poses by hand. */
export class Rig {
  constructor(root, clips) {
    this.root = root; this.clips = clips || []; this.mixer = this.clips.length ? new THREE.AnimationMixer(root) : null; this.actions = {}; this.cur = null; this.pose = {};
    this.bones = []; root.traverse(o => { if (o.isBone) this.bones.push(o); });
    this.rest = {}; this.restPos = {}; this.bones.forEach(b => { this.rest[b.name] = b.quaternion.clone(); this.restPos[b.name] = b.position.clone(); });
    // which way each head bone faces (so looking works on any skeleton): the body's front, seen from the bone
    this.fwd = new Map(); this.ik = null; this.graph = null; this.frozen = false;
    try { root.updateMatrixWorld(true); const front = new THREE.Vector3(0, 0, 1).applyQuaternion(root.getWorldQuaternion(new THREE.Quaternion())); ["head", "neck"].forEach(r => { const b = findBone(this.bones, r); if (b) this.fwd.set(b, front.clone().applyQuaternion(b.getWorldQuaternion(new THREE.Quaternion()).invert())); }); } catch (e) { }
  }
  names() { return this.clips.map(c => c.name); }
  action(name) { if (!this.mixer) return null; if (!this.actions[name]) { const c = this.clips.find(x => x.name === name); if (!c) return null; this.actions[name] = this.mixer.clipAction(c); } return this.actions[name]; }
  /** blend to a clip */
  play(name, o) {
    o = o || {}; const a = this.action(name); if (!a) return;
    a.setLoop(o.loop === false ? THREE.LoopOnce : THREE.LoopRepeat, Infinity); a.clampWhenFinished = true; a.timeScale = o.speed == null ? 1 : o.speed;
    if (this.cur === a) return;
    a.reset().play(); if (this.cur) this.cur.crossFadeTo(a, o.fade == null ? 0.2 : o.fade, false); this.cur = a;
  }
  update(dt) {
    if (this.frozen) return;   // a ragdoll is moving the bones
    if (this.graph) this.graph.update(dt);
    if (this.mixer) this.mixer.update(dt); this.applyPose();
    if (this.ik) this.solveIK();
    if (this.blendFrom) {   // getting up from a ragdoll: ease from the limp pose into the animation
      this.blendT = (this.blendT || 0) + dt / 0.6; const k = Math.min(1, this.blendT), e = k * k * (3 - 2 * k);
      this.bones.forEach(b => { const f = this.blendFrom[b.name]; if (f) b.quaternion.slerpQuaternions(f, b.quaternion, e); });
      if (k >= 1) { this.blendFrom = null; this.blendT = 0; }
    }
  }
  /** reach, plant feet and look, on top of the animation. this.ik = {feet:{weight}, ground(x,z), hands:[{side, target:Vector3, pole, weight}], look:{target:Vector3, weight, limit}} */
  solveIK() {
    const ik = this.ik; this.root.updateMatrixWorld(true);
    if (ik.feet && ik.ground && ik.feet.weight > 0) plantFeet(this, ik.ground, ik.feet.weight);
    (ik.hands || []).forEach(h => {
      if (!h.target || !(h.weight > 0)) return; const ch = limbOf(this.bones, h.kind || "arm", h.side); if (!ch) return;
      const chest = findBone(this.bones, "upperArm") && (this.bones.find(b => /^(chest|spine2|upperchest)$/i.test(b.name.replace(/^mixamorig:?/i, ""))) || findBone(this.bones, "hips"));
      const reach = ch.a.getWorldPosition(new THREE.Vector3()).distanceTo(ch.b.getWorldPosition(new THREE.Vector3())) + ch.b.getWorldPosition(new THREE.Vector3()).distanceTo(ch.c.getWorldPosition(new THREE.Vector3()));
      if (chest && ch.a.getWorldPosition(new THREE.Vector3()).distanceTo(h.target) > reach * 0.85) lean(chest, ch.c.getWorldPosition(new THREE.Vector3()), h.target, 0.5 * h.weight, 35);   // out of reach: lean the body too
      twoBone(ch, h.target, h.pole, h.weight);
    });
    if (ik.look && ik.look.target && ik.look.weight > 0) lookAt(this, ik.look.target, ik.look.weight, ik.look.limit);
  }
  /** put the clip at an exact time (for movies and scrubbing) */
  setTime(name, t, loop) {
    if (!this.mixer) return; const a = this.action(name); if (!a) return;
    this.mixer.stopAllAction(); a.reset(); a.play(); a.paused = true; const d = a.getClip().duration; a.time = loop === false ? Math.min(t, d) : (d > 0 ? ((t % d) + d) % d : 0); this.mixer.update(0); this.cur = null; this.applyPose();
  }
  stop() { if (this.mixer) { this.mixer.stopAllAction(); } this.cur = null; this.bones.forEach(b => { if (this.restPos[b.name]) b.position.copy(this.restPos[b.name]); }); this.bones.forEach(b => b.quaternion.copy(this.rest[b.name])); this.applyPose(); }
  /** hand-made bone rotations (degrees), added on top of the clip: {BoneName: [x, y, z]} */
  applyPose() {
    const e = new THREE.Euler(), q = new THREE.Quaternion();
    this.bones.forEach(b => { const p = this.pose[b.name]; if (p) { e.set(p[0] * D, p[1] * D, p[2] * D, "XYZ"); q.setFromEuler(e); b.quaternion.multiply(q); } });
  }
}
