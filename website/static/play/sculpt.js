/* HumanLang Play: sculpting. Brushes push, smooth, pinch and flatten the surface, and the surface grows more triangles under the brush
   (dynamic detail) so you can add fine wrinkles. All on the plain mesh from meshedit.js. */
import { triangulate, edgeMap, vertNeighbours, vertexNormals, vcount, ekey, bounds, compact } from "./meshedit.js";

export const BRUSHES = [
  ["draw", "Draw (raise the surface)"], ["clay", "Clay (build up flat)"], ["inflate", "Inflate (swell)"], ["smooth", "Smooth"], ["grab", "Grab (drag a part)"],
  ["pinch", "Pinch (sharpen a ridge)"], ["flatten", "Flatten"], ["crease", "Crease (cut a line)"], ["move", "Snake / Nudge along stroke"],
];
const fall = (d, r, kind) => { const t = Math.max(0, 1 - d / r); return kind === "linear" ? t : kind === "sharp" ? t * t * t : kind === "constant" ? 1 : t * t * (3 - 2 * t); };

export class Sculpt {
  constructor(m) { this.m = m; this.stale = true; this.grabSet = null; }
  prepare() { if (!this.stale && this.nv === vcount(this.m) && this.nf === this.m.f.length) return; this.nb = vertNeighbours(this.m); this.nrm = vertexNormals(this.m); this.nv = vcount(this.m); this.nf = this.m.f.length; this.stale = false; }
  touch() { this.stale = true; }
  /** vertices (with weights) inside the brush */
  near(c, r, kind) {
    const m = this.m, out = [], n = vcount(m), r2 = r * r;
    for (let i = 0; i < n; i++) { const dx = m.v[i * 3] - c[0], dy = m.v[i * 3 + 1] - c[1], dz = m.v[i * 3 + 2] - c[2], d2 = dx * dx + dy * dy + dz * dz; if (d2 < r2) out.push([i, fall(Math.sqrt(d2), r, kind)]); }
    return out;
  }
  centres(o) { // the brush plus its mirror images
    const list = [{ c: o.center, n: o.normal }]; const s = o.sym || [false, false, false];
    for (let a = 0; a < 3; a++) if (s[a]) list.slice().forEach(x => { const c = x.c.slice(), n = x.n.slice(); c[a] = -c[a]; n[a] = -n[a]; list.push({ c, n }); }); return list;
  }
  /** start dragging a part of the surface */
  grabStart(o) { this.prepare(); this.grabSet = this.centres(o).map(x => ({ c: x.c, set: this.near(x.c, o.radius, o.falloff).map(([i, w]) => [i, w, this.m.v[i * 3], this.m.v[i * 3 + 1], this.m.v[i * 3 + 2]]) })); this.grabSym = o.sym || [false, false, false]; }
  grabMove(d) {
    if (!this.grabSet) return; const m = this.m;
    this.grabSet.forEach((g, gi) => { let dd = d.slice(); const mirrorAxes = []; for (let a = 0; a < 3; a++) if (this.grabSym[a]) mirrorAxes.push(a); const mask = gi; mirrorAxes.forEach((a, bit) => { if (mask & (1 << bit)) dd[a] = -dd[a]; }); g.set.forEach(([i, w, x, y, z]) => { m.v[i * 3] = x + dd[0] * w; m.v[i * 3 + 1] = y + dd[1] * w; m.v[i * 3 + 2] = z + dd[2] * w; }); });
  }
  grabEnd() { this.grabSet = null; this.touch(); }
  /** one dab of the brush. o: { mode, center, normal, radius, strength, falloff, sign, sym, detail } */
  dab(o) {
    const m = this.m; if (o.detail > 0) { this.refine(o.center, o.radius, o.detail, o.sym); this.collapse(o.center, o.radius, o.detail * 0.45, o.sym); }
    this.prepare(); const sg = o.sign || 1, str = o.strength != null ? o.strength : 0.5;
    this.centres(o).forEach(({ c, n }) => {
      const set = this.near(c, o.radius, o.falloff || "smooth"); if (!set.length) return;
      let an = [0, 0, 0], ac = [0, 0, 0], wsum = 0; set.forEach(([i, w]) => { an[0] += this.nrm[i * 3] * w; an[1] += this.nrm[i * 3 + 1] * w; an[2] += this.nrm[i * 3 + 2] * w; ac[0] += m.v[i * 3] * w; ac[1] += m.v[i * 3 + 1] * w; ac[2] += m.v[i * 3 + 2] * w; wsum += w; });
      const al = Math.hypot(an[0], an[1], an[2]) || 1; an = [an[0] / al, an[1] / al, an[2] / al]; ac = [ac[0] / wsum, ac[1] / wsum, ac[2] / wsum];
      const amt = o.radius * 0.12 * str * sg, edits = [];
      set.forEach(([i, w]) => {
        const p = [m.v[i * 3], m.v[i * 3 + 1], m.v[i * 3 + 2]], vn = [this.nrm[i * 3], this.nrm[i * 3 + 1], this.nrm[i * 3 + 2]]; let q = p;
        switch (o.mode) {
          case "draw": q = [p[0] + an[0] * amt * w, p[1] + an[1] * amt * w, p[2] + an[2] * amt * w]; break;
          case "inflate": q = [p[0] + vn[0] * amt * w, p[1] + vn[1] * amt * w, p[2] + vn[2] * amt * w]; break;
          case "clay": { const d = (p[0] - ac[0]) * an[0] + (p[1] - ac[1]) * an[1] + (p[2] - ac[2]) * an[2], k = Math.min(1, 0.5 * str * w * (sg > 0 ? 1 : 0.5)); q = [p[0] - an[0] * d * k + an[0] * amt * w * 0.5, p[1] - an[1] * d * k + an[1] * amt * w * 0.5, p[2] - an[2] * d * k + an[2] * amt * w * 0.5]; break; }
          case "flatten": { const d = (p[0] - ac[0]) * an[0] + (p[1] - ac[1]) * an[1] + (p[2] - ac[2]) * an[2], k = Math.min(1, 0.7 * str * w); q = [p[0] - an[0] * d * k, p[1] - an[1] * d * k, p[2] - an[2] * d * k]; break; }
          case "pinch": { const dx = c[0] - p[0], dy = c[1] - p[1], dz = c[2] - p[2], dn = dx * an[0] + dy * an[1] + dz * an[2], k = 0.5 * str * w * sg; q = [p[0] + (dx - an[0] * dn) * k, p[1] + (dy - an[1] * dn) * k, p[2] + (dz - an[2] * dn) * k]; break; }
          case "crease": { const dx = c[0] - p[0], dy = c[1] - p[1], dz = c[2] - p[2], dn = dx * an[0] + dy * an[1] + dz * an[2], k = 0.35 * str * w * sg; q = [p[0] + (dx - an[0] * dn) * k - an[0] * amt * w * 0.6, p[1] + (dy - an[1] * dn) * k - an[1] * amt * w * 0.6, p[2] + (dz - an[2] * dn) * k - an[2] * amt * w * 0.6]; break; }
          case "smooth": { const nb = this.nb[i]; if (!nb.size) break; let s = [0, 0, 0]; nb.forEach(u => { s[0] += m.v[u * 3]; s[1] += m.v[u * 3 + 1]; s[2] += m.v[u * 3 + 2]; }); s = [s[0] / nb.size, s[1] / nb.size, s[2] / nb.size]; const k = Math.min(1, str * w * 0.8); q = [p[0] + (s[0] - p[0]) * k, p[1] + (s[1] - p[1]) * k, p[2] + (s[2] - p[2]) * k]; break; }
          case "move": { const d = o.delta || [0, 0, 0]; q = [p[0] + d[0] * w * str, p[1] + d[1] * w * str, p[2] + d[2] * w * str]; break; }
        }
        edits.push([i, q]);
      });
      edits.forEach(([i, q]) => { m.v[i * 3] = q[0]; m.v[i * 3 + 1] = q[1]; m.v[i * 3 + 2] = q[2]; });
    });
    this.stale = true;
  }
  /** the other half of dynamic detail: join the ends of edges shorter than `minEdge` under the brush, so smooth parts lose triangles */
  collapse(center, radius, minEdge, sym) {
    const m = this.m; if (m.f.some(f => f.length !== 3)) return 0;
    const cs = this.centres({ center, normal: [0, 1, 0], sym }).map(x => x.c), r2 = radius * radius * 1.4; let total = 0;
    for (let pass = 0; pass < 3; pass++) {
      const e = edgeMap(m), nb = vertNeighbours(m), cand = [];
      e.forEach((r, k) => { if (r.f.length !== 2) return; const l = Math.hypot(m.v[r.a * 3] - m.v[r.b * 3], m.v[r.a * 3 + 1] - m.v[r.b * 3 + 1], m.v[r.a * 3 + 2] - m.v[r.b * 3 + 2]); if (l >= minEdge) return; const mx = (m.v[r.a * 3] + m.v[r.b * 3]) / 2, my = (m.v[r.a * 3 + 1] + m.v[r.b * 3 + 1]) / 2, mz = (m.v[r.a * 3 + 2] + m.v[r.b * 3 + 2]) / 2; if (cs.some(c => (mx - c[0]) ** 2 + (my - c[1]) ** 2 + (mz - c[2]) ** 2 < r2)) cand.push([l, r]); });
      if (!cand.length) break; cand.sort((p, q) => p[0] - q[0]);
      const lock = new Set(), rep = new Map(); let n = 0;
      cand.forEach(([l, r]) => {
        const a = r.a, b = r.b; if (lock.has(a) || lock.has(b)) return;
        let common = 0; nb[a].forEach(x => { if (nb[b].has(x)) common++; }); if (common !== 2) return;   // would pinch the surface
        m.v[a * 3] = (m.v[a * 3] + m.v[b * 3]) / 2; m.v[a * 3 + 1] = (m.v[a * 3 + 1] + m.v[b * 3 + 1]) / 2; m.v[a * 3 + 2] = (m.v[a * 3 + 2] + m.v[b * 3 + 2]) / 2;
        rep.set(b, a); lock.add(a); lock.add(b); nb[a].forEach(x => lock.add(x)); nb[b].forEach(x => lock.add(x)); n++;
      });
      if (!n) break; const nf = [];
      m.f.forEach(f => { const g = f.map(v => rep.has(v) ? rep.get(v) : v); if (g[0] !== g[1] && g[1] !== g[2] && g[0] !== g[2]) nf.push(g); }); m.f = nf; total += n; this.stale = true;
    }
    if (total) { compact(m); this.prepare && this.prepare(); }
    return total;
  }
  /** dynamic detail: split every edge longer than `maxEdge` that lies under the brush (the mesh becomes triangles) */
  refine(center, radius, maxEdge, sym) {
    const m = this.m; if (m.f.some(f => f.length !== 3)) { m.f = triangulate(m, true); m.cr = {}; this.stale = true; }
    const cs = this.centres({ center, normal: [0, 1, 0], sym }).map(x => x.c), r2 = radius * radius * 1.4; let total = 0;
    for (let pass = 0; pass < 3; pass++) {
      const e = edgeMap(m), long = []; const near = (a, b) => { const mx = (m.v[a * 3] + m.v[b * 3]) / 2, my = (m.v[a * 3 + 1] + m.v[b * 3 + 1]) / 2, mz = (m.v[a * 3 + 2] + m.v[b * 3 + 2]) / 2; return cs.some(c => (mx - c[0]) ** 2 + (my - c[1]) ** 2 + (mz - c[2]) ** 2 < r2); };
      e.forEach((r, k) => { const l = Math.hypot(m.v[r.a * 3] - m.v[r.b * 3], m.v[r.a * 3 + 1] - m.v[r.b * 3 + 1], m.v[r.a * 3 + 2] - m.v[r.b * 3 + 2]); if (l > maxEdge && near(r.a, r.b)) long.push([l, k, r]); });
      if (!long.length) break; long.sort((a, b) => b[0] - a[0]); if (long.length > 6000) long.length = 6000;
      // split the longest edge of each triangle at most once per pass so neighbours stay valid
      const used = new Set(), mids = new Map(), nf = []; const pick = [];
      long.forEach(([l, k, r]) => { if (r.f.some(fi => used.has(fi))) return; r.f.forEach(fi => used.add(fi)); pick.push([k, r]); });
      pick.forEach(([k, r]) => { const mid = m.v.length / 3; m.v.push((m.v[r.a * 3] + m.v[r.b * 3]) / 2, (m.v[r.a * 3 + 1] + m.v[r.b * 3 + 1]) / 2, (m.v[r.a * 3 + 2] + m.v[r.b * 3 + 2]) / 2); mids.set(k, mid); });
      m.f.forEach((f, fi) => {
        if (!used.has(fi)) { nf.push(f); return; }
        let done = false; for (let i = 0; i < 3 && !done; i++) { const a = f[i], b = f[(i + 1) % 3], c = f[(i + 2) % 3], mid = mids.get(ekey(a, b)); if (mid != null) { nf.push([a, mid, c], [mid, b, c]); done = true; } }
        if (!done) nf.push(f);
      });
      m.f = nf; total += pick.length; this.stale = true;
    }
    return total;
  }
}
