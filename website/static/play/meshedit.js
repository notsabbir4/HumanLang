/* HumanLang Play: the modelling toolkit. Editable polygon meshes and the tools that change them.
   A mesh is { v: [x,y,z, x,y,z, ...], f: [[a,b,c,d], ...], cr: { "a_b": crease levels } }. Faces are counter-clockwise seen from outside.
   Every tool changes the mesh in place and returns what should be selected afterwards. No 3D library in here, so it is tested in node. */

export const ekey = (a, b) => a < b ? a + "_" + b : b + "_" + a;
export const unkey = k => k.split("_").map(Number);
export function create() { return { v: [], f: [], cr: {} }; }
export function clone(m) { const c = { v: m.v.slice(), f: m.f.map(f => f.slice()), cr: Object.assign({}, m.cr || {}) }; if (m.uv) c.uv = m.uv.map(u => u.slice()); if (m.col) c.col = m.col.slice(); if (m.w) c.w = m.w.map(w => w && w.slice()); return c; }
const P = (m, i) => [m.v[i * 3], m.v[i * 3 + 1], m.v[i * 3 + 2]];
const addV = (m, p) => { m.v.push(p[0], p[1], p[2]); return m.v.length / 3 - 1; };
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = a => Math.hypot(a[0], a[1], a[2]), norm = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const vcount = m => m.v.length / 3;

// ------------------------------------------------------------------ reading a mesh
export function faceNormal(m, f) { // Newell: works for any polygon
  let x = 0, y = 0, z = 0;
  for (let i = 0; i < f.length; i++) { const a = P(m, f[i]), b = P(m, f[(i + 1) % f.length]); x += (a[1] - b[1]) * (a[2] + b[2]); y += (a[2] - b[2]) * (a[0] + b[0]); z += (a[0] - b[0]) * (a[1] + b[1]); }
  return norm([x, y, z]);
}
export function faceCenter(m, f) { let x = 0, y = 0, z = 0; f.forEach(i => { x += m.v[i * 3]; y += m.v[i * 3 + 1]; z += m.v[i * 3 + 2]; }); return [x / f.length, y / f.length, z / f.length]; }
export function faceArea(m, f) { let x = 0, y = 0, z = 0; for (let i = 0; i < f.length; i++) { const a = P(m, f[i]), b = P(m, f[(i + 1) % f.length]); const c = cross(a, b); x += c[0]; y += c[1]; z += c[2]; } return Math.hypot(x, y, z) / 2; }
export function edgeMap(m) { // key -> { a, b, f: [face indexes] }
  const e = new Map();
  m.f.forEach((f, fi) => { for (let i = 0; i < f.length; i++) { const a = f[i], b = f[(i + 1) % f.length], k = ekey(a, b); let r = e.get(k); if (!r) { r = { a: Math.min(a, b), b: Math.max(a, b), f: [] }; e.set(k, r); } r.f.push(fi); } });
  return e;
}
export function vertFaces(m) { const vf = Array.from({ length: vcount(m) }, () => []); m.f.forEach((f, fi) => f.forEach(i => vf[i].push(fi))); return vf; }
export function vertNeighbours(m) { const n = Array.from({ length: vcount(m) }, () => new Set()); m.f.forEach(f => { for (let i = 0; i < f.length; i++) { const a = f[i], b = f[(i + 1) % f.length]; n[a].add(b); n[b].add(a); } }); return n; }
export function vertexNormals(m) {
  const n = new Float64Array(vcount(m) * 3);
  m.f.forEach(f => { const fn = faceNormal(m, f), a = faceArea(m, f); f.forEach(i => { n[i * 3] += fn[0] * a; n[i * 3 + 1] += fn[1] * a; n[i * 3 + 2] += fn[2] * a; }); });
  for (let i = 0; i < n.length; i += 3) { const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1; n[i] /= l; n[i + 1] /= l; n[i + 2] /= l; }
  return n;
}
export function bounds(m) { const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < m.v.length; i += 3) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], m.v[i + k]); hi[k] = Math.max(hi[k], m.v[i + k]); } return { lo, hi }; }
export function volume(m) { let s = 0; triangulate(m, true).forEach(t => { const a = P(m, t[0]), b = P(m, t[1]), c = P(m, t[2]); s += dot(a, cross(b, c)) / 6; }); return s; }
export function isClosed(m) { const e = edgeMap(m); for (const r of e.values()) if (r.f.length !== 2) return false; return true; }

/** cut polygons into triangles (ear clipping, so hollow shapes work). Returns triangles as index triples (when asList) or a new mesh */
export function triangulate(m, asList) {
  const out = [];
  m.f.forEach(f => {
    if (f.length === 3) { out.push([f[0], f[1], f[2]]); return; }
    if (f.length === 4) { // split along the shorter diagonal
      const d1 = len(sub(P(m, f[0]), P(m, f[2]))), d2 = len(sub(P(m, f[1]), P(m, f[3])));
      if (d1 <= d2) out.push([f[0], f[1], f[2]], [f[0], f[2], f[3]]); else out.push([f[0], f[1], f[3]], [f[1], f[2], f[3]]); return;
    }
    const n = faceNormal(m, f), ax = Math.abs(n[0]) > Math.abs(n[1]) && Math.abs(n[0]) > Math.abs(n[2]) ? 0 : Math.abs(n[1]) > Math.abs(n[2]) ? 1 : 2, u = (ax + 1) % 3, w = (ax + 2) % 3, sg = n[ax] >= 0 ? 1 : -1;
    const pt = i => [m.v[i * 3 + u] * sg, m.v[i * 3 + w] * sg];
    let idx = f.slice(), guard = 0; const area2 = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    while (idx.length > 3 && guard++ < 1000) {
      let cut = false;
      for (let i = 0; i < idx.length; i++) {
        const a = idx[(i + idx.length - 1) % idx.length], b = idx[i], c = idx[(i + 1) % idx.length], pa = pt(a), pb = pt(b), pc = pt(c);
        if (area2(pa, pb, pc) <= 1e-12) continue; let ok = true;
        for (const q of idx) { if (q === a || q === b || q === c) continue; const pq = pt(q); if (area2(pa, pb, pq) >= 0 && area2(pb, pc, pq) >= 0 && area2(pc, pa, pq) >= 0) { ok = false; break; } }
        if (ok) { out.push([a, b, c]); idx.splice(i, 1); cut = true; break; }
      }
      if (!cut) { for (let i = 1; i + 1 < idx.length; i++) out.push([idx[0], idx[i], idx[i + 1]]); idx = []; }
    }
    if (idx.length === 3) out.push(idx.slice());
  });
  if (asList) return out;
  return { v: m.v.slice(), f: out, cr: Object.assign({}, m.cr || {}) };
}

// ------------------------------------------------------------------ tidying
export function compact(m) {
  const used = new Uint8Array(vcount(m)); m.f.forEach(f => f.forEach(i => used[i] = 1));
  const map = new Int32Array(vcount(m)).fill(-1); const nv = []; let n = 0;
  for (let i = 0; i < used.length; i++) if (used[i]) { map[i] = n++; nv.push(m.v[i * 3], m.v[i * 3 + 1], m.v[i * 3 + 2]); }
  const cr = {}; Object.keys(m.cr || {}).forEach(k => { const [a, b] = unkey(k); if (map[a] >= 0 && map[b] >= 0) cr[ekey(map[a], map[b])] = m.cr[k]; });
  m.f = m.f.map(f => f.map(i => map[i])); m.v = nv; m.cr = cr; return map;
}
function dedupeFace(f) { const o = []; for (let i = 0; i < f.length; i++) { if (f[i] !== f[(i + 1) % f.length] && o.indexOf(f[i]) < 0) o.push(f[i]); } return o; }
/** make sure all faces wind the same way and point outwards (closed shapes) */
export function recalcNormals(m, inside) {
  const e = edgeMap(m), seen = new Uint8Array(m.f.length);
  for (let s = 0; s < m.f.length; s++) {
    if (seen[s]) continue; const comp = []; const stack = [s]; seen[s] = 1;
    while (stack.length) {
      const fi = stack.pop(); comp.push(fi); const f = m.f[fi];
      for (let i = 0; i < f.length; i++) {
        const a = f[i], b = f[(i + 1) % f.length], r = e.get(ekey(a, b));
        for (const gi of r.f) { if (gi === fi || seen[gi]) continue; const g = m.f[gi]; let same = false; for (let j = 0; j < g.length; j++) if (g[j] === a && g[(j + 1) % g.length] === b) same = true; if (same) g.reverse(); seen[gi] = 1; stack.push(gi); }
      }
    }
    const sub = { v: m.v, f: comp.map(i => m.f[i]) }; if ((volume(sub) < 0) !== !!inside) comp.forEach(i => m.f[i].reverse());
  }
}
export function flipFaces(m, faces) { faces.forEach(i => m.f[i].reverse()); return faces; }

// ------------------------------------------------------------------ the shapes you can start from
export function cube(sx = 1, sy = 1, sz = 1) {
  const m = create(); [[-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1], [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]].forEach(p => addV(m, [p[0] * sx / 2, p[1] * sy / 2, p[2] * sz / 2]));
  m.f = [[4, 5, 6, 7], [1, 0, 3, 2], [5, 1, 2, 6], [0, 4, 7, 3], [3, 7, 6, 2], [0, 1, 5, 4]]; return m;
}
export function plane(sx = 1, sz = 1, nx = 1, nz = 1) {
  const m = create(); for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) addV(m, [(i / nx - 0.5) * sx, 0, (j / nz - 0.5) * sz]);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i; m.f.push([a, a + nx + 1, a + nx + 2, a + 1]); } return m;
}
export function circle(seg = 32, r = 0.5, fill = true) { const m = create(); for (let i = 0; i < seg; i++) { const t = i / seg * Math.PI * 2; addV(m, [Math.cos(t) * r, 0, -Math.sin(t) * r]); } if (fill) m.f.push(Array.from({ length: seg }, (_, i) => i)); return m; }
export function cylinder(seg = 32, rings = 1, r = 0.5, h = 1, caps = true) {
  const m = create(); for (let k = 0; k <= rings; k++) for (let i = 0; i < seg; i++) { const t = i / seg * Math.PI * 2; addV(m, [Math.cos(t) * r, h / 2 - k / rings * h, Math.sin(t) * r]); }
  for (let k = 0; k < rings; k++) for (let i = 0; i < seg; i++) { const u0 = k * seg + i, u1 = k * seg + (i + 1) % seg, l0 = (k + 1) * seg + i, l1 = (k + 1) * seg + (i + 1) % seg; m.f.push([l0, u0, u1, l1]); }
  if (caps) { m.f.push(Array.from({ length: seg }, (_, i) => seg - 1 - i)); m.f.push(Array.from({ length: seg }, (_, i) => rings * seg + i)); } return m;
}
export function cone(seg = 32, r = 0.5, h = 1, cap = true) {
  const m = create(); for (let i = 0; i < seg; i++) { const t = i / seg * Math.PI * 2; addV(m, [Math.cos(t) * r, -h / 2, Math.sin(t) * r]); } const ap = addV(m, [0, h / 2, 0]);
  for (let i = 0; i < seg; i++) m.f.push([i, ap, (i + 1) % seg]); if (cap) m.f.push(Array.from({ length: seg }, (_, i) => i)); return m;
}
export function uvSphere(seg = 32, rings = 16, r = 0.5) {
  const m = create(); const top = addV(m, [0, r, 0]);
  for (let k = 1; k < rings; k++) { const p = k / rings * Math.PI; for (let i = 0; i < seg; i++) { const t = i / seg * Math.PI * 2; addV(m, [Math.sin(p) * Math.cos(t) * r, Math.cos(p) * r, Math.sin(p) * Math.sin(t) * r]); } }
  const bot = addV(m, [0, -r, 0]), row = k => 1 + (k - 1) * seg;
  for (let i = 0; i < seg; i++) m.f.push([row(1) + i, top, row(1) + (i + 1) % seg]);
  for (let k = 1; k < rings - 1; k++) for (let i = 0; i < seg; i++) m.f.push([row(k + 1) + i, row(k) + i, row(k) + (i + 1) % seg, row(k + 1) + (i + 1) % seg]);
  for (let i = 0; i < seg; i++) m.f.push([bot, row(rings - 1) + i, row(rings - 1) + (i + 1) % seg]);
  return m;
}
export function icoSphere(level = 2, r = 0.5) {
  const t = (1 + Math.sqrt(5)) / 2, m = create(); [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].forEach(p => addV(m, mul(norm(p), r)));
  m.f = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  for (let l = 0; l < level; l++) { const cache = {}, mid = (a, b) => { const k = ekey(a, b); if (cache[k] == null) cache[k] = addV(m, mul(norm(lerp(P(m, a), P(m, b), 0.5)), r)); return cache[k]; }; const nf = []; m.f.forEach(f => { const a = mid(f[0], f[1]), b = mid(f[1], f[2]), c = mid(f[2], f[0]); nf.push([f[0], a, c], [f[1], b, a], [f[2], c, b], [a, b, c]); }); m.f = nf; }
  return m;
}
export function torus(seg = 48, tube = 16, R = 0.4, r = 0.12) {
  const m = create(); for (let i = 0; i < seg; i++) for (let j = 0; j < tube; j++) { const a = i / seg * Math.PI * 2, b = j / tube * Math.PI * 2; addV(m, [(R + r * Math.cos(b)) * Math.cos(a), r * Math.sin(b), (R + r * Math.cos(b)) * Math.sin(a)]); }
  for (let i = 0; i < seg; i++) for (let j = 0; j < tube; j++) { const i1 = (i + 1) % seg, j1 = (j + 1) % tube; m.f.push([i * tube + j, i1 * tube + j, i1 * tube + j1, i * tube + j1]); }
  recalcNormals(m); return m;
}
export const PRIMITIVES = { cube: () => cube(), plane: () => plane(1, 1, 1, 1), grid: () => plane(2, 2, 10, 10), circle: () => circle(32), cylinder: () => cylinder(32, 1), cone: () => cone(32), sphere: () => uvSphere(32, 16), icosphere: () => icoSphere(2), torus: () => torus() };

