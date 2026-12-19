/* HumanLang Play: animation graphs. A state machine for a character's clips, like Unreal's Animation Blueprint.
   States play a clip (or blend several clips by a number, like speed). Transitions move between states when conditions are true. */

export const STD_PARAMS = [["speed", "Speed (metres per second)"], ["moving", "Moving"], ["running", "Running (Shift held)"], ["grounded", "On the ground"], ["jumping", "Going up"], ["falling", "Falling"], ["swimming", "Swimming"], ["hurt", "Hurt"], ["dead", "Dead"]];
export const OPS = [[">", "is more than"], ["<", "is less than"], ["=", "is"], ["!=", "is not"], ["true", "is on"], ["false", "is off"]];

let n = 0;
const uid = () => "s" + (++n).toString(36) + Math.random().toString(36).slice(2, 5);

export function newGraph() { return { states: [], transitions: [], start: "", params: [] }; }
export function addState(g, name, clip) { const s = { id: uid(), name: name || "State", clip: clip || "", speed: 1, loop: true }; g.states.push(s); if (!g.start) g.start = s.id; return s; }
export function addTransition(g, from, to, when, duration) { const t = { id: uid(), from, to, when: when || [], duration: duration == null ? 0.2 : duration }; g.transitions.push(t); return t; }
export function removeState(g, id) { g.states = g.states.filter(s => s.id !== id); g.transitions = g.transitions.filter(t => t.from !== id && t.to !== id); if (g.start === id) g.start = g.states.length ? g.states[0].id : ""; }

/** a ready-made graph for a character: stand, walk, run, jump, fall (clips are picked by name from what the model has) */
export function locomotion(clips) {
  const pick = (...w) => { for (const x of w) { const c = clips.find(c => c.toLowerCase() === x.toLowerCase()) || clips.find(c => c.toLowerCase().includes(x.toLowerCase())); if (c) return c; } return clips[0] || ""; };
  const g = newGraph(), idle = addState(g, "Idle", pick("idle", "stand")), move = addState(g, "Move", pick("walk"));
  move.blend = { param: "speed", points: [{ at: 0.1, clip: pick("walk") }, { at: 5, clip: pick("run", "walk") }] };
  const jump = addState(g, "Jump", pick("jump")), fall = addState(g, "Fall", pick("fall", "jump"));
  const A = (f, t, w, d) => addTransition(g, f.id, t.id, w, d);
  A(idle, move, [{ p: "moving", op: "true" }], 0.2); A(move, idle, [{ p: "moving", op: "false" }], 0.25);
  A(idle, jump, [{ p: "jumping", op: "true" }], 0.1); A(move, jump, [{ p: "jumping", op: "true" }], 0.1);
  A(jump, fall, [{ p: "falling", op: "true" }], 0.2); A(idle, fall, [{ p: "falling", op: "true" }], 0.2); A(move, fall, [{ p: "falling", op: "true" }], 0.2);
  A(jump, idle, [{ p: "grounded", op: "true" }], 0.12); A(fall, idle, [{ p: "grounded", op: "true" }], 0.12);
  return g;
}

export function test(c, params) {
  const v = params[c.p];
  switch (c.op) {
    case ">": return Number(v) > Number(c.v); case "<": return Number(v) < Number(c.v);
    case "=": return typeof v === "boolean" ? v === (c.v === true || c.v === "true" || Number(c.v) === 1) : (v == c.v);
    case "!=": return v != c.v; case "true": return !!v; case "false": return !v;
  }
  return false;
}

