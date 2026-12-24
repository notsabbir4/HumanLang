/* HumanLang Play: car rigs.
   Easy way: the person says which parts are the wheels (the rest is the body); autoCar() makes the whole rig:
     Root > BodyGroup (the body leans and dips on its springs), Root > Wheel_FL/FR/RL/RR (steer) > Spin_xx (turn), one rigid part per bone,
     and turns the model so it faces +Z (the way vehicles drive in Play).
   Independent way: the person builds their own bones (any names, any shape of rig) and only says which bone is which: o.carRig = { body, wheels: { FL: { steer, spin }, ... }, radius }.
   Both end up as o.carRig, which vehicle.js reads. Everything here is plain maths on part sizes (no three.js), so it is tested without a browser. */

export const WHEELS = ["FL", "FR", "RL", "RR"];
export const WHEEL_NAMES = { FL: "front left", FR: "front right", RL: "rear left", RR: "rear right" };

const union = list => { const lo = [1e30, 1e30, 1e30], hi = [-1e30, -1e30, -1e30]; list.forEach(p => { for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], p.min[i]); hi[i] = Math.max(hi[i], p.max[i]); } }); return { min: lo, max: hi, center: lo.map((v, i) => (v + hi[i]) / 2), size: lo.map((v, i) => hi[i] - v) }; };

/** which parts look like wheels? { partName: "wheel" | "body" } from the names and from the shape (a flat round disc, low down, sticking out sideways) */
export function guessRoles(infos) {
  const out = {}; if (!infos.length) return out; const all = union(infos), H = all.size[1], L = Math.max(all.size[0], all.size[2]);
  infos.forEach(p => {
    const s = p.size, dims = [s[0], s[1], s[2]], order = [0, 1, 2].sort((a, b) => dims[a] - dims[b]), thin = order[0], big = dims[order[2]], mid = dims[order[1]], thick = dims[thin];
    const byName = /wheel|tyre|tire|rim|hubcap|rueda|roue|felge|reifen/i.test(p.name);
    const disc = thin !== 1 && thick < 0.75 * mid && mid > 0.8 * big && big < 0.5 * L && big > 0.07 * L && p.center[1] < all.min[1] + 0.5 * H;
    out[p.name] = byName || disc ? "wheel" : "body";
  });
  return out;
}

/** wheel parts -> wheel sets (a tyre, its rim and its brake disc belong together because they sit in the same place). Returns [{ parts, center, radius, width }] */
export function groupWheels(infos, roles) {
  const wp = infos.filter(p => roles[p.name] === "wheel"), sets = [];
  wp.forEach(p => {
    const r = Math.max(p.size[0], p.size[1], p.size[2]) / 2; let hit = null;
    sets.forEach(s => { const d = Math.hypot(s.center[0] - p.center[0], s.center[1] - p.center[1], s.center[2] - p.center[2]); if (d < Math.max(s.radius, r) * 0.7) hit = s; });
    if (hit) { hit.parts.push(p); const u = union(hit.parts); hit.center = u.center; hit.radius = Math.max(hit.radius, r); hit.box = u; }
    else sets.push({ parts: [p], center: p.center.slice(), radius: r, box: union([p]) });
  });
  sets.forEach(s => { const u = union(s.parts), d = u.size; const thin = [0, 1, 2].sort((a, b) => d[a] - d[b])[0]; s.axle = thin === 2 ? "z" : "x"; s.width = d[thin]; s.radius = Math.max(...d.filter((v, i) => i !== thin)) / 2; });
  return sets;
}

/** which end is the front? The cabin (the highest part) sits behind the middle of most cars, so the front is the way from the cabin to the middle. [x, z] unit vector along the long axis, or +Z when it cannot tell */
export function guessFront(infos, roles) {
  const body = infos.filter(p => roles[p.name] !== "wheel"); if (!body.length) return [0, 1];
  const all = union(infos), alongX = all.size[0] > all.size[2], top = body.slice().sort((a, b) => b.max[1] - a.max[1])[0];
  const d = alongX ? all.center[0] - top.center[0] : all.center[2] - top.center[2], s = d < -0.02 * (alongX ? all.size[0] : all.size[2]) ? -1 : 1;
  return alongX ? [s, 0] : [0, s];
}
export const yawFor = f => (Math.round(Math.atan2(-f[0], f[1]) * 180 / Math.PI * 1000) / 1000) + 0 || 0;
const rot = (p, yaw) => { const t = yaw * Math.PI / 180, c = Math.cos(t), s = Math.sin(t); return [p[0] * c + p[2] * s, p[1], -p[0] * s + p[2] * c]; };

