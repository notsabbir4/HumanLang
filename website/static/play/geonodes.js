// Geometry nodes: build a shape from boxes you connect (shapes, move/turn/size, scatter points, put copies on points, modifiers, pipes along curves).
// Same box-and-wire graph as node materials, but every box gives a mesh. Pure functions (tested in node).
import * as ME from "./meshedit.js";
import * as CV from "./curves.js";

const rnd = seed => { let s = (seed | 0) * 2654435761 >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; };
const empty = () => ({ v: [], f: [], cr: {} });
const join = (a, b) => { const o = ME.clone(a); ME.joinMeshes(o, ME.clone(b)); o.pts = (a.pts || []).concat(b.pts || []); return o; };
function xform(m, mv, rot, sc) {
  const o = ME.clone(m), ex = rot[0] * Math.PI / 180, ey = rot[1] * Math.PI / 180, ez = rot[2] * Math.PI / 180, cx = Math.cos(ex), sx = Math.sin(ex), cy = Math.cos(ey), sy = Math.sin(ey), cz = Math.cos(ez), sz = Math.sin(ez);
  const T = p => { let x = p[0] * sc[0], y = p[1] * sc[1], z = p[2] * sc[2], t; t = y * cx - z * sx; z = y * sx + z * cx; y = t; t = x * cy + z * sy; z = -x * sy + z * cy; x = t; t = x * cz - y * sz; y = x * sz + y * cz; x = t; return [x + mv[0], y + mv[1], z + mv[2]]; };
  for (let i = 0; i < o.v.length; i += 3) { const p = T([o.v[i], o.v[i + 1], o.v[i + 2]]); o.v[i] = p[0]; o.v[i + 1] = p[1]; o.v[i + 2] = p[2]; }
  if (m.pts) o.pts = m.pts.map(p => ({ p: T(p.p), n: p.n })); return o;
}
const MOD_PARAMS = ["mirror", "array", "solidify", "subsurf", "bevel", "smooth", "displace", "decimate", "wave", "twist", "taper", "triangulate"];
const num = (p, k, d) => p[k] == null ? d : Number(p[k]);

