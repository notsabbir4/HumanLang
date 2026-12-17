/* HumanLang Play: UV tools. Unwrapping (box, cylinder, sphere, flat, smart, seams with a proper flattening), islands, packing and
   edits of UV coordinates. Pure maths on the plain mesh from meshedit.js (no three.js), so it can be tested in node.
   The mesh keeps `m.uv`: for every face a flat list [u0, v0, u1, v1, ...], one pair per corner. */
import { edgeMap, faceNormal, faceArea, ekey, vcount, triangulate } from "./meshedit.js";

const P = (m, i) => [m.v[i * 3], m.v[i * 3 + 1], m.v[i * 3 + 2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], len = a => Math.hypot(a[0], a[1], a[2]);
const unit = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** faces that touch along an edge */
function faceNeighbours(m) { const nb = m.f.map(() => []); edgeMap(m).forEach(r => { if (r.f.length === 2) { nb[r.f[0]].push(r.f[1]); nb[r.f[1]].push(r.f[0]); } }); return nb; }
/** an orthonormal basis for a plane with normal n */
function basis(n) { const a = Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], u = unit(cross(a, n)), v = cross(n, u); return [u, v]; }

/** groups of faces that are joined in UV space (they share an edge and their UV points agree on it) */
export function islandsOf(m) {
  const n = m.f.length, parent = Array.from({ length: n }, (_, i) => i), find = x => { while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; } return x; };
  if (!m.uv || m.uv.length !== n) return [m.f.map((_, i) => i)];
  const at = (fi, v) => { const f = m.f[fi], k = f.indexOf(v); return [m.uv[fi][k * 2], m.uv[fi][k * 2 + 1]]; }, same = (p, q) => Math.abs(p[0] - q[0]) < 1e-5 && Math.abs(p[1] - q[1]) < 1e-5;
  edgeMap(m).forEach(r => { if (r.f.length !== 2) return; const [x, y] = r.f; if (same(at(x, r.a), at(y, r.a)) && same(at(x, r.b), at(y, r.b))) parent[find(x)] = find(y); });
  const g = new Map(); for (let i = 0; i < n; i++) { const r = find(i); (g.get(r) || g.set(r, []).get(r)).push(i); } return [...g.values()];
}
export function uvBounds(m, faces) {
  let u0 = 1e30, v0 = 1e30, u1 = -1e30, v1 = -1e30; (faces || m.f.map((_, i) => i)).forEach(fi => { const u = m.uv[fi]; for (let i = 0; i < u.length; i += 2) { u0 = Math.min(u0, u[i]); u1 = Math.max(u1, u[i]); v0 = Math.min(v0, u[i + 1]); v1 = Math.max(v1, u[i + 1]); } });
  return { u0, v0, u1, v1, w: u1 - u0, h: v1 - v0, cu: (u0 + u1) / 2, cv: (v0 + v1) / 2 };
}
/** move / turn / scale the UVs of some faces around a point: fn maps [u,v] to [u,v] */
export function transformUV(m, faces, fn) { faces.forEach(fi => { const u = m.uv[fi]; for (let i = 0; i < u.length; i += 2) { const q = fn([u[i], u[i + 1]]); u[i] = q[0]; u[i + 1] = q[1]; } }); }
export function moveUV(m, faces, du, dv) { transformUV(m, faces, q => [q[0] + du, q[1] + dv]); }
export function scaleUV(m, faces, su, sv, c) { c = c || (b => [b.cu, b.cv])(uvBounds(m, faces)); transformUV(m, faces, q => [c[0] + (q[0] - c[0]) * su, c[1] + (q[1] - c[1]) * sv]); }
export function rotateUV(m, faces, deg, c) { c = c || (b => [b.cu, b.cv])(uvBounds(m, faces)); const a = deg * Math.PI / 180, co = Math.cos(a), si = Math.sin(a); transformUV(m, faces, q => { const x = q[0] - c[0], y = q[1] - c[1]; return [c[0] + x * co - y * si, c[1] + x * si + y * co]; }); }
export function flipUV(m, faces, axis) { const b = uvBounds(m, faces); transformUV(m, faces, q => axis === 0 ? [2 * b.cu - q[0], q[1]] : [q[0], 2 * b.cv - q[1]]); }

