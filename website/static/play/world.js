/* HumanLang Play: big worlds. Terrain that is cut into pieces and swaps to simpler pieces with distance, thousands of trees and rocks
   drawn in a few calls (and hidden when far or off screen), and automatic simpler copies of heavy models (detail levels). */
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// ---- noise -------------------------------------------------------------------------------------------------------------
function hash(ix, iz, seed) { let h = (ix * 374761393 + iz * 668265263 + seed * 2147483647) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; }
export function vnoise(x, z, seed) {
  const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz, u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  const a = hash(ix, iz, seed), b = hash(ix + 1, iz, seed), c = hash(ix, iz + 1, seed), d = hash(ix + 1, iz + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function terrainParams(t) { return Object.assign({ size: 200, height: 14, scale: 0.012, octaves: 5, seed: 1, flat: 0.0, water: -100, editStep: 1.5, holes: [] }, t || {}); }
// ---- hand-made changes on top of the noise: a grid of height changes and a grid of paint (4 layers) ---------------------------------
export const LAYER_DEFAULTS = [{ name: "Grass", color: "#4f8a38" }, { name: "Dirt", color: "#7a5a3a" }, { name: "Rock", color: "#7d786f" }, { name: "Sand", color: "#cdb98a" }];
function b64ToBytes(b) { const s = atob(b), a = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a; }
function bytesToB64(a) { let s = ""; for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode.apply(null, a.subarray(i, i + 0x8000)); return btoa(s); }
/** the saved edits of a terrain as live arrays. res = points along one side (0 when nothing was edited). Heights are saved in centimetres */
export function readEdits(t) {
  const res = t && t.res > 1 ? t.res : 0, e = { res, delta: null, paint: null }; if (!res) return e;
  e.delta = new Float32Array(res * res); if (t.delta) { const b = b64ToBytes(t.delta), v = new Int16Array(b.buffer, b.byteOffset, Math.floor(b.length / 2)); for (let i = 0; i < Math.min(v.length, e.delta.length); i++) e.delta[i] = v[i] / 100; }
  if (t.paint) { const b = b64ToBytes(t.paint); e.paint = new Uint8Array(res * res * 4); e.paint.set(b.subarray(0, e.paint.length)); }
  return e;
}
export function writeEdits(t, e) {
  const v = new Int16Array(e.delta.length); for (let i = 0; i < v.length; i++) v[i] = Math.max(-32768, Math.min(32767, Math.round(e.delta[i] * 100)));
  t.res = e.res; t.delta = bytesToB64(new Uint8Array(v.buffer)); if (e.paint) { let any = false; for (let i = 0; i < e.paint.length; i++) if (e.paint[i]) { any = true; break; } t.paint = any ? bytesToB64(e.paint) : ""; } else t.paint = ""; t.rev = (t.rev || 0) + 1;
}
export function newEdits(tp) { const res = Math.min(1025, Math.max(65, Math.round(tp.size / Math.max(0.2, tp.editStep || 1.5)) + 1)); return { res, delta: new Float32Array(res * res), paint: null }; }
/** a short text that changes whenever the land changes (without the big saved grids) */
export function terrainSig(t) { const c = Object.assign({}, t || {}); if (c.delta) c.delta = c.delta.length + ":" + (c.rev || 0); if (c.paint) c.paint = c.paint.length + ":" + (c.rev || 0); return JSON.stringify(c); }
function gridAt(e, tp, x, z) { // 0..res-1 grid position of local x, z
  const u = (x / tp.size + 0.5) * (e.res - 1), v = (z / tp.size + 0.5) * (e.res - 1); return [u, v];
}
function sampleDelta(e, tp, x, z) {
  let [u, v] = gridAt(e, tp, x, z); const R = e.res - 1; u = Math.max(0, Math.min(R, u)); v = Math.max(0, Math.min(R, v)); const i = Math.min(R - 1, Math.floor(u)), j = Math.min(R - 1, Math.floor(v)), fu = u - i, fv = v - j, d = e.delta, n = e.res;
  const a = d[j * n + i], b = d[j * n + i + 1], c = d[(j + 1) * n + i], f = d[(j + 1) * n + i + 1]; return a + (b - a) * fu + (c - a) * fv + (a - b - c + f) * fu * fv;
}
function samplePaint(e, tp, x, z) {
  if (!e.paint) return null; let [u, v] = gridAt(e, tp, x, z); const R = e.res - 1; u = Math.max(0, Math.min(R, u)); v = Math.max(0, Math.min(R, v)); const i = Math.min(R - 1, Math.floor(u)), j = Math.min(R - 1, Math.floor(v)), fu = u - i, fv = v - j, p = e.paint, n = e.res, out = [0, 0, 0, 0];
  for (let k = 0; k < 4; k++) { const a = p[(j * n + i) * 4 + k], b = p[(j * n + i + 1) * 4 + k], c = p[((j + 1) * n + i) * 4 + k], d = p[((j + 1) * n + i + 1) * 4 + k]; out[k] = (a + (b - a) * fu + (c - a) * fv + (a - b - c + d) * fu * fv) / 255; } return out;
}
/** the ground height at x, z (local to the terrain) */
export function makeHeightFn(tp) {
  const p = terrainParams(tp);
  return (x, z) => {
    let amp = 1, f = p.scale, sum = 0, norm = 0;
    for (let i = 0; i < p.octaves; i++) { sum += (vnoise(x * f, z * f, p.seed + i * 31) * 2 - 1) * amp; norm += amp; amp *= 0.5; f *= 2.05; }
    let h = sum / norm;
    h = Math.sign(h) * Math.pow(Math.abs(h), 1.25);             // sharper hills, flatter plains
    // a flat area in the middle (so a game can start somewhere sensible)
    const r = Math.hypot(x, z), flat = p.flat > 0 ? Math.min(1, Math.max(0, (r - p.flat) / (p.flat * 0.8))) : 1;
    return h * p.height * flat * flat * (3 - 2 * flat);
  };
}

// ---- terrain ----------------------------------------------------------------------------------------------------------------
const LEVELS = [48, 24, 12, 6];   // squares along the side of one piece, for near ... far
function colorAt(h, slope, tp, paint) {
  // sand near water level, grass, rock on steep ground, snow high up
  const t = h / Math.max(1, tp.height);
  let c = new THREE.Color(0x5f8f3e).lerp(new THREE.Color(0x3f6b2a), Math.min(1, Math.max(0, t * 0.8 + 0.3)));
  if (t < -0.55) c = new THREE.Color(0xc9b784);
  if (slope > 0.32) c = c.lerp(new THREE.Color(0x7d786f), Math.min(1, (slope - 0.32) * 4));
  if (t > 0.62) c = c.lerp(new THREE.Color(0xf2f5f7), Math.min(1, (t - 0.62) * 5));
  if (paint) { const sum = paint[0] + paint[1] + paint[2] + paint[3]; if (sum > 0.001) { const L = (tp.layers && tp.layers.length === 4 ? tp.layers : LAYER_DEFAULTS), m = new THREE.Color(0, 0, 0); for (let k = 0; k < 4; k++) m.add(new THREE.Color(L[k].color).multiplyScalar(paint[k] / sum)); c = c.lerp(m, Math.min(1, sum)); } }
  return c;
}
function pieceGeometry(hf, tp, x0, z0, w, seg, pf) {
  const skirt = Math.max(1.5, tp.height * 0.12), n = seg + 1, pos = [], col = [], idx = [], nor = [];
  const e = w / seg * 0.5, holes = tp.holes || [], inHole = (x, z) => { for (let k = 0; k < holes.length; k++) if (Math.hypot(x - holes[k].x, z - holes[k].z) < holes[k].r) return true; return false; };
  function vert(x, z, drop) {
    const y = hf(x, z), dx = (hf(x + e, z) - hf(x - e, z)) / (2 * e), dz = (hf(x, z + e) - hf(x, z - e)) / (2 * e), nl = Math.hypot(dx, 1, dz);
    pos.push(x, y - drop, z); nor.push(-dx / nl, 1 / nl, -dz / nl); const c = colorAt(y, Math.hypot(dx, dz), tp, pf ? pf(x, z) : null); col.push(c.r, c.g, c.b);
  }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) vert(x0 + w * i / seg, z0 + w * j / seg, 0);
  for (let j = 0; j < seg; j++) for (let i = 0; i < seg; i++) { const a = j * n + i, b = a + 1, c = a + n, d = c + 1; if (holes.length && inHole(x0 + w * (i + 0.5) / seg, z0 + w * (j + 0.5) / seg)) continue; idx.push(a, c, b, b, c, d); }
  // skirts: a wall hanging down from the edge, so pieces with different detail never show gaps
  const ring = [];
  for (let i = 0; i < n; i++) ring.push(i);
  for (let j = 1; j < n; j++) ring.push(j * n + seg);
  for (let i = seg - 1; i >= 0; i--) ring.push(seg * n + i);
  for (let j = seg - 1; j >= 1; j--) ring.push(j * n);
  const base = pos.length / 3;
  ring.forEach(k => { pos.push(pos[k * 3], pos[k * 3 + 1] - skirt, pos[k * 3 + 2]); nor.push(nor[k * 3], nor[k * 3 + 1], nor[k * 3 + 2]); col.push(col[k * 3], col[k * 3 + 1], col[k * 3 + 2]); });
  for (let k = 0; k < ring.length; k++) { const a = ring[k], b = ring[(k + 1) % ring.length], a2 = base + k, b2 = base + (k + 1) % ring.length; idx.push(a, a2, b, b, a2, b2, a, b, a2, b, b2, a2); }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx); g.computeBoundingSphere(); g.computeBoundingBox(); return g;
}