/** every kind of box: group, words, inputs (other boxes) [name, label], settings [key, label, "num", default] and what it makes */
export const KINDS = {
  cube: { g: "Shapes", label: "Box", p: [["x", "Width", "num", 1], ["y", "Height", "num", 1], ["z", "Depth", "num", 1]], run: (a, p) => ME.cube(num(p, "x", 1), num(p, "y", 1), num(p, "z", 1)) },
  sphere: { g: "Shapes", label: "Ball", p: [["r", "Radius", "num", 0.5], ["seg", "Segments", "num", 16]], run: (a, p) => ME.uvSphere(Math.max(3, num(p, "seg", 16)), Math.max(2, Math.round(num(p, "seg", 16) / 2)), num(p, "r", 0.5)) },
  cylinder: { g: "Shapes", label: "Cylinder", p: [["r", "Radius", "num", 0.5], ["h", "Height", "num", 1], ["seg", "Segments", "num", 16]], run: (a, p) => ME.cylinder(Math.max(3, num(p, "seg", 16)), 1, num(p, "r", 0.5), num(p, "h", 1), true) },
  cone: { g: "Shapes", label: "Cone", p: [["r", "Radius", "num", 0.5], ["h", "Height", "num", 1], ["seg", "Segments", "num", 16]], run: (a, p) => ME.cone(Math.max(3, num(p, "seg", 16)), num(p, "r", 0.5), num(p, "h", 1), true) },
  torus: { g: "Shapes", label: "Ring (torus)", p: [["R", "Big radius", "num", 0.4], ["r", "Tube radius", "num", 0.12]], run: (a, p) => ME.torus(32, 12, num(p, "R", 0.4), num(p, "r", 0.12)) },
  grid: { g: "Shapes", label: "Flat grid", p: [["x", "Width", "num", 4], ["z", "Depth", "num", 4], ["nx", "Cells across", "num", 4], ["nz", "Cells deep", "num", 4]], run: (a, p) => ME.plane(num(p, "x", 4), num(p, "z", 4), Math.max(1, Math.round(num(p, "nx", 4))), Math.max(1, Math.round(num(p, "nz", 4)))) },
  helix: { g: "Shapes", label: "Spiral pipe", p: [["radius", "Spiral radius", "num", 1], ["height", "Height", "num", 2], ["turns", "Turns", "num", 3], ["pipe", "Pipe thickness", "num", 0.08]], run: (a, p) => { const n = 12 * Math.max(1, Math.round(num(p, "turns", 3))), pts = []; for (let i = 0; i <= n; i++) { const t = i / n, ang = t * num(p, "turns", 3) * Math.PI * 2; pts.push([Math.cos(ang) * num(p, "radius", 1), t * num(p, "height", 2), Math.sin(ang) * num(p, "radius", 1)]); } const c = Object.assign(CV.defaults(), { points: pts, shape: "pipe", radius: num(p, "pipe", 0.08), radius2: num(p, "pipe", 0.08), res: 2 }); return CV.build(c); } },
  curve: { g: "Shapes", label: "Pipe along points", p: [["pts", "Points x,y,z; x,y,z; ...", "text", "-2,0,0; 0,1,1; 2,0,0"], ["pipe", "Thickness", "num", 0.1], ["shape", "Shape", "opt:pipe:Pipe;ribbon:Flat strip (road);plank:Plank", "pipe"], ["width", "Width (strip)", "num", 1]], run: (a, p) => { const pts = String(p.pts == null ? "-2,0,0; 0,1,1; 2,0,0" : p.pts).split(";").map(s => s.split(",").map(Number)).filter(q => q.length === 3 && q.every(isFinite)); if (pts.length < 2) return empty(); return CV.build(Object.assign(CV.defaults(), { points: pts, shape: p.shape || "pipe", radius: num(p, "pipe", 0.1), radius2: num(p, "pipe", 0.1), width: num(p, "width", 1) })); } },
  move: { g: "Place", label: "Move, turn, size", i: [["geo", "Shape"]], p: [["x", "Move X", "num", 0], ["y", "Move Y", "num", 0], ["z", "Move Z", "num", 0], ["rx", "Turn X", "num", 0], ["ry", "Turn Y", "num", 0], ["rz", "Turn Z", "num", 0], ["s", "Size", "num", 1]], run: (a, p) => xform(a.geo || empty(), [num(p, "x", 0), num(p, "y", 0), num(p, "z", 0)], [num(p, "rx", 0), num(p, "ry", 0), num(p, "rz", 0)], [num(p, "s", 1), num(p, "s", 1), num(p, "s", 1)]) },
  join: { g: "Place", label: "Join two", i: [["a", "A"], ["b", "B"]], run: a => join(a.a || empty(), a.b || empty()) },
  scatter: { g: "Points", label: "Scatter points on a surface", i: [["geo", "Surface"]], p: [["count", "How many", "num", 30], ["seed", "Random seed", "num", 1]], run: (a, p) => {
    const m = a.geo || empty(), r = rnd(num(p, "seed", 1)), tris = ME.triangulate(m, true), areas = tris.map(t => { const A = [m.v[t[0] * 3], m.v[t[0] * 3 + 1], m.v[t[0] * 3 + 2]], B = [m.v[t[1] * 3], m.v[t[1] * 3 + 1], m.v[t[1] * 3 + 2]], C = [m.v[t[2] * 3], m.v[t[2] * 3 + 1], m.v[t[2] * 3 + 2]], u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], w = [C[0] - A[0], C[1] - A[1], C[2] - A[2]], cr = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; return { A, B, C, n: cr, a: Math.hypot(...cr) / 2 }; });
    const tot = areas.reduce((s, q) => s + q.a, 0), o = empty(); o.pts = []; if (!tot) return o;
    for (let i = 0; i < Math.min(5000, Math.round(num(p, "count", 30))); i++) { let x = r() * tot, q = areas[areas.length - 1]; for (const t of areas) { if ((x -= t.a) <= 0) { q = t; break; } } let u = r(), w = r(); if (u + w > 1) { u = 1 - u; w = 1 - w; } const L = Math.hypot(...q.n) || 1; o.pts.push({ p: [q.A[0] + (q.B[0] - q.A[0]) * u + (q.C[0] - q.A[0]) * w, q.A[1] + (q.B[1] - q.A[1]) * u + (q.C[1] - q.A[1]) * w, q.A[2] + (q.B[2] - q.A[2]) * u + (q.C[2] - q.A[2]) * w], n: [q.n[0] / L, q.n[1] / L, q.n[2] / L] }); }
    return o; } },
  vertpts: { g: "Points", label: "Points at every corner", i: [["geo", "Shape"]], run: a => { const m = a.geo || empty(), o = empty(); o.pts = []; for (let i = 0; i < m.v.length; i += 3) o.pts.push({ p: [m.v[i], m.v[i + 1], m.v[i + 2]], n: [0, 1, 0] }); return o; } },
  instance: { g: "Points", label: "Put a copy on every point", i: [["pts", "Points"], ["geo", "Copy of"]], p: [["s", "Size", "num", 1], ["rand", "Random size (0 to 1)", "num", 0], ["spin", "Random turn (degrees)", "num", 0], ["align", "Stand on the surface (1 = yes)", "num", 0], ["seed", "Random seed", "num", 1]], run: (a, p) => {
    const P = a.pts || empty(), G = a.geo || empty(), r = rnd(num(p, "seed", 1)); let out = empty(); const pts = P.pts || [];
    for (let i = 0; i < pts.length && ME.vcount(out) < 600000; i++) { const s = num(p, "s", 1) * (1 + (r() * 2 - 1) * num(p, "rand", 0)), yaw = (r() * 2 - 1) * num(p, "spin", 0); let rx = 0, rz = 0; if (num(p, "align", 0)) { const n = pts[i].n; rx = Math.atan2(n[2], n[1]) * 180 / Math.PI; rz = -Math.atan2(n[0], n[1]) * 180 / Math.PI; } out = join(out, xform(G, pts[i].p, [rx, yaw, rz], [s, s, s])); }
    return out; } },
  noise: { g: "Change", label: "Bumpy (noise)", i: [["geo", "Shape"]], p: [["strength", "Strength", "num", 0.1], ["scale", "Noise size", "num", 3], ["seed", "Seed", "num", 1]], run: (a, p) => ME.applyMod(a.geo || empty(), { t: "displace", strength: num(p, "strength", 0.1), scale: num(p, "scale", 3), seed: num(p, "seed", 1) }) },
  extrude: { g: "Change", label: "Pull faces out (extrude)", i: [["geo", "Shape"]], p: [["amount", "How far", "num", 0.3]], run: (a, p) => { const m = ME.clone(a.geo || empty()), all = m.f.map((_, i) => i); if (!all.length) return m; const nrm = ME.faceNormal(m, m.f[0]); const r = ME.extrudeFaces(m, all); const vs = new Set(); all.forEach(fi => m.f[fi].forEach(v => vs.add(v))); const vn = ME.vertexNormals(m); vs.forEach(v => { for (let k = 0; k < 3; k++) m.v[v * 3 + k] += vn[v * 3 + k] * num(p, "amount", 0.3); }); return m; } },
  mirror: { g: "Change", label: "Mirror", i: [["geo", "Shape"]], p: [["axis", "Axis (0 X, 1 Y, 2 Z)", "num", 0]], run: (a, p) => ME.applyMod(a.geo || empty(), { t: "mirror", axis: num(p, "axis", 0) }) },
  array: { g: "Change", label: "Copies in a row", i: [["geo", "Shape"]], p: [["count", "Copies", "num", 4], ["x", "Gap X", "num", 1.5], ["y", "Gap Y", "num", 0], ["z", "Gap Z", "num", 0]], run: (a, p) => ME.applyMod(a.geo || empty(), { t: "array", count: Math.max(1, Math.min(200, num(p, "count", 4))), offset: [num(p, "x", 1.5), num(p, "y", 0), num(p, "z", 0)] }) },
  smoothen: { g: "Change", label: "Smooth it (subdivide)", i: [["geo", "Shape"]], p: [["levels", "Levels (1 to 3)", "num", 1]], run: (a, p) => ME.applyMod(a.geo || empty(), { t: "subsurf", levels: Math.min(3, Math.max(1, num(p, "levels", 1))) }) },
  thick: { g: "Change", label: "Make it thick (solidify)", i: [["geo", "Shape"]], p: [["thickness", "Thickness", "num", 0.1]], run: (a, p) => ME.applyMod(a.geo || empty(), { t: "solidify", thickness: num(p, "thickness", 0.1), offset: -1 }) },
  twist: { g: "Change", label: "Twist", i: [["geo", "Shape"]], p: [["degrees", "Degrees", "num", 90], ["axis", "Along axis (0 X, 1 Y, 2 Z)", "num", 1]], run: (a, p) => ME.applyMod(a.geo || empty(), { t: "twist", degrees: num(p, "degrees", 90), axis: num(p, "axis", 1) }) },
  taper: { g: "Change", label: "Taper (thin to a point)", i: [["geo", "Shape"]], p: [["amount", "Amount", "num", 0.7], ["axis", "Along axis (0 X, 1 Y, 2 Z)", "num", 1]], run: (a, p) => ME.applyMod(a.geo || empty(), { t: "taper", amount: num(p, "amount", 0.7), axis: num(p, "axis", 1) }) },
  wave: { g: "Change", label: "Wave", i: [["geo", "Shape"]], p: [["strength", "Height", "num", 0.2], ["length", "Wave length", "num", 1], ["axis", "Axis (0 X, 1 Y, 2 Z)", "num", 1]], run: (a, p) => ME.applyMod(a.geo || empty(), { t: "wave", strength: num(p, "strength", 0.2), length: num(p, "length", 1), axis: num(p, "axis", 1) }) },
  bevel: { g: "Change", label: "Round the sharp edges", i: [["geo", "Shape"]], p: [["width", "Width", "num", 0.05], ["segments", "Smoothness", "num", 2]], run: (a, p) => ME.applyMod(a.geo || empty(), { t: "bevel", width: num(p, "width", 0.05), segments: num(p, "segments", 2), angle: 35 }) },
};
export const GROUPS = ["Shapes", "Place", "Points", "Change"];
export const OUTPUTS = [["geometry", "The finished shape", null]];
export function node(type, over) { const k = KINDS[type] || KINDS.cube, o = { type }; (k.p || []).forEach(q => { if (q[3] !== undefined) o[q[0]] = q[3]; }); return Object.assign(o, over || {}); }
export function walk(n, fn) { if (!n) return; fn(n); Object.values(n.in || {}).forEach(c => walk(c, fn)); }

