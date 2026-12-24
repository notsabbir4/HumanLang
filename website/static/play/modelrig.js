/* HumanLang Play: your own skeleton on any model (imported, from a pack, or from a car maker).
   o.skel = { bones: [{ name, parent (index or -1), head [x,y,z], tail [x,y,z] }], bind: { "<part name>": "auto" | "none" | "<bone name>" },
              split: ["<part name>"], yaw (degrees, turns the whole model), clips: [{ name, duration, loop, keys: [{ t, pose }] }], rev }
   Positions are in the model's own space (the space it was made in). A part bound to a bone follows that bone rigidly; "auto" smooths it between the near bones.
   buildModelRig() turns this into real three.js bones and skinned meshes, so the Rig tab (pose, clips, graphs, IK) works on it exactly as on any rigged character. */
import * as THREE from "three";
import { makeClips } from "./meshrig.js";

export const skelSig = s => s ? JSON.stringify([s.bones, s.bind, s.split, s.yaw, s.rev]) + ":" + JSON.stringify((s.clips || []).map(c => [c.name, c.duration, c.keys && c.keys.length])) : "";

/** the parts (meshes) of a model with names that stay the same every time: [{ name, mesh }] */
export function listParts(scene) {
  const out = [], used = new Set(); scene.traverse(c => {
    if (!c.isMesh || (c.userData && c.userData.helper)) return;
    const base = c.userData._part0 || c.name || "part"; let k = base, i = 2; while (used.has(k)) k = base + "." + i++;
    used.add(k); c.userData._part0 = base; c.userData._partName = k; out.push({ name: k, mesh: c });
  });
  return out;
}
/** size and centre of every part, in the model's own space: [{ name, center, size, min, max, verts }] */
export function partInfo(scene) {
  scene.updateMatrixWorld(true); const inv = new THREE.Matrix4().copy(scene.matrixWorld).invert();
  return listParts(scene).map(({ name, mesh }) => {
    const g = mesh.geometry, p = g.attributes.position, b = new THREE.Box3(), v = new THREE.Vector3(), rel = mesh.isSkinnedMesh ? new THREE.Matrix4() : new THREE.Matrix4().multiplyMatrices(inv, mesh.matrixWorld);
    const step = Math.max(1, Math.floor(p.count / 4000)); for (let i = 0; i < p.count; i += step) { v.fromBufferAttribute(p, i).applyMatrix4(rel); b.expandByPoint(v); }
    const c = b.getCenter(new THREE.Vector3()), s = b.getSize(new THREE.Vector3());
    return { name, center: c.toArray(), size: s.toArray(), min: b.min.toArray(), max: b.max.toArray(), verts: p.count };
  });
}

/** split a geometry into pieces that are not connected to each other (a car mesh with its wheels inside it). Points at the same place count as connected. */
export function loosePieces(geo) {
  const pos = geo.attributes.position, n = pos.count, idx = geo.index ? geo.index.array : null, tri = idx ? idx.length / 3 : n / 3;
  const parent = new Int32Array(n); for (let i = 0; i < n; i++) parent[i] = i;
  const find = a => { while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a]; } return a; }, join = (a, b) => { a = find(a); b = find(b); if (a !== b) parent[Math.max(a, b)] = Math.min(a, b); };
  const seen = new Map(), key = i => Math.round(pos.getX(i) * 1000) + "," + Math.round(pos.getY(i) * 1000) + "," + Math.round(pos.getZ(i) * 1000);
  for (let i = 0; i < n; i++) { const k = key(i); if (seen.has(k)) join(i, seen.get(k)); else seen.set(k, i); }
  for (let t = 0; t < tri; t++) { const a = idx ? idx[t * 3] : t * 3, b = idx ? idx[t * 3 + 1] : t * 3 + 1, c = idx ? idx[t * 3 + 2] : t * 3 + 2; join(a, b); join(b, c); }
  const groups = new Map(); for (let t = 0; t < tri; t++) { const a = idx ? idx[t * 3] : t * 3, r = find(a); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(t); }
  const pieces = [...groups.entries()].sort((x, y) => x[0] - y[0]).map(([, tris]) => tris);
  return pieces.map(tris => {
    const g = new THREE.BufferGeometry(), remap = new Map(), names = Object.keys(geo.attributes), arrs = {}; names.forEach(k => { arrs[k] = []; });
    const ind = []; tris.forEach(t => { for (let j = 0; j < 3; j++) { const o = idx ? idx[t * 3 + j] : t * 3 + j; let m = remap.get(o); if (m == null) { m = remap.size; remap.set(o, m); names.forEach(k => { const at = geo.attributes[k]; for (let c = 0; c < at.itemSize; c++) arrs[k].push(at.array[o * at.itemSize + c]); }); } ind.push(m); } });
    names.forEach(k => { const at = geo.attributes[k]; g.setAttribute(k, new THREE.BufferAttribute(new at.array.constructor(arrs[k]), at.itemSize, at.normalized)); }); g.setIndex(ind); return g;
  });
}

