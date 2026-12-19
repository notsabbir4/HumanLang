/* HumanLang Play: behaviour trees (visual AI, like Unreal's Behavior Trees).
   A tree is checked many times a second. Each box says "success", "failure" or "running".
   Sequence: do the children in order, stop when one fails.  Selector: try children until one works.
   Conditions ask questions (can it see the player? is it close?). Actions do things (walk, wait, attack, say). */

export const S = "success", F = "failure", R = "running";

/** every kind of box: group (composite, decorator, condition or action), the words in the editor, and its settings */
export const KINDS = {
  sequence: { g: "Flow", label: "Sequence", help: "Does its children in order. Fails as soon as one fails.", kids: "many" },
  selector: { g: "Flow", label: "Selector", help: "Tries its children in order until one works.", kids: "many" },
  random: { g: "Flow", label: "Random choice", help: "Picks one child at random and does it.", kids: "many" },
  parallel: { g: "Flow", label: "Do all at once", help: "Runs all children together. Works when all of them work.", kids: "many" },
  invert: { g: "Wrap", label: "Not", help: "Turns success into failure and back.", kids: "one" },
  succeed: { g: "Wrap", label: "Always works", help: "Counts as success even if the child fails.", kids: "one" },
  repeat: { g: "Wrap", label: "Repeat", help: "Does the child again and again (0 = forever).", kids: "one", p: [["times", "Times", "num", 0]] },
  cooldown: { g: "Wrap", label: "Cool down", help: "After the child works, it cannot start again for a while.", kids: "one", p: [["secs", "Seconds", "num", 3]] },
  timeout: { g: "Wrap", label: "Time limit", help: "Fails if the child takes longer than this.", kids: "one", p: [["secs", "Seconds", "num", 5]] },
  sees: { g: "Ask", label: "Can see the player", help: "Works while the player is in view.", kids: "none", p: [["range", "Within (m, 0 = its sight)", "num", 0]] },
  near: { g: "Ask", label: "Is close to", help: "Works when closer than the distance.", kids: "none", p: [["target", "Who or what", "text", "player"], ["dist", "Closer than (m)", "num", 3]] },
  health: { g: "Ask", label: "Health", help: "Compares its health.", kids: "none", p: [["op", "Is", "op", "<"], ["value", "Value", "num", 30]] },
  variable: { g: "Ask", label: "Game variable", help: "Compares a variable from your Script.", kids: "none", p: [["name", "Variable", "text", "score"], ["op", "Is", "op", ">"], ["value", "Value", "num", 0]] },
  flag: { g: "Ask", label: "Flag is on", help: "Works when this character's flag is on. Actions and Script set flags.", kids: "none", p: [["name", "Flag", "text", "alarm"]] },
  chance: { g: "Ask", label: "Chance", help: "Works some of the time.", kids: "none", p: [["percent", "Percent", "num", 50]] },
  alert: { g: "Ask", label: "Guards are alerted", help: "Works while the alarm is up.", kids: "none" },
  moveTo: { g: "Do", label: "Walk to", help: "Walks to the player or an object. Works when it gets there.", kids: "none", p: [["target", "Who or what", "text", "player"], ["speed", "Speed (1 = normal)", "num", 1], ["stop", "Stops at (m)", "num", 0.4]] },
  wander: { g: "Do", label: "Wander", help: "Walks to a random place nearby.", kids: "none", p: [["radius", "Within (m)", "num", 8], ["speed", "Speed (1 = normal)", "num", 0.6]] },
  patrol: { g: "Do", label: "Walk its path", help: "Goes to the next marker of its path (set in Behaviour).", kids: "none" },
  wait: { g: "Do", label: "Wait", help: "Stands still for a while.", kids: "none", p: [["secs", "Seconds", "num", 2]] },
  face: { g: "Do", label: "Turn to face", help: "Turns toward the player or an object.", kids: "none", p: [["target", "Who or what", "text", "player"]] },
  anim: { g: "Do", label: "Play a clip", help: "Plays an animation clip for a while.", kids: "none", p: [["clip", "Clip name", "text", "Wave"], ["secs", "Seconds", "num", 1.5]] },
  say: { g: "Do", label: "Say", help: "Shows a line of text on screen.", kids: "none", p: [["text", "Words", "text", "Hey!"]] },
  attack: { g: "Do", label: "Hit the player", help: "Hurts the player if within reach.", kids: "none", p: [["amount", "Damage", "num", 10], ["reach", "Reach (m)", "num", 1.8]] },
  setVar: { g: "Do", label: "Set a variable", help: "Changes a variable from your Script.", kids: "none", p: [["name", "Variable", "text", "score"], ["value", "To", "num", 1]] },
  setFlag: { g: "Do", label: "Set a flag", help: "Turns a flag on or off.", kids: "none", p: [["name", "Flag", "text", "alarm"], ["on", "On", "bool", true]] },
  raise: { g: "Do", label: "Sound the alarm", help: "Alerts all the guards.", kids: "none" },
  habit: { g: "Do", label: "Do its built-in habits", help: "Runs the normal guard or enemy behaviour (patrol, spot, chase) for this moment. Use it inside a tree to mix your boxes with the old habits.", kids: "none" },
  setShared: { g: "Do", label: "Tell everyone (shared note)", help: "Writes a value every character's tree can read.", kids: "none", p: [["name", "Note", "text", "alarm"], ["value", "Value", "num", 1]] },
  shared: { g: "Ask", label: "Shared note", help: "Reads a note that any character wrote.", kids: "none", p: [["name", "Note", "text", "alarm"], ["op", "Is", "op", ">"], ["value", "Value", "num", 0]] },
  limp: { g: "Do", label: "Go limp (ragdoll)", help: "Makes this character a ragdoll.", kids: "none" }
};
export const GROUPS = ["Flow", "Wrap", "Ask", "Do"];