/** a terrain: a group of pieces, each with 4 levels of detail that are made when first needed */
export function makeTerrain(o) {
  const tp = terrainParams(o.terrain), edit = readEdits(o.terrain), base = makeHeightFn(tp), hf = edit.res ? (x, z) => base(x, z) + sampleDelta(edit, tp, x, z) : base, pf = edit.res && edit.paint ? (x, z) => samplePaint(edit, tp, x, z) : null, g = new THREE.Group();
  const pieces = Math.max(2, Math.min(24, Math.round(tp.size / 60))), w = tp.size / pieces, half = tp.size / 2;
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 });
  g.userData.terrain = { tp, hf, base, edit, pieces: [], mat, pf: () => (edit.res && edit.paint) ? ((x, z) => samplePaint(edit, tp, x, z)) : null };
  for (let j = 0; j < pieces; j++) for (let i = 0; i < pieces; i++) {
    const x0 = -half + i * w, z0 = -half + j * w, cx = x0 + w / 2, cz = z0 + w / 2;
    const m = new THREE.Mesh(new THREE.BufferGeometry(), mat); m.castShadow = true; m.receiveShadow = true;
    m.userData = { x0, z0, w, cx, cz, geos: [], level: -1, tp, hf, pf, T: g.userData.terrain };
    m.matrixAutoUpdate = false; g.add(m); g.userData.terrain.pieces.push(m);
    setLevel(m, 0);
  }
  g.userData.heightAt = (x, z) => g.userData.terrain.hf(x, z);
  g.userData.heights = heightsFor(tp, hf);
  return g;
}
function setLevel(m, lv) {
  const u = m.userData; if (u.level === lv) return;
  if (!u.geos[lv]) u.geos[lv] = pieceGeometry(u.hf, u.tp, u.x0, u.z0, u.w, LEVELS[lv], u.T.pf());
  m.geometry = u.geos[lv]; u.level = lv;
}
function heightsFor(tp, hf) {
  const n = Math.min(257, Math.max(33, Math.round(tp.size / 1.5) + 1)), data = new Float32Array(n * n), half = tp.size / 2;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) data[i * n + j] = hf(-half + tp.size * i / (n - 1), -half + tp.size * j / (n - 1));   // column-major: one column per x
  return { n, size: tp.size, data, holes: tp.holes || [] };
}
/** pick the right level of detail for every piece, from the camera position (world space) */
export function updateTerrainLOD(g, camPos) {
  const T = g.userData.terrain; if (!T) return;
  const lp = g.worldToLocal(camPos.clone()), size = T.tp.size / T.pieces.length;
  T.pieces.forEach(m => { const d = Math.hypot(m.userData.cx - lp.x, m.userData.cz - lp.z) / size; setLevel(m, d < 1.3 ? 0 : d < 2.6 ? 1 : d < 5 ? 2 : 3); });
}

