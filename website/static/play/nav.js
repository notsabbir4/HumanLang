// Navigation: a walk-around map of the level and A* path finding. No 3D in here, so it can be tested in node.
// Boxes are {minx,miny,minz,maxx,maxy,maxz}. A cell is blocked when a box overlaps the body band (y0..y1) and the cell.
export class NavGrid {
  constructor(boxes, o = {}) {
    this.y0 = o.y0 != null ? o.y0 : 0.2; this.y1 = o.y1 != null ? o.y1 : 1.7; this.pad = o.pad != null ? o.pad : 0.4;
    let minx = 1e9, minz = 1e9, maxx = -1e9, maxz = -1e9;
    const use = (boxes || []).filter(b => b.maxy > this.y0 && b.miny < this.y1 && isFinite(b.minx) && isFinite(b.maxx));
    (boxes || []).forEach(b => { if (!isFinite(b.minx) || !isFinite(b.maxx)) return; minx = Math.min(minx, b.minx); minz = Math.min(minz, b.minz); maxx = Math.max(maxx, b.maxx); maxz = Math.max(maxz, b.maxz); });
    if (minx > maxx) { minx = -10; maxx = 10; minz = -10; maxz = 10; }
    const m = o.margin != null ? o.margin : 12; minx -= m; minz -= m; maxx += m; maxz += m;
    const span = Math.max(maxx - minx, maxz - minz); this.cell = Math.max(o.cell || 0.5, span / 400);
    this.x0 = minx; this.z0 = minz; this.w = Math.ceil((maxx - minx) / this.cell) + 1; this.h = Math.ceil((maxz - minz) / this.cell) + 1;
    this.blocked = new Uint8Array(this.w * this.h);
    use.forEach(b => {
      const a = Math.max(0, Math.floor((b.minx - this.pad - this.x0) / this.cell)), c = Math.min(this.w - 1, Math.floor((b.maxx + this.pad - this.x0) / this.cell));
      const d = Math.max(0, Math.floor((b.minz - this.pad - this.z0) / this.cell)), e = Math.min(this.h - 1, Math.floor((b.maxz + this.pad - this.z0) / this.cell));
      for (let z = d; z <= e; z++) for (let x = a; x <= c; x++) this.blocked[z * this.w + x] = 1;
    });
  }
  cx(x) { return Math.floor((x - this.x0) / this.cell); } cz(z) { return Math.floor((z - this.z0) / this.cell); }
  wx(i) { return this.x0 + (i + 0.5) * this.cell; } wz(j) { return this.z0 + (j + 0.5) * this.cell; }
  isBlocked(i, j) { return i < 0 || j < 0 || i >= this.w || j >= this.h || this.blocked[j * this.w + i] === 1; }
  walkable(x, z) { return !this.isBlocked(this.cx(x), this.cz(z)); }
  // is the straight line from a to b free?
  clear(ax, az, bx, bz) {
    const d = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(d / (this.cell * 0.5)));
    for (let k = 0; k <= n; k++) { const t = k / n; if (this.isBlocked(this.cx(ax + (bx - ax) * t), this.cz(az + (bz - az) * t))) return false; }
    return true;
  }
  nearestOpen(i, j) {
    if (!this.isBlocked(i, j)) return [i, j];
    for (let r = 1; r < 24; r++) for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) { if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue; if (!this.isBlocked(i + dx, j + dz)) return [i + dx, j + dz]; }
    return null;
  }
  // returns [{x,z}, ...] from a to b (not including a). Empty when there is no way. Straight line when it is free.
  path(ax, az, bx, bz) {
    if (this.clear(ax, az, bx, bz)) return [{ x: bx, z: bz }];
    const s = this.nearestOpen(this.cx(ax), this.cz(az)), e = this.nearestOpen(this.cx(bx), this.cz(bz)); if (!s || !e) return [];
    const W = this.w, N = W * this.h, g = new Float32Array(N).fill(1e9), from = new Int32Array(N).fill(-1), closed = new Uint8Array(N);
    const si = s[1] * W + s[0], ei = e[1] * W + e[0], hh = (i) => { const x = i % W, z = (i / W) | 0; const dx = Math.abs(x - e[0]), dz = Math.abs(z - e[1]); return (dx + dz) + (1.4142 - 2) * Math.min(dx, dz); };
    const heap = [[hh(si), si]]; g[si] = 0;
    const push = (it) => { heap.push(it); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { let l = 2 * i + 1, r = l + 1, m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
    let found = false, it = 0;
    while (heap.length && it++ < 200000) {
      const [, cur] = pop(); if (closed[cur]) continue; closed[cur] = 1; if (cur === ei) { found = true; break; }
      const cx = cur % W, cz = (cur / W) | 0;
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dz) continue; const nx = cx + dx, nz = cz + dz; if (this.isBlocked(nx, nz)) continue;
        if (dx && dz && (this.isBlocked(cx + dx, cz) || this.isBlocked(cx, cz + dz))) continue; // no squeezing through corners
        const ni = nz * W + nx; if (closed[ni]) continue; const ng = g[cur] + (dx && dz ? 1.4142 : 1);
        if (ng < g[ni]) { g[ni] = ng; from[ni] = cur; push([ng + hh(ni), ni]); }
      }
    }
    if (!found) return [];
    const cells = []; for (let c = ei; c !== -1; c = from[c]) cells.push(c); cells.reverse();
    let pts = cells.map(c => ({ x: this.wx(c % W), z: this.wz((c / W) | 0) }));
    // pull the string tight: skip points we can see straight past
    const out = []; let a = { x: ax, z: az }, i = 0;
    while (i < pts.length) { let j = pts.length - 1; while (j > i && !this.clear(a.x, a.z, pts[j].x, pts[j].z)) j--; out.push(pts[j]); a = pts[j]; i = j + 1; }
    if (this.walkable(bx, bz)) out[out.length - 1] = { x: bx, z: bz };
    return out;
  }
}
export function boxesFrom(list) { return list.map(b => ({ minx: b.min.x, miny: b.min.y, minz: b.min.z, maxx: b.max.x, maxy: b.max.y, maxz: b.max.z })).filter(b => isFinite(b.minx) && isFinite(b.maxx) && b.maxx >= b.minx); }
