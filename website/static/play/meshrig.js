/* HumanLang Play: turns a shape's rig data (rigtools.js) into a skinned mesh with bones and animation clips. */
import * as THREE from "three";
import { Rig } from "./anim.js";

const D = Math.PI / 180;
/** AnimationClips from the keyed poses */
export function makeClips(rig) {
  const names = rig.bones.map(b => b.name); return (rig.clips || []).map(c => {
    const keys = (c.keys || []).slice().sort((a, b) => a.t - b.t), used = new Set(); keys.forEach(k => Object.keys(k.pose || {}).forEach(n => { if (names.includes(n)) used.add(n); }));
    const tracks = []; used.forEach(n => { const times = [], vals = [], e = new THREE.Euler(), q = new THREE.Quaternion(); keys.forEach(k => { const p = (k.pose && k.pose[n]) || [0, 0, 0]; e.set(p[0] * D, p[1] * D, p[2] * D, "XYZ"); q.setFromEuler(e); times.push(k.t); vals.push(q.x, q.y, q.z, q.w); }); tracks.push(new THREE.QuaternionKeyframeTrack(n + ".quaternion", times, vals)); });
    return new THREE.AnimationClip(c.name, Math.max(c.duration || 0, keys.length ? keys[keys.length - 1].t : 0.01, 0.01), tracks);
  });
}
export const rigSig = rig => rig ? rig.rev + ":" + rig.bones.length + ":" + (rig.clips || []).length + ":" + JSON.stringify((rig.clips || []).map(c => [c.name, c.duration, (c.keys || []).length])) : "";
/** swap the plain mesh of a node for a skinned one that follows `o.mesh.rig`, or back again when the rig is gone. Returns the mesh that is in use */
export function applyRig(g, o, geometry) {
  let m = g.userData.mesh; const rig = o.mesh && o.mesh.rig, ok = rig && rig.bones && rig.bones.length && geometry.attributes.skinIndex;
  if (!ok) { if (m.isSkinnedMesh) { const plain = new THREE.Mesh(m.geometry, m.material); plain.castShadow = m.castShadow; plain.receiveShadow = m.receiveShadow; plain.userData = m.userData; g.remove(m); if (g.userData.boneRoot) { g.remove(g.userData.boneRoot); g.userData.boneRoot = null; } g.add(plain); g.userData.mesh = plain; g.userData.rig = null; g.userData.rigSig = ""; return plain; } return m; }
  const sig = rigSig(rig);
  if (m.isSkinnedMesh && g.userData.rigSig === sig) { return m; }                       // same skeleton: only the geometry changed
  if (g.userData.boneRoot) g.remove(g.userData.boneRoot);
  const bones = rig.bones.map(b => { const bo = new THREE.Bone(); bo.name = b.name; return bo; }), roots = new THREE.Group(); roots.name = "__bones"; roots.userData.helper = false;
  rig.bones.forEach((b, i) => { const par = b.parent >= 0 ? rig.bones[b.parent] : null; bones[i].position.set(b.head[0] - (par ? par.head[0] : 0), b.head[1] - (par ? par.head[1] : 0), b.head[2] - (par ? par.head[2] : 0)); if (par) bones[b.parent].add(bones[i]); else roots.add(bones[i]); });
  g.add(roots); g.updateMatrixWorld(true);
  const sk = new THREE.SkinnedMesh(geometry, m.material); sk.castShadow = m.castShadow; sk.receiveShadow = m.receiveShadow; sk.userData = m.userData; sk.frustumCulled = false;
  g.remove(m); g.add(sk); sk.bind(new THREE.Skeleton(bones)); g.userData.mesh = sk; g.userData.boneRoot = roots; g.userData.rigSig = sig;
  g.userData.rig = new Rig(g, makeClips(rig)); return sk;
}