/** distance from a point to a bone's line segment */
function segDist(p, a, b) { const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], ap = [p[0] - a[0], p[1] - a[1], p[2] - a[2]], L = ab[0] * ab[0] + ab[1] * ab[1] + ab[2] * ab[2]; let t = L > 1e-12 ? (ap[0] * ab[0] + ap[1] * ab[1] + ap[2] * ab[2]) / L : 0; t = Math.max(0, Math.min(1, t)); return Math.hypot(ap[0] - ab[0] * t, ap[1] - ab[1] * t, ap[2] - ab[2] * t); }

/** make the skin of a part: every point follows one bone, or is shared between the nearest bones (nearer bone, stronger pull) */
function skin(geo, bones, bind) {
  const n = geo.attributes.position.count, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4), pos = geo.attributes.position;
  const one = bind !== "auto" ? bones.findIndex(b => b.name === bind) : -1;
  if (bind !== "auto" && one < 0) return false;
  for (let i = 0; i < n; i++) {
    if (one >= 0) { si[i * 4] = one; sw[i * 4] = 1; continue; }
    const p = [pos.getX(i), pos.getY(i), pos.getZ(i)], list = bones.map((b, k) => { const d = segDist(p, b.head, b.tail), len = Math.hypot(b.tail[0] - b.head[0], b.tail[1] - b.head[1], b.tail[2] - b.head[2]); return [k, 1 / Math.pow(d + 1e-3 * (len + 0.01), 3)]; }).sort((a, c) => c[1] - a[1]).slice(0, 4), sum = list.reduce((s, x) => s + x[1], 0) || 1;
    list.forEach(([k, w], j) => { si[i * 4 + j] = k; sw[i * 4 + j] = w / sum; });
  }
  geo.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(si, 4)); geo.setAttribute("skinWeight", new THREE.Float32BufferAttribute(sw, 4)); return true;
}

/** cut the named parts into their loose pieces (named "<part>#1", "<part>#2" ...) */
export function applySplit(scene, names) {
  const split = new Set(names || []); if (!split.size) return;
  listParts(scene).forEach(({ name, mesh }) => {
    if (!split.has(name) || mesh.isSkinnedMesh) return;
    const pieces = loosePieces(mesh.geometry); if (pieces.length < 2) return;
    pieces.forEach((g, i) => { const m = new THREE.Mesh(g, mesh.material); m.name = name + "#" + (i + 1); m.userData._part0 = m.name; m.position.copy(mesh.position); m.quaternion.copy(mesh.quaternion); m.scale.copy(mesh.scale); m.castShadow = mesh.castShadow; m.receiveShadow = mesh.receiveShadow; mesh.parent.add(m); });
    mesh.parent.remove(mesh);
  });
  scene.updateMatrixWorld(true);
}

