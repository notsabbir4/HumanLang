/* HumanLang Play: inverse kinematics and look-at for animated models.
   Two-bone IK (arms and legs reach a point), feet that stand on uneven ground, and a head that looks at things. */
import * as THREE from "three";

const norm = s => String(s).toLowerCase().replace(/[^a-z]/g, "");
/** find a body part by role in any common skeleton naming: "UpperArmL", "UpperArm_L", "mixamorig:LeftArm", "thigh.R" ... */
const ROLES = {
  head: [/^head$/], neck: [/^neck$/], hips: [/^(hips|pelvis|root)$/],
  upperArm: [/(upperarm|shoulder|^(left|right)arm$|^arm[lr]$|^[lr]arm$)/], lowerArm: [/(lowerarm|forearm|elbow)/], hand: [/hand$|^hand/],
  upperLeg: [/(upperleg|thigh|^(left|right)upleg|^upleg)/], lowerLeg: [/(lowerleg|calf|shin|^(left|right)leg$|^leg[lr]$)/], foot: [/foot$|^foot/]
};
function sideOf(name) {
  const n = String(name);
  if (/(^|[^a-z])(left|l)([^a-z]|$)/i.test(n.replace(/([a-z])([LR])$/, "$1_$2")) || /left/i.test(n)) return "L";
  if (/(^|[^a-z])(right|r)([^a-z]|$)/i.test(n.replace(/([a-z])([LR])$/, "$1_$2")) || /right/i.test(n)) return "R";
  return "";
}
export function findBone(bones, role, side) {
  const rx = ROLES[role]; if (!rx) return null;
  for (const b of bones) {
    const n = norm(b.name.replace(/^mixamorig:?/i, "")); if (!rx.some(r => r.test(n))) continue;
    if (side && sideOf(b.name) !== side) continue;
    if (role === "lowerLeg" && /upleg|upperleg|thigh/.test(n)) continue;
    if (role === "upperArm" && /(forearm|lowerarm)/.test(n)) continue;
    return b;
  }
  return null;
}
/** the arm or leg chain of a body: {a, b, c} (root, middle, end bones) */
export function limbOf(bones, kind, side) {
  const a = findBone(bones, kind === "arm" ? "upperArm" : "upperLeg", side), b = findBone(bones, kind === "arm" ? "lowerArm" : "lowerLeg", side), c = findBone(bones, kind === "arm" ? "hand" : "foot", side);
  return a && b && c ? { a, b, c } : null;
}

const tmp = { a: new THREE.Vector3(), b: new THREE.Vector3(), c: new THREE.Vector3(), t: new THREE.Vector3(), d: new THREE.Vector3(), p: new THREE.Vector3(), q: new THREE.Quaternion(), r: new THREE.Quaternion(), pq: new THREE.Quaternion() };

/** turn `bone` in world space by `delta` (a world rotation) */
function turn(bone, delta) {
  bone.updateWorldMatrix(true, false);
  const wq = bone.getWorldQuaternion(tmp.q), pq = bone.parent ? bone.parent.getWorldQuaternion(tmp.pq) : tmp.pq.identity();
  const nq = tmp.r.copy(delta).multiply(wq);
  bone.quaternion.copy(pq.invert().multiply(nq)); bone.updateMatrixWorld(true);
}
/** reach: make the end bone c of the chain a-b-c touch `target` (world Vector3). pole = a world point the elbow or knee bends towards. weight 0..1. */
export function twoBone(chain, target, pole, weight) {
  if (!chain || weight <= 0) return 0;
  const { a, b, c } = chain, A = tmp.a, B = tmp.b, C = tmp.c, T = tmp.t;
  a.updateWorldMatrix(true, true); a.getWorldPosition(A); b.getWorldPosition(B); c.getWorldPosition(C); T.copy(target);
  const l1 = A.distanceTo(B), l2 = B.distanceTo(C); if (l1 < 1e-5 || l2 < 1e-5) return 0;
  const dir = tmp.d.copy(T).sub(A); let d = dir.length(); if (d < 1e-5) return 0; dir.divideScalar(d);
  d = Math.min(d, (l1 + l2) * 0.9999); d = Math.max(d, Math.abs(l1 - l2) + 1e-4);
  const x = (d * d + l1 * l1 - l2 * l2) / (2 * d), hh = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  // the bend direction: toward the pole, or where the joint already bends
  const bend = (pole ? tmp.p.copy(pole).sub(A) : tmp.p.copy(B).sub(A));
  bend.addScaledVector(dir, -bend.dot(dir)); if (bend.lengthSq() < 1e-8) bend.set(0, 0, 1).addScaledVector(dir, -dir.z); bend.normalize();
  const B2 = new THREE.Vector3().copy(A).addScaledVector(dir, x).addScaledVector(bend, hh);
  const w = Math.min(1, weight);
  // 1) swing the upper bone so the middle joint lands on B2
  const q1 = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3().copy(B).sub(A).normalize(), B2.clone().sub(A).normalize());
  q1.slerp(new THREE.Quaternion(), 1 - w); turn(a, q1);
  // 2) swing the middle bone so the end reaches the target
  b.getWorldPosition(B); c.getWorldPosition(C);
  const aim = new THREE.Vector3().copy(A).addScaledVector(dir, d).sub(B).normalize(), q2 = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3().copy(C).sub(B).normalize(), aim);
  q2.slerp(new THREE.Quaternion(), 1 - w); turn(b, q2);
  c.getWorldPosition(C); return C.distanceTo(T);
}