// ------------------------------------------------------------------ the tools
/** push faces out: new faces on top, walls around the edge. Move them afterwards. */
export function extrudeFaces(m, faces) {
  const sel = new Set(faces), cnt = new Map(), map = new Map();
  faces.forEach(fi => { const f = m.f[fi]; for (let i = 0; i < f.length; i++) { const k = ekey(f[i], f[(i + 1) % f.length]); cnt.set(k, (cnt.get(k) || 0) + 1); map.set(f[i], -1); } });
  // an edge that another (unselected) face also uses is a border of the selection
  const e = edgeMap(m); const border = (a, b) => { const r = e.get(ekey(a, b)); return r.f.some(x => !sel.has(x)) || r.f.length === 1; };
  map.forEach((_, v) => map.set(v, addV(m, P(m, v))));
  const walls = [];
  faces.forEach(fi => { const f = m.f[fi]; for (let i = 0; i < f.length; i++) { const a = f[i], b = f[(i + 1) % f.length]; if (border(a, b)) walls.push([a, b, map.get(b), map.get(a)]); } });
  faces.forEach(fi => { m.f[fi] = m.f[fi].map(v => map.get(v)); });
  walls.forEach(w => m.f.push(w)); return { f: faces.slice() };
}
/** pull edges out into a new strip of faces. Returns the new edges. */
export function extrudeEdges(m, edges) {
  const e = edgeMap(m), map = new Map(), ne = [];
  edges.forEach(k => { const [a, b] = unkey(k); [a, b].forEach(v => { if (!map.has(v)) map.set(v, addV(m, P(m, v))); }); });
  edges.forEach(k => {
    const [a, b] = unkey(k), r = e.get(k); let fw = false; if (r) for (const fi of r.f) { const f = m.f[fi]; for (let i = 0; i < f.length; i++) if (f[i] === a && f[(i + 1) % f.length] === b) fw = true; }
    m.f.push(fw ? [b, a, map.get(a), map.get(b)] : [a, b, map.get(b), map.get(a)]); ne.push(ekey(map.get(a), map.get(b)));
  });
  return { e: ne };
}
/** shrink faces into smaller faces with a ring around them. amount is 0..1 (how far towards the middle) */
export function insetFaces(m, faces, amount, individual = true) {
  amount = Math.max(0, Math.min(0.98, amount)); const out = [];
  if (individual) {
    faces.forEach(fi => { const f = m.f[fi], c = faceCenter(m, f), q = f.map(v => addV(m, lerp(P(m, v), c, amount))); for (let i = 0; i < f.length; i++) m.f.push([f[i], f[(i + 1) % f.length], q[(i + 1) % f.length], q[i]]); m.f[fi] = q; out.push(fi); });
    return { f: out };
  }
  const sel = new Set(faces), e = edgeMap(m), map = new Map(), pull = new Map();
  faces.forEach(fi => { const f = m.f[fi], c = faceCenter(m, f); f.forEach(v => { const a = pull.get(v) || [0, 0, 0, 0]; pull.set(v, [a[0] + c[0], a[1] + c[1], a[2] + c[2], a[3] + 1]); }); });
  pull.forEach((a, v) => map.set(v, addV(m, lerp(P(m, v), [a[0] / a[3], a[1] / a[3], a[2] / a[3]], amount))));
  const ring = [];
  faces.forEach(fi => { const f = m.f[fi]; for (let i = 0; i < f.length; i++) { const a = f[i], b = f[(i + 1) % f.length], r = e.get(ekey(a, b)); if (r.f.length === 1 || r.f.some(x => !sel.has(x))) ring.push([a, b, map.get(b), map.get(a)]); } });
  faces.forEach(fi => { m.f[fi] = m.f[fi].map(v => map.get(v)); }); ring.forEach(r => m.f.push(r)); return { f: faces.slice() };
}
/** cut faces into smaller ones (every edge split `cuts` times is done by repeating) */
export function subdivide(m, faces) {
  const sel = new Set(faces || m.f.map((_, i) => i)), mids = new Map();
  const mid = (a, b) => { const k = ekey(a, b); let r = mids.get(k); if (r == null) { r = addV(m, lerp(P(m, a), P(m, b), 0.5)); mids.set(k, r); } return r; };
  const nf = [], out = [];
  m.f.forEach((f, fi) => {
    if (!sel.has(fi)) { const g = []; for (let i = 0; i < f.length; i++) { g.push(f[i]); const k = ekey(f[i], f[(i + 1) % f.length]); if (mids.has(k)) g.push(mids.get(k)); } nf.push({ f: g, late: f }); return; }
    const c = addV(m, faceCenter(m, f)), ms = f.map((v, i) => mid(v, f[(i + 1) % f.length]));
    for (let i = 0; i < f.length; i++) { out.push(nf.length); nf.push({ f: [f[i], ms[i], c, ms[(i + f.length - 1) % f.length]] }); }
  });
  // faces left alone may touch a new midpoint that was created after they were visited
  m.f = nf.map(x => { if (!x.late) return x.f; const f = x.late, g = []; for (let i = 0; i < f.length; i++) { g.push(f[i]); const k = ekey(f[i], f[(i + 1) % f.length]); if (mids.has(k)) g.push(mids.get(k)); } return g; });
  const cr = {}; Object.keys(m.cr || {}).forEach(k => { const [a, b] = unkey(k), md = mids.get(k); if (md != null) { cr[ekey(a, md)] = m.cr[k]; cr[ekey(md, b)] = m.cr[k]; } else cr[k] = m.cr[k]; }); m.cr = cr;
  return { f: out };
}
/** smooth subdivision (Catmull-Clark). Edges with a crease value stay sharp for that many levels. */
export function catmullClark(m, levels = 1) {
  for (let L = 0; L < levels; L++) {
    const n = vcount(m), e = edgeMap(m), fp = m.f.map(f => faceCenter(m, f)), cr = m.cr || {};
    const sharp = (k, r) => r.f.length < 2 || (cr[k] || 0) > 0;
    const ep = new Map(), nv = m.v.slice(), push = p => { nv.push(p[0], p[1], p[2]); return nv.length / 3 - 1; };
    // vertex points first (they use the OLD positions)
    const vf = Array.from({ length: n }, () => []), ve = Array.from({ length: n }, () => []);
    m.f.forEach((f, fi) => f.forEach(v => vf[v].push(fi))); e.forEach((r, k) => { ve[r.a].push(k); ve[r.b].push(k); });
    const newPos = new Array(n);
    for (let v = 0; v < n; v++) {
      const p = P(m, v), es = ve[v], sh = es.filter(k => sharp(k, e.get(k)));
      if (!vf[v].length) { newPos[v] = p; continue; }
      if (sh.length >= 3) { newPos[v] = p; continue; }
      if (sh.length === 2) { const o = sh.map(k => { const r = e.get(k); return P(m, r.a === v ? r.b : r.a); }); newPos[v] = [(o[0][0] + o[1][0] + 6 * p[0]) / 8, (o[0][1] + o[1][1] + 6 * p[1]) / 8, (o[0][2] + o[1][2] + 6 * p[2]) / 8]; continue; }
      const k = es.length, F = [0, 0, 0], R = [0, 0, 0];
      vf[v].forEach(fi => { F[0] += fp[fi][0]; F[1] += fp[fi][1]; F[2] += fp[fi][2]; }); F[0] /= vf[v].length; F[1] /= vf[v].length; F[2] /= vf[v].length;
      es.forEach(key => { const r = e.get(key), q = P(m, r.a === v ? r.b : r.a); R[0] += (p[0] + q[0]) / 2; R[1] += (p[1] + q[1]) / 2; R[2] += (p[2] + q[2]) / 2; }); R[0] /= k; R[1] /= k; R[2] /= k;
      newPos[v] = [(F[0] + 2 * R[0] + (k - 3) * p[0]) / k, (F[1] + 2 * R[1] + (k - 3) * p[1]) / k, (F[2] + 2 * R[2] + (k - 3) * p[2]) / k];
    }
    for (let v = 0; v < n; v++) { nv[v * 3] = newPos[v][0]; nv[v * 3 + 1] = newPos[v][1]; nv[v * 3 + 2] = newPos[v][2]; }
    e.forEach((r, k) => {
      const a = P(m, r.a), b = P(m, r.b); let p = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
      if (!sharp(k, r) && r.f.length === 2) { const f1 = fp[r.f[0]], f2 = fp[r.f[1]]; p = [(a[0] + b[0] + f1[0] + f2[0]) / 4, (a[1] + b[1] + f1[1] + f2[1]) / 4, (a[2] + b[2] + f1[2] + f2[2]) / 4]; }
      ep.set(k, push(p));
    });
    const fpi = fp.map(push), nf = [];
    m.f.forEach((f, fi) => { for (let i = 0; i < f.length; i++) { const v = f[i], nx = f[(i + 1) % f.length], pv = f[(i + f.length - 1) % f.length]; nf.push([v, ep.get(ekey(v, nx)), fpi[fi], ep.get(ekey(pv, v))]); } });
    const ncr = {}; Object.keys(cr).forEach(k => { const val = cr[k] - 1; if (val <= 0) return; const [a, b] = unkey(k), md = ep.get(k); if (md == null) return; ncr[ekey(a, md)] = val; ncr[ekey(md, b)] = val; });
    m.v = nv; m.f = nf; m.cr = ncr;
  }
  return {};
}
/** the ring of four-sided faces a loop cut would run through, starting at one edge */
export function edgeRing(m, key, e) {
  e = e || edgeMap(m); const [a0, b0] = unkey(key), ring = new Map(), quads = new Set(); if (!e.get(key)) return { ring, quads };
  ring.set(key, [a0, b0]); const queue = [[a0, b0]];
  while (queue.length) {
    const [p, q] = queue.pop(), r = e.get(ekey(p, q));
    for (const fi of r.f) {
      const f = m.f[fi]; if (f.length !== 4 || quads.has(fi)) continue; quads.add(fi);
      const ip = f.indexOf(p), iq = f.indexOf(q), fwd = f[(ip + 1) % 4] === q;
      const p2 = fwd ? f[(ip + 3) % 4] : f[(ip + 1) % 4], q2 = fwd ? f[(iq + 1) % 4] : f[(iq + 3) % 4];
      const k2 = ekey(p2, q2); if (!ring.has(k2)) { ring.set(k2, [p2, q2]); queue.push([p2, q2]); }
    }
  }
  return { ring, quads };
}
/** add edge loops across a ring of four-sided faces, starting at one edge. t is where along the edge (0..1) for one cut. */
export function loopCut(m, key, cuts = 1, t = 0.5) {
  const e = edgeMap(m); const first = e.get(key); if (!first) return { v: [] };
  const { ring, quads } = edgeRing(m, key, e);
  const ts = cuts === 1 ? [t] : Array.from({ length: cuts }, (_, i) => (i + 1) / (cuts + 1)), nv = new Map(), made = [];
  ring.forEach(([p, q], k) => { const ids = ts.map(tt => { const id = addV(m, lerp(P(m, p), P(m, q), tt)); made.push(id); return id; }); nv.set(k, { p, ids }); });
  const along = (p, q, from, ids) => (from === p ? ids : ids.slice().reverse()); // ids listed from p towards q
  const nf = [];
  m.f.forEach((f, fi) => {
    if (quads.has(fi)) {
      // the two ring edges of this quad
      const es = []; for (let i = 0; i < 4; i++) { const k = ekey(f[i], f[(i + 1) % 4]); if (ring.has(k)) es.push(i); }
      let i1 = es[0], i2 = es[1]; if (es.length > 2) { i1 = es[0]; i2 = es[2] === (es[0] + 2) % 4 ? es[2] : es[1]; if (((i1 + 2) % 4) !== i2) i2 = (i1 + 2) % 4; }
      const A0 = f[i1], A1 = f[(i1 + 1) % 4], B0 = f[(i2 + 1) % 4], B1 = f[i2]; // A0->A1 along the first edge, B0->B1 along the opposite (B0 is next to A1)
      const ea = nv.get(ekey(A0, A1)), eb = nv.get(ekey(B1, B0)); const ia = along(ea.p, 0, A0, ea.ids), ib = along(eb.p, 0, B0, eb.ids); // both listed from the A0/B1 side
      const A = [A0, ...ia, A1], B = [B0, ...ib, B1];
      for (let k = 0; k < A.length - 1; k++) nf.push([A[k], A[k + 1], B[k + 1], B[k]]);
      return;
    }
    const g = []; for (let i = 0; i < f.length; i++) { const a = f[i], b = f[(i + 1) % f.length], k = ekey(a, b); g.push(a); const r = nv.get(k); if (r) g.push(...along(r.p, 0, a, r.ids)); } nf.push(g);
  });
  m.f = nf; return { v: made };
}
export function deleteFaces(m, faces) { const s = new Set(faces); m.f = m.f.filter((_, i) => !s.has(i)); compact(m); return {}; }
export function deleteVerts(m, verts) { const s = new Set(verts); m.f = m.f.filter(f => !f.some(v => s.has(v))); compact(m); return {}; }
export function deleteEdges(m, edges) { const s = new Set(edges); m.f = m.f.filter(f => { for (let i = 0; i < f.length; i++) if (s.has(ekey(f[i], f[(i + 1) % f.length]))) return false; return true; }); compact(m); return {}; }
/** delete just the edges, joining the two faces on each side into one */
export function dissolveEdges(m, edges) {
  let alive = m.f.map(f => f.slice());
  edges.forEach(k => {
    const [a, b] = unkey(k); const hits = []; alive.forEach((f, i) => { if (!f) return; for (let j = 0; j < f.length; j++) if (ekey(f[j], f[(j + 1) % f.length]) === k) hits.push([i, j]); });
    if (hits.length !== 2 || hits[0][0] === hits[1][0]) return;
    const [i1, j1] = hits[0], [i2, j2] = hits[1], f1 = alive[i1], f2 = alive[i2]; const out = [];
    for (let s = 1; s < f1.length; s++) out.push(f1[(j1 + 1 + s - 1) % f1.length]);
    const x = f1[(j1 + 1) % f1.length]; out.length = 0; for (let s = 0; s < f1.length - 1; s++) out.push(f1[(j1 + 1 + s) % f1.length]);
    for (let s = 0; s < f2.length - 1; s++) out.push(f2[(j2 + 1 + s) % f2.length]);
    if (new Set(out).size !== out.length) return;   // joining would pinch the face (a hole in the middle): leave it
    alive[i1] = dedupeFace(out); alive[i2] = null;
  });
  m.f = alive.filter(f => f && f.length >= 3); compact(m); return {};
}
/** join vertices. mode: "center" | "first" | "last". Returns the vertex that is left. */
export function mergeVerts(m, verts, mode = "center") {
  if (verts.length < 2) return { v: verts.slice() };
  const arr = verts.slice(), keep = mode === "first" ? arr[0] : mode === "last" ? arr[arr.length - 1] : arr[0];
  let p; if (mode === "center") { p = [0, 0, 0]; arr.forEach(v => { const q = P(m, v); p = add(p, q); }); p = mul(p, 1 / arr.length); } else p = P(m, keep);
  m.v[keep * 3] = p[0]; m.v[keep * 3 + 1] = p[1]; m.v[keep * 3 + 2] = p[2]; const set = new Set(arr);
  m.f = m.f.map(f => dedupeFace(f.map(v => set.has(v) ? keep : v))).filter(f => f.length >= 3);
  const cr = {}; Object.keys(m.cr || {}).forEach(k => { const [a, b] = unkey(k), a2 = set.has(a) ? keep : a, b2 = set.has(b) ? keep : b; if (a2 !== b2) cr[ekey(a2, b2)] = m.cr[k]; }); m.cr = cr;
  const map = compact(m); return { v: [map[keep]] };
}
/** weld vertices that are closer than `dist` (all of them, or just the given ones) */
export function removeDoubles(m, dist = 1e-4, only = null) {
  const n = vcount(m), cell = Math.max(dist, 1e-9), grid = new Map(), remap = new Int32Array(n); const allow = only ? new Set(only) : null;
  const key = (x, y, z) => x + "," + y + "," + z; let merged = 0;
  for (let i = 0; i < n; i++) {
    remap[i] = i; if (allow && !allow.has(i)) continue;
    const x = m.v[i * 3], y = m.v[i * 3 + 1], z = m.v[i * 3 + 2], cx = Math.floor(x / cell), cy = Math.floor(y / cell), cz = Math.floor(z / cell); let hit = -1;
    for (let a = -1; a <= 1 && hit < 0; a++) for (let b = -1; b <= 1 && hit < 0; b++) for (let c = -1; c <= 1 && hit < 0; c++) { const l = grid.get(key(cx + a, cy + b, cz + c)); if (!l) continue; for (const j of l) if (Math.hypot(m.v[j * 3] - x, m.v[j * 3 + 1] - y, m.v[j * 3 + 2] - z) <= dist) { hit = j; break; } }
    if (hit >= 0) { remap[i] = hit; merged++; } else { const k = key(cx, cy, cz); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(i); }
  }
  if (!merged) return { merged: 0 };
  m.f = m.f.map(f => dedupeFace(f.map(v => remap[v]))).filter(f => f.length >= 3);
  const cr = {}; Object.keys(m.cr || {}).forEach(k => { const [a, b] = unkey(k); if (remap[a] !== remap[b]) cr[ekey(remap[a], remap[b])] = m.cr[k]; }); m.cr = cr; compact(m); return { merged };
}
/** make a face from loose vertices (needs at least three). The corners are put in order round their middle. */
export function fillVerts(m, verts) {
  if (verts.length < 3) return { f: [] };
  const pts = verts.map(v => P(m, v)); let c = [0, 0, 0]; pts.forEach(p => c = add(c, p)); c = mul(c, 1 / pts.length);
  let nrm = [0, 0, 0]; for (let i = 0; i < pts.length; i++) nrm = add(nrm, cross(sub(pts[i], c), sub(pts[(i + 1) % pts.length], c))); nrm = norm(nrm);
  if (len(nrm) < 1e-9) return { f: [] };
  const u = norm(sub(pts[0], c)), w = cross(nrm, u), ang = pts.map((p, i) => [Math.atan2(dot(sub(p, c), w), dot(sub(p, c), u)), verts[i]]).sort((a, b) => a[0] - b[0]);
  m.f.push(ang.map(a => a[1])); return { f: [m.f.length - 1] };
}
/** put a mirror image of everything on the other side of an axis (0=x,1=y,2=z). Vertices on the line are shared. */
export function mirror(m, axis, eps = 1e-4) {
  const n = vcount(m), map = new Int32Array(n);
  for (let i = 0; i < n; i++) { const c = m.v[i * 3 + axis]; if (Math.abs(c) <= eps) map[i] = i; else { const p = P(m, i); p[axis] = -p[axis]; map[i] = addV(m, p); } }
  const nf = []; m.f.forEach(f => { const g = f.map(v => map[v]).reverse(); nf.push(g); }); m.f = m.f.concat(nf.filter((g, i) => g.some((v, j) => v !== m.f[i][m.f[i].length - 1 - j]) || true));
  const cr = Object.assign({}, m.cr || {}); Object.keys(m.cr || {}).forEach(k => { const [a, b] = unkey(k); if (map[a] !== a || map[b] !== b) cr[ekey(map[a], map[b])] = m.cr[k]; }); m.cr = cr; return {};
}
/** thicken a surface into a shell. offset -1 grows inwards, 1 outwards, 0 both ways */
export function solidify(m, thickness, offset = -1) {
  const n = vcount(m), vn = vertexNormals(m), e = edgeMap(m), top = new Int32Array(n), bot = new Int32Array(n);
  const p0 = m.v.slice(); const used = new Uint8Array(n); m.f.forEach(f => f.forEach(v => used[v] = 1));
  for (let i = 0; i < n; i++) { if (!used[i]) continue; const p = [p0[i * 3], p0[i * 3 + 1], p0[i * 3 + 2]], nn = [vn[i * 3], vn[i * 3 + 1], vn[i * 3 + 2]]; const a = thickness * (1 + offset) / 2, b = thickness * (offset - 1) / 2; m.v[i * 3] = p[0] + nn[0] * a; m.v[i * 3 + 1] = p[1] + nn[1] * a; m.v[i * 3 + 2] = p[2] + nn[2] * a; top[i] = i; bot[i] = addV(m, [p[0] + nn[0] * b, p[1] + nn[1] * b, p[2] + nn[2] * b]); }
  const orig = m.f.map(f => f.slice()); orig.forEach(f => m.f.push(f.map(v => bot[v]).reverse()));
  e.forEach(r => { if (r.f.length !== 1) return; const f = orig[r.f[0]]; for (let i = 0; i < f.length; i++) { const a = f[i], b = f[(i + 1) % f.length]; if (ekey(a, b) === ekey(r.a, r.b)) m.f.push([b, a, bot[a], bot[b]]); } });
  return {};
}
export function array(m, count, offset) {
  const n = vcount(m), nf = m.f.length; for (let c = 1; c < count; c++) { for (let i = 0; i < n; i++) addV(m, [m.v[i * 3] + offset[0] * c, m.v[i * 3 + 1] + offset[1] * c, m.v[i * 3 + 2] + offset[2] * c]); for (let i = 0; i < nf; i++) m.f.push(m.f[i].map(v => v + n * c)); } return {};
}
export function cutIntoTriangles(m) { m.f = triangulate(m, true); return {}; }
export function setCrease(m, edges, level) { m.cr = m.cr || {}; edges.forEach(k => { if (level > 0) m.cr[k] = level; else delete m.cr[k]; }); }
/** relax vertices towards the middle of their neighbours */
export function smoothVerts(m, verts, amount = 0.5, passes = 1) {
  const nb = vertNeighbours(m), set = verts || Array.from({ length: vcount(m) }, (_, i) => i);
  for (let s = 0; s < passes; s++) { const np = new Map(); set.forEach(v => { if (!nb[v].size) return; let c = [0, 0, 0]; nb[v].forEach(u => c = add(c, P(m, u))); c = mul(c, 1 / nb[v].size); np.set(v, lerp(P(m, v), c, amount)); }); np.forEach((p, v) => { m.v[v * 3] = p[0]; m.v[v * 3 + 1] = p[1]; m.v[v * 3 + 2] = p[2]; }); }
  return {};
}
/** make fewer, bigger triangles: vertices that fall in the same box of a grid are joined */
export function decimate(m, ratio) {
  const t = triangulate(m); Object.assign(m, t); const n = vcount(m); if (n < 8) return {};
  const { lo, hi } = bounds(m); const size = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) || 1; let cells = Math.max(4, Math.round(Math.cbrt(n * ratio) * 1.5)), best = null;
  for (let it = 0; it < 8; it++) {
    const cs = size / cells, map = new Map(), remap = new Int32Array(n), pos = []; let k = 0;
    for (let i = 0; i < n; i++) { const key = [0, 1, 2].map(a => Math.floor((m.v[i * 3 + a] - lo[a]) / cs)).join(","); let r = map.get(key); if (!r) { r = { id: k++, s: [0, 0, 0], c: 0 }; map.set(key, r); } r.s[0] += m.v[i * 3]; r.s[1] += m.v[i * 3 + 1]; r.s[2] += m.v[i * 3 + 2]; r.c++; remap[i] = r.id; }
    best = { remap, map, k }; if (k > n * ratio * 1.15) cells = Math.max(2, Math.floor(cells * 0.85)); else if (k < n * ratio * 0.85) cells = Math.ceil(cells * 1.15); else break;
  }
  const nv = new Array(best.k * 3); best.map.forEach(r => { nv[r.id * 3] = r.s[0] / r.c; nv[r.id * 3 + 1] = r.s[1] / r.c; nv[r.id * 3 + 2] = r.s[2] / r.c; });
  const seen = new Set(), nf = []; m.f.forEach(f => { const g = f.map(v => best.remap[v]); if (g[0] === g[1] || g[1] === g[2] || g[0] === g[2]) return; const key = g.slice().sort().join("_"); if (seen.has(key)) return; seen.add(key); nf.push(g); });
  m.v = nv; m.f = nf; m.cr = {}; return {};
}