/** which clips (and how strongly) a state plays, given the parameters */
export function stateWeights(s, params) {
  if (s.blend && s.blend.param2 && s.blend.points && s.blend.points.length) {   // a blend space: two numbers (like speed and turn), nearest clips win
    const x = Number(params[s.blend.param]) || 0, y = Number(params[s.blend.param2]) || 0, out = {}; let tot = 0;
    s.blend.points.forEach(p => { const d = Math.hypot(x - p.at, y - (p.y || 0)); if (d < 1e-4) { out.__exact = p.clip; } const w = 1 / Math.pow(Math.max(d, 1e-4), 3); out[p.clip] = (out[p.clip] || 0) + w; tot += w; });
    if (out.__exact) { const c = out.__exact; return { [c]: 1 }; } delete out.__exact; Object.keys(out).forEach(c => { out[c] /= tot; }); return out;
  }
  if (s.blend && s.blend.points && s.blend.points.length) {
    const P = s.blend.points.slice().sort((a, b) => a.at - b.at), x = Number(params[s.blend.param]) || 0, out = {};
    if (x <= P[0].at) out[P[0].clip] = 1;
    else if (x >= P[P.length - 1].at) out[P[P.length - 1].clip] = 1;
    else for (let i = 0; i < P.length - 1; i++) if (x >= P[i].at && x <= P[i + 1].at) { const k = (x - P[i].at) / ((P[i + 1].at - P[i].at) || 1); out[P[i].clip] = (out[P[i].clip] || 0) + 1 - k; out[P[i + 1].clip] = (out[P[i + 1].clip] || 0) + k; break; }
    return out;
  }
  return s.clip ? { [s.clip]: 1 } : {};
}

/** Runs a graph on a Rig: keeps the current state, picks transitions, and cross-fades the clip weights. */
export class GraphRunner {
  constructor(graph, rig) {
    this.g = graph; this.rig = rig; this.params = {}; this.state = null; this.t = 0; this.w = {}; this.fade = 0.2; this.triggers = new Set(); this.changed = [];
    (graph.params || []).forEach(p => { this.params[p.name] = p.type === "bool" ? !!p.value : Number(p.value) || 0; });
    this.enter(graph.states.find(s => s.id === graph.start) || graph.states[0], 0);
  }
  set(name, v) { this.params[name] = v; }
  trigger(name) { this.triggers.add(name); this.params[name] = true; }
  enter(s, fade) { if (!s) return; this.state = s; this.t = 0; this.fade = fade == null ? 0.2 : fade; this.changed.push(s.name); if (s.loop === false) { const rg = this.rig; Object.keys(stateWeights(s, this.params)).forEach(c => { const a = rg.action(c); if (a) { a.reset(); } }); } }
  /** a state with loop off is finished when its clip ends */
  finished() { const s = this.state; if (!s) return true; const cs = Object.keys(stateWeights(s, this.params)); if (!cs.length) return true; const a = this.rig.action(cs[0]); return !a || (s.loop === false ? a.time >= a.getClip().duration - 0.02 : true); }
  update(dt) {
    const G = this.g; if (!this.state) return;
    this.t += dt;
    for (const tr of G.transitions) {
      if (tr.from !== "*" && tr.from !== this.state.id) continue; if (tr.to === this.state.id) continue;
      if (tr.exit && !this.finished()) continue;
      if (tr.when.every(c => test(c, this.params))) { this.enter(G.states.find(s => s.id === tr.to), tr.duration); break; }
    }
    this.triggers.forEach(k => { this.params[k] = false; }); this.triggers.clear();
    // fade the clip weights toward the current state's
    const want = stateWeights(this.state, this.params), rate = this.fade > 0 ? dt / this.fade : 1, all = new Set([...Object.keys(this.w), ...Object.keys(want)]);
    all.forEach(c => {
      const target = want[c] || 0, cur = this.w[c] || 0, nx = cur < target ? Math.min(target, cur + rate) : Math.max(target, cur - rate);
      this.w[c] = nx; const a = this.rig.action(c); if (!a) return;
      if (nx > 0.001) { if (!a.isRunning()) { a.reset(); a.play(); } a.enabled = true; a.setEffectiveWeight(nx); a.setEffectiveTimeScale(this.state.speed || 1); a.setLoop(this.state.loop === false ? 2200 : 2201, Infinity); a.clampWhenFinished = true; }
      else if (a.isRunning()) { a.stop(); delete this.w[c]; }
    });
  }
}