/** put the skeleton on a loaded model scene. Returns { scene, clips } (the clips the model already had stay). `scene` is changed in place. */
export function buildModelRig(scene, clips, skel) {
  let bonesData = skel.bones || []; if (!bonesData.length) return { scene, clips };
  const yaw = (skel.yaw || 0) * Math.PI / 180, RY = new THREE.Matrix4().makeRotationY(yaw), rp = p => { const v = new THREE.Vector3(...p).applyMatrix4(RY); return [v.x, v.y, v.z]; };
  if (yaw) bonesData = bonesData.map(b => Object.assign({}, b, { head: rp(b.head), tail: rp(b.tail) }));   // the whole model is turned (so a car faces +Z); bones stay square to the world
  scene.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(scene.matrixWorld).invert();
  const bones = bonesData.map(b => { const o = new THREE.Bone(); o.name = b.name; return o; }), roots = new THREE.Group(); roots.name = "__bones";
  bonesData.forEach((b, i) => { const par = b.parent >= 0 ? bonesData[b.parent] : null; bones[i].position.set(b.head[0] - (par ? par.head[0] : 0), b.head[1] - (par ? par.head[1] : 0), b.head[2] - (par ? par.head[2] : 0)); if (par) bones[b.parent].add(bones[i]); else roots.add(bones[i]); });
  applySplit(scene, skel.split);
  scene.updateMatrixWorld(true);
  scene.add(roots); scene.updateMatrixWorld(true);
  const sk = new THREE.Skeleton(bones), parts = listParts(scene), bind = skel.bind || {};
  parts.forEach(({ name, mesh }) => {
    if (mesh.isSkinnedMesh) return; const mode = bind[name] == null ? "auto" : bind[name];
    if (mode === "none") { if (yaw) { const geo = mesh.geometry.clone(); geo.applyMatrix4(new THREE.Matrix4().multiplyMatrices(RY, new THREE.Matrix4().multiplyMatrices(inv, mesh.matrixWorld))); const pm = new THREE.Mesh(geo, mesh.material); pm.name = mesh.name; pm.userData = Object.assign({}, mesh.userData); pm.castShadow = mesh.castShadow; pm.receiveShadow = mesh.receiveShadow; mesh.parent.remove(mesh); scene.add(pm); } return; }
    const geo = mesh.geometry.clone(); geo.applyMatrix4(new THREE.Matrix4().multiplyMatrices(RY, new THREE.Matrix4().multiplyMatrices(inv, mesh.matrixWorld)));
    if (!skin(geo, bonesData, mode)) return;
    const sm = new THREE.SkinnedMesh(geo, mesh.material); sm.name = mesh.name; sm.userData = Object.assign({}, mesh.userData, { _partName: name }); sm.castShadow = mesh.castShadow; sm.receiveShadow = mesh.receiveShadow; sm.frustumCulled = false;
    mesh.parent.remove(mesh); scene.add(sm); sm.updateMatrixWorld(true); sm.bind(sk, new THREE.Matrix4());
  });
  const all = (clips || []).concat(makeClips({ bones: bonesData, clips: skel.clips || [] }));
  scene.userData.modelRoot = true;
  return { scene, clips: all, helper: makeHelper(scene, bonesData) };
}

/** lines for the bones (drawn over everything, hidden in play) so the person can see and pick them */
export function makeHelper(scene, bonesData) {
  const g = new THREE.Group(); g.name = "__skelhelper"; g.userData.helper = true;
  const pos = [], col = [], sel = new THREE.Color(0xffb02e), norm = new THREE.Color(0x4cc9f0);
  const mat = new THREE.LineBasicMaterial({ vertexColors: true, depthTest: false, transparent: true }), pm = new THREE.PointsMaterial({ size: 7, sizeAttenuation: false, vertexColors: true, depthTest: false });
  const lines = new THREE.LineSegments(new THREE.BufferGeometry(), mat), pts = new THREE.Points(new THREE.BufferGeometry(), pm); lines.renderOrder = pts.renderOrder = 999; lines.frustumCulled = pts.frustumCulled = false;
  g.add(lines, pts);
  const draw = (selName) => {
    pos.length = 0; col.length = 0; const pp = [], pc = [];
    bonesData.forEach(b => { const c = b.name === selName ? sel : norm; pos.push(...b.head, ...b.tail); col.push(c.r, c.g, c.b, c.r, c.g, c.b); pp.push(...b.head); pc.push(c.r, c.g, c.b); });
    lines.geometry.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); lines.geometry.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    pts.geometry.setAttribute("position", new THREE.Float32BufferAttribute(pp, 3)); pts.geometry.setAttribute("color", new THREE.Float32BufferAttribute(pc, 3));
  };
  draw(null); g.userData.draw = draw; return g;
}