// ------------------------------------------------------------------ the final shape: modifiers, then triangles for drawing
/** the mesh as it is drawn: array, mirror, solidify and smooth subdivision applied (the stored mesh is not changed) */
export const MODS = {
  mirror: { title: "Mirror", d: { axis: 0 } }, array: { title: "Array (copies)", d: { count: 3, offset: [1, 0, 0] } },
  solidify: { title: "Solidify (thickness)", d: { thickness: 0.1, offset: -1 } }, subsurf: { title: "Subdivision (smooth)", d: { levels: 1 } },
  bevel: { title: "Bevel (sharp edges)", d: { width: 0.05, segments: 2, angle: 35 } }, smooth: { title: "Smooth points", d: { amount: 0.5, passes: 2 } },
  displace: { title: "Displace (noise)", d: { strength: 0.1, scale: 3, seed: 1 } }, decimate: { title: "Decimate (fewer faces)", d: { ratio: 0.5 } },
  triangulate: { title: "Triangulate", d: {} }, wave: { title: "Wave", d: { strength: 0.1, length: 1, axis: 1 } }, twist: { title: "Twist", d: { degrees: 90, axis: 1 } }, taper: { title: "Taper", d: { amount: 0.5, axis: 1 } },
};
/** the old fixed modifier fields as a stack (so older projects open the same) */
export function modsOf(src) {
  if (src.mods) return src.mods; const o = [];
  if (src.array && src.array.count > 1) o.push({ t: "array", on: true, count: src.array.count, offset: src.array.offset || [1, 0, 0] });
  if (src.mirror) src.mirror.forEach((on, ax) => { if (on) o.push({ t: "mirror", on: true, axis: ax }); });
  if (src.solidify) o.push({ t: "solidify", on: true, thickness: src.solidify, offset: src.solidifyOffset != null ? src.solidifyOffset : -1 });
  if (src.subsurf > 0) o.push({ t: "subsurf", on: true, levels: src.subsurf });
  return o;
}
const hash3 = (x, y, z, s) => { let h = Math.sin(x * 127.1 + y * 311.7 + z * 74.7 + s * 19.3) * 43758.5453; return h - Math.floor(h); };
function vnoise3(x, y, z, s) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), xf = x - xi, yf = y - yi, zf = z - zi, f = t => t * t * (3 - 2 * t), u = f(xf), v = f(yf), w = f(zf), L = (a, b, t) => a + (b - a) * t;
  const c = (i, j, k) => hash3(xi + i, yi + j, zi + k, s);
  return L(L(L(c(0, 0, 0), c(1, 0, 0), u), L(c(0, 1, 0), c(1, 1, 0), u), v), L(L(c(0, 0, 1), c(1, 0, 1), u), L(c(0, 1, 1), c(1, 1, 1), u), v), w) * 2 - 1;
}
export function applyMod(m, md) {
  const ax = k => Math.max(0, Math.min(2, Math.round(md.axis != null ? md.axis : 1)));
  switch (md.t) {
    case "mirror": case "array": case "solidify": case "subsurf": {
      const tmp = clone(m); tmp.mirror = md.t === "mirror" ? [0, 1, 2].map(i => i === ax()) : null;
      tmp.array = md.t === "array" ? { count: md.count, offset: md.offset } : null; tmp.solidify = md.t === "solidify" ? md.thickness : 0; tmp.solidifyOffset = md.offset; tmp.subsurf = md.t === "subsurf" ? md.levels : 0;
      return evaluateLegacy(tmp); }
    case "bevel": { const c = clone(m); delete c.uv; delete c.col; delete c.w; const e = edgeMap(c), lim = Math.cos((md.angle || 35) * Math.PI / 180), keys = []; e.forEach((r, k) => { if (r.f.length !== 2) return; const a = faceNormal(c, c.f[r.f[0]]), b = faceNormal(c, c.f[r.f[1]]); if (dot(a, b) < lim) keys.push(k); }); if (keys.length) bevelEdges(c, keys, md.width, md.segments); return c; }
    case "smooth": { const c = clone(m); smoothVerts(c, null, md.amount, Math.min(20, md.passes)); return c; }
    case "displace": { const c = clone(m), vn = vertexNormals(c), n = vcount(c), k = md.scale || 1; for (let i = 0; i < n; i++) { const d = vnoise3(c.v[i * 3] * k, c.v[i * 3 + 1] * k, c.v[i * 3 + 2] * k, md.seed || 1) * md.strength; for (let a = 0; a < 3; a++) c.v[i * 3 + a] += vn[i * 3 + a] * d; } return c; }
    case "decimate": { const c = clone(m); delete c.uv; delete c.col; delete c.w; decimate(c, Math.max(0.02, Math.min(1, md.ratio))); return c; }
    case "triangulate": { const c = clone(m); cutIntoTriangles(c); return c; }
    case "wave": { const c = clone(m), a = ax(), o1 = (a + 1) % 3; for (let i = 0; i < vcount(c); i++) c.v[i * 3 + a] += Math.sin(c.v[i * 3 + o1] * 6.2832 / (md.length || 1)) * md.strength; return c; }
    case "twist": { const c = clone(m), a = ax(), p = (a + 1) % 3, q = (a + 2) % 3, d = (md.degrees || 0) * Math.PI / 180; for (let i = 0; i < vcount(c); i++) { const t = c.v[i * 3 + a] * d, x = c.v[i * 3 + p], y = c.v[i * 3 + q]; c.v[i * 3 + p] = x * Math.cos(t) - y * Math.sin(t); c.v[i * 3 + q] = x * Math.sin(t) + y * Math.cos(t); } return c; }
    case "taper": { const c = clone(m), a = ax(), p = (a + 1) % 3, q = (a + 2) % 3, { lo, hi } = bounds(c), span = hi[a] - lo[a] || 1; for (let i = 0; i < vcount(c); i++) { const t = (c.v[i * 3 + a] - lo[a]) / span, k = 1 - md.amount * t; c.v[i * 3 + p] *= k; c.v[i * 3 + q] *= k; } return c; }
  }
  return m;
}
export function evaluate(src) {
  if (!src.mods || !src.mods.length) return evaluateLegacy(src);
  let m = src, any = false; for (const md of src.mods) { if (md.on === false) continue; const r = applyMod(m, md); if (r !== m) { m = r; any = true; } if (vcount(m) > 600000) break; }
  return any ? m : src;
}
function evaluateLegacy(src) {
  const needs = (src.array && src.array.count > 1) || (src.mirror && src.mirror.some(Boolean)) || src.solidify || src.subsurf;
  if (!needs) return src; const m = clone(src), hasA = !!(m.uv || m.col || m.w);
  if (src.array && src.array.count > 1) { const n0 = vcount(m), f0 = m.f.length, cnt = Math.min(64, src.array.count); array(m, cnt, src.array.offset || [1, 0, 0]); if (hasA) { for (let c = 1; c < cnt; c++) { for (let i = 0; i < n0; i++) { if (m.col) for (let k = 0; k < 3; k++) m.col[(n0 * c + i) * 3 + k] = m.col[i * 3 + k]; if (m.w) m.w[n0 * c + i] = m.w[i]; } if (m.uv) for (let i = 0; i < f0; i++) m.uv.push(m.uv[i].slice()); } } }
  if (src.mirror) src.mirror.forEach((on, ax) => { if (on) {
    const n0 = vcount(m), f0 = m.f.length; mirror(m, ax);
    if (hasA) { let id = n0; for (let i = 0; i < n0; i++) { if (Math.abs(m.v[i * 3 + ax]) > 1e-4) { if (m.col) for (let k = 0; k < 3; k++) m.col[id * 3 + k] = m.col[i * 3 + k]; if (m.w) m.w[id] = m.w[i]; id++; } } if (m.uv) for (let i = 0; i < f0; i++) { const u = m.uv[i], r = []; for (let j = u.length / 2 - 1; j >= 0; j--) r.push(u[j * 2], u[j * 2 + 1]); m.uv.push(r); } }
  } });
  if (src.solidify || src.subsurf > 0) { const keep = hasA ? { v: m.v.slice(), f: m.f.map(f => f.slice()), uv: m.uv, col: m.col, w: m.w } : null;
    if (src.solidify) solidify(m, src.solidify, src.solidifyOffset != null ? src.solidifyOffset : -1);
    if (src.subsurf > 0 && m.f.length * Math.pow(4, src.subsurf) < 400000) catmullClark(m, Math.min(4, src.subsurf));
    if (keep) transferAttrs(keep, m, { twoSided: !!src.solidify }); }
  return m;
}
// ------------------------------------------------------------------ extra data carried on a mesh: uv (per face corner), col (per point colour), w (per point bone weights)
const attrHash = m => { let h = m.f.length * 31 + m.v.length; m.f.forEach(f => { h = (h * 33 + f.length) | 0; f.forEach(v => { h = (h * 31 + v) | 0; }); }); return h; };
export function attrSnapshot(m) { return (m.uv || m.col || m.w) ? { v: m.v.slice(), f: m.f.map(f => f.slice()), uv: m.uv, col: m.col, w: m.w, h: attrHash(m) } : null; }
/** after an edit changed the faces: fill uv / col / w of the new mesh from the old one by looking at what lies nearest */
export function transferAttrs(old, m, opt = {}) {
  if (!old) return; if (old.h != null && old.h === attrHash(m)) return;       // same faces: nothing to carry over
  const nv = vcount(m), ov = old.v.length / 3;
  const grid = (pts, n, cell) => { const g = new Map(), key = (x, y, z) => x + "," + y + "," + z; for (let i = 0; i < n; i++) { const k = key(Math.floor(pts[i * 3] / cell), Math.floor(pts[i * 3 + 1] / cell), Math.floor(pts[i * 3 + 2] / cell)); (g.get(k) || g.set(k, []).get(k)).push(i); } return { g, cell, key }; };
  const near = (G, pts, q, score, ring = 2) => { let best = -1, bs = 1e30; const cx = Math.floor(q[0] / G.cell), cy = Math.floor(q[1] / G.cell), cz = Math.floor(q[2] / G.cell);
    for (let r = 0; r <= ring && best < 0; r++) for (let x = -r; x <= r; x++) for (let y = -r; y <= r; y++) for (let z = -r; z <= r; z++) { if (Math.max(Math.abs(x), Math.abs(y), Math.abs(z)) !== r) continue; const l = G.g.get(G.key(cx + x, cy + y, cz + z)); if (l) for (const i of l) { const s = score(i); if (s < bs) { bs = s; best = i; } } }
    return best; };
  const bb = (() => { let lo = [1e30, 1e30, 1e30], hi = [-1e30, -1e30, -1e30]; for (let i = 0; i < old.v.length; i += 3) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], old.v[i + k]); hi[k] = Math.max(hi[k], old.v[i + k]); } return Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) || 1; })();
  const cell = Math.max(bb / 24, bb / Math.max(4, Math.cbrt(ov) * 1.2));
  // points
  if (old.col || old.w) { const G = grid(old.v, ov, cell); const col = old.col ? new Array(nv * 3) : null, w = old.w ? new Array(nv) : null;
    for (let i = 0; i < nv; i++) { const q = [m.v[i * 3], m.v[i * 3 + 1], m.v[i * 3 + 2]]; let j = near(G, old.v, q, k => (old.v[k * 3] - q[0]) ** 2 + (old.v[k * 3 + 1] - q[1]) ** 2 + (old.v[k * 3 + 2] - q[2]) ** 2, 3); if (j < 0) { j = 0; }
      if (col) { col[i * 3] = old.col[j * 3]; col[i * 3 + 1] = old.col[j * 3 + 1]; col[i * 3 + 2] = old.col[j * 3 + 2]; } if (w) w[i] = old.w[j]; }
    if (col) m.col = col; if (w) m.w = w; }
  // face corners
  if (old.uv) {
    const fc = old.f.map(f => { let c = [0, 0, 0]; f.forEach(v => { c[0] += old.v[v * 3] / f.length; c[1] += old.v[v * 3 + 1] / f.length; c[2] += old.v[v * 3 + 2] / f.length; }); return c; }), fcf = new Float64Array(fc.length * 3); fc.forEach((c, i) => { fcf[i * 3] = c[0]; fcf[i * 3 + 1] = c[1]; fcf[i * 3 + 2] = c[2]; });
    const om = { v: old.v, f: old.f }, fn = old.f.map(f => faceNormal(om, f)), G = grid(fcf, fc.length, cell), uv = [];
    const fit = fi => { const f = old.f[fi], u = old.uv[fi]; if (!u) return null; const p0 = P(om, f[0]); let best = null, ba = 1e-14; for (let i = 1; i + 1 < f.length; i++) { const e1 = sub(P(om, f[i]), p0), e2 = sub(P(om, f[i + 1]), p0), a = len(cross(e1, e2)); if (a > ba) { ba = a; best = [i, i + 1, e1, e2]; } } if (!best) return null;
      const [i1, i2, e1, e2] = best, a11 = dot(e1, e1), a12 = dot(e1, e2), a22 = dot(e2, e2), det = a11 * a22 - a12 * a12, du1 = [u[i1 * 2] - u[0], u[i1 * 2 + 1] - u[1]], du2 = [u[i2 * 2] - u[0], u[i2 * 2 + 1] - u[1]];
      return { p0, e1, e2, a11, a12, a22, det, u0: [u[0], u[1]], du1, du2, area: ba / 2 }; };
    const cache = new Map(), getFit = fi => { let c = cache.get(fi); if (c === undefined) { c = fit(fi); cache.set(fi, c); } return c; };
    m.f.forEach(f => {
      const cen = [0, 0, 0]; f.forEach(v => { cen[0] += m.v[v * 3] / f.length; cen[1] += m.v[v * 3 + 1] / f.length; cen[2] += m.v[v * 3 + 2] / f.length; }); const n = faceNormal(m, f);
      let j = near(G, fcf, cen, k => Math.sqrt((fcf[k * 3] - cen[0]) ** 2 + (fcf[k * 3 + 1] - cen[1]) ** 2 + (fcf[k * 3 + 2] - cen[2]) ** 2) * (2.2 - (opt.twoSided ? Math.abs(dot(n, fn[k])) : dot(n, fn[k]))), 3);
      if (j < 0) { let bs = 1e30; for (let k = 0; k < fc.length; k++) { const s = (fcf[k * 3] - cen[0]) ** 2 + (fcf[k * 3 + 1] - cen[1]) ** 2 + (fcf[k * 3 + 2] - cen[2]) ** 2; if (s < bs) { bs = s; j = k; } } }
      const F = getFit(j), out = []; const nd = j >= 0 ? dot(n, fn[j]) : 0, flat = F && (opt.twoSided ? Math.abs(nd) : nd) > 0.5;
      f.forEach(v => { const q = [m.v[v * 3], m.v[v * 3 + 1], m.v[v * 3 + 2]];
        if (F && flat && Math.abs(F.det) > 1e-20) { const d = sub(q, F.p0), b1 = dot(d, F.e1), b2 = dot(d, F.e2), a = (b1 * F.a22 - b2 * F.a12) / F.det, b = (b2 * F.a11 - b1 * F.a12) / F.det; out.push(F.u0[0] + a * F.du1[0] + b * F.du2[0], F.u0[1] + a * F.du1[1] + b * F.du2[1]); }
        else { // a wall that has no flat neighbour: project along its own main axis at the neighbour's texel size
          const ax = dominant(n), s = F ? Math.sqrt(Math.max(1e-12, Math.abs(F.du1[0] * F.du2[1] - F.du1[1] * F.du2[0]) / Math.max(1e-12, F.area * 2))) : 1; const U = F ? F.u0 : [0, 0]; out.push(U[0] + (ax === 0 ? q[2] : q[0]) * s, U[1] + (ax === 1 ? q[2] : q[1]) * s); } });
      uv.push(out); });
    m.uv = uv;
  }
}
/** flat arrays ready for a GPU: positions, normals (smooth up to `angle` degrees), uvs, indices */
export function buffers(src, angle = 35) {
  const m = evaluate(src), tris = [], owner = []; const colSrc = src.disp && src.disp.length >= m.v.length ? src.disp : m.col; const FN = m.f.map(f => faceNormal(m, f));
  m.f.forEach((f, fi) => { const t = triangulate({ v: m.v, f: [f] }, true); t.forEach(x => { tris.push(x); owner.push(fi); }); });
  const vf = vertFaces(m), cosA = Math.cos(Math.min(180, Math.max(0, angle)) * Math.PI / 180), pos = [], nor = [], uv = [], idx = [];
  const cornerCache = new Map();
  const cornerNormal = (fi, v) => {
    const key = fi * 1 + "_" + v; let c = cornerCache.get(key); if (c) return c;
    if (angle <= 0) c = FN[fi]; else { let x = 0, y = 0, z = 0; const n0 = FN[fi]; vf[v].forEach(gi => { const g = FN[gi]; if (dot(n0, g) >= cosA - 1e-6) { const w = faceArea(m, m.f[gi]); x += g[0] * w; y += g[1] * w; z += g[2] * w; } }); c = norm([x, y, z]); if (!isFinite(c[0])) c = n0; }
    cornerCache.set(key, c); return c;
  };
  const made = new Map(), col = [], sidx = [], swt = [], hasU = !!(m.uv && m.uv.length === m.f.length), hasC = !!(colSrc && colSrc.length >= m.v.length), hasW = !!(m.w && m.w.length);
  tris.forEach((t, ti) => {
    const fi = owner[ti], ids = t.map(v => {
      const cn = cornerNormal(fi, v), ci = hasU ? m.f[fi].indexOf(v) : 0, U = hasU ? m.uv[fi] : null, key = v + "|" + cn[0].toFixed(3) + "," + cn[1].toFixed(3) + "," + cn[2].toFixed(3) + "|" + (hasU ? U[ci * 2].toFixed(5) + "," + U[ci * 2 + 1].toFixed(5) : dominant(FN[fi])); let id = made.get(key);
      if (id == null) { id = pos.length / 3; made.set(key, id); pos.push(m.v[v * 3], m.v[v * 3 + 1], m.v[v * 3 + 2]); nor.push(cn[0], cn[1], cn[2]);
        if (hasU) uv.push(U[ci * 2], U[ci * 2 + 1]); else { const ax = dominant(FN[fi]); uv.push(ax === 0 ? m.v[v * 3 + 2] : m.v[v * 3], ax === 1 ? m.v[v * 3 + 2] : m.v[v * 3 + 1]); }
        if (hasC) col.push(colSrc[v * 3], colSrc[v * 3 + 1], colSrc[v * 3 + 2]);
        if (hasW) { const w = (m.w[v] || []).slice(); const a = [0, 0, 0, 0], q = [0, 0, 0, 0]; for (let k = 0; k < 4 && k * 2 < w.length; k++) { a[k] = w[k * 2]; q[k] = w[k * 2 + 1]; } sidx.push(...a); swt.push(...q); } }
      return id;
    }); idx.push(ids[0], ids[1], ids[2]);
  });
  const out = { pos: new Float32Array(pos), nor: new Float32Array(nor), uv: new Float32Array(uv), idx: new Uint32Array(idx), tris: tris.length };
  if (hasC) out.col = new Float32Array(col); if (hasW) { out.skinIndex = new Uint16Array(sidx); out.skinWeight = new Float32Array(swt); } return out;
}
function dominant(n) { const a = Math.abs(n[0]), b = Math.abs(n[1]), c = Math.abs(n[2]); return a >= b && a >= c ? 0 : b >= c ? 1 : 2; }

