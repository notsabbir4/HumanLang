/* HumanLang Play: boolean shapes (union, subtract, intersect) with BSP trees. Works on triangle soups in one shared space.
   Input meshes are { v: [...], f: [[...]] } (any polygons); the result is a normal mesh with welded vertices. */
import { triangulate, removeDoubles, recalcNormals } from "./meshedit.js";
const EPS = 1e-5;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
class Plane {
  constructor(n, w) { this.n = n; this.w = w; }
  static from(a, b, c) { const n = cross(sub(b, a), sub(c, a)), l = Math.hypot(n[0], n[1], n[2]); if (l < 1e-14) return null; const u = [n[0] / l, n[1] / l, n[2] / l]; return new Plane(u, dot(u, a)); }
  flip() { this.n = [-this.n[0], -this.n[1], -this.n[2]]; this.w = -this.w; }
  split(poly, cf, cb, f, b) {
    let type = 0; const types = poly.v.map(p => { const t = dot(this.n, p) - this.w, ty = t < -EPS ? 2 : t > EPS ? 1 : 0; type |= ty; return ty; });
    if (type === 0) { (dot(this.n, poly.plane.n) > 0 ? cf : cb).push(poly); }
    else if (type === 1) f.push(poly); else if (type === 2) b.push(poly);
    else {
      const fv = [], bv = [];
      for (let i = 0; i < poly.v.length; i++) {
        const j = (i + 1) % poly.v.length, ti = types[i], tj = types[j], vi = poly.v[i], vj = poly.v[j];
        if (ti !== 2) fv.push(vi); if (ti !== 1) bv.push(vi);
        if ((ti | tj) === 3) { const t = (this.w - dot(this.n, vi)) / dot(this.n, sub(vj, vi)), v = lerp(vi, vj, t); fv.push(v); bv.push(v); }
      }
      if (fv.length >= 3) f.push(new Poly(fv, poly.plane)); if (bv.length >= 3) b.push(new Poly(bv, poly.plane));
    }
  }
}
class Poly { constructor(v, plane) { this.v = v; this.plane = plane || Plane.from(v[0], v[1], v[2]); } flip() { this.v.reverse(); this.plane = new Plane(this.plane.n.slice(), this.plane.w); this.plane.flip(); } clone() { return new Poly(this.v.map(p => p.slice()), new Plane(this.plane.n.slice(), this.plane.w)); } }
class Node {
  constructor(polys) { this.plane = null; this.front = null; this.back = null; this.polys = []; if (polys) this.build(polys); }
  invert() { this.polys.forEach(p => p.flip()); if (this.plane) this.plane.flip(); if (this.front) this.front.invert(); if (this.back) this.back.invert(); const t = this.front; this.front = this.back; this.back = t; }
  clip(polys) {
    if (!this.plane) return polys.slice(); let f = [], b = [];
    polys.forEach(p => this.plane.split(p, f, b, f, b));
    if (this.front) f = this.front.clip(f); b = this.back ? this.back.clip(b) : []; return f.concat(b);
  }
  clipTo(bsp) { this.polys = bsp.clip(this.polys); if (this.front) this.front.clipTo(bsp); if (this.back) this.back.clipTo(bsp); }
  all() { let p = this.polys.slice(); if (this.front) p = p.concat(this.front.all()); if (this.back) p = p.concat(this.back.all()); return p; }
  build(polys) {
    if (!polys.length) return; if (!this.plane) this.plane = new Plane(polys[0].plane.n.slice(), polys[0].plane.w);
    const f = [], b = []; polys.forEach(p => this.plane.split(p, this.polys, this.polys, f, b));
    if (f.length) { if (!this.front) this.front = new Node(); this.front.build(f); } if (b.length) { if (!this.back) this.back = new Node(); this.back.build(b); }
  }
}
function toPolys(m) { const out = []; triangulate(m, true).forEach(t => { const v = t.map(i => [m.v[i * 3], m.v[i * 3 + 1], m.v[i * 3 + 2]]); const pl = Plane.from(v[0], v[1], v[2]); if (pl) out.push(new Poly(v, pl)); }); return out; }
function toMesh(polys) {
  const m = { v: [], f: [], cr: {} }, map = new Map();
  polys.forEach(p => { const f = p.v.map(q => { const k = q.map(x => Math.round(x * 1e5)).join(","); let i = map.get(k); if (i == null) { i = m.v.length / 3; map.set(k, i); m.v.push(q[0], q[1], q[2]); } return i; }); const g = f.filter((x, i) => x !== f[(i + 1) % f.length]); if (g.length >= 3 && new Set(g).size === g.length) m.f.push(g); });
  return m;
}
/** op: "union" | "subtract" | "intersect" */
export function boolean(a, b, op) {
  const A = new Node(toPolys(a)), B = new Node(toPolys(b));
  if (op === "union") { A.clipTo(B); B.clipTo(A); B.invert(); B.clipTo(A); B.invert(); A.build(B.all()); }
  else if (op === "subtract") { A.invert(); A.clipTo(B); B.clipTo(A); B.invert(); B.clipTo(A); B.invert(); A.build(B.all()); A.invert(); }
  else { A.invert(); B.clipTo(A); B.invert(); A.clipTo(B); B.clipTo(A); A.build(B.all()); A.invert(); }
  const m = toMesh(A.all()); removeDoubles(m, 1e-4); return m;
}