// ------------------------------------------------------------------ simple projections
function planarUV(m, faces, n, o) { const [U, V] = basis(n), c = o || P(m, m.f[faces[0]][0]); faces.forEach(fi => { const u = []; m.f[fi].forEach(v => { const d = sub(P(m, v), c); u.push(dot(d, U), dot(d, V)); }); m.uv[fi] = u; }); }
function boxUV(m) {
  const groups = new Map(); m.f.forEach((f, fi) => { const n = faceNormal(m, f), a = [Math.abs(n[0]), Math.abs(n[1]), Math.abs(n[2])], ax = a[0] >= a[1] && a[0] >= a[2] ? 0 : a[1] >= a[2] ? 1 : 2, key = ax * 2 + (n[ax] >= 0 ? 1 : 0); (groups.get(key) || groups.set(key, []).get(key)).push(fi); });
  groups.forEach((fs, key) => { const ax = key >> 1, s = key & 1 ? 1 : -1, n = [0, 0, 0]; n[ax] = s; planarUV(m, fs, n, [0, 0, 0]); });
}
function cylinderUV(m, axis = 1) {
  const a1 = (axis + 1) % 3, a2 = (axis + 2) % 3; let cx = 0, cz = 0, lo = 1e30, hi = -1e30; const n = vcount(m); for (let i = 0; i < n; i++) { cx += m.v[i * 3 + a1] / n; cz += m.v[i * 3 + a2] / n; lo = Math.min(lo, m.v[i * 3 + axis]); hi = Math.max(hi, m.v[i * 3 + axis]); }
  m.f.forEach((f, fi) => { const us = f.map(v => Math.atan2(m.v[v * 3 + a2] - cz, m.v[v * 3 + a1] - cx) / (2 * Math.PI) + 0.5); if (Math.max(...us) - Math.min(...us) > 0.5) for (let i = 0; i < us.length; i++) if (us[i] < 0.5) us[i] += 1; m.uv[fi] = []; f.forEach((v, i) => m.uv[fi].push(us[i], (m.v[v * 3 + axis] - lo) / (hi - lo || 1))); });
}
function sphereUV(m) {
  let c = [0, 0, 0]; const n = vcount(m); for (let i = 0; i < n; i++) { c[0] += m.v[i * 3] / n; c[1] += m.v[i * 3 + 1] / n; c[2] += m.v[i * 3 + 2] / n; }
  m.f.forEach((f, fi) => { const us = f.map(v => Math.atan2(m.v[v * 3 + 2] - c[2], m.v[v * 3] - c[0]) / (2 * Math.PI) + 0.5); if (Math.max(...us) - Math.min(...us) > 0.5) for (let i = 0; i < us.length; i++) if (us[i] < 0.5) us[i] += 1; m.uv[fi] = []; f.forEach((v, i) => { const d = sub(P(m, v), c); m.uv[fi].push(us[i], 0.5 + Math.asin(Math.max(-1, Math.min(1, d[1] / (len(d) || 1)))) / Math.PI); }); });
}

// ------------------------------------------------------------------ smart project: flat patches, each projected on its own plane
function smartUV(m, angleDeg = 66) {
  const nb = faceNeighbours(m), cosA = Math.cos(angleDeg * Math.PI / 180), N = m.f.map(f => faceNormal(m, f)), area = m.f.map(f => faceArea(m, f)), cluster = new Int32Array(m.f.length).fill(-1), groups = [];
  const order = m.f.map((_, i) => i).sort((a, b) => area[b] - area[a]);
  order.forEach(s => { if (cluster[s] >= 0) return; const id = groups.length, g = [s], seed = N[s]; cluster[s] = id; for (let i = 0; i < g.length; i++) nb[g[i]].forEach(x => { if (cluster[x] < 0 && dot(N[x], seed) >= cosA) { cluster[x] = id; g.push(x); } }); groups.push(g); });
  m.uv = new Array(m.f.length); groups.forEach(g => { let n = [0, 0, 0]; g.forEach(fi => { const a = area[fi]; n[0] += N[fi][0] * a; n[1] += N[fi][1] * a; n[2] += N[fi][2] * a; }); planarUV(m, g, unit(n), P(m, m.f[g[0]][0])); });
}