/** an editable mesh describing one of the basic shapes (same size as the plain shape) */
export function fromPrimitive(type) {
  const m = ({ cube: () => cube(), plane: () => plane(1, 1, 1, 1), sphere: () => uvSphere(48, 24), cylinder: () => cylinder(48, 1), cone: () => cone(48), torus: () => torus(48, 20) }[type] || (() => cube()))();
  return { v: m.v, f: m.f, cr: {}, smooth: type === "cube" || type === "plane" ? 35 : 60, mirror: [false, false, false], subsurf: 0, solidify: 0, solidifyOffset: -1, rev: 1 };
}
export function newMeshData(m) { return { v: m.v, f: m.f, cr: m.cr || {}, smooth: 35, mirror: [false, false, false], subsurf: 0, solidify: 0, solidifyOffset: -1, rev: 1 }; }

/** all edges that continue straight on from one edge through four-way corners (an edge loop) */
export function edgeLoop(m, key, e) {
  e = e || edgeMap(m); const out = new Set([key]); if (!e.get(key)) return out;
  const nb = vertNeighbours(m), [a, b] = unkey(key);
  const go = (from, v) => {
    let guard = 0;
    while (guard++ < 100000) {
      if (nb[v].size !== 4) return; const cur = e.get(ekey(from, v)); const fs = new Set(cur.f); let next = -1, count = 0;
      nb[v].forEach(w => { if (w === from) return; const r = e.get(ekey(v, w)); if (!r.f.some(x => fs.has(x))) { next = w; count++; } });
      if (count !== 1) return; const k = ekey(v, next); if (out.has(k)) return; out.add(k); from = v; v = next;
    }
  };
  go(a, b); go(b, a); return out;
}