let n = 0; export const uid = () => "b" + (++n).toString(36) + Math.random().toString(36).slice(2, 5);
export function node(type, over) {
  const k = KINDS[type] || KINDS.wait, o = { id: uid(), type }; (k.p || []).forEach(p => { o[p[0]] = p[3]; });
  if (k.kids !== "none") o.kids = []; return Object.assign(o, over || {});
}
export function walk(t, f, parent) { if (!t) return; f(t, parent); (t.kids || []).forEach(c => walk(c, f, t)); }
export function count(t) { let c = 0; walk(t, () => c++); return c; }

/** ready-made trees */
export const TEMPLATES = {
  guard: { name: "Guard: patrols, chases, hits", make: () => {
    const r = node("selector", { name: "Guard" });
    r.kids.push(node("sequence", { name: "Fight", kids: [node("sees"), node("say", { text: "Stop right there!" }), node("sequence", { kids: [node("moveTo", { target: "player", speed: 1.8, stop: 1.3 }), node("attack", { amount: 10 })] })] }));
    r.kids.push(node("sequence", { name: "Patrol", kids: [node("patrol"), node("wait", { secs: 1.5 })] }));
    return r; } },
  wander: { name: "Villager: wanders and waves", make: () => {
    const r = node("sequence", { name: "Villager" });
    r.kids.push(node("wander", { radius: 8, speed: 0.6 }), node("wait", { secs: 2 }), node("selector", { kids: [node("sequence", { kids: [node("near", { target: "player", dist: 4 }), node("face", { target: "player" }), node("anim", { clip: "Wave", secs: 1.6 })] }), node("wait", { secs: 0.5 })] }));
    return r; } },
  coward: { name: "Coward: runs away when hurt", make: () => {
    const r = node("selector", { name: "Coward" });
    r.kids.push(node("sequence", { kids: [node("health", { op: "<", value: 40 }), node("say", { text: "Help!" }), node("moveTo", { target: "home", speed: 2.2, stop: 0.5 })] }));
    r.kids.push(node("sequence", { kids: [node("wander", { radius: 6, speed: 0.6 }), node("wait", { secs: 2 })] }));
    return r; } },
  blank: { name: "Empty tree", make: () => node("selector", { name: "Root" }) }
};

const cmp = (a, op, b) => op === ">" ? a > b : op === "<" ? a < b : op === "=" ? a == b : op === "!=" ? a != b : op === ">=" ? a >= b : op === "<=" ? a <= b : false;
export const OPS = [[">", "more than"], ["<", "less than"], ["=", "equal to"], ["!=", "not"]];