/** run the graph: the mesh the "finished shape" box gives (flat points + faces), or an empty one */
export function evaluate(g) {
  const root = g && g.out && g.out.geometry; if (!root) return empty();
  const go = (n, depth) => {
    if (!n || depth > 40) return empty(); const K = KINDS[n.type]; if (!K) return empty(); const a = {};
    (K.i || []).forEach(([k]) => { a[k] = n.in && n.in[k] ? go(n.in[k], depth + 1) : null; });
    let r = K.run(a, n); if (r && r.v && r.v.length > 3 * 900000) r = empty(); return r || empty();
  };
  const m = go(root, 0); const o = { v: m.v.slice(), f: m.f.map(f => f.slice()), cr: m.cr || {} }; return o;
}
export const SAMPLES = {
  forest: { name: "Meadow of cones", make: () => ({ out: { geometry: { type: "instance", s: 1, rand: 0.5, spin: 180, align: 0, seed: 3, in: { pts: { type: "scatter", count: 60, seed: 2, in: { geo: { type: "grid", x: 12, z: 12, nx: 4, nz: 4 } } }, geo: { type: "cone", r: 0.25, h: 1.2, seg: 8 } } } }, free: [] }) },
  spiral: { name: "Spiral staircase", make: () => ({ out: { geometry: { type: "join", in: { a: { type: "helix", radius: 1, height: 3, turns: 3, pipe: 0.06 }, b: { type: "array", count: 12, x: 0, y: 0.25, z: 0, in: { geo: { type: "move", ry: 0, in: { geo: { type: "cube", x: 1, y: 0.05, z: 0.3 } } } } } } } }, free: [] }) },
  rock: { name: "Rocky blob", make: () => ({ out: { geometry: { type: "noise", strength: 0.18, scale: 2.5, seed: 4, in: { geo: { type: "smoothen", levels: 2, in: { geo: { type: "sphere", r: 0.7, seg: 12 } } } } } }, free: [] }) },
  fence: { name: "Picket fence", make: () => ({ out: { geometry: { type: "join", in: { a: { type: "array", count: 10, x: 0.4, y: 0, z: 0, in: { geo: { type: "move", y: 0.5, in: { geo: { type: "cube", x: 0.12, y: 1, z: 0.05 } } } } }, b: { type: "move", x: 1.8, y: 0.7, in: { geo: { type: "cube", x: 4, y: 0.08, z: 0.06 } } } } } }, free: [] }) },
};
