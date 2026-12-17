/* HumanLang Play: rigging your own shapes. Skeleton templates, automatic skin weights and ready-made clips.
   Pure maths on the plain mesh (no three.js). A rig is { bones: [{ name, parent, head, tail }], clips: [{ name, duration, loop, keys: [{ t, pose }] }] }
   where parent is an index (-1 for a root), head / tail are points in the shape's own space and pose is { BoneName: [x, y, z] } turns in degrees. */
import { bounds, vcount, vertNeighbours } from "./meshedit.js";

const segDist = (p, a, b) => { const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], ap = [p[0] - a[0], p[1] - a[1], p[2] - a[2]], l2 = ab[0] * ab[0] + ab[1] * ab[1] + ab[2] * ab[2]; let t = l2 > 1e-14 ? (ap[0] * ab[0] + ap[1] * ab[1] + ap[2] * ab[2]) / l2 : 0; t = Math.max(0, Math.min(1, t)); return Math.hypot(ap[0] - ab[0] * t, ap[1] - ab[1] * t, ap[2] - ab[2] * t); };
export function boneLength(b) { return Math.hypot(b.tail[0] - b.head[0], b.tail[1] - b.head[1], b.tail[2] - b.head[2]); }
/** a person standing up (feet down on Y, facing +Z) with arms out (T), slightly down (A) or at the sides */
export function humanoid(m, pose = "T") {
  const { lo, hi } = bounds(m), H = hi[1] - lo[1] || 1, W = hi[0] - lo[0] || 1, cx = (lo[0] + hi[0]) / 2, cz = (lo[2] + hi[2]) / 2, y = f => lo[1] + H * f, P = (x, yy, z = 0) => [cx + x, yy, cz + z];
  const bones = [], add = (name, parent, head, tail) => { bones.push({ name, parent: parent == null ? -1 : bones.findIndex(b => b.name === parent), head, tail }); };
  add("Hips", null, P(0, y(0.5)), P(0, y(0.56))); add("Spine", "Hips", P(0, y(0.56)), P(0, y(0.66))); add("Chest", "Spine", P(0, y(0.66)), P(0, y(0.78))); add("Neck", "Chest", P(0, y(0.78)), P(0, y(0.84))); add("Head", "Neck", P(0, y(0.84)), P(0, y(1)));
  const sx = 0.09 * H, armLen = Math.max(0.3 * H, W / 2 - sx), dir = pose === "T" ? [1, 0] : pose === "A" ? [Math.cos(0.6), -Math.sin(0.6)] : [0.12, -1], dl = Math.hypot(dir[0], dir[1]);
  [["L", 1], ["R", -1]].forEach(([s, sg]) => {
    const at = f => P(sg * (sx + dir[0] / dl * armLen * f), y(0.76) + dir[1] / dl * armLen * f), arm = pose === "T" ? 1 : 0.95;
    add("UpperArm_" + s, "Chest", at(0), at(0.45 * arm)); add("LowerArm_" + s, "UpperArm_" + s, at(0.45 * arm), at(0.9 * arm)); add("Hand_" + s, "LowerArm_" + s, at(0.9 * arm), at(1.05 * arm));
    const lx = sg * 0.09 * H; add("UpperLeg_" + s, "Hips", P(lx, y(0.5)), P(lx, y(0.28))); add("LowerLeg_" + s, "UpperLeg_" + s, P(lx, y(0.28)), P(lx, y(0.06))); add("Foot_" + s, "LowerLeg_" + s, P(lx, y(0.06)), P(lx, y(0.02), 0.12 * H));
  });
  return bones;
}
/** a line of bones from a to b (a tail, a rope, a tentacle, a spine) */
export function chain(a, b, count = 5, prefix = "Bone") { const bones = []; for (let i = 0; i < count; i++) { const t0 = i / count, t1 = (i + 1) / count, L = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; bones.push({ name: prefix + "_" + (i + 1), parent: i - 1, head: L(t0), tail: L(t1) }); } return bones; }
/** skin weights from the distance to each bone, then smoothed over the surface. Sets m.w = [[bone, weight, ...] per point] (at most 4 bones) */
export function autoWeights(m, bones, opt = {}) {
  const n = vcount(m), nb = bones.length, passes = opt.smooth != null ? opt.smooth : 4, power = opt.power || 3; if (!nb) { delete m.w; return; }
  const W = new Float32Array(n * nb);
  for (let i = 0; i < n; i++) { const p = [m.v[i * 3], m.v[i * 3 + 1], m.v[i * 3 + 2]]; let s = 0; for (let b = 0; b < nb; b++) { const d = segDist(p, bones[b].head, bones[b].tail), w = 1 / Math.pow(d + 1e-3 * (boneLength(bones[b]) + 0.01), power); W[i * nb + b] = w; s += w; } for (let b = 0; b < nb; b++) W[i * nb + b] /= s; }
  if (passes > 0) { const nbr = vertNeighbours(m); let cur = W; for (let k = 0; k < passes; k++) { const nx = new Float32Array(n * nb); for (let i = 0; i < n; i++) { const ns = nbr[i], c = ns.size; for (let b = 0; b < nb; b++) { let s = 0; ns.forEach(j => s += cur[j * nb + b]); nx[i * nb + b] = c ? cur[i * nb + b] * 0.5 + s / c * 0.5 : cur[i * nb + b]; } } cur = nx; } W.set(cur); }
  m.w = new Array(n); for (let i = 0; i < n; i++) { const list = []; for (let b = 0; b < nb; b++) if (W[i * nb + b] > 0.015) list.push([b, W[i * nb + b]]); list.sort((a, c) => c[1] - a[1]); const keep = list.slice(0, 4), sum = keep.reduce((s, x) => s + x[1], 0) || 1; m.w[i] = keep.flatMap(x => [x[0], x[1] / sum]); }
}
/** every point belongs 100% to its nearest bone (rigid, for robots and machines) */
export function rigidWeights(m, bones) { const n = vcount(m); m.w = new Array(n); for (let i = 0; i < n; i++) { const p = [m.v[i * 3], m.v[i * 3 + 1], m.v[i * 3 + 2]]; let best = 0, bd = 1e30; bones.forEach((b, k) => { const d = segDist(p, b.head, b.tail); if (d < bd) { bd = d; best = k; } }); m.w[i] = [best, 1]; } }

