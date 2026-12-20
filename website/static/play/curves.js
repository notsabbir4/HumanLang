// Curves: a smooth line through your points, swept into a pipe, road, rail or ribbon. Pure functions (no three.js), so they also run in tests.
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

export const defaults = () => ({ points: [[-2, 0, 0], [-0.7, 0.8, 1], [0.7, -0.2, -1], [2, 0.5, 0]], closed: false, smooth: true, res: 12, shape: "pipe", sides: 8, radius: 0.12, radius2: 0.12, width: 1, thick: 0.05, caps: true, twist: 0 });

/** points along the line (Catmull-Rom through your points, or straight segments) */
export function sample(c) {
  const P = c.points; if (P.length < 2) return P.slice(); const n = P.length, out = [], res = Math.max(1, Math.min(64, c.res | 0 || 12));
  const get = i => c.closed ? P[((i % n) + n) % n] : P[Math.max(0, Math.min(n - 1, i))], segs = c.closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const p0 = get(i - 1), p1 = get(i), p2 = get(i + 1), p3 = get(i + 2);
    for (let k = 0; k < res; k++) {
      const t = k / res; if (!c.smooth) { out.push([p1[0] + (p2[0] - p1[0]) * t, p1[1] + (p2[1] - p1[1]) * t, p1[2] + (p2[2] - p1[2]) * t]); continue; }
      const t2 = t * t, t3 = t2 * t; out.push([0, 1, 2].map(j => 0.5 * ((2 * p1[j]) + (-p0[j] + p2[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t2 + (-p0[j] + 3 * p1[j] - 3 * p2[j] + p3[j]) * t3)));
    }
  }
  if (!c.closed) out.push(P[n - 1].slice()); return out;
}
export function length(c) { const s = sample(c); let L = 0; for (let i = 1; i < s.length; i++) L += Math.hypot(...sub(s[i], s[i - 1])); return L; }

/** the shape of the sweep: a ring (pipe), a flat strip (road, ribbon) or a flat strip with thickness (rail, plank) */
export function build(c) {
  const S = sample(c), v = [], f = []; if (S.length < 2) return { v, f };
  const n = S.length, closed = c.closed;
  // frames along the line (parallel transport, no sudden flips)
  const T = S.map((p, i) => norm(sub(S[closed ? (i + 1) % n : Math.min(n - 1, i + 1)], S[closed ? (i - 1 + n) % n : Math.max(0, i - 1)])));
  let up = Math.abs(T[0][1]) > 0.95 ? [1, 0, 0] : [0, 1, 0], N = [], B = [];
  for (let i = 0; i < n; i++) {
    if (i) { const ax = cross(T[i - 1], T[i]), s = Math.hypot(...ax); if (s > 1e-6) { const a = norm(ax), ang = Math.asin(Math.min(1, s)), co = Math.cos(ang), si = Math.sin(ang); up = add(add(mul(up, co), mul(cross(a, up), si)), mul(a, dot(a, up) * (1 - co))); } }
    const b = norm(cross(T[i], up)), nn = norm(cross(b, T[i])); N.push(nn); B.push(b); up = nn;
  }
  const tw = (c.twist || 0) * Math.PI / 180, rad = i => (c.radius + (c.radius2 - c.radius) * (i / Math.max(1, n - 1)));
  let prof = []; // [sideways, up] pairs around the cross-section
  if (c.shape === "pipe") { const k = Math.max(3, Math.min(48, c.sides | 0 || 8)); for (let i = 0; i < k; i++) { const a = i / k * Math.PI * 2; prof.push([Math.cos(a), Math.sin(a)]); } }
  else if (c.shape === "ribbon") prof = [[-0.5, 0], [0.5, 0]];
  else { const t = (c.thick || 0.05); prof = [[-0.5, t / 2], [0.5, t / 2], [0.5, -t / 2], [-0.5, -t / 2]]; } // "plank": a flat strip with thickness
  const m = prof.length, ring = c.shape === "pipe" || c.shape === "plank";
  for (let i = 0; i < n; i++) {
    const a = tw * (i / Math.max(1, n - 1)), ca = Math.cos(a), sa = Math.sin(a), sc = c.shape === "pipe" ? rad(i) : (c.width || 1);
    prof.forEach(([x, y]) => { const px = (x * ca - y * sa) * (c.shape === "pipe" ? sc : sc), py = (x * sa + y * ca) * (c.shape === "pipe" ? sc : 1); v.push(...add(S[i], add(mul(B[i], px), mul(N[i], py)))); });
  }
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) { const a = i * m, b = ((i + 1) % n) * m; for (let j = 0; j < (ring ? m : m - 1); j++) { const j2 = (j + 1) % m; f.push([a + j, b + j, b + j2, a + j2]); } }
  if (!closed && c.caps && ring) { const c0 = v.length / 3; v.push(...S[0]); for (let j = 0; j < m; j++) f.push([c0, j, (j + 1) % m]); const c1 = c0 + 1, e = (n - 1) * m; v.push(...S[n - 1]); for (let j = 0; j < m; j++) f.push([c1, e + (j + 1) % m, e + j]); }
  return { v, f };
}
