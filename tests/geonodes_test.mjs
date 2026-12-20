import * as G from "../website/static/play/geonodes.js";
import * as CV from "../website/static/play/curves.js";
import * as ME from "../website/static/play/meshedit.js";
import assert from "node:assert";
for (const [k, s] of Object.entries(G.SAMPLES)) { const m = G.evaluate(s.make()); assert(m.v.length > 30 && m.f.length > 5, k + " made nothing: " + m.v.length); for (const f of m.f) for (const i of f) assert(i >= 0 && i * 3 < m.v.length, k + " bad index"); assert(m.v.every(Number.isFinite), k + " NaN"); console.log(k, ME.vcount(m), "points", m.f.length, "faces"); }
const meadow = G.evaluate(G.SAMPLES.forest.make()); const cone = G.evaluate({ out: { geometry: { type: "cone", r: 0.25, h: 1.2, seg: 8 } } });
assert.strictEqual(ME.vcount(meadow), ME.vcount(cone) * 60, "60 cones");
const c = CV.defaults(); const b = CV.build(c); assert(b.f.length > 20); assert(b.v.every(Number.isFinite));
const m = { v: b.v, f: b.f, cr: {} }; assert(ME.volume(m) !== 0);
const ring = CV.build(Object.assign(CV.defaults(), { closed: true, points: [[1, 0, 0], [0, 0, 1], [-1, 0, 0], [0, 0, -1]], shape: "ribbon" })); assert(ring.f.length >= 40);
assert.strictEqual(G.evaluate({ out: {} }).v.length, 0);
console.log("geometry nodes ok");
