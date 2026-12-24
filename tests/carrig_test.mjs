// Car rig maths without a browser: wheels are found, the model is turned to face +Z, left and right are right.
import * as R from "../website/static/play/carrig.js";
import assert from "node:assert";
const box = (name, c, s) => ({ name, center: c, size: s, min: c.map((v, i) => v - s[i] / 2), max: c.map((v, i) => v + s[i] / 2), verts: 100 });
// a car 4 long (along X here, so the model has to be turned), 1.8 wide, wheels r=0.35, the cabin is behind the middle
const car = (axisX) => {
  const p = (x, y, z) => axisX ? [x, y, z] : [z, y, x];     // along-car x, up y, across z
  const s = (a, b, c) => axisX ? [a, b, c] : [c, b, a];
  return [box("Body", p(0, 0.7, 0), s(4, 0.6, 1.8)), box("Cabin", p(-0.4, 1.2, 0), s(1.8, 0.5, 1.5)), box("Glass", p(-0.4, 1.2, 0), s(1.6, 0.4, 1.4)),
    box("Wheel1", p(1.3, 0.35, 0.95), s(0.7, 0.7, 0.28)), box("Wheel2", p(1.3, 0.35, -0.95), s(0.7, 0.7, 0.28)), box("Wheel3", p(-1.3, 0.35, 0.95), s(0.7, 0.7, 0.28)), box("Wheel4", p(-1.3, 0.35, -0.95), s(0.7, 0.7, 0.28)),
    box("Rim1", p(1.3, 0.35, 1.05), s(0.4, 0.4, 0.1))];
};
for (const axisX of [true, false]) {
  const infos = car(axisX), roles = R.guessRoles(infos);
  assert.strictEqual(Object.values(roles).filter(r => r === "wheel").length, 5, JSON.stringify(roles));
  assert.strictEqual(roles.Body, "body"); assert.strictEqual(roles.Glass, "body");
  const front = R.guessFront(infos, roles); assert.deepStrictEqual(front.map(v => Math.abs(v)), axisX ? [1, 0] : [0, 1]); assert.ok(front[axisX ? 0 : 1] > 0, "cabin is behind the middle, so the front is +");
  const r = R.autoCar(infos, roles, front); assert.ok(!r.error, r.error);
  assert.deepStrictEqual(Object.keys(r.carRig.wheels), ["FL", "FR", "RL", "RR"]); assert.ok(R.carRigReady(r.carRig));
  assert.strictEqual(r.skel.bones.length, 2 + 8); assert.strictEqual(r.skel.bind.Body, "BodyGroup"); assert.strictEqual(r.skel.bind.Rim1, r.skel.bind.Wheel1, "a rim goes with its tyre");
  assert.ok(Math.abs(r.carRig.radius - 0.35) < 0.02, r.carRig.radius);
  assert.strictEqual(r.skel.yaw, axisX ? -90 : 0);
  // front left is on the left (+x) once the car faces +Z: check by turning the wheel centre
  const spin = n => r.skel.bones.find(b => b.name === n).head, t = r.skel.yaw * Math.PI / 180, turn = p => [p[0] * Math.cos(t) + p[2] * Math.sin(t), p[1], -p[0] * Math.sin(t) + p[2] * Math.cos(t)];
  const fl = turn(spin("Spin_FL")), fr = turn(spin("Spin_FR")), rl = turn(spin("Spin_RL"));
  assert.ok(fl[0] > 0 && fr[0] < 0 && fl[2] > 0 && rl[2] < 0, JSON.stringify([fl, fr, rl]));
  // a flip of the front turns the other way and swaps front and back
  const back = R.autoCar(infos, roles, front.map(v => -v)); assert.ok(Math.abs(Math.abs(back.skel.yaw - r.skel.yaw) - 180) < 1e-6);
}
const bad = R.autoCar(car(true), { Body: "body" }, [1, 0]); assert.ok(bad.error && /No wheels/.test(bad.error));
const own = R.ownCar({ body: "Shell", wheels: { FL: { spin: "A" }, FR: { spin: "B" }, RL: { spin: "C" }, RR: { spin: "D", steer: "E" } } }, 0.4);
assert.ok(R.carRigReady(own)); assert.strictEqual(own.wheels.RR.steer, "E"); assert.strictEqual(own.wheels.FL.steer, "A");
console.log("car rig ok");