// ================================================================== more tools: bevel, bridge, knife, spin, remesh, cleanup
const unit = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
/** Round or chamfer edges. width = how wide the new strip is, segments = how many steps (1 = flat chamfer), roundness 0..1 (0 flat, 1 round). Returns the strip faces. */
export function bevelEdges(m, edges, width = 0.1, segments = 1, roundness = 1) {
  const e = edgeMap(m), sel = new Set(edges.filter(k => { const r = e.get(k); return r && r.f.length === 2; })); segments = Math.max(1, Math.min(16, Math.round(segments)));
  if (!sel.size) return { f: [] };
  const edgeVert = new Map(), cornerV = new Map(); // ("E",v,x) -> {v id}; (f,i) -> id
  const dirTo = (v, x) => unit(sub(P(m, x), P(m, v))), lenOf = (v, x) => len(sub(P(m, x), P(m, v)));
  const cornerInfo = (fi, i) => { const f = m.f[fi], n = f.length, v = f[i], pv = f[(i + n - 1) % n], nx = f[(i + 1) % n]; return { v, pv, nx, sp: sel.has(ekey(pv, v)), sn: sel.has(ekey(v, nx)) }; };
  const onEdge = (v, x, d) => { const k = v + ">" + x; let r = edgeVert.get(k); if (!r) { r = { v, x, d: 0, n: 0, id: -1 }; edgeVert.set(k, r); } r.d += d; r.n++; };
  m.f.forEach((f, fi) => f.forEach((_, i) => {
    const c = cornerInfo(fi, i); if (!c.sp && !c.sn) return; const up = dirTo(c.v, c.pv), un = dirTo(c.v, c.nx), sinT = Math.max(0.2, len(cross(up, un)));
    if (c.sp && c.sn) { const p = add(P(m, c.v), mul(add(up, un), width / sinT)); cornerV.set(fi + ":" + i, addV(m, p)); }
    else if (c.sp) onEdge(c.v, c.nx, Math.min(width / sinT, lenOf(c.v, c.nx) * 0.49)); else onEdge(c.v, c.pv, Math.min(width / sinT, lenOf(c.v, c.pv) * 0.49));
  }));
  edgeVert.forEach(r => { r.id = addV(m, add(P(m, r.v), mul(dirTo(r.v, r.x), r.d / r.n))); });
  const EV = (v, x) => { const r = edgeVert.get(v + ">" + x); return r ? r.id : -1; };
  const corner = (fi, i) => {
    const c = cornerInfo(fi, i); if (c.sp && c.sn) return [cornerV.get(fi + ":" + i)]; if (c.sp) return [EV(c.v, c.nx)]; if (c.sn) return [EV(c.v, c.pv)];
    const a = EV(c.v, c.pv), b = EV(c.v, c.nx); const out = []; if (a >= 0) out.push(a); if (!(a >= 0 && b >= 0)) out.push(c.v); if (b >= 0) out.push(b); return out;
  };
  const cornerOf = [], newFaces = []; m.f.forEach((f, fi) => { cornerOf[fi] = f.map((_, i) => corner(fi, i)); });
  m.f.forEach((f, fi) => { newFaces[fi] = dedupeFace([].concat(...cornerOf[fi])); });
  // the strips along each selected edge
  const strips = [], prof = (A1, A2, a) => { const out = []; if (segments === 1) return out; const mid = lerp(P(m, A1), P(m, A2), 0.5), C = lerp(mid, P(m, a), roundness), p1 = P(m, A1), p2 = P(m, A2); for (let s = 1; s < segments; s++) { const t = s / segments, q = [0, 1, 2].map(k => (1 - t) * (1 - t) * p1[k] + 2 * t * (1 - t) * C[k] + t * t * p2[k]); out.push(addV(m, q)); } return out; };
  const chain = new Map(); // "v|f1|f2" -> chain from the f1 side to the f2 side
  sel.forEach(k => {
    const r = e.get(k), [a, b] = [r.a, r.b]; let f1 = -1, f2 = -1;
    r.f.forEach(fi => { const f = m.f[fi]; for (let i = 0; i < f.length; i++) if (f[i] === a && f[(i + 1) % f.length] === b) f1 = fi; else if (f[i] === b && f[(i + 1) % f.length] === a) f2 = fi; });
    if (f1 < 0 || f2 < 0) return;
    const idx = (fi, v) => m.f[fi].indexOf(v), A1 = cornerOf[f1][idx(f1, a)][0], B1 = cornerOf[f1][idx(f1, b)][0], A2 = cornerOf[f2][idx(f2, a)][0], B2 = cornerOf[f2][idx(f2, b)][0];
    const ca = [A1, ...prof(A1, A2, a), A2], cb = [B1, ...prof(B1, B2, b), B2]; chain.set(a + "|" + k, ca); chain.set(b + "|" + k, cb);
    for (let s = 0; s < ca.length - 1; s++) strips.push([cb[s], ca[s], ca[s + 1], cb[s + 1]]);
  });
  // the patches where bevelled edges meet
  const vfaces = vertFaces(m), patches = []; const touched = new Set(); sel.forEach(k => unkey(k).forEach(v => touched.add(v)));
  touched.forEach(v => {
    const fs = vfaces[v]; if (fs.length < 2) return; const used = new Set(), seq = [];
    const corners = fi => { const i = m.f[fi].indexOf(v); return { fi, i }; };
    let cur = fs[0], guard = 0, closed = false; const startFace = cur;
    while (guard++ < 64) {
      used.add(cur); const { i } = corners(cur), L = cornerOf[cur][i], f = m.f[cur], nx = f[(i + 1) % f.length]; seq.push({ L, edge: ekey(v, nx) });
      const r = e.get(ekey(v, nx)), other = r.f.find(x => x !== cur && m.f[x].includes(v)); if (other == null) break; if (other === startFace) { closed = true; break; } if (used.has(other)) break; cur = other;
    }
    if (!closed) return; const poly = [];
    seq.forEach((s, j) => { s.L.forEach(x => poly.push(x)); if (sel.has(s.edge)) { const ch = chain.get(v + "|" + s.edge); if (ch) { const c1 = ch.slice(1, -1); /* direction: from this face's side to the next face's side */ const fwd = ch[0] === s.L[s.L.length - 1]; (fwd ? c1 : c1.slice().reverse()).forEach(x => poly.push(x)); } } });
    const pf = dedupeFace(poly); if (pf.length >= 3 && pf.some(x => touchedSelf(x))) patches.push(pf);
    function touchedSelf() { return true; }
  });
  // orient patches outward using the vertex normals
  const nrm = vertexNormals({ v: m.v, f: m.f }); patches.forEach((pf, i) => { const q = { v: m.v, f: [pf] }, n = faceNormal(q, pf), c = faceCenter(q, pf); let best = pf[0], bd = 1e9; pf.forEach(x => { const d = len(sub(P(m, x), c)); if (d < bd) { bd = d; best = x; } }); let ok = 0, tot = 0; for (const x of pf) { const orig = nearestOrig(x); tot++; if (dot(n, orig) > 0) ok++; } if (ok < tot / 2) pf.reverse(); });
  function nearestOrig(x) { const p = P(m, x); let bi = 0, bd = 1e18; for (const v of touched) { const d = len(sub(P(m, v), p)); if (d < bd) { bd = d; bi = v; } } return [nrm[bi * 3], nrm[bi * 3 + 1], nrm[bi * 3 + 2]]; }
  const first = newFaces.length; m.f = newFaces.filter(f => f.length >= 3); const sf = m.f.length; strips.forEach(s => m.f.push(s)); patches.forEach(s => m.f.push(s));
  compact(m); return { f: Array.from({ length: strips.length }, (_, i) => sf + i) };
}