// ---- scatter: many copies of one small mesh ---------------------------------------------------------------------------------------
export const SCATTER_SHAPES = { pine: "Pine tree", rock: "Rock", bush: "Bush", grass: "Grass tuft", cube: "Cube", sphere: "Sphere" };
function colored(geo, hex, jitter) { const c = new THREE.Color(hex), n = geo.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; } geo.setAttribute("color", new THREE.BufferAttribute(a, 3)); return geo.index ? geo.toNonIndexed() : geo; }
function shapeGeo(kind) {
  const keep = g => { g.deleteAttribute("uv"); return g; };
  if (kind === "pine") {
    const t = keep(new THREE.CylinderGeometry(0.12, 0.18, 1.2, 7)); t.translate(0, 0.6, 0);
    const c1 = keep(new THREE.ConeGeometry(1.0, 1.8, 9)); c1.translate(0, 1.9, 0); const c2 = keep(new THREE.ConeGeometry(0.75, 1.6, 9)); c2.translate(0, 2.9, 0); const c3 = keep(new THREE.ConeGeometry(0.5, 1.4, 9)); c3.translate(0, 3.8, 0);
    return mergeGeometries([colored(t, 0x5a3b20), colored(c1, 0x2f6b34), colored(c2, 0x347a3a), colored(c3, 0x3a8a42)]);
  }
  if (kind === "rock") { const g = keep(new THREE.IcosahedronGeometry(0.6, 1)); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const k = 0.8 + 0.4 * hash(Math.round(p.getX(i) * 40), Math.round(p.getZ(i) * 40) + Math.round(p.getY(i) * 40), 5); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.7, p.getZ(i) * k); } g.translate(0, 0.25, 0); g.computeVertexNormals(); return colored(g, 0x86827a); }
  if (kind === "bush") { const a = keep(new THREE.IcosahedronGeometry(0.5, 1)); a.translate(0, 0.4, 0); const b = keep(new THREE.IcosahedronGeometry(0.38, 1)); b.translate(0.35, 0.3, 0.1); const c = keep(new THREE.IcosahedronGeometry(0.34, 1)); c.translate(-0.3, 0.28, -0.15); return mergeGeometries([colored(a, 0x3f7d3a), colored(b, 0x468a40), colored(c, 0x3b7236)]); }
  if (kind === "grass") { const g1 = keep(new THREE.PlaneGeometry(0.6, 0.7)); g1.translate(0, 0.35, 0); const g2 = g1.clone().rotateY(Math.PI / 2), g3 = g1.clone().rotateY(Math.PI / 4); return mergeGeometries([colored(g1, 0x6fae45), colored(g2, 0x5f9e3a), colored(g3, 0x68a640)]); }
  if (kind === "sphere") { const g = keep(new THREE.SphereGeometry(0.5, 16, 12)); g.translate(0, 0.5, 0); return colored(g, 0xffffff); }
  const g = keep(new THREE.BoxGeometry(1, 1, 1)); g.translate(0, 0.5, 0); return colored(g, 0xffffff);
}
function rnd(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export function scatterSig(s) { const c = Object.assign({}, s || {}); if (c.points) c.points = c.points.length + ":" + (c.rev || 0); return JSON.stringify(c); }
export function scatterParams(s) { return Object.assign({ mode: "random", points: [], shape: "pine", count: 2000, radius: 80, seed: 3, scaleMin: 0.8, scaleMax: 1.6, terrain: "", maxSlope: 0.6, cell: 24, distance: 160, avoid: 6, tint: "#ffffff" }, s || {}); }
/** `ground(x, z)` gives the surface height at world x, z (or null off the ground); the group is positioned by the caller */
export function makeScatter(o, ground) {
  const sp = scatterParams(o.scatter), g = new THREE.Group(), r = rnd(sp.seed), geo = shapeGeo(sp.shape);
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: sp.shape === "rock" ? 0.95 : 0.85, color: new THREE.Color(sp.tint), side: sp.shape === "grass" ? THREE.DoubleSide : THREE.FrontSide });
  const cells = new Map(), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc = new THREE.Vector3(), pos = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const R = sp.radius, cx = o.position[0], cz = o.position[2];
  if (sp.mode === "paint") {
    const P = sp.points || [], R2 = r;
    for (let i = 0; i + 3 < P.length; i += 4) { const x = P[i], z = P[i + 1], s = P[i + 2], yaw = P[i + 3], lean = (R2() - 0.5) * 0.1; const y = ground ? ground(x + cx, z + cz) : 0; if (y == null) continue;
      const key = Math.floor(x / sp.cell) + "," + Math.floor(z / sp.cell); (cells.get(key) || cells.set(key, []).get(key)).push({ x, y: y - o.position[1], z, s, yaw, lean }); }
  }
  for (let i = 0; i < (sp.mode === "paint" ? 0 : sp.count); i++) {
    const a = r() * Math.PI * 2, d = Math.sqrt(r()) * R, x = Math.cos(a) * d, z = Math.sin(a) * d, s = sp.scaleMin + r() * (sp.scaleMax - sp.scaleMin), yaw = r() * Math.PI * 2, lean = (r() - 0.5) * 0.12;
    if (Math.hypot(x + cx, z + cz) < sp.avoid) continue;      // keep the start area clear
    const y = ground ? ground(x + cx, z + cz) : 0; if (y == null) continue;
    if (ground) { const dx = (ground(x + cx + 1, z + cz) - ground(x + cx - 1, z + cz)) / 2, dz = (ground(x + cx, z + cz + 1) - ground(x + cx, z + cz - 1)) / 2; if (Math.hypot(dx, dz) > sp.maxSlope) continue; }
    const key = Math.floor(x / sp.cell) + "," + Math.floor(z / sp.cell);
    (cells.get(key) || cells.set(key, []).get(key)).push({ x, y: y - o.position[1], z, s, yaw, lean });
  }
  g.userData.cells = [];
  cells.forEach(list => {
    const im = new THREE.InstancedMesh(geo, mat, list.length); im.castShadow = sp.shape !== "grass"; im.receiveShadow = true;
    const c = new THREE.Vector3();
    list.forEach((it, k) => { e.set(it.lean, it.yaw, it.lean * 0.7, "YXZ"); q.setFromEuler(e); sc.set(it.s, it.s * (0.9 + (k % 5) * 0.04), it.s); m4.compose(pos.set(it.x, it.y, it.z), q, sc); im.setMatrixAt(k, m4); c.add(pos); });
    c.multiplyScalar(1 / list.length); im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere(); im.userData.center = c; g.add(im); g.userData.cells.push(im);
  });
  g.userData.count = sp.mode === "paint" ? Math.floor((sp.points || []).length / 4) : sp.count; g.userData.distance = sp.distance;
  return g;
}
/** hide cells that are far away (the drawing of a forest costs almost nothing this way) */
export function updateScatterLOD(g, camPos) {
  const d = g.userData.distance || 150, lp = g.worldToLocal(camPos.clone());
  (g.userData.cells || []).forEach(im => { const c = im.userData.center; im.visible = Math.hypot(c.x - lp.x, c.z - lp.z) < d + (im.boundingSphere ? im.boundingSphere.radius : 20); });
}