// ------------------------------------------------------------------ flattening a patch with least squares conformal maps (LSCM)
function flattenIsland(m, faces, sm, e) {
  // a point on a seam is really two (or more) points: one for every group of faces that stay joined round it
  sm = sm || new Set(); e = e || edgeMap(m); const inIsl = new Set(faces), par = new Map(), find = x => { while (par.get(x) !== x) { par.set(x, par.get(par.get(x))); x = par.get(x); } return x; };
  faces.forEach(fi => m.f[fi].forEach((v, i) => par.set(fi + ":" + i, fi + ":" + i)));
  faces.forEach(fi => { const f = m.f[fi], n = f.length; f.forEach((v, i) => { [[f[(i + n - 1) % n], v], [v, f[(i + 1) % n]]].forEach(([a, b]) => { const k = ekey(a, b); if (sm.has(k)) return; const r = e.get(k); if (!r || r.f.length !== 2) return; const gi = r.f[0] === fi ? r.f[1] : r.f[0]; if (!inIsl.has(gi)) return; const j = m.f[gi].indexOf(v); par.set(find(fi + ":" + i), find(gi + ":" + j)); }); }); });
  const wid = new Map(), list = [], corner = new Map(); faces.forEach(fi => m.f[fi].forEach((v, i) => { const r = find(fi + ":" + i); if (!wid.has(r)) { wid.set(r, list.length); list.push(v); } corner.set(fi + ":" + i, wid.get(r)); }));
  const tris = []; faces.forEach(fi => { const f = m.f[fi], loc = f.map((v, i) => corner.get(fi + ":" + i)); const t = triangulate({ v: m.v, f: [f] }, true); t.forEach(x => tris.push(x.map(v => loc[f.indexOf(v)]))); });
  const n = list.length; if (n < 3 || !tris.length) return null;
  // pin the two points that are farthest apart (on the border)
  let a = 0, b = 1, best = -1; const far = (i) => { let bj = 0, bd = -1; for (let j = 0; j < n; j++) { const d = len(sub(P(m, list[i]), P(m, list[j]))); if (d > bd) { bd = d; bj = j; } } return [bj, bd]; };
  let [j1] = far(0); let [j2, d2] = far(j1); a = j1; b = j2; best = d2; if (best <= 0) return null;
  // each triangle gives two equations; rows hold (column, value) pairs for the unknowns u0..u(n-1), v0..v(n-1)
  const rows = [];
  tris.forEach(t => {
    const p = t.map(i => P(m, list[i])), e1 = sub(p[1], p[0]), e2 = sub(p[2], p[0]), nn = unit(cross(e1, e2)), X = unit(e1), Y = cross(nn, X);
    const x = [0, dot(e1, X), dot(e2, X)], y = [0, dot(e1, Y), dot(e2, Y)], dT = x[1] * y[2] - x[2] * y[1]; if (Math.abs(dT) < 1e-14) return; const s = 1 / Math.sqrt(Math.abs(dT));
    const W = [[(x[2] - x[1]) * s, (y[2] - y[1]) * s], [(x[0] - x[2]) * s, (y[0] - y[2]) * s], [(x[1] - x[0]) * s, (y[1] - y[0]) * s]];
    const re = [], im = []; for (let k = 0; k < 3; k++) { re.push([t[k], W[k][0]], [n + t[k], -W[k][1]]); im.push([t[k], W[k][1]], [n + t[k], W[k][0]]); } rows.push(re, im);
  });
  const pinned = new Map([[a, 0], [n + a, 0], [b, best], [n + b, 0]]), free = []; const col = new Int32Array(2 * n).fill(-1); for (let i = 0; i < 2 * n; i++) if (!pinned.has(i)) { col[i] = free.length; free.push(i); }
  const nf = free.length, rhs = new Float64Array(nf), diag = new Float64Array(nf);
  // normal equations A^T A x = -A^T (pinned part)
  const rowsF = rows.map(r => { const f = [], pv = r.reduce((s, [c, v]) => pinned.has(c) ? s + v * pinned.get(c) : s, 0); r.forEach(([c, v]) => { if (col[c] >= 0) f.push([col[c], v]); }); return { f, pv }; });
  rowsF.forEach(({ f, pv }) => f.forEach(([c, v]) => { rhs[c] -= v * pv; diag[c] += v * v; }));
  const mul = x => { const y = new Float64Array(nf); rowsF.forEach(({ f }) => { let s = 0; for (const [c, v] of f) s += v * x[c]; for (const [c, v] of f) y[c] += v * s; }); return y; };
  const x = new Float64Array(nf); for (let i = 0; i < nf; i++) { const g = free[i], vi = g < n ? g : g - n; const q = P(m, list[vi]); x[i] = g < n ? q[0] : q[1]; }  // start from a sensible guess
  let r = mul(x); for (let i = 0; i < nf; i++) r[i] = rhs[i] - r[i]; const z = r.map((v, i) => v / (diag[i] || 1)); let p = z.slice(), rz = 0; for (let i = 0; i < nf; i++) rz += r[i] * z[i];
  for (let it = 0; it < 600 && rz > 1e-18; it++) { const Ap = mul(p); let pAp = 0; for (let i = 0; i < nf; i++) pAp += p[i] * Ap[i]; if (pAp <= 0) break; const al = rz / pAp; for (let i = 0; i < nf; i++) { x[i] += al * p[i]; r[i] -= al * Ap[i]; } let rz2 = 0; const z2 = new Float64Array(nf); for (let i = 0; i < nf; i++) { z2[i] = r[i] / (diag[i] || 1); rz2 += r[i] * z2[i]; } const be = rz2 / rz; for (let i = 0; i < nf; i++) p[i] = z2[i] + be * p[i]; rz = rz2; }
  const U = new Float64Array(n), V = new Float64Array(n); for (let i = 0; i < n; i++) { U[i] = pinned.has(i) ? pinned.get(i) : x[col[i]]; V[i] = pinned.has(n + i) ? pinned.get(n + i) : x[col[n + i]]; }
  faces.forEach(fi => { m.uv[fi] = []; m.f[fi].forEach((v, i) => { const k = corner.get(fi + ":" + i); m.uv[fi].push(U[k], V[k]); }); });
  return true;
}