/** join two loops of edges with a band of faces. keys: the selected edges (two separate loops). */
export function bridgeLoops(m, keys) {
  const adj = new Map(); keys.forEach(k => { const [a, b] = unkey(k); (adj.get(a) || adj.set(a, []).get(a)).push(b); (adj.get(b) || adj.set(b, []).get(b)).push(a); });
  const seen = new Set(), loops = [];
  adj.forEach((_, s) => { if (seen.has(s)) return; const path = [s]; seen.add(s); let cur = s, prev = -1; for (;;) { const nx = (adj.get(cur) || []).find(x => x !== prev && !seen.has(x)); if (nx == null) break; path.push(nx); seen.add(nx); prev = cur; cur = nx; } loops.push({ path, closed: (adj.get(cur) || []).includes(s) && path.length > 2 }); });
  if (loops.length !== 2) return { f: [], error: "Select exactly two separate loops of edges." };
  let [A, B] = loops.map(l => l.path); const closed = loops[0].closed && loops[1].closed;
  // face the loops the same way, then find the best starting match
  const ctr = L => { let c = [0, 0, 0]; L.forEach(i => c = add(c, P(m, i))); return mul(c, 1 / L.length); };
  const ca = ctr(A), cb = ctr(B), axis = unit(sub(cb, ca)); const turn = L => { const c = ctr(L); let n = [0, 0, 0]; for (let i = 0; i < L.length; i++) n = add(n, cross(sub(P(m, L[i]), c), sub(P(m, L[(i + 1) % L.length]), c))); return dot(n, axis); };
  if (turn(A) * turn(B) < 0) B = B.slice().reverse();
  let best = 0, bd = 1e18; if (closed) for (let s = 0; s < B.length; s++) { let d = 0; for (let i = 0; i < A.length; i++) d += len(sub(P(m, A[i]), P(m, B[Math.round(i * B.length / A.length + s) % B.length]))); if (d < bd) { bd = d; best = s; } } else { const d0 = len(sub(P(m, A[0]), P(m, B[0]))) + len(sub(P(m, A[A.length - 1]), P(m, B[B.length - 1]))), d1 = len(sub(P(m, A[0]), P(m, B[B.length - 1]))) + len(sub(P(m, A[A.length - 1]), P(m, B[0]))); if (d1 < d0) B = B.slice().reverse(); }
  if (closed && best) B = B.slice(best).concat(B.slice(0, best));
  const out = [], n1 = A.length, n2 = B.length, steps = closed ? Math.max(n1, n2) : Math.max(n1, n2) - 1; let i = 0, j = 0;
  const na = closed ? n1 : n1 - 1, nb = closed ? n2 : n2 - 1; while (i < na || j < nb) {
    const a0 = A[i % n1], a1 = A[(i + 1) % n1], b0 = B[j % n2], b1 = B[(j + 1) % n2], ra = i / na, rb = j / nb;
    if (i < na && j < nb && Math.abs((i + 1) / na - (j + 1) / nb) <= Math.abs((i + 1) / na - j / nb) && Math.abs((i + 1) / na - (j + 1) / nb) <= Math.abs(i / na - (j + 1) / nb)) { out.push([a0, a1, b1, b0]); i++; j++; }
    else if (i < na && (j >= nb || (i + 1) / na - j / nb < i / na + 0 - (j + 1) / nb + 2 * 0 && true) && ra <= rb) { out.push([a0, a1, b0]); i++; }
    else if (j < nb) { out.push([a0, b1, b0]); j++; } else { out.push([a0, a1, b0]); i++; }
  }
  const s = m.f.length; out.forEach(f => m.f.push(f)); return { f: out.map((_, k) => s + k) };
}
/** cut the whole mesh with a plane (point + normal). Returns the new vertices along the cut. */
export function knifePlane(m, point, normal, eps = 1e-6) {
  const n = unit(normal), side = i => dot(sub(P(m, i), point), n), made = new Map(), cutV = new Set();
  const nv = vcount(m); const sd = new Array(nv); for (let i = 0; i < nv; i++) { sd[i] = side(i); if (Math.abs(sd[i]) < eps) { sd[i] = 0; cutV.add(i); } }
  const cross2 = (a, b) => { const k = ekey(a, b); let r = made.get(k); if (r == null) { const t = sd[a] / (sd[a] - sd[b]); r = addV(m, lerp(P(m, a), P(m, b), t)); made.set(k, r); cutV.add(r); sd[r] = 0; } return r; };
  const nf = []; let work = m.f.map(f => f.slice());
  for (const f0 of work) {
    const stack = [f0];
    while (stack.length) {
      const f = stack.pop(); if (f.length < 3) continue;
      // ring with the crossing points inserted
      const ring = []; for (let i = 0; i < f.length; i++) { const a = f[i], b = f[(i + 1) % f.length]; ring.push(a); if (sd[a] * sd[b] < 0) ring.push(cross2(a, b)); }
      const on = []; ring.forEach((v, i) => { if (sd[v] === 0 && !(sd[ring[(i + ring.length - 1) % ring.length]] === 0 && sd[ring[(i + 1) % ring.length]] === 0 && false)) on.push(i); });
      const hasPos = ring.some(v => sd[v] > 0), hasNeg = ring.some(v => sd[v] < 0);
      if (!hasPos || !hasNeg || on.length < 2) { nf.push(ring); continue; }
      if (on.length > 2) { // concave: cut it into triangles first
        const tri = triangulate({ v: m.v, f: [ring] }, true); if (tri.length > 1) { tri.forEach(t => stack.push(t)); continue; } nf.push(ring); continue; }
      const [i, j] = on; if (j - i < 2 || (i + ring.length - j) < 2) { nf.push(ring); continue; } // already next to each other
      nf.push(ring.slice(i, j + 1)); nf.push(ring.slice(j).concat(ring.slice(0, i + 1)));
    }
  }
  m.f = nf; return { v: [...cutV] };
}
/** lathe: spin the selected edges round an axis. axis: 0,1,2 through `center`. Returns the new faces. */
export function spin(m, edges, axis, center, angleDeg = 360, steps = 16) {
  const verts = new Set(); edges.forEach(k => unkey(k).forEach(v => verts.add(v))); const full = Math.abs(angleDeg) >= 359.99, rings = full ? steps : steps + 1, ang = angleDeg * Math.PI / 180 / steps;
  const ax = [0, 0, 0]; ax[axis] = 1; const idx = []; const rot = (p, t) => { const q = sub(p, center), c = Math.cos(t), s = Math.sin(t), k = ax, kd = dot(k, q), kx = cross(k, q); return add(center, [q[0] * c + kx[0] * s + k[0] * kd * (1 - c), q[1] * c + kx[1] * s + k[1] * kd * (1 - c), q[2] * c + kx[2] * s + k[2] * kd * (1 - c)]); };
  for (let r = 0; r < rings; r++) { const map = new Map(); verts.forEach(v => map.set(v, r === 0 ? v : addV(m, rot(P(m, v), ang * r)))); idx.push(map); }
  const out = [], s0 = m.f.length;
  for (let r = 0; r < steps; r++) { const A = idx[r], B = full && r === steps - 1 ? idx[0] : idx[r + 1]; edges.forEach(k => { const [a, b] = unkey(k); out.push([A.get(a), A.get(b), B.get(b), B.get(a)]); }); }
  out.forEach(f => m.f.push(f)); const tmp = { v: m.v, f: out }; if (volume(tmp) < 0 && full) out.forEach((f, i) => m.f[s0 + i].reverse());
  return { f: out.map((_, i) => s0 + i) };
}
export function shrinkFatten(m, verts, amount) { const vn = vertexNormals(m); verts.forEach(v => { m.v[v * 3] += vn[v * 3] * amount; m.v[v * 3 + 1] += vn[v * 3 + 1] * amount; m.v[v * 3 + 2] += vn[v * 3 + 2] * amount; }); return {}; }
/** take faces out into a mesh of their own (the original loses them) */
export function separateFaces(m, faces) { const s = new Set(faces), out = { v: m.v.slice(), f: m.f.filter((_, i) => s.has(i)).map(f => f.slice()), cr: {} }; m.f = m.f.filter((_, i) => !s.has(i)); compact(out); compact(m); return out; }
export function joinMeshes(a, b) { const n = vcount(a); for (let i = 0; i < b.v.length; i++) a.v.push(b.v[i]); b.f.forEach(f => a.f.push(f.map(v => v + n))); return a; }
export function duplicateFaces(m, faces) { const map = new Map(), out = []; faces.forEach(fi => m.f[fi].forEach(v => { if (!map.has(v)) map.set(v, addV(m, P(m, v))); })); faces.forEach(fi => { out.push(m.f.length); m.f.push(m.f[fi].map(v => map.get(v))); }); return { f: out, v: [...map.values()] }; }