// ---- automatic detail levels for heavy models ----------------------------------------------------------------------------------------
let simp = null;
async function simplifier() { if (!simp) { const m = await import("meshopt-simplifier"); await m.MeshoptSimplifier.ready; simp = m.MeshoptSimplifier; } return simp; }
const lodCache = new WeakMap();
/** Gives every heavy (over 4000 triangles) mesh of a model simpler copies that are used from farther away.
    The copies share the vertex data, only the list of triangles is shorter. Returns the triangle counts. */
export async function autoLOD(root, camLike) {
  let S; try { S = await simplifier(); } catch (e) { return null; }
  const meshes = []; root.traverse(m => { if (m.isMesh && !m.isSkinnedMesh && m.geometry.index && !m.userData.lodDone && m.geometry.index.count > 12000) meshes.push(m); });
  const stats = [];
  for (const m of meshes) {
    m.userData.lodDone = true; const geo = m.geometry, idx = geo.index.array, pos = geo.attributes.position.array, stride = geo.attributes.position.data ? geo.attributes.position.data.stride : 3;
    if (geo.attributes.position.isInterleavedBufferAttribute) continue;
    let levels = lodCache.get(geo);
    if (!levels) {
      levels = []; const base = new Uint32Array(idx);
      [0.4, 0.15, 0.05].forEach(ratio => { const target = Math.max(3 * 30, Math.floor(base.length * ratio / 3) * 3); try { const r = S.simplify(base, pos, 3, target, 0.02 + (1 - ratio) * 0.06, ["LockBorder"]); levels.push(r[0]); } catch (e) { } });
      lodCache.set(geo, levels);
    }
    if (!levels.length) continue;
    const lod = new THREE.LOD(), r = geo.boundingSphere || (geo.computeBoundingSphere(), geo.boundingSphere);
    const ws = root.getWorldScale(new THREE.Vector3()).length() / Math.sqrt(3) * Math.max(m.scale.x, m.scale.y, m.scale.z), radius = Math.max(0.1, r.radius) * Math.max(0.01, ws);
    lod.addLevel(m.clone(), 0); const parent = m.parent;
    levels.forEach((arr, k) => { const g2 = geo.clone(); g2.setIndex(new THREE.BufferAttribute(arr, 1)); const mm = new THREE.Mesh(g2, m.material); mm.castShadow = m.castShadow; mm.receiveShadow = m.receiveShadow; lod.addLevel(mm, radius * 6 * Math.pow(2.4, k)); });
    lod.position.copy(m.position); lod.quaternion.copy(m.quaternion); lod.scale.copy(m.scale); lod.userData.lodTris = [idx.length / 3, ...levels.map(a => a.length / 3)];
    if (parent) { parent.add(lod); parent.remove(m); } stats.push(lod.userData.lodTris);
  }
  return stats;
}