/** A running tree for one character. L is the game logic (see logic.js), c the character. */
export class Tree {
  constructor(root, L, c) { this.root = root; this.L = L; this.c = c; this.mem = {}; this.flags = {}; this.status = {}; this.t = 0; this.home = c.g.position.clone(); this.ticks = 0; }
  tick(dt) { this.t += dt; this.ticks++; this.c.walking = false; this.status = {}; const r = this.run(this.root, dt); return r; }
  m(nd) { return this.mem[nd.id] || (this.mem[nd.id] = {}); }
  run(nd, dt) { const r = this.exec(nd, dt); this.status[nd.id] = r; if (r !== R) delete this.mem[nd.id]; return r; }
  exec(nd, dt) {
    const L = this.L, c = this.c, m = this.m(nd), kids = nd.kids || [];
    switch (nd.type) {
      case "sequence": { let i = m.i || 0; for (; i < kids.length; i++) { const r = this.run(kids[i], dt); if (r === R) { m.i = i; return R; } if (r === F) return F; } return S; }
      case "selector": { let i = m.i || 0; for (; i < kids.length; i++) { const r = this.run(kids[i], dt); if (r === R) { m.i = i; return R; } if (r === S) return S; } return F; }
      case "random": { if (m.pick == null) m.pick = Math.floor(L.rand() * kids.length); const k = kids[m.pick]; if (!k) return F; const r = this.run(k, dt); if (r === R) return R; return r; }
      case "parallel": { let run = false, fail = false; kids.forEach(k => { const r = this.run(k, dt); if (r === R) run = true; else if (r === F) fail = true; }); return fail ? F : run ? R : S; }
      case "invert": { const r = kids[0] ? this.run(kids[0], dt) : F; return r === R ? R : r === S ? F : S; }
      case "succeed": { const r = kids[0] ? this.run(kids[0], dt) : S; return r === R ? R : S; }
      case "repeat": { if (!kids[0]) return F; const r = this.run(kids[0], dt); if (r === R) return R; m.n = (m.n || 0) + 1; if (nd.times > 0 && m.n >= nd.times) { return r; } return R; }
      case "cooldown": { const until = this.mem["cd" + nd.id]; if (until && this.t < until) return F; const r = kids[0] ? this.run(kids[0], dt) : S; if (r === S) this.mem["cd" + nd.id] = this.t + (nd.secs || 0); return r; }
      case "timeout": { m.t = (m.t || 0) + dt; if (m.t > (nd.secs || 1)) return F; return kids[0] ? this.run(kids[0], dt) : S; }
      case "sees": return L.btSees(c, nd.range) ? S : F;
      case "near": { const p = L.btPos(c, nd.target, this); return p && L.btDist(c, p) < (nd.dist || 0) ? S : F; }
      case "health": return cmp(L.btHealth(c), nd.op, Number(nd.value)) ? S : F;
      case "variable": return cmp(Number(L.getVar(nd.name)) || 0, nd.op, Number(nd.value)) ? S : F;
      case "flag": return this.flags[nd.name] ? S : F;
      case "chance": { if (m.roll == null) m.roll = L.rand() * 100 < (nd.percent || 0); const v = m.roll; delete m.roll; return v ? S : F; }
      case "alert": return L.alert ? S : F;
      case "moveTo": { const p = L.btPos(c, nd.target, this); if (!p) return F; if (L.btWalk(c, p, (nd.speed || 1), dt, nd.stop || 0.4)) return S; return R; }
      case "wander": { if (!m.to) { const a = L.rand() * Math.PI * 2, r = (nd.radius || 6) * (0.4 + 0.6 * L.rand()); m.to = this.home.clone(); m.to.x += Math.sin(a) * r; m.to.z += Math.cos(a) * r; m.age = 0; } m.age += dt; if (m.age > 12) return F; if (L.btWalk(c, m.to, nd.speed || 0.6, dt, 0.5)) return S; return R; }
      case "patrol": { if (!L.btPatrol) return F; return L.btPatrol(c, dt, this) ? S : R; }
      case "wait": { m.t = (m.t || 0) + dt; return m.t >= (nd.secs || 0) ? S : R; }
      case "face": { const p = L.btPos(c, nd.target, this); if (!p) return F; return L.btFace(c, p, dt) ? S : R; }
      case "anim": { if (m.t == null) { m.t = 0; L.btClip(c, nd.clip); } m.t += dt; if (m.t >= (nd.secs || 1)) { L.btClip(c, null); return S; } c.busy = true; return R; }
      case "say": L.say(nd.text || "", 2.5); return S;
      case "attack": { return L.btAttack(c, Number(nd.amount) || 0, nd.reach || 1.8, this) ? S : F; }
      case "setVar": L.setVar(nd.name, Number(nd.value) || 0); return S;
      case "setFlag": this.flags[nd.name] = nd.on !== false; return S;
      case "raise": L.raise(); return S;
      case "limp": L.btLimp(c); return S;
      case "habit": { L.btHabit(c, dt); return S; }
      case "setShared": L.bb[nd.name] = Number(nd.value) || 0; return S;
      case "shared": return cmp(Number(L.bb[nd.name]) || 0, nd.op, Number(nd.value)) ? S : F;
    }
    return F;
  }
}