// ------------------------------------------------------------------ ready-made skeletons and helpers for the panel
export const uniqueName = (bones, base) => { let n = base, i = 2; const has = x => bones.some(b => b.name === x); while (has(n)) n = base + "." + i++; return n; };
/** delete a bone and everything under it; fixes parent numbers and the bindings and clip poses that named it */
export function removeBone(skel, name) {
  const idx = skel.bones.findIndex(b => b.name === name); if (idx < 0) return;
  const dead = new Set([idx]); let grew = true; while (grew) { grew = false; skel.bones.forEach((b, i) => { if (!dead.has(i) && dead.has(b.parent)) { dead.add(i); grew = true; } }); }
  const names = new Set([...dead].map(i => skel.bones[i].name)), map = new Map(); let k = 0; skel.bones.forEach((b, i) => { if (!dead.has(i)) map.set(i, k++); });
  skel.bones = skel.bones.filter((b, i) => !dead.has(i)).map(b => Object.assign({}, b, { parent: b.parent < 0 ? -1 : map.get(b.parent) }));
  Object.keys(skel.bind || {}).forEach(p => { if (names.has(skel.bind[p])) skel.bind[p] = "auto"; });
  (skel.clips || []).forEach(c => (c.keys || []).forEach(key => names.forEach(n => { if (key.pose) delete key.pose[n]; })));
  skel.rev = (skel.rev || 0) + 1;
}
/** change a bone's name everywhere it is used */
export function renameBone(skel, from, to) {
  const b = skel.bones.find(x => x.name === from); if (!b || from === to) return; b.name = to;
  Object.keys(skel.bind || {}).forEach(p => { if (skel.bind[p] === from) skel.bind[p] = to; });
  (skel.clips || []).forEach(c => (c.keys || []).forEach(key => { if (key.pose && key.pose[from]) { key.pose[to] = key.pose[from]; delete key.pose[from]; } }));
  skel.rev = (skel.rev || 0) + 1;
}
/** a bone like another on the other side (x flipped), named L/R swapped */
export function mirrorBone(skel, name) {
  const i = skel.bones.findIndex(b => b.name === name); if (i < 0) return null; const b = skel.bones[i], flip = n => /_L$|\.L$|Left/.test(n) ? n.replace(/_L$/, "_R").replace(/\.L$/, ".R").replace("Left", "Right") : /_R$|\.R$|Right/.test(n) ? n.replace(/_R$/, "_L").replace(/\.R$/, ".L").replace("Right", "Left") : n + "_mirror";
  const mx = p => [-p[0], p[1], p[2]], nb = { name: uniqueName(skel.bones, flip(b.name)), parent: b.parent, head: mx(b.head), tail: mx(b.tail) };
  skel.bones.push(nb); skel.rev = (skel.rev || 0) + 1; return nb;
}
/** every part to its nearest bone (hard parts), measured from the part's centre */
export function bindNearest(skel, infos) {
  skel.bind = skel.bind || {};
  infos.forEach(p => { let best = null, bd = 1e30; skel.bones.forEach(b => { const d = segDist(p.center, b.head, b.tail); if (d < bd) { bd = d; best = b; } }); if (best) skel.bind[p.name] = best.name; });
  skel.rev = (skel.rev || 0) + 1;
}