// ---- live editing of a terrain (used by the landscape tools) ---------------------------------------------------------------------------
export function terrainEditable(g) { const T = g.userData.terrain; return T && T.edit; }
/** make the saved-grid editable (a terrain that was never edited gets an empty grid) and keep drawing from it */
export function enableTerrainEdit(g) {
  const T = g.userData.terrain; if (T.edit.res) return T.edit; const e = newEdits(T.tp); T.edit.res = e.res; T.edit.delta = e.delta; T.edit.paint = null;
  T.hf = (x, z) => T.base(x, z) + sampleDelta(T.edit, T.tp, x, z); T.pieces.forEach(m => { m.userData.hf = T.hf; }); return T.edit;
}
export function ensurePaint(g) { const T = g.userData.terrain, e = enableTerrainEdit(g); if (!e.paint) e.paint = new Uint8Array(e.res * e.res * 4); return e; }
/** the pieces that touch the square (x0..x1, z0..z1) are drawn again */
export function refreshTerrainArea(g, x0, z0, x1, z1) {
  const T = g.userData.terrain; T.pieces.forEach(m => { const u = m.userData; if (u.x0 > x1 || u.x0 + u.w < x0 || u.z0 > z1 || u.z0 + u.w < z0) return; const lv = u.level; u.geos.forEach(ge => ge && ge.dispose()); u.geos = []; u.level = -1; setLevel(m, Math.max(0, lv)); });
}
export function refreshTerrainHeights(g) { const T = g.userData.terrain; g.userData.heights = heightsFor(T.tp, T.hf); return g.userData.heights; }
export { sampleDelta, samplePaint, gridAt };