/** turn the head (and a little of the neck) toward a world point. limit = most degrees away from straight ahead. */
export function lookAt(rig, target, weight, limit, forward) {
  const head = findBone(rig.bones, "head"); if (!head || weight <= 0) return;
  const neck = findBone(rig.bones, "neck"), fw = forward || new THREE.Vector3(0, 0, 1);
  const root = rig.root; root.updateWorldMatrix(true, false);
  const rootQ = root.getWorldQuaternion(new THREE.Quaternion());
  const ahead = fw.clone().applyQuaternion(rootQ), hp = head.getWorldPosition(new THREE.Vector3()), want = target.clone().sub(hp).normalize();
  const apply = (bone, share) => {
    const cur = (rig.fwd && rig.fwd.get(bone) || fw).clone().applyQuaternion(bone.getWorldQuaternion(new THREE.Quaternion())), q = new THREE.Quaternion().setFromUnitVectors(cur, want);
    // never turn further than the limit away from the body's front
    const ang = ahead.angleTo(want), lim = (limit == null ? 70 : limit) * Math.PI / 180, k = ang > lim ? Math.max(0, 1 - (ang - lim) / lim) : 1;
    q.slerp(new THREE.Quaternion(), 1 - Math.min(1, weight * share * k)); turn(bone, q);
  };
  if (neck) { apply(neck, 0.35); }
  apply(head, neck ? 0.65 : 1);
}

/** feet: lift or lower each foot to the ground under it, so a character walks over bumps and steps.
    groundAt(x, z) gives the ground height or null. */
export function plantFeet(rig, groundAt, weight) {
  const L = limbOf(rig.bones, "leg", "L"), R = limbOf(rig.bones, "leg", "R"); if (!L && !R) return;
  const root = rig.root, base = root.getWorldPosition(new THREE.Vector3()), g0 = groundAt(base.x, base.z); if (g0 == null) return;
  const hips = findBone(rig.bones, "hips"), chains = [L, R];
  const orig = chains.map(ch => ch ? ch.c.getWorldPosition(new THREE.Vector3()) : null);
  const offs = orig.map(p => { if (!p) return 0; const g = groundAt(p.x, p.z); return g == null ? 0 : g - g0; });
  // lower the hips by the lowest foot (so a foot on a lower step can still reach), never raise them
  const drop = Math.min(0, ...offs);
  if (hips && drop < 0) { const w = hips.parent ? hips.parent.getWorldQuaternion(new THREE.Quaternion()) : new THREE.Quaternion(); hips.position.add(new THREE.Vector3(0, drop * weight, 0).applyQuaternion(w.invert())); hips.updateMatrixWorld(true); }
  chains.forEach((ch, i) => {
    if (!ch) return; const p = orig[i], rel = p.y - g0;
    // only plant a foot that is close to the ground in the animation (a foot in mid-stride stays in the air)
    const near = Math.max(0, 1 - Math.max(0, rel - 0.15) / 0.35);
    twoBone(ch, new THREE.Vector3(p.x, p.y + offs[i], p.z), null, weight * near);
    // tilt the foot to lie flat on the slope under it
    const e = 0.25, gx = (groundAt(p.x + e, p.z) ?? 0) - (groundAt(p.x - e, p.z) ?? 0), gz = (groundAt(p.x, p.z + e) ?? 0) - (groundAt(p.x, p.z - e) ?? 0);
    const nrm = new THREE.Vector3(-gx / (2 * e), 1, -gz / (2 * e)).normalize(), tq = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), nrm);
    tq.slerp(new THREE.Quaternion(), 1 - Math.min(1, weight * near)); turn(ch.c, tq);
  });
}

/** lean a spine bone toward a point (a share of the way, up to maxDeg) so hands can reach further: full-body reaching */
export function lean(bone, from, target, share, maxDeg) {
  if (!bone || share <= 0) return;
  bone.updateWorldMatrix(true, false); const b = bone.getWorldPosition(new THREE.Vector3()), v1 = from.clone().sub(b).normalize(), v2 = target.clone().sub(b).normalize();
  const q = new THREE.Quaternion().setFromUnitVectors(v1, v2), ang = 2 * Math.acos(Math.min(1, Math.abs(q.w))), lim = (maxDeg || 35) * Math.PI / 180;
  q.slerp(new THREE.Quaternion(), 1 - Math.min(1, share * Math.min(1, lim / Math.max(ang, 1e-4)))); turn(bone, q);
}