// ------------------------------------------------------------------ clips
const has = (bones, n) => bones.some(b => b.name === n);
/** ready-made clips for the person skeleton. kind: idle | walk | run | wave | jump */
export function presetClip(kind, bones) {
  const S = (t, pose) => { const o = {}; Object.keys(pose).forEach(k => { if (has(bones, k)) o[k] = pose[k]; }); return { t, pose: o }; };
  if (kind === "walk" || kind === "run") {
    const a = kind === "run" ? 45 : 28, k = kind === "run" ? 70 : 40, arm = kind === "run" ? 50 : 30, dur = kind === "run" ? 0.6 : 1, f = (t, s) => { const L = Math.sin(s), R = -L; return S(t, { UpperLeg_L: [L * a, 0, 0], UpperLeg_R: [R * a, 0, 0], LowerLeg_L: [Math.max(0, -Math.cos(s)) * k, 0, 0], LowerLeg_R: [Math.max(0, Math.cos(s)) * k, 0, 0], UpperArm_L: [R * arm, 0, 0], UpperArm_R: [L * arm, 0, 0], LowerArm_L: [-20 - (kind === "run" ? 40 : 0), 0, 0], LowerArm_R: [-20 - (kind === "run" ? 40 : 0), 0, 0], Spine: [kind === "run" ? 12 : 3, L * 4, 0], Hips: [0, -L * 4, 0] }); };
    const keys = []; for (let i = 0; i <= 8; i++) keys.push(f(dur * i / 8, Math.PI * 2 * i / 8)); return { name: kind, duration: dur, loop: true, keys };
  }
  if (kind === "wave") { const keys = []; for (let i = 0; i <= 6; i++) { const s = Math.sin(i / 6 * Math.PI * 4); keys.push(S(i / 6 * 1.5, { UpperArm_R: [0, 0, 130], LowerArm_R: [0, 0, 20 + s * 25], Head: [0, s * 6, 0] })); } return { name: "wave", duration: 1.5, loop: true, keys }; }
  if (kind === "jump") return { name: "jump", duration: 0.8, loop: false, keys: [S(0, { UpperLeg_L: [0, 0, 0] }), S(0.2, { UpperLeg_L: [-40, 0, 0], UpperLeg_R: [-40, 0, 0], LowerLeg_L: [70, 0, 0], LowerLeg_R: [70, 0, 0], UpperArm_L: [20, 0, 0], UpperArm_R: [20, 0, 0], Spine: [15, 0, 0] }), S(0.5, { UpperLeg_L: [15, 0, 0], UpperLeg_R: [-15, 0, 0], LowerLeg_L: [20, 0, 0], LowerLeg_R: [40, 0, 0], UpperArm_L: [-120, 0, 0], UpperArm_R: [-120, 0, 0] }), S(0.8, { UpperLeg_L: [0, 0, 0] })] };
  const keys = []; for (let i = 0; i <= 4; i++) { const s = Math.sin(i / 4 * Math.PI * 2); keys.push(S(i / 4 * 3, { Chest: [s * 2.5, 0, 0], Spine: [s * 1.5, 0, 0], Head: [-s * 1.5, 0, 0], UpperArm_L: [0, 0, -2 - s * 1.5], UpperArm_R: [0, 0, 2 + s * 1.5] })); } return { name: "idle", duration: 3, loop: true, keys };
}
export function validateRig(r) { return !!(r && Array.isArray(r.bones) && r.bones.length); }