/** the whole easy rig. infos: partInfo of the model; roles: { part: "wheel"|"body" } (all parts not "wheel" belong to the body); front: [x, z].
    Returns { skel, carRig } or { error } */
export function autoCar(infos, roles, front) {
  const sets = groupWheels(infos, roles);
  if (sets.length !== 4) return { error: sets.length ? "I found " + sets.length + " wheel" + (sets.length === 1 ? "" : "s") + " but a car needs 4. Mark the wheel parts yourself (or cut a part into pieces) and try again." : "No wheels are marked. Mark the four wheel parts (a tyre and its rim can both be marked)." };
  const yaw = yawFor(front || guessFront(infos, roles)), body = infos.filter(p => roles[p.name] !== "wheel"), all = union(infos), bb = body.length ? union(body) : all;
  // left/right and front/back are decided after the model is turned to face +Z
  const w = sets.map(s => ({ s, r: rot(s.center, yaw) })).sort((a, b) => b.r[2] - a.r[2]), fr = w.slice(0, 2).sort((a, b) => b.r[0] - a.r[0]), rr = w.slice(2).sort((a, b) => b.r[0] - a.r[0]);
  const slot = { FL: fr[0], FR: fr[1], RL: rr[0], RR: rr[1] };
  const H = all.size[1], bones = [], add = (name, parent, head, tail) => { bones.push({ name, parent: parent == null ? -1 : bones.findIndex(b => b.name === parent), head, tail }); return name; };
  const bodyHead = [bb.center[0], all.min[1], bb.center[2]], inv = p => rot(p, -yaw);   // bones are written in the model's own space; the build turns them
  add("Root", null, bodyHead.slice(), [bodyHead[0], bodyHead[1] + 0.15 * H, bodyHead[2]]);
  add("BodyGroup", "Root", bodyHead.slice(), [bodyHead[0], bodyHead[1] + 0.4 * H, bodyHead[2]]);
  const bind = {}, radii = [], wheels = {};
  WHEELS.forEach(k => {
    const s = slot[k].s, c = s.center, ax = s.axle === "x" ? [1, 0, 0] : [0, 0, 1], side = k[1] === "L" ? 1 : -1;
    // a wheel's axle runs across the car: x in the turned model, which is x or z in the model's own space
    const accross = inv([side * 1, 0, 0]), tail = [c[0] + accross[0] * s.width * 0.5, c[1] + accross[1] * s.width * 0.5, c[2] + accross[2] * s.width * 0.5];
    add("Wheel_" + k, "Root", c.slice(), tail); add("Spin_" + k, "Wheel_" + k, c.slice(), [c[0], c[1] + s.radius * 0.8, c[2]]);
    s.parts.forEach(p => { bind[p.name] = "Spin_" + k; }); radii.push(s.radius); wheels[k] = { steer: "Wheel_" + k, spin: "Spin_" + k };
  });
  body.forEach(p => { bind[p.name] = "BodyGroup"; });
  const radius = Math.round(radii.reduce((a, b) => a + b, 0) / radii.length * 1000) / 1000;
  return { skel: { bones, bind, split: [], yaw, clips: [], rev: 1, car: true }, carRig: { auto: true, body: "BodyGroup", wheels, radius, yaw } };
}

/** the same shape of answer for the independent way: the person's own bone names */
export function ownCar(map, radius) {
  const wheels = {}; WHEELS.forEach(k => { const m = map.wheels && map.wheels[k]; if (m && (m.steer || m.spin)) wheels[k] = { steer: m.steer || m.spin, spin: m.spin || m.steer }; });
  return { auto: false, body: map.body || "", wheels, radius: radius > 0 ? radius : 0.38, yaw: 0 };
}
export const carRigReady = c => !!(c && c.wheels && WHEELS.every(k => c.wheels[k] && c.wheels[k].spin));