// ------------------------------------------------------------------ cleaning up after cuts and booleans
/** join neighbouring faces that lie in one flat plane (triangles from a cut become proper faces again) */
export function mergeCoplanar(m, tol = 1e-3) {
  for (let pass = 0; pass < 8; pass++) {
    const e = edgeMap(m), FN = m.f.map(f => faceNormal(m, f)), dissolve = []; const used = new Set();
    e.forEach((r, k) => { if (r.f.length !== 2 || cr0(m, k)) return; const [a, b] = r.f; if (used.has(a) || used.has(b)) return; if (dot(FN[a], FN[b]) < 1 - tol * 0.01) return; const p0 = P(m, m.f[a][0]), nn = FN[a]; if (!m.f[b].every(v => Math.abs(dot(sub(P(m, v), p0), nn)) < tol)) return; used.add(a); used.add(b); dissolve.push(k); });
    if (!dissolve.length) break; dissolveEdges(m, dissolve);
  }
  return {};
}
const cr0 = (m, k) => m.cr && m.cr[k] > 0;
/** drop points that sit in the middle of a straight line between two edges of the same faces */
export function dissolveStraight(m, tol = 1e-4) {
  const nb = vertNeighbours(m), vf = vertFaces(m); let any = false;
  const kill = new Set(); for (let v = 0; v < vcount(m); v++) { if (!vf[v].length || nb[v].size !== 2 && vf[v].length !== 2) continue; const q = [...nb[v]]; if (q.length !== 2) { if (vf[v].length === 2 && nb[v].size >= 2) { /* shared by two flat faces */ } else continue; } if (q.length !== 2) continue; const a = P(m, q[0]), b = P(m, q[1]), p = P(m, v), d = unit(sub(b, a)), t = sub(p, a), off = len(sub(t, mul(d, dot(t, d)))); if (off < tol && dot(sub(a, p), sub(b, p)) < 0) kill.add(v); }
  // also points on the border of exactly two faces that are in line
  if (!kill.size) return {}; m.f = m.f.map(f => f.filter(v => !kill.has(v))).filter(f => f.length >= 3); compact(m); return {};
}
/** after a cut some points lie on the edge of a neighbour: put them into that neighbour so the surface has no cracks */
export function fixTJunctions(m, tol = 1e-4) {
  const n = vcount(m), cell = Math.max(tol * 50, 1e-3), grid = new Map(), key = (x, y, z) => x + "," + y + "," + z;
  for (let i = 0; i < n; i++) { const k = key(Math.floor(m.v[i * 3] / cell), Math.floor(m.v[i * 3 + 1] / cell), Math.floor(m.v[i * 3 + 2] / cell)); (grid.get(k) || grid.set(k, []).get(k)).push(i); }
  const near = (lo, hi) => { const out = []; for (let x = Math.floor(lo[0] / cell); x <= Math.floor(hi[0] / cell); x++) for (let y = Math.floor(lo[1] / cell); y <= Math.floor(hi[1] / cell); y++) for (let z = Math.floor(lo[2] / cell); z <= Math.floor(hi[2] / cell); z++) { const l = grid.get(key(x, y, z)); if (l) out.push(...l); } return out; };
  let fixed = 0;
  m.f = m.f.map(f => {
    const g = [];
    for (let i = 0; i < f.length; i++) {
      const a = f[i], b = f[(i + 1) % f.length], pa = P(m, a), pb = P(m, b); g.push(a); const L = len(sub(pb, pa)); if (L < tol * 4) continue;
      const lo = [Math.min(pa[0], pb[0]) - tol, Math.min(pa[1], pb[1]) - tol, Math.min(pa[2], pb[2]) - tol], hi = [Math.max(pa[0], pb[0]) + tol, Math.max(pa[1], pb[1]) + tol, Math.max(pa[2], pb[2]) + tol];
      if ((hi[0] - lo[0]) / cell * (hi[1] - lo[1]) / cell * (hi[2] - lo[2]) / cell > 4000) { continue; }
      const d = unit(sub(pb, pa)), hits = []; near(lo, hi).forEach(v => { if (v === a || v === b) return; const p = P(m, v), t = dot(sub(p, pa), d); if (t <= tol || t >= L - tol) return; if (len(sub(sub(p, pa), mul(d, t))) < tol) hits.push([t, v]); });
      hits.sort((x, y) => x[0] - y[0]); hits.forEach(h => { if (g.indexOf(h[1]) < 0) { g.push(h[1]); fixed++; } });
    }
    return g;
  }); return { fixed };
}
/** the tidy-up that follows a cut-out or join */
export function cleanup(m, dist = 1e-4) { removeDoubles(m, dist); m.f = m.f.filter(f => f.length >= 3 && faceArea(m, f) > 1e-10); compact(m); fixTJunctions(m, dist * 2); mergeCoplanar(m, 1e-3); dissolveStraight(m, 1e-4); removeDoubles(m, dist); return {}; }