/** cut the surface along `seams` (edge keys), flatten every piece and pack the pieces */
function seamUV(m, seams) {
  const sm = new Set(seams), e = edgeMap(m), nb = m.f.map(() => []); e.forEach((r, k) => { if (r.f.length === 2 && !sm.has(k)) { nb[r.f[0]].push(r.f[1]); nb[r.f[1]].push(r.f[0]); } });
  const seen = new Uint8Array(m.f.length), pieces = []; for (let s = 0; s < m.f.length; s++) { if (seen[s]) continue; const g = [s]; seen[s] = 1; for (let i = 0; i < g.length; i++) nb[g[i]].forEach(x => { if (!seen[x]) { seen[x] = 1; g.push(x); } }); pieces.push(g); }
  m.uv = new Array(m.f.length);
  pieces.forEach(g => { const closed = g.every(fi => m.f[fi].every((v, i) => { const r = e.get(ekey(v, m.f[fi][(i + 1) % m.f[fi].length])); return r && r.f.length === 2 && !sm.has(ekey(v, m.f[fi][(i + 1) % m.f[fi].length])); })); if (closed || !flattenIsland(m, g, sm, e)) { let n = [0, 0, 0]; g.forEach(fi => { const q = faceNormal(m, m.f[fi]), a = faceArea(m, m.f[fi]); n[0] += q[0] * a; n[1] += q[1] * a; n[2] += q[2] * a; }); planarUV(m, g, unit(n)); } });
}

