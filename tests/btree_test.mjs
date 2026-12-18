import { Tree, node, TEMPLATES, count, S, F, R } from "../website/static/play/btree.js";
class V { constructor(x=0,y=0,z=0){this.x=x;this.y=y;this.z=z;} clone(){return new V(this.x,this.y,this.z);} }
const THREE = { Vector3: V };
const eq = (a, b, m) => { if (a !== b) { console.error("FAIL " + m + ": " + a + " != " + b); process.exit(1); } };
const mk = (over) => { const vars = new Map(); const L = Object.assign({ vars, alert: false, rand: () => 0.5, getVar: n => vars.get(n) || 0, setVar: (n, v) => vars.set(n, v), say() { }, raise() { this.alert = true; },
  btSees: () => false, btPos: () => new THREE.Vector3(5, 0, 0), btDist: () => 1, btHealth: () => 80, btWalk: () => true, btFace: () => true, btClip() { }, btAttack: () => true, btLimp() { }, btPatrol: () => true }, over || {}); return L; };
const c = { g: { position: new THREE.Vector3() } };
const run = (root, L, n = 1) => { const t = new Tree(root, L, c); let r; for (let i = 0; i < n; i++) r = t.tick(0.1); return [r, t]; };
// sequence stops at the first failure, selector at the first success
let r = node("sequence", { kids: [node("setVar", { name: "a", value: 1 }), node("sees"), node("setVar", { name: "b", value: 1 })] });
let L = mk(); eq(run(r, L)[0], F, "sequence fails"); eq(L.vars.get("a"), 1, "first ran"); eq(L.vars.get("b"), undefined, "after failure did not run");
r = node("selector", { kids: [node("sees"), node("setVar", { name: "x", value: 2 }), node("setVar", { name: "y", value: 2 })] });
L = mk(); eq(run(r, L)[0], S, "selector works"); eq(L.vars.get("x"), 2, "second ran"); eq(L.vars.get("y"), undefined, "third skipped");
// invert, wait is running then done
eq(run(node("invert", { kids: [node("sees")] }), mk())[0], S, "invert");
const w = node("wait", { secs: 0.35 }); const [rw, t] = run(w, mk(), 3); eq(rw, R, "still waiting"); eq(t.tick(0.1), S, "wait done");
// sequence remembers a running child
r = node("sequence", { kids: [node("wait", { secs: 0.25 }), node("setVar", { name: "z", value: 1 })] }); L = mk(); const t2 = new Tree(r, L, c);
eq(t2.tick(0.1), R, "running"); eq(L.vars.get("z"), undefined, "not yet"); t2.tick(0.1); eq(t2.tick(0.1), S, "done"); eq(L.vars.get("z"), 1, "ran after wait");
// conditions and flags, cooldown
L = mk({ btHealth: () => 20 }); eq(run(node("health", { op: "<", value: 30 }), L)[0], S, "health low");
const sf = node("sequence", { kids: [node("setFlag", { name: "hi", on: true }), node("flag", { name: "hi" })] }); eq(run(sf, mk())[0], S, "flag set then read");
const cd = node("cooldown", { secs: 5, kids: [node("setVar", { name: "q", value: 1 })] }); const t3 = new Tree(cd, mk(), c); eq(t3.tick(0.1), S, "cooldown first"); eq(t3.tick(0.1), F, "cooldown blocks");
const rep = node("repeat", { times: 3, kids: [node("setVar", { name: "n", value: 1 })] }); const t4 = new Tree(rep, mk(), c); t4.tick(0.1); t4.tick(0.1); eq(t4.tick(0.1), S, "repeat 3 times");
// templates make working trees that tick without errors
Object.keys(TEMPLATES).forEach(k => { const tr = TEMPLATES[k].make(); if (count(tr) < 1) { console.error("empty " + k); process.exit(1); } const t = new Tree(tr, mk({ btSees: () => true }), c); for (let i = 0; i < 50; i++) t.tick(0.1); });
console.log("btree ok");