// ------------------------------------------------------------------ a fresh, even surface from any shape (voxel remesh with surface nets)
export function remesh(m, res = 48) {
  const { lo, hi } = bounds(m), size = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) || 1, h = size / res, pad = 2;
  const N = [0, 1, 2].map(k => Math.ceil((hi[k] - lo[k]) / h) + pad * 2 + 1), o = [0, 1, 2].map(k => lo[k] - pad * h - h * (0.0371 + k * 0.0173)), tris = triangulate(m, true);
  // exact places where the surface crosses the grid lines, for each of the three directions
  const crossings = axis => {
    const b = (axis + 1) % 3, c = (axis + 2) % 3, nb = N[b], nc = N[c], cols = new Array(nb * nc);
    tris.forEach(t => {
      const A = P(m, t[0]), B = P(m, t[1]), C = P(m, t[2]), b0 = Math.max(0, Math.floor((Math.min(A[b], B[b], C[b]) - o[b]) / h)), b1 = Math.min(nb - 1, Math.ceil((Math.max(A[b], B[b], C[b]) - o[b]) / h)), c0 = Math.max(0, Math.floor((Math.min(A[c], B[c], C[c]) - o[c]) / h)), c1 = Math.min(nc - 1, Math.ceil((Math.max(A[c], B[c], C[c]) - o[c]) / h));
      const d = (B[c] - C[c]) * (A[b] - C[b]) + (C[b] - B[b]) * (A[c] - C[c]); if (Math.abs(d) < 1e-14) return;
      for (let ic = c0; ic <= c1; ic++) for (let ib = b0; ib <= b1; ib++) {
        const pb = o[b] + ib * h, pc = o[c] + ic * h, l1 = ((B[c] - C[c]) * (pb - C[b]) + (C[b] - B[b]) * (pc - C[c])) / d, l2 = ((C[c] - A[c]) * (pb - C[b]) + (A[b] - C[b]) * (pc - C[c])) / d, l3 = 1 - l1 - l2; if (l1 < -1e-9 || l2 < -1e-9 || l3 < -1e-9) continue;
        (cols[ic * nb + ib] || (cols[ic * nb + ib] = [])).push(l1 * A[axis] + l2 * B[axis] + l3 * C[axis]);
      }
    }); cols.forEach((l, i) => { if (!l) return; l.sort((p, q) => p - q); const u = []; l.forEach(t => { if (!u.length || t - u[u.length - 1] > size * 1e-7) u.push(t); }); cols[i] = u; }); return cols;
  };
  const cols = [crossings(0), crossings(1), crossings(2)], nx = N[0], ny = N[1], nz = N[2], id = (x, y, z) => (z * ny + y) * nx + x;
  const inside = new Uint8Array(nx * ny * nz);                       // parity along y gives in / out for every grid point
  for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++) { const c = cols[1][x * nz + z]; if (!c) continue; for (let y = 0; y < ny; y++) { const py = o[1] + y * h; let cnt = 0; for (const t of c) if (t <= py) cnt++; inside[id(x, y, z)] = cnt % 2; } }
  const edgeAt = (axis, x, y, z) => { // where the surface crosses the grid edge that starts at (x,y,z)
    const p = [x, y, z], b = (axis + 1) % 3, c = (axis + 2) % 3, list = cols[axis][p[c] * N[b] + p[b]], a0 = o[axis] + p[axis] * h; let best = a0 + h / 2;
    if (list) for (const t of list) if (t > a0 - 1e-9 && t <= a0 + h + 1e-9) { best = t; break; } return best;
  };
  const out = create(), cw = nx - 1, ch = ny - 1, cd = nz - 1, vid = new Int32Array(cw * ch * cd).fill(-1), cid = (x, y, z) => (z * ch + y) * cw + x;
  const corner = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]], cedges = [[0, 1, 0], [2, 3, 0], [4, 5, 0], [6, 7, 0], [0, 2, 1], [1, 3, 1], [4, 6, 1], [5, 7, 1], [0, 4, 2], [1, 5, 2], [2, 6, 2], [3, 7, 2]];
  for (let z = 0; z < cd; z++) for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
    const val = corner.map(q => inside[id(x + q[0], y + q[1], z + q[2])]), s = val.reduce((a, b) => a + b, 0); if (s === 0 || s === 8) continue;
    let sx = 0, sy = 0, sz = 0, cnt = 0;
    cedges.forEach(([a, b, axis]) => { if (val[a] === val[b]) return; const q = corner[a], t = edgeAt(axis, x + q[0], y + q[1], z + q[2]); const pt = [o[0] + (x + q[0]) * h, o[1] + (y + q[1]) * h, o[2] + (z + q[2]) * h]; pt[axis] = t; sx += pt[0]; sy += pt[1]; sz += pt[2]; cnt++; });
    vid[cid(x, y, z)] = addV(out, [sx / cnt, sy / cnt, sz / cnt]);
  }
  const quad = (a, b, c, d, flip) => { const f = [vid[a], vid[b], vid[c], vid[d]]; if (f.some(v => v < 0)) return; if (flip) f.reverse(); out.f.push(f); };
  for (let z = 1; z < nz - 1; z++) for (let y = 1; y < ny - 1; y++) for (let x = 1; x < nx - 1; x++) {
    const here = inside[id(x, y, z)] === 1;
    if (here !== (inside[id(x + 1, y, z)] === 1)) quad(cid(x, y - 1, z - 1), cid(x, y, z - 1), cid(x, y, z), cid(x, y - 1, z), here);
    if (here !== (inside[id(x, y + 1, z)] === 1)) quad(cid(x - 1, y, z - 1), cid(x - 1, y, z), cid(x, y, z), cid(x, y, z - 1), here);
    if (here !== (inside[id(x, y, z + 1)] === 1)) quad(cid(x - 1, y - 1, z), cid(x, y - 1, z), cid(x, y, z), cid(x - 1, y, z), here);
  }
  compact(out); if (out.f.length && volume(out) < 0) out.f.forEach(f => f.reverse()); smoothVerts(out, null, 0.3, 1);
  m.v = out.v; m.f = out.f; m.cr = {}; return {};
}

// ------------------------------------------------------------------ painting point colours and bone weights
const fall = (t, kind) => t <= 0 ? 0 : t >= 1 ? 1 : kind === "linear" ? t : kind === "sharp" ? t * t : kind === "constant" ? 1 : t * t * (3 - 2 * t);
/** how strongly each point is touched by round brushes at `centers` (a Map point -> 0..1) */
export function brushWeights(m, centers, radius, falloff = "smooth") {
  const out = new Map(), n = vcount(m), r2 = radius * radius;
  for (let i = 0; i < n; i++) { let best = 0; for (const c of centers) { const d2 = (m.v[i * 3] - c[0]) ** 2 + (m.v[i * 3 + 1] - c[1]) ** 2 + (m.v[i * 3 + 2] - c[2]) ** 2; if (d2 < r2) best = Math.max(best, fall(1 - Math.sqrt(d2) / radius, falloff)); } if (best > 0) out.set(i, best); }
  return out;
}
export function ensureColors(m) { const n = vcount(m); if (!m.col || m.col.length < n * 3) { const c = m.col || []; for (let i = c.length; i < n * 3; i++) c[i] = 1; m.col = c; } return m.col; }
/** paint colour `rgb` (0..1) with a brush. mode: mix | add | subtract | multiply | lighten | darken | blur | erase */
export function paintColor(m, centers, radius, falloff, rgb, mode, strength) {
  const W = brushWeights(m, centers, radius, falloff), col = ensureColors(m); let nb = null; if (mode === "blur") nb = vertNeighbours(m);
  const next = new Map();
  W.forEach((w, i) => { const a = Math.min(1, w * strength), c = [col[i * 3], col[i * 3 + 1], col[i * 3 + 2]]; let t;
    if (mode === "add") t = c.map((x, k) => Math.min(1, x + rgb[k] * a)); else if (mode === "subtract") t = c.map((x, k) => Math.max(0, x - rgb[k] * a));
    else if (mode === "multiply") t = c.map((x, k) => x + (x * rgb[k] - x) * a); else if (mode === "lighten") t = c.map((x, k) => Math.max(x, x + (rgb[k] - x) * a)); else if (mode === "darken") t = c.map((x, k) => Math.min(x, x + (rgb[k] - x) * a));
    else if (mode === "erase") t = c.map(x => x + (1 - x) * a);
    else if (mode === "blur") { const s = [0, 0, 0]; nb[i].forEach(j => { s[0] += col[j * 3]; s[1] += col[j * 3 + 1]; s[2] += col[j * 3 + 2]; }); const k = nb[i].size || 1; t = c.map((x, q) => x + (s[q] / k - x) * a); }
    else t = c.map((x, k) => x + (rgb[k] - x) * a);
    next.set(i, t); });
  next.forEach((t, i) => { col[i * 3] = t[0]; col[i * 3 + 1] = t[1]; col[i * 3 + 2] = t[2]; }); return next.size;
}
export function fillColor(m, rgb, verts) { const col = ensureColors(m), set = verts || Array.from({ length: vcount(m) }, (_, i) => i); set.forEach(i => { col[i * 3] = rgb[0]; col[i * 3 + 1] = rgb[1]; col[i * 3 + 2] = rgb[2]; }); }
export function clearColors(m) { delete m.col; }
/** the weight of one bone on a point (0 when it is not listed) */
export function weightOf(m, v, bone) { const w = (m.w && m.w[v]) || []; for (let k = 0; k < w.length; k += 2) if (w[k] === bone) return w[k + 1]; return 0; }
export function setWeight(m, v, bone, value) {
  if (!m.w) m.w = []; const w = (m.w[v] || []).slice(), pairs = []; for (let k = 0; k < w.length; k += 2) pairs.push([w[k], w[k + 1]]);
  value = Math.max(0, Math.min(1, value)); let p = pairs.find(x => x[0] === bone); const others = pairs.filter(x => x !== p), os = others.reduce((s, x) => s + x[1], 0);
  if (!p) { p = [bone, 0]; pairs.push(p); } p[1] = value;
  // the other bones share what is left so the total stays 1
  const rest = 1 - value; others.forEach(x => { x[1] = os > 1e-9 ? x[1] / os * rest : (others.length ? rest / others.length : 0); });
  const keep = pairs.filter(x => x[1] > 1e-4).sort((a, b) => b[1] - a[1]).slice(0, 4), sum = keep.reduce((s, x) => s + x[1], 0) || 1; m.w[v] = keep.flatMap(x => [x[0], x[1] / sum]);
}
/** paint the weight of `bone`. mode: add | subtract | mix (towards `value`) | smooth */
export function paintWeight(m, centers, radius, falloff, bone, mode, strength, value = 1) {
  const W = brushWeights(m, centers, radius, falloff); if (!m.w) m.w = []; const nb = mode === "smooth" ? vertNeighbours(m) : null, next = new Map();
  W.forEach((w, i) => { const a = Math.min(1, w * strength), cur = weightOf(m, i, bone); let t;
    if (mode === "subtract") t = cur * (1 - a); else if (mode === "mix") t = cur + (value - cur) * a; else if (mode === "smooth") { let s = 0; nb[i].forEach(j => s += weightOf(m, j, bone)); t = cur + (s / (nb[i].size || 1) - cur) * a; } else t = cur + (1 - cur) * a; next.set(i, t); });
  next.forEach((t, i) => setWeight(m, i, bone, t)); return next.size;
}
/** heat-map colours for one bone's weights (blue 0 -> red 1), one colour per point */
export function weightColors(m, bone) { const n = vcount(m), out = new Array(n * 3); for (let i = 0; i < n; i++) { const w = weightOf(m, i, bone), r = Math.min(1, Math.max(0, w * 2 - 1)), g = w < 0.5 ? w * 2 : 2 - w * 2, b = Math.max(0, 1 - w * 2); out[i * 3] = r; out[i * 3 + 1] = g; out[i * 3 + 2] = b; } return out; }