/** put the pieces side by side inside 0..1 (all with the same texel density) */
export function pack(m, margin = 0.02, keepScale = true) {
  const isl = islandsOf(m); if (!isl.length) return;
  // same density: make the UV area of each piece match its real surface area
  if (keepScale) isl.forEach(g => { let ua = 0, wa = 0; g.forEach(fi => { const u = m.uv[fi]; let s = 0; for (let i = 0; i < u.length / 2; i++) { const j = (i + 1) % (u.length / 2); s += u[i * 2] * u[j * 2 + 1] - u[j * 2] * u[i * 2 + 1]; } ua += Math.abs(s) / 2; wa += faceArea(m, m.f[fi]); }); if (ua > 1e-14 && wa > 0) scaleUV(m, g, Math.sqrt(wa / ua), Math.sqrt(wa / ua), [0, 0]); });
  const boxes = isl.map((g, i) => ({ g, b: uvBounds(m, g), i })).sort((a, b) => b.b.h - a.b.h);
  const total = boxes.reduce((s, x) => s + (x.b.w + margin) * (x.b.h + margin), 0); let width = Math.max(Math.sqrt(total) * 1.15, ...boxes.map(x => x.b.w + margin));
  let x = 0, y = 0, rowH = 0, usedW = 0; const place = [];
  boxes.forEach(bx => { if (x > 0 && x + bx.b.w > width) { x = 0; y += rowH + margin; rowH = 0; } place.push([bx, x, y]); x += bx.b.w + margin; rowH = Math.max(rowH, bx.b.h); usedW = Math.max(usedW, x); });
  const H = y + rowH, S = 1 / Math.max(usedW - margin, H, 1e-9) * (1 - 2 * margin * 0);
  place.forEach(([bx, px, py]) => { moveUV(m, bx.g, px - bx.b.u0, py - bx.b.v0); });
  const all = uvBounds(m), sc = 1 / Math.max(all.w, all.h, 1e-9); transformUV(m, m.f.map((_, i) => i), q => [(q[0] - all.u0) * sc * (1 - 2 * margin) + margin, (q[1] - all.v0) * sc * (1 - 2 * margin) + margin]);
}
function fit(m) { const b = uvBounds(m), s = 1 / Math.max(b.w, b.h, 1e-9); transformUV(m, m.f.map((_, i) => i), q => [(q[0] - b.u0) * s, (q[1] - b.v0) * s]); }

export const UNWRAPS = [["smart", "Smart project (automatic patches)"], ["seams", "Unfold along seams"], ["box", "Box (6 sides)"], ["cylinder", "Cylinder"], ["sphere", "Sphere"], ["flat", "Flat (front view)"]];
/** make UVs for the whole mesh (or only `faces`) with the chosen method. opt: { angle, seams, axis, margin } */
export function unwrap(m, method, opt = {}) {
  const keep = m.uv; const faces = opt.faces; if (faces) { m.uv = (keep && keep.length === m.f.length) ? keep.map(u => u.slice()) : new Array(m.f.length); const sub = { v: m.v, f: m.f.map(f => f), uv: new Array(m.f.length) }; }
  const old = m.uv; m.uv = new Array(m.f.length);
  if (method === "box") { boxUV(m); pack(m, opt.margin != null ? opt.margin : 0.02); }
  else if (method === "cylinder") { cylinderUV(m, opt.axis != null ? opt.axis : 1); fit(m); }
  else if (method === "sphere") { sphereUV(m); fit(m); }
  else if (method === "flat") { planarUV(m, m.f.map((_, i) => i), opt.normal || [0, 0, 1], [0, 0, 0]); fit(m); }
  else if (method === "seams") { seamUV(m, opt.seams || m.seams || []); pack(m, opt.margin != null ? opt.margin : 0.02); }
  else { smartUV(m, opt.angle || 66); pack(m, opt.margin != null ? opt.margin : 0.02); }
  if (faces && old) { const set = new Set(faces); const nu = m.uv; m.uv = old.map((u, i) => set.has(i) || !u ? nu[i] : u); }
  return m.uv;
}
/** how stretched the UV of each face is: 1 = no distortion */
export function distortion(m) { return m.f.map((f, fi) => { const u = m.uv && m.uv[fi]; if (!u) return 1; let ua = 0; const n = f.length; for (let i = 0; i < n; i++) { const j = (i + 1) % n; ua += u[i * 2] * u[j * 2 + 1] - u[j * 2] * u[i * 2 + 1]; } ua = Math.abs(ua) / 2; const wa = faceArea(m, f); return ua > 1e-14 && wa > 0 ? ua / wa : 0; }); }
