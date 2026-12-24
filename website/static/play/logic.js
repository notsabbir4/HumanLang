/* HumanLang Play: the game logic engine. It runs the program made from Script or Flow (see script.js),
   and the "stealth kit": guards with vision, civilians, targets, disguises, doors, keycards, bodies, objectives and a mission rating. */
import * as THREE from "three";
import { NavGrid, boxesFrom } from "./nav.js";
import { Tree, count as btCount } from "./btree.js";

const D = Math.PI / 180;
const uid = () => "s" + Math.random().toString(36).slice(2, 9);
const keyName = code => code.replace(/^Key|^Digit/, "").toUpperCase();
const lc = s => String(s == null ? "" : s).toLowerCase();

export class Logic {
  constructor(stage) {
    this.S = stage; this.P = stage.project; this.st = stage.play;
    const L = this.P.logic || {}; this.ir = L.ir || { vars: [], handlers: [] };
    this.vars = new Map(); this.bb = {}; this.inv = new Set(); this.outfit = "suit"; this.objectives = []; this.timers = new Map(); this.procs = []; this.tweens = [];
    this.msgs = []; this.time = 0; this.alert = false; this.alertT = 0; this.ended = false; this.touching = new Set(); this.inside = new Set(); this.everyT = new Map();
    this.stats = { kills: 0, targets: 0, innocents: 0, spotted: 0, bodies: 0, deaths: 0 };
    this.carry = null; this.instinct = false; this.cool = {}; this.done = false;
    this.byName = new Map(); this.P.objects.forEach(o => { const g = stage.nodes.get(o.id); if (!g) return; const k = lc(o.name); if (!this.byName.has(k)) this.byName.set(k, []); this.byName.get(k).push({ o, g }); });
    this.npcs = []; this.items = []; this.zones = []; this.containers = []; this.markers = []; this.doors = (this.st.doors || []);
    this.hp = new Map(); this.spawned = []; this.shown = []; this.tracers = [];
    const SS = this.P.settings; this.pmax = SS.playerHealth > 0 ? SS.playerHealth : 0; this.php = this.pmax; this.gunT = 0; this.weapon = !!SS.weapon;
    this.P.objects.forEach(o => { if (o.behaviour && o.behaviour.health > 0 && o.behaviour.kind !== "npc") this.hp.set(o.id, { hp: o.behaviour.health, max: o.behaviour.health }); });
    this.funcs = new Map(); this.ir.handlers.forEach(h => { if (h.ev.k === "define" && h.ev.f && h.ev.f.name) this.funcs.set(lc(h.ev.f.name), { params: String(h.ev.f.params || "").split(",").map(x => x.trim()).filter(Boolean), body: h.body || [] }); });
    this.curProc = null; this.callDepth = 0; this.loc = null; this.labels = new WeakMap();
    this.dbg = { log: [], seq: 0, prof: new Map(), state: "run", at: null, stepNext: false, stepFrames: 0, skip: null, speed: 1, tests: null, frameMs: 0, frameMax: 0, brk: new Set((this.P.logic && this.P.logic.breaks) || []), seen: new Set(), t0: performance.now() };
    this.plug = { actions: new Map(), values: new Map(), frame: [], start: [] }; this.loadPlugins();
    this.setupKit(); this.buildHud();
    this.active = this.ir.handlers.length > 0 || this.weapon || this.pmax > 0 || this.npcs.length > 0 || this.items.length > 0 || this.doors.length > 0;
    this.ir.vars.forEach(v => this.vars.set(v.name, this.ev(v.e)));
    this.remembered = new Set(); this.rememberT = 0; this._rs = "";
    if (stage.carryState) { const c = stage.carryState; stage.carryState = null; this.applyState(c); }
  }

  // ---------------------------------------------------------------- plugins: your own JavaScript actions and values (see docs/play.md)
  makeCtx() {
    const L = this; return {
      THREE, stage: L.S, logic: L, say: (t, s) => L.say(t, s), log: t => L.note("info", L.show(t), { line: 0 }), warn: t => L.note("warn", L.show(t), { line: 0 }), error: t => L.note("error", L.show(t), { line: 0 }),
      get: n => L.getVar(n), set: (n, v) => L.setVar(n, v), object: n => { const l = L.byName.get(lc(n)); return l && l.length ? l[0] : null; }, objects: n => (L.byName.get(lc(n)) || []).slice(),
      player: { get position() { return L.st.pos; }, teleport: (x, y, z) => L.teleport(new THREE.Vector3(x, y, z)) }, send: (name, ...args) => L.fire("message", h => lc(h.text) === lc(name), args),
      get time() { return L.time; }, sound: n => L.sound(n), random: () => Math.random()
    };
  }
  loadPlugins() {
    const list = this.P.plugins || []; if (!list.length) return;
    if (this.S.pluginsAllowed === false) { this.note("error", "This game has plugins (JavaScript), but they were not allowed to run.", { line: 0 }); return; }
    this.ctx = this.makeCtx(); const names = p => (String(p).match(/\{(\w+)\}/g) || []).map(x => x.slice(1, -1));
    list.forEach(pl => {
      const api = { action: (pat, fn) => this.plug.actions.set(pat, { fn, names: names(pat), plugin: pl.name }), value: (pat, fn) => this.plug.values.set(pat, { fn, names: names(pat), plugin: pl.name }), onFrame: fn => this.plug.frame.push({ fn, plugin: pl.name }), onStart: fn => this.plug.start.push({ fn, plugin: pl.name }), THREE };
      try { new Function("Play", "THREE", String(pl.code || ""))(api, THREE); } catch (e) { this.note("error", "Plugin " + pl.name + ": " + (e && e.message || e), { line: 0 }); }
    });
  }
  plugArgs(e, f) { const o = {}, pos = []; for (let i = 1; i <= 16; i++) if (f["arg" + i] != null) { const v = this.ev(f["arg" + i]); pos.push(v); if (e.names[i - 1]) o[e.names[i - 1]] = v; } return { o, pos }; }
  // ---------------------------------------------------------------- the Console: messages, errors, profiler, breakpoints, tests
  where(x) { return x && x.line ? (x.file ? x.file + ".hum" : "Script") + " line " + x.line : ""; }
  note(lvl, text, at, once) {
    const d = this.dbg, w = this.where(at || this.loc), key = lvl + "|" + text + "|" + w;
    if (once) { if (d.seen.has(key)) return; d.seen.add(key); }
    const last = d.log[d.log.length - 1];
    if (last && last.key === key) { last.count++; last.t = this.time; return; }
    d.log.push({ id: ++d.seq, key, lvl, text: String(text), line: (at || this.loc || {}).line || 0, file: (at || this.loc || {}).file || "", where: w, t: this.time, count: 1 });
    if (d.log.length > 800) d.log.splice(0, d.log.length - 800);
    if (lvl === "error") console.warn("Play logic:", text, w);
  }
  labelOf(h) {
    let l = this.labels.get(h); if (l) return l;
    const f = h.ev.f || {}, bits = Object.keys(f).filter(k => k !== "params" && f[k] !== "" && typeof f[k] !== "object").map(k => f[k]);
    l = h.ev.k + (bits.length ? " " + bits.join(" ") : "") + (h.line ? " (line " + h.line + ")" : ""); this.labels.set(h, l); return l;
  }
  profAdd(label, ms) { const m = this.dbg.prof; let r = m.get(label); if (!r) { r = { label, calls: 0, ms: 0, max: 0 }; m.set(label, r); } r.calls++; r.ms += ms; if (ms > r.max) r.max = ms; }
  pauseAt(s, why) { const d = this.dbg; d.state = "break"; d.at = { line: s && s.line || 0, file: s && s.file || "", k: s && s.k, why: why || "", proc: this.curProc, frame: this.frame }; this.note("info", "Paused at " + (this.where(s) || "a step") + (why ? " (" + why + ")" : ""), s); }
  dbgResume(step) { const d = this.dbg; d.stepNext = !!step; d.state = "run"; d.at = null; }
  dbgPause() { const d = this.dbg; if (d.state === "run") { d.state = "frozen"; d.at = { line: 0, file: "", why: "paused by you" }; } }
  dbgStepFrame() { const d = this.dbg; if (d.state === "frozen") d.stepFrames = 1; else if (d.state === "break") this.dbgResume(true); }
  watch() {   // every variable you can see right now
    const out = [], fr = this.dbg.at && this.dbg.at.frame;
    this.vars.forEach((v, k) => out.push({ name: k, value: this.show(v), scope: "game" }));
    for (let f = fr; f; f = f.parent) f.vars.forEach((v, k) => out.push({ name: k, value: this.show(v), scope: "function" }));
    return out;
  }
  show(v) { if (Array.isArray(v)) return "list of " + v.length + ": " + v.slice(0, 8).map(x => this.show(x)).join(", ") + (v.length > 8 ? ", …" : ""); if (typeof v === "number") return String(Math.round(v * 10000) / 10000); return String(v); }
  /** run some steps right now (the Console's command line) */
  runBody(list, label, args, onEnd, isTest) { const p = { gen: this.run(list), wait: 0, meta: { label: label || "console", test: !!isTest }, onEnd }; if (args) p.frame = args; this.procs.push(p); this.pump(p, 0); return p; }
  // ---- tests: "test "name"" blocks in the Script, run inside the running game
  startTests(only) {
    const all = (this.ir.tests || []), list = only ? all.filter(t => lc(t.name) === lc(only)) : all, d = this.dbg;
    if (!list.length) { this.note("warn", "There are no tests. Write one in your Script: test \"my test\" and some steps with assert."); return null; }
    d.tests = { running: true, i: -1, list, results: list.map(t => ({ name: t.name, line: t.line, file: t.file || "", state: "waiting", msg: "" })), cur: null };
    d.speed = 5; this.note("info", "Running " + list.length + " test" + (list.length === 1 ? "" : "s") + "…"); this.nextTest(); return d.tests;
  }
  nextTest() {
    const T = this.dbg.tests; if (!T) return; T.i++;
    if (T.i >= T.list.length) {
      T.running = false; this.dbg.speed = 1; const bad = T.results.filter(r => r.state !== "pass").length;
      this.note(bad ? "error" : "info", bad ? bad + " of " + T.results.length + " tests failed." : "All " + T.results.length + " tests passed."); return;
    }
    const t = T.list[T.i], r = T.results[T.i]; r.state = "running"; T.t0 = this.time;
    this.vars = new Map(); this.ir.vars.forEach(v => this.vars.set(v.name, this.ev(v.e))); this.timers.clear(); this.tweens = []; this.objectives = []; this.inv = new Set(); this.msgs = [];
    this.procs = this.procs.filter(p => p.meta && p.meta.test); const idx = T.i; this.fire("start"); this.started = true;
    const pr = this.runBody(t.body, "test " + t.name, null, err => { if (r.state === "running") { r.state = err ? "fail" : "pass"; r.msg = err ? (err.message || String(err)) : ""; } if (T.i === idx) { T.cur = null; this.nextTest(); } }, true);
    if (T.i === idx && !pr.done) T.cur = pr;
  }
  // ---------------------------------------------------------------- the kit: what the Behaviour tab can make
  setupKit() {
    const S = this.S;
    this.P.objects.forEach(o => {
      const g = S.nodes.get(o.id), b = o.behaviour; if (!g || !b || o.visible === false) return;
      if (b.kind === "marker") { g.visible = false; this.markers.push({ o, g }); }
      else if (b.kind === "zone") { g.visible = false; this.zones.push({ o, g, box: new THREE.Box3().setFromObject(g), allow: lc(b.allow).split(",").map(s => s.trim()).filter(Boolean), restricted: b.restricted !== false }); }
      else if (b.kind === "container") this.containers.push({ o, g });
      else if (b.kind === "item") this.items.push({ o, g, name: lc(b.item || o.name), taken: false });
      else if (b.kind === "npc") this.addNpc(o, g, b);
    });
    this.hasPlayerRig = !!(this.st.player && this.st.player.g.userData.rig);
  }
  addNpc(o, g, b) {
    const n = { o, g, role: b.role || "guard", outfit: lc(b.outfit || b.role || "guard"), color: b.color || "", state: "patrol", wp: [], wi: 0, pause: 0, speed: b.speed > 0 && b.speed < 30 ? b.speed : 1.8, vision: b.vision > 0 ? b.vision : 12, fov: b.fov > 0 ? b.fov : 110, susp: 0, hp: b.health > 0 ? b.health : (b.role === "enemy" ? 60 : 30), dead: false, hidden: false, aggro: 0, cd: 0, attack: b.attack || "melee", dmg: b.damage > 0 ? b.damage : 10, found: false, home: g.position.clone(), goal: null, waitT: 0, rig: g.userData.rig || null, name: o.name };
    if (b.patrol) {
      const pre = lc(b.patrol); const list = this.P.objects.filter(m => lc(m.name).startsWith(pre) && m !== o).sort((x, y) => x.name.localeCompare(y.name, undefined, { numeric: true }));
      n.wp = list.map(m => new THREE.Vector3(m.position[0], g.position.y, m.position[2]));
    }
    this.tint(g, n.color); this.npcs.push(n); this.playAnim(n, "idle");
    if (o.btree && btCount(o.btree) > 0) n.bt = new Tree(o.btree, this, n);
  }
  tint(g, color) {
    if (!color) return;
    g.traverse(m => { if (!m.isMesh) return; if (!m.userData._tm) { m.material = Array.isArray(m.material) ? m.material.map(x => x.clone()) : m.material.clone(); m.userData._tm = 1; } (Array.isArray(m.material) ? m.material : [m.material]).forEach(x => { if (x.color) x.color.set(color); }); });
  }
  playAnim(n, which) {
    const r = n.rig; if (!r || r.graph || r.frozen) return; const a = n.o.anim || {}, want = which === "walk" ? (a.walk || "Walk") : (a.idle || "Idle");
    if (n.cur !== want && r.action(want)) { r.play(want, { fade: 0.15 }); n.cur = want; }
  }

  // ---------------------------------------------------------------- the screen
  buildHud() {
    const hud = this.S.hud; if (!hud) return;
    const mk = (css, cls) => { const d = document.createElement("div"); d.style.cssText = "position:absolute;" + css; if (cls) d.dataset.l = cls; hud.appendChild(d); return d; };
    this.eObj = mk("left:16px;top:44px;font-size:14px;line-height:1.5;max-width:340px;font-weight:600");
    this.eMsg = mk("left:0;right:0;top:14%;text-align:center;font-size:20px;display:flex;flex-direction:column;align-items:center;gap:6px");
    this.ePrompt = mk("left:0;right:0;bottom:46px;text-align:center;font-size:18px");
    this.eAlert = mk("right:16px;top:12px;font-size:16px;font-weight:800;color:#ff5a5a;letter-spacing:.08em");
    this.eBar = mk("left:16px;bottom:44px;font-size:13px");
    this.eEnd = mk("inset:0;display:none;place-items:center;text-align:center;background:#000a;font-size:18px");
    this.eVars = mk("right:16px;top:44px;font-size:16px;font-weight:700;text-align:right;line-height:1.5");
    this.eHp = mk("left:16px;bottom:78px;width:190px;display:" + (this.pmax ? "block" : "none"));
    if (this.weapon) mk("left:50%;top:50%;width:18px;height:18px;margin:-9px 0 0 -9px;border:2px solid #fff;border-radius:50%;opacity:.8;box-shadow:0 0 3px #000");
    this.hasKit = this.npcs.some(n => n.role !== "enemy");
    const help = hud.querySelector('[data-h="help"]'); if (help && (this.hasKit || this.items.length || this.doors.length)) help.innerHTML += " &middot; F use &middot; " + (this.hasKit ? "X take down &middot; V take disguise &middot; C throw coin &middot; hold I instinct " : "");
  }
  say(text, secs) { this.msgs.push({ text: String(text), t: secs > 0 ? secs : 3 }); if (this.msgs.length > 4) this.msgs.shift(); this.drawMsgs(); }
  drawMsgs() { if (!this.eMsg) return; this.eMsg.innerHTML = ""; this.msgs.forEach(m => { const d = document.createElement("div"); d.textContent = m.text; d.style.cssText = "background:#000b;padding:6px 16px;border-radius:8px;max-width:80%"; this.eMsg.appendChild(d); }); }
  drawHp() {
    if (!this.eHp || !this.pmax) return; const v = Math.max(0, Math.round(this.php)); if (v === this._hv) return; this._hv = v;
    this.eHp.innerHTML = '<div style="font-size:12px;opacity:.85">HEALTH ' + v + '</div><div style="height:10px;background:#0009;border-radius:5px;overflow:hidden"><div style="width:' + Math.round(100 * v / this.pmax) + '%;height:100%;background:' + (v / this.pmax < 0.3 ? "#ff4d4d" : "#4ddc78") + '"></div></div>';
  }
  drawVars() { if (!this.eVars) return; const t = this.shown.map(n => esc(n) + ": <b>" + esc(this.vars.has(n) ? this.vars.get(n) : 0) + "</b>").join("<br>"); if (t !== this._vt) { this._vt = t; this.eVars.innerHTML = t; } }
  drawObj() {
    if (!this.eObj) return; const key = this.objectives.map(o => o.state + o.text).join("|") + this.outfit + [...this.inv].join(",") + this.alert + Math.round(this.maxSusp() * 20);
    if (key === this._ok) return; this._ok = key;
    this.eObj.innerHTML = this.objectives.length ? '<div style="opacity:.75;font-size:12px;letter-spacing:.1em">OBJECTIVES</div>' + this.objectives.map(o => '<div style="' + (o.state === "done" ? "color:#7be08f;text-decoration:line-through" : o.state === "failed" ? "color:#ff7a7a" : "") + '">' + (o.state === "done" ? "✔ " : o.state === "failed" ? "✘ " : "◻ ") + esc(o.text) + "</div>").join("") : "";
    if (this.eAlert) this.eAlert.textContent = this.alert ? "⚠ ALERT" : "";
    if (this.eBar) { const s = Math.round(this.maxSusp() * 100); this.eBar.innerHTML = (this.hasKit || this.inv.size ? 'Outfit: <b>' + esc(this.outfit) + "</b>" + (this.inv.size ? " &middot; Items: <b>" + esc([...this.inv].join(", ")) + "</b>" : "") : "") + (s > 0 ? '<div style="margin-top:4px;width:150px;height:8px;background:#0008;border-radius:4px;overflow:hidden"><div style="width:' + s + '%;height:100%;background:' + (s > 70 ? "#ff4d4d" : "#ffc247") + '"></div></div>' : ""); }
  }
  maxSusp() { let m = 0; this.npcs.forEach(n => { if (!n.dead && n.susp > m) m = n.susp; }); return Math.min(1, m); }

  // ---------------------------------------------------------------- finding things
  objs(name) { const l = this.byName.get(lc(name)); if (l) return l; if (this.loc && name && lc(name) !== "player") this.note("warn", "There is no object called \"" + name + "\" in this game.", this.loc, true); return []; }
  posOf(name) { if (lc(name) === "player") return this.st.pos.clone(); const l = this.objs(name); return l.length ? l[0].g.position.clone() : null; }
  distTo(box, p) { return box.distanceToPoint(p); }
  playerBox() { const st = this.st; return new THREE.Box3().setFromCenterAndSize(st.pos.clone().add(st.off), st.half.clone().multiplyScalar(2)); }
  playerPos() { return this.st.pos; }

  // ---------------------------------------------------------------- the small program: values and steps
  ev(e) {
    if (e == null) return 0; if (typeof e === "string" || typeof e === "number") return e;
    switch (e.t) {
      case "num": case "str": case "bool": return e.v;
      case "var": { const fr = this.frame; if (fr && fr.vars.has(e.v)) return fr.vars.get(e.v); return this.vars.has(e.v) ? this.vars.get(e.v) : 0; }
      case "not": return !this.ev(e.a);
      case "bin": {
        const a = this.ev(e.a), b = this.ev(e.b);
        switch (e.op) { case "+": return typeof a === "string" || typeof b === "string" ? String(a) + String(b) : a + b; case "-": return a - b; case "*": return a * b; case "/": if (!b) this.note("warn", "Dividing by zero gives 0.", this.loc, true); return b ? a / b : 0;
          case "==": return lc(a) === lc(b); case "!=": return lc(a) !== lc(b); case ">": return a > b; case "<": return a < b; case ">=": return a >= b; case "<=": return a <= b; case "and": return !!(a && b); case "or": return !!(a || b); }
        return 0;
      }
      case "fn": if (e.k === "callf" && e._r) { const r = e._r.v; e._r = null; return r; } return this.fn(e.k, e.f || {});
    }
    return 0;
  }
  get frame() { return this.curProc ? this.curProc.frame || null : null; }
  getVar(n) { const fr = this.frame; if (fr && fr.vars.has(n)) return fr.vars.get(n); return this.vars.has(n) ? this.vars.get(n) : 0; }
  setVar(n, val) { const fr = this.frame; if (fr && fr.vars.has(n)) fr.vars.set(n, val); else this.vars.set(n, val); }
  listOf(n, make) { let L = this.getVar(n); if (!Array.isArray(L)) { if (!make) return []; L = []; this.setVar(n, L); } return L; }
  *callFn(name, args) {
    const fn = this.funcs.get(lc(name)); if (!this.curProc) return 0; if (!fn) { this.note("error", "There is no function called \"" + name + "\". Define it with: define " + name, this.loc, true); return 0; }
    if (this.callDepth >= 400) { this.note("error", "The function \"" + name + "\" calls itself too deep (more than 400 times). Does it ever stop?", this.loc, true); return 0; }
    const p = this.curProc, fr = { vars: new Map(), parent: p.frame || null, ret: 0, returned: false };
    fn.params.forEach((pn, i) => fr.vars.set(pn, args[i] != null ? args[i] : 0));
    p.frame = fr; this.callDepth++;
    try { yield* this.run(fn.body); } finally { p.frame = fr.parent; this.callDepth--; }
    return fr.ret;
  }
  // a function used inside a sum: runs to the end right now (waits inside are skipped)
  callNow(name, args) {
    const p = this.curProc; if (!p) return 0;
    const g = this.callFn(name, args); let n = 0, r;
    while (n++ < 200000) { r = g.next(); if (r.done) return r.value; }
    g.return(0); return 0;
  }
  fn(k, f) {
    const v = x => this.ev(x), st = this.st;
    switch (k) {
      case "plugin": { const e = this.plug.values.get(f.name); if (!e) { this.note("error", "The plugin value \"" + f.name + "\" is not available (plugin missing or not allowed).", this.loc, true); return 0; } const a = this.plugArgs(e, f); try { const r = e.fn(this.ctx, a.o, ...a.pos); return r == null ? 0 : r; } catch (err) { this.note("error", "Plugin " + e.plugin + ": " + (err && err.message || err), this.loc); return 0; } }
      case "callf": { const a = []; for (let i = 1; i <= 16; i++) if (f["arg" + i] != null) a.push(v(f["arg" + i])); return this.callNow(f.name, a); }
      case "listof": { const a = []; for (let i = 1; i <= 16; i++) if (f["arg" + i] != null) a.push(v(f["arg" + i])); while (a.length && a[a.length - 1] === "") a.pop(); return a; }
      case "item": { const L = this.listOf(f.list, false), i = Math.floor(Number(v(f.n)) || 0) - 1; return i >= 0 && i < L.length ? L[i] : 0; }
      case "length": return this.listOf(f.list, false).length;
      case "contains": { const x = lc(v(f.value)); return this.listOf(f.list, false).some(y => lc(y) === x); }
      case "randitem": { const L = this.listOf(f.list, false); return L.length ? L[Math.floor(Math.random() * L.length)] : 0; }
      case "has": return this.inv.has(lc(v(f.item)));
      case "driving": return !!(this.S.vehicles && this.S.vehicles.driving);
      case "swimming": return !!this.S.inWater;
      case "carspeed": { const c = this.S.vehicles && this.S.vehicles.find(f.obj); return c ? Math.round(Math.abs(c.speed) * 10) / 10 : 0; }
      case "savedgame": return this.S.hasSave(v(f.slot));
      case "inlevel": return lc(this.S.curLevel) === lc(v(f.name));
      case "wearing": return this.outfit === lc(v(f.item));
      case "inzone": { const z = this.objs(f.obj)[0]; if (!z) return false; return new THREE.Box3().setFromObject(z.g).containsPoint(st.pos.clone().add(new THREE.Vector3(0, 0.8, 0))); }
      case "dist": { const a = this.posOf(f.a), b = this.posOf(f.b); return a && b ? a.distanceTo(b) : 9999; }
      case "dead": { const n = this.npcs.find(x => lc(x.name) === lc(f.obj)); return !!(n && n.dead); }
      case "objdone": { const o = this.objectives.find(x => lc(x.text) === lc(v(f.text))); return !!(o && o.state === "done"); }
      case "health": { if (lc(f.obj) === "player") return Math.round(this.php); const n = this.npcs.find(x => lc(x.name) === lc(f.obj)); if (n) return Math.max(0, Math.round(n.hp)); const m = this.objs(f.obj)[0]; const h = m && this.hp.get(m.o.id); return h ? Math.max(0, Math.round(h.hp)) : 0; }
      case "count": { const pre = lc(v(f.name)); let c = 0; this.byName.forEach((list, k) => { if (k.startsWith(pre)) list.forEach(m => { const n = this.npcs.find(x => x.o === m.o); if (m.g.visible && !(n && (n.dead || n.hidden))) c++; }); }); return c; }
      case "alldone": return this.objectives.length > 0 && this.objectives.every(o => o.state === "done" || o.state === "failed");
      case "rand": { const a = v(f.a), b = v(f.b); return Math.round(a + Math.random() * (b - a)); }
      case "pos": return Math.round(st.pos[f.axis || "x"] * 100) / 100;
      case "susp": return Math.round(this.maxSusp() * 100);
      case "time": return Math.round(this.time * 10) / 10;
      case "alerted": return this.alert;
      case "outfitName": return this.outfit;
    }
    return 0;
  }
  /** a function used inside a sum is run here, before its statement, so a wait inside it really waits */
  *hoist(x) {
    if (!x || typeof x !== "object") return;
    if (Array.isArray(x)) { for (const y of x) yield* this.hoist(y); return; }
    for (const k of Object.keys(x)) { if (k === "_r") continue; const y = x[k]; if (y && typeof y === "object") yield* this.hoist(y); }
    if (x.t === "fn" && x.k === "callf") { const f = x.f || {}, a = []; for (let i = 1; i <= 16; i++) if (f["arg" + i] != null) a.push(this.ev(f["arg" + i])); x._r = { v: yield* this.callFn(f.name, a) }; }
  }
  *run(list) {
    for (const s of list || []) {
      { const fr0 = this.frame; if (fr0 && fr0.returned) return; }
      if (s.line) this.loc = s;
      { const d = this.dbg; if (s.line && (d.stepNext || (d.brk.size && d.brk.has((s.file || "main") + ":" + s.line)))) { if (d.skip !== s) { d.skip = s; const stepped = d.stepNext; d.stepNext = false; this.pauseAt(s, stepped ? "step" : "breakpoint"); yield 0.0001; } d.skip = null; } }
      if (s.f) yield* this.hoist(s.f);
      if (this.ended && s.k !== "wait") { /* still finish cleanly */ }
      const f = s.f || {}, v = x => this.ev(x);
      switch (s.k) {
        case "set": this.setVar(f.name, v(f.value)); break;
        case "add": this.setVar(f.name, (Number(this.getVar(f.name)) || 0) + (Number(v(f.value)) || 0)); break;
        case "let": { const fr = this.frame; if (fr) fr.vars.set(f.name, v(f.value)); else this.vars.set(f.name, v(f.value)); break; }
        case "giveBack": { const fr = this.frame; if (fr) { fr.ret = v(f.value); fr.returned = true; } return; }
        case "call": { const a = []; for (let i = 1; i <= 16; i++) if (f["arg" + i] != null) a.push(v(f["arg" + i])); yield* this.callFn(f.name, a); break; }
        case "listAdd": this.listOf(f.list, true).push(v(f.value)); break;
        case "listRemove": { const L = this.listOf(f.list, true), i = Math.floor(Number(v(f.index)) || 0) - 1; if (i >= 0 && i < L.length) L.splice(i, 1); break; }
        case "listClear": this.setVar(f.list, []); break;
        case "forEach": {
          const L = this.listOf(f.list, false).slice(0, 1000000), fr = this.frame;
          let n = 0; for (const it of L) { if (fr) fr.vars.set(f.name, it); else this.vars.set(f.name, it); yield* this.run(s.body); if (fr && fr.returned) return; if ((++n & 4095) === 0) yield 0.0001; }
          break;
        }
        case "if": yield* this.run(v(f.cond) ? s.then : s.else); break;
        case "repeat": { const n = Math.min(10000000, Math.max(0, Math.floor(Number(v(f.n)) || 0))); for (let i = 0; i < n; i++) { yield* this.run(s.body); if (((i + 1) & 4095) === 0) yield 0.0001; } break; }
        case "wait": yield Math.max(0.0001, Number(v(f.secs)) || 0); break;
        case "msg": this.say(v(f.text), Number(v(f.secs)) || 3); break;
        case "objAdd": { const t = String(v(f.text)); if (!this.objectives.some(o => lc(o.text) === lc(t))) this.objectives.push({ text: t, state: "open" }); break; }
        case "objDone": this.setObj(String(v(f.text)), "done"); break;
        case "objFail": this.setObj(String(v(f.text)), "failed"); break;
        case "win": this.finish(true, String(v(f.text))); break;
        case "fail": this.finish(false, String(v(f.text))); break;
        case "sound": this.sound(f.name); break;
        case "moveTo": this.objs(f.obj).forEach(m => this.tween(m, new THREE.Vector3(v(f.x), v(f.y), v(f.z)), Number(v(f.secs)) || 0)); break;
        case "moveBy": this.objs(f.obj).forEach(m => this.tween(m, m.g.position.clone().add(new THREE.Vector3(Number(v(f.x)) || 0, Number(v(f.y)) || 0, Number(v(f.z)) || 0)), Number(v(f.secs)) || 0)); break;
        case "moveToObj": { const p = this.posOf(f.target); if (p) this.objs(f.obj).forEach(m => this.tween(m, p, Number(v(f.secs)) || 0)); break; }
        case "turn": this.objs(f.obj).forEach(m => this.tween(m, null, Number(v(f.secs)) || 0, (Number(v(f.deg)) || 0) * D)); break;
        case "show": this.objs(f.obj).forEach(m => { m.g.visible = true; }); break;
        case "hide": this.objs(f.obj).forEach(m => { m.g.visible = false; }); break;
        case "remove": this.objs(f.obj).forEach(m => this.removeObj(m)); break;
        case "open": this.objs(f.obj).forEach(m => this.setDoor(m, true)); break;
        case "close": this.objs(f.obj).forEach(m => this.setDoor(m, false)); break;
        case "paint": this.objs(f.obj).forEach(m => this.tint(m.g, (COLORS[lc(f.color)] || f.color))); break;
        case "tpPlayer": this.teleport(new THREE.Vector3(v(f.x), v(f.y), v(f.z))); break;
        case "tpPlayerObj": { const p = this.posOf(f.target); if (p) this.teleport(p); break; }
        case "tpObj": { const p = this.posOf(f.target); if (p) this.objs(f.obj).forEach(m => { m.g.position.copy(p); this.syncPhys(m); }); break; }
        case "give": this.inv.add(lc(v(f.item))); this.sound("click"); break;
        case "take": this.inv.delete(lc(v(f.item))); break;
        case "outfit": this.setOutfit(lc(f.name), COLORS[lc(f.name)] || ""); break;
        case "alert": this.raise(); break;
        case "calmDown": this.calm(); break;
        case "goto": { const p = this.posOf(f.target); const n = this.npcs.find(x => lc(x.name) === lc(f.obj)); if (n && p && !n.dead) { n.state = "goto"; n.goal = p; n.waitT = 0; } break; }
        case "patrol": { const n = this.npcs.find(x => lc(x.name) === lc(f.obj)); if (n && !n.dead) { n.state = "patrol"; } break; }
        case "ragdoll": { const L = this.objs(f.obj); const who = lc(f.obj) === "player" ? this.st.player : L[0]; if (who) { const n = this.npcs.find(x => x.g === who.g); if (n) n.ragdoll = true; const dir = new THREE.Vector3(Math.sin(who.g.rotation.y), 0.4, Math.cos(who.g.rotation.y)).multiplyScalar(-1); this.S.startRagdoll(who.o.id, { impulse: dir.multiplyScalar(Number(v(f.force)) || 0) }); } break; }
        case "getUp": { const L = this.objs(f.obj); const who = lc(f.obj) === "player" ? this.st.player : L[0]; if (who) { const n = this.npcs.find(x => x.g === who.g); if (n) n.ragdoll = false; this.S.stopRagdoll(who.o.id); } break; }
        case "lookAt": { const L = this.objs(f.obj); const who = lc(f.obj) === "player" ? this.st.player : L[0]; if (who) { this.st.lookAt = this.st.lookAt || {}; this.st.lookAt[who.o.id] = lc(f.target); } break; }
        case "stopLooking": { const L = this.objs(f.obj); const who = lc(f.obj) === "player" ? this.st.player : L[0]; if (who && this.st.lookAt) delete this.st.lookAt[who.o.id]; break; }
        case "setParam": { const L = this.objs(f.obj); const who = lc(f.obj) === "player" ? this.st.player : L[0]; const r = who && who.g.userData.rig; if (r && r.graph) { const x = v(f.value); r.graph.set(lc(f.name), x === "true" ? true : x === "false" ? false : isNaN(Number(x)) ? x : Number(x)); } break; }
        case "trigger": { const L = this.objs(f.obj); const who = lc(f.obj) === "player" ? this.st.player : L[0]; const r = who && who.g.userData.rig; if (r && r.graph) r.graph.trigger(lc(f.name)); break; }
        case "setFlag": { const n = this.npcs.find(x => lc(x.name) === lc(f.obj)); if (n && n.bt) n.bt.flags[v(f.name)] = !!Number(v(f.on)); break; }
        case "kill": { const n = this.npcs.find(x => lc(x.name) === lc(f.obj)); if (n && !n.dead) this.kill(n, false); break; }
        case "damage": this.damage(f.obj, Number(v(f.amount)) || 0); break;
        case "heal": this.heal(f.obj, Number(v(f.amount)) || 0); break;
        case "setHealth": this.setHealth(f.obj, Number(v(f.amount)) || 0); break;
        case "spawn": this.spawnCopy(f.obj, f.target); break;
        case "showVar": if (this.shown.indexOf(f.name) < 0) this.shown.push(f.name); break;
        case "fxOn": case "fxOff": case "fxBurst": { const fx = this.S.fxByName(f.obj); if (fx) { if (s.k === "fxBurst") fx.burstNow(); else fx.c.playing = s.k === "fxOn"; } break; }
        case "enterCar": { const V = this.S.vehicles, c = V && V.find(f.obj); if (c) V.enter(c); break; }
        case "exitCar": { const V = this.S.vehicles; if (V) V.exit(true); break; }
        case "driveTo": { const V = this.S.vehicles, c = V && V.find(f.obj), t = this.posOf(f.target); if (c && t) { if (V.driving === c) V.exit(true); c.ai = { x: t.x, z: t.z }; c.path = null; } break; }
        case "stopCar": { const V = this.S.vehicles, c = V && V.find(f.obj); if (c) { c.ai = null; c.path = null; } break; }
        case "goLevel": this.S.changeLevel(f.name, this.snapshot(false)); break;
        case "saveGame": this.S.saveGame(v(f.slot)); break;
        case "loadGame": this.S.loadGame(v(f.slot)); break;
        case "remember": this.remember(f.name); break;
        case "uiShow": this.S.ui && this.S.ui.show(f.name); break;
        case "uiHide": this.S.ui && this.S.ui.hide(f.name); break;
        case "uiText": this.S.ui && this.S.ui.setText(f.name, v(f.text)); break;
        case "restartGame": this.S.playCb && this.S.restartPlay && this.S.restartPlay(); break;
        case "quitGame": this.S.quitPlay && this.S.quitPlay(); break;
        case "respawn": this.php = this.pmax; this.teleport(this.st.start.clone()); break;
        case "send": { const a = []; for (let i = 1; i <= 16; i++) if (f["arg" + i] != null) a.push(v(f["arg" + i])); this.fire("message", h => lc(h.text) === lc(f.text), a); break; }
        case "log": { const lv = lc(f.level); this.note(lv === "error" ? "error" : lv === "warn" ? "warn" : "info", this.show(v(f.value)), s); break; }
        case "assert": if (!v(f.cond)) { const msg = "Assertion failed" + (f.text && String(v(f.text)) ? ": " + v(f.text) : "."); this.note("error", msg, s); if (this.curProc && this.curProc.meta && this.curProc.meta.test) throw new Error(msg + " (" + this.where(s) + ")"); } break;
        case "plugin": {
          const e = this.plug.actions.get(f.name); if (!e) { this.note("error", "The plugin action \"" + f.name + "\" is not available (plugin missing or not allowed).", s, true); break; }
          const a = this.plugArgs(e, f);
          try { const r = e.fn(this.ctx, a.o, ...a.pos); if (r && typeof r.next === "function") { let n; while (!(n = r.next()).done) yield Math.max(0.0001, Number(n.value) || 0); } }
          catch (err) { this.note("error", "Plugin " + e.plugin + ": " + (err && err.message || err), s); }
          break;
        }
        case "breakpoint": if (!this.dbg.tests || !this.dbg.tests.running) { this.pauseAt(s, "breakpoint"); yield 0.0001; } break;
        case "timer": this.timers.set(lc(f.name), Number(v(f.secs)) || 0); break;
      }
    }
  }
  spawn(list, h, args) {
    if (!list || !list.length) return; const p = { gen: this.run(list), wait: 0, meta: h ? { label: this.labelOf(h) } : { label: "steps" } };
    if (h && h.ev && args && args.length && h.ev.f && h.ev.f.params) { const fr = { vars: new Map(), parent: null, ret: 0, returned: false }; String(h.ev.f.params).split(",").map(x => x.trim()).filter(Boolean).forEach((pn, i) => fr.vars.set(pn, args[i] != null ? args[i] : 0)); p.frame = fr; }
    this.procs.push(p); this.pump(p, 0);
  }
  pump(p, dt) {
    if (p.done) return; p.wait -= dt; let guard = 0, err = null; const t0 = performance.now();
    while (p.wait <= 0 && guard++ < 5000) {
      const prev = this.curProc; let r; try { this.curProc = p; r = p.gen.next(); } catch (e) { this.curProc = prev; err = e; if (!(p.meta && p.meta.test)) this.note("error", e && e.message ? e.message : String(e), this.loc); break; }
      this.curProc = prev; if (r.done) { p.done = true; break; } p.wait = r.value || 0;
    }
    if (guard >= 5000 && !err) this.note("error", "A block ran 5000 steps without a single wait. Add a \"wait\" inside the loop.", this.loc, true);
    this.loc = null; this.profAdd(p.meta ? p.meta.label : "steps", performance.now() - t0);
    if (err) { p.done = true; if (p.onEnd) p.onEnd(err); return; } if (p.done && p.onEnd) p.onEnd(null);
  }
  fire(kind, match, args) { this.ir.handlers.forEach(h => { if (h.ev.k === kind && (!match || match(h.ev.f || {}))) this.spawn(h.body, h, args); }); }
  has(kind) { return this.ir.handlers.some(h => h.ev.k === kind); }

  // ---------------------------------------------------------------- things scripts can do
  sound(name) { const s = this.S.snd; if (!s) return; try { s.play(String(name).indexOf(":") >= 0 ? name : "builtin:" + name, { volume: 1, pos: null }); } catch (e) { } }
  setObj(text, state) {
    let o = this.objectives.find(x => lc(x.text) === lc(text)); if (!o) { o = { text, state: "open" }; this.objectives.push(o); }
    if (o.state === state) return; o.state = state; this.sound(state === "done" ? "coin" : "hurt"); this.say((state === "done" ? "Objective complete: " : "Objective failed: ") + text, 3);
    if (this.objectives.every(x => x.state !== "open") && this.objectives.some(x => x.state === "done") && !this.allDoneFired) { this.allDoneFired = true; this.fire("objectives"); }
  }
  tween(m, to, secs, rotY) {
    this.tweens = this.tweens.filter(t => !(t.m === m && ((to && t.to) || (rotY != null && t.ry != null))));
    if (!(secs > 0)) { if (to) m.g.position.copy(to); if (rotY != null) m.g.rotation.y += rotY; this.syncPhys(m); return; }
    this.tweens.push({ m, from: m.g.position.clone(), to, t: 0, d: secs, ry0: m.g.rotation.y, ry: rotY });
  }
  syncPhys(m) {
    const st = this.st, g = m.g; g.updateMatrixWorld(true);
    if (st.W) { const it = st.W.byId.get(m.o.id); if (it && it.body !== "dynamic") { it.rb.setTranslation({ x: g.position.x, y: g.position.y, z: g.position.z }, true); const q = new THREE.Quaternion().setFromEuler(g.rotation); it.rb.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }, true); } }
    const bx = st.solidOf && st.solidOf.get(m.o.id); if (bx) { const door = this.doors.find(d => d.o === m.o); if (!(door && door.open)) bx.copy(new THREE.Box3().setFromObject(g)); }
  }
  removeObj(m) {
    m.g.visible = false; const st = this.st, bx = st.solidOf && st.solidOf.get(m.o.id); if (bx) bx.makeEmpty();
    if (st.W) { const it = st.W.byId.get(m.o.id); if (it) { try { st.W.world.removeRigidBody(it.rb); } catch (e) { } st.W.items = st.W.items.filter(x => x !== it); st.W.byId.delete(m.o.id); } }
    const it = this.items.find(x => x.o === m.o); if (it) it.taken = true;
  }
  setDoor(m, open) {
    const d = this.doors.find(x => x.o === m.o); if (!d || d.open === open) return; d.open = open; this.sound("click");
    const st = this.st; if (open) { if (d.box) d.box.makeEmpty(); if (st.W) { const it = st.W.byId.get(m.o.id); if (it) { try { it.rb.setEnabled(false); } catch (e) { it.col && (it.col.setSensor(true)); } } } this.tween(m, new THREE.Vector3(m.g.position.x, d.y0 + 3.4, m.g.position.z), 0.7); }
    else { this.tween(m, new THREE.Vector3(m.g.position.x, d.y0, m.g.position.z), 0.7); d.closing = true; if (st.W) { const it = st.W.byId.get(m.o.id); if (it) { try { it.rb.setEnabled(true); } catch (e) { it.col && it.col.setSensor(false); } } } }
  }
  // ---- saving, levels, remembered settings ----
  entry(id) { let r = null; this.byName.forEach(list => list.forEach(m => { if (m.o.id === id) r = m; })); return r; }
  snapshot(full) {
    const d = { v: 1, t: Date.now(), level: this.S.curLevel || "", vars: Array.from(this.vars.entries()), inv: Array.from(this.inv), outfit: this.outfit, php: this.php, objectives: this.objectives.map(o => ({ text: o.text, state: o.state })) };
    if (full) {
      const st = this.st; d.pos = [st.pos.x, st.pos.y, st.pos.z]; d.world = {}; d.doors = [];
      this.P.objects.forEach(o => { const g = this.S.nodes.get(o.id); if (!g || o.visible === false) return; const b = o.behaviour && o.behaviour.kind; if (b === "player" || o.type === "light" || o.type === "camera" || o.type === "particles") return; d.world[o.id] = [g.visible ? 1 : 0, +g.position.x.toFixed(3), +g.position.y.toFixed(3), +g.position.z.toFixed(3), +g.rotation.y.toFixed(3)]; });
      this.doors.forEach(x => { if (x.open) d.doors.push(x.o.id); });
      const sp = new Set(this.spawned); Object.keys(d.world).forEach(id => { if (sp.has(id)) delete d.world[id]; });
      const npcState = n => ({ dead: !!n.dead, state: n.state, susp: n.susp || 0, wi: n.wi || 0, hp: n.hp, hidden: !!n.hidden, rx: n.g.rotation.x });
      d.npcs = {}; this.npcs.forEach(n => { if (!sp.has(n.o.id)) d.npcs[n.o.id] = npcState(n); });
      d.spawned = this.spawned.map(id => { const m = this.entry(id); if (!m) return null; const n = this.npcs.find(x => x.o.id === id); return { src: m.o.name, pos: [m.g.position.x, m.g.position.y, m.g.position.z], ry: m.g.rotation.y, vis: m.g.visible ? 1 : 0, npc: n ? npcState(n) : null }; }).filter(Boolean);
      d.hp = {}; this.hp.forEach((v, id) => { d.hp[id] = v.hp; });
      d.timers = Array.from(this.timers.entries()); d.stats = Object.assign({}, this.stats); d.time = this.time; d.alert = !!this.alert;
    }
    return d;
  }
  applyState(d) {
    (d.vars || []).forEach(kv => this.vars.set(kv[0], kv[1])); this.inv = new Set(d.inv || []); if (d.outfit) this.outfit = d.outfit; if (d.php != null && this.pmax) this.php = Math.min(this.pmax, d.php);
    this.objectives = (d.objectives || []).map(o => ({ text: o.text, state: o.state }));
    if (d.world) Object.keys(d.world).forEach(id => { const m = this.entry(id); if (!m) return; const w = d.world[id]; const isMarker = m.o.behaviour && (m.o.behaviour.kind === "marker" || m.o.behaviour.kind === "zone"); if (!isMarker) m.g.visible = !!w[0]; m.g.position.set(w[1], w[2], w[3]); m.g.rotation.y = w[4]; if (this.syncPhys) this.syncPhys(m); });
    const setN = (n, s) => { if (!n || !s) return; n.state = s.state || n.state; n.susp = s.susp || 0; n.wi = s.wi || 0; if (s.hp != null) n.hp = s.hp; n.hidden = !!s.hidden; if (s.dead) { n.dead = true; n.state = "dead"; n.susp = 0; if (n.rig) n.rig.stop(); n.g.rotation.x = s.rx != null ? s.rx : -Math.PI / 2; } };
    (d.spawned || []).forEach(e => { this.spawnCopy(e.src, null, new THREE.Vector3(e.pos[0], e.pos[1], e.pos[2])); const m = this.entry(this.spawned[this.spawned.length - 1]); if (m) { m.g.rotation.y = e.ry; m.g.visible = !!e.vis; if (e.npc) setN(this.npcs[this.npcs.length - 1], e.npc); } });
    if (d.npcs) Object.keys(d.npcs).forEach(id => setN(this.npcs.find(n => n.o.id === id), d.npcs[id]));
    if (d.hp) Object.keys(d.hp).forEach(id => { const h = this.hp.get(id); if (h) h.hp = d.hp[id]; });
    if (d.timers) this.timers = new Map(d.timers); if (d.stats) Object.assign(this.stats, d.stats); if (d.time != null) this.time = d.time; if (d.alert) this.raise && this.raise();
    (d.doors || []).forEach(id => { const m = this.entry(id); if (m) this.setDoor(m, true); });
    this.items.forEach(it => { const g = it.g; if (!g.visible) it.taken = true; });
    if (d.pos) this.teleport(new THREE.Vector3(d.pos[0], d.pos[1], d.pos[2]));
  }
  remember(name) {
    this.remembered.add(name); try { const s = JSON.parse(localStorage.getItem(this.S.settingsKey()) || "{}"); if (name in s) this.vars.set(name, s[name]); } catch (e) { }
  }
  writeRemembered() {
    const o = {}; try { Object.assign(o, JSON.parse(localStorage.getItem(this.S.settingsKey()) || "{}")); } catch (e) { }
    this.remembered.forEach(n => { if (this.vars.has(n)) o[n] = this.vars.get(n); }); const s = JSON.stringify(o); if (s !== this._rs) { this._rs = s; try { localStorage.setItem(this.S.settingsKey(), s); } catch (e) { } }
  }
  teleport(p) { const st = this.st; st.pos.copy(p); st.vy = 0; if (st.item) st.item.rb.setTranslation({ x: p.x, y: p.y, z: p.z }, true); }
  setOutfit(name, color) { this.outfit = name; const g = this.st.player && this.st.player.g; if (g && color) this.tint(g, color); this._ok = null; }
  raise() { if (!this.alert) { this.alert = true; this.alertT = 12; this.sound("hurt"); } this.alertT = Math.max(this.alertT, 12); this.npcs.forEach(n => { if (!n.dead && n.role === "guard" && n.state !== "goto") n.state = "chase"; }); }
  calm() { if (!this.alert) return; this.alert = false; this.npcs.forEach(n => { if (!n.dead && n.state === "chase") n.state = "patrol"; n.susp = 0; }); this.say("The guards calm down.", 2.5); this.fire("calm"); }
  kill(n, byPlayer) {
    if (n.dead) return; n.dead = true; n.state = "dead"; n.susp = 0; this.sound("hurt");
    if (n.o && n.o.ragdoll && n.o.ragdoll.onDeath && this.S.startRagdoll(n.o.id)) { n.ragdoll = true; } else { if (n.rig) n.rig.stop(); n.g.rotation.x = -Math.PI / 2; n.g.position.y += 0.2; }
    if (byPlayer) { this.stats.kills++; if (n.role === "target") this.stats.targets++; else this.stats.innocents++; }
    this.fire("eliminated", h => lc(h.obj) === lc(n.name)); this.fire("destroyed", h => lc(h.obj) === lc(n.name));
    if (this.carry === n) this.carry = null;
  }
  finish(win, text) {
    if (this.ended) return; this.ended = true; const st = this.st; st.state = win ? "won" : "lost"; this.sound(win ? "win" : "hurt");
    const clean = win && this.stats.spotted === 0 && this.stats.innocents === 0 && this.stats.bodies === 0, tm = Math.round(this.time);
    const stealth = (this.S.project.objects || []).some(o => o.behaviour && o.behaviour.kind === "npc" && /^(guard|target)$/.test(o.behaviour.role || ""));   // the star rating and the counters only make sense in a stealth game
    const rating = !win || !stealth ? "" : clean ? "★★★★★  SILENT ASSASSIN" : this.stats.innocents === 0 && this.stats.spotted <= 1 ? "★★★★  Professional" : "★★★  Messy";
    if (this.eEnd) { this.eEnd.style.display = "grid"; this.eEnd.innerHTML = '<div><div style="font-size:42px;font-weight:800;color:' + (win ? "#7be08f" : "#ff6b6b") + '">' + esc(text || (win ? "Mission complete" : "Mission failed")) + "</div>" + (win && stealth ? '<div style="font-size:26px;margin:10px 0">' + rating + "</div>" : "") +
      '<div style="opacity:.85;line-height:1.7">Time ' + Math.floor(tm / 60) + ":" + String(tm % 60).padStart(2, "0") + (stealth ? " &middot; Targets down " + this.stats.targets + " &middot; Innocents hurt " + this.stats.innocents + " &middot; Times spotted " + this.stats.spotted + " &middot; Bodies found " + this.stats.bodies : "") + '</div><div style="margin-top:16px;opacity:.8">Press R to play again</div></div>'; }
    this.S.hudEl && this.S.hudEl("msg") && (this.S.hudEl("msg").textContent = "");
  }
  exitReached() {
    if (this.cool.exit > 0) return; this.cool.exit = 1.2;
    if (this.has("exit")) { this.fire("exit"); return; }
    if (this.objectives.length && !this.objectives.every(o => o.state !== "open")) { this.say("Finish your objectives first.", 2.5); return; }
    this.finish(true, "Mission complete");
  }

  // ---------------------------------------------------------------- health, guns and spawning (any kind of game)
  damage(name, amt) {
    if (amt <= 0) return;
    if (lc(name) === "player") { this.hurtPlayer(amt); return; }
    const n = this.npcs.find(x => lc(x.name) === lc(name) && !x.dead);
    if (n) { this.hitNpc(n, amt, true); return; }
    this.objs(name).forEach(m => this.hitObj(m, amt));
  }
  heal(name, amt) { if (lc(name) === "player") { if (this.pmax) this.php = Math.min(this.pmax, this.php + amt); this.sound("coin"); return; } const n = this.npcs.find(x => lc(x.name) === lc(name) && !x.dead); if (n) n.hp += amt; this.objs(name).forEach(m => { const h = this.hp.get(m.o.id); if (h) h.hp = Math.min(h.max, h.hp + amt); }); }
  setHealth(name, amt) { if (lc(name) === "player") { this.pmax = Math.max(this.pmax, amt); this.php = amt; return; } const n = this.npcs.find(x => lc(x.name) === lc(name) && !x.dead); if (n) n.hp = amt; this.objs(name).forEach(m => { const h = this.hp.get(m.o.id) || { hp: amt, max: amt }; h.hp = amt; h.max = Math.max(h.max, amt); this.hp.set(m.o.id, h); }); }
  hurtPlayer(amt) {
    if (this.ended || this.st.state !== "run") return;
    if (!this.pmax) { this.caught(); return; }
    this.php -= amt; this.sound("hurt"); this._ok = null; this.fire("hurt");
    if (this.php <= 0) { this.php = 0; this.drawHp(); if (this.has("died")) { this.fire("died"); } else this.finish(false, "You died"); }
  }
  hitNpc(n, amt, byPlayer) { if (n.dead) return; n.hp -= amt; n.aggro = Math.max(n.aggro, 6); if (n.role === "enemy" && n.state !== "chase") n.state = "chase"; this.flash(n.g); if (n.hp <= 0) this.kill(n, byPlayer); }
  hitObj(m, amt) { const h = this.hp.get(m.o.id); if (!h || !m.g.visible) return; h.hp -= amt; this.flash(m.g); if (h.hp <= 0) { this.removeObj(m); this.sound("boom"); this.fire("destroyed", q => lc(q.obj) === lc(m.o.name)); } }
  flash(g) { g.traverse(m => { if (m.isMesh && m.material && m.material.emissive && !m.userData._fl) { m.userData._fl = 1; const old = m.material.emissive.clone(), oi = m.material.emissiveIntensity; m.material.emissive.set("#ff3030"); m.material.emissiveIntensity = 1.5; setTimeout(() => { m.material.emissive.copy(old); m.material.emissiveIntensity = oi; m.userData._fl = 0; }, 90); } }); }
  tracer(a, b, color) {
    const geo = new THREE.BufferGeometry().setFromPoints([a, b]), ln = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: color || 0xffe08a })); this.S.scene.add(ln); this.S.dirty = true;
    setTimeout(() => { this.S.scene.remove(ln); geo.dispose(); }, 70);
  }
  rayHit(origin, dir, maxD, skipNpc) {
    const ray = new THREE.Ray(origin, dir), hitp = new THREE.Vector3(); let best = null, bt = maxD;
    const test = (box, what) => { if (box.isEmpty()) return; const p = ray.intersectBox(box, hitp); if (p) { const d = origin.distanceTo(p); if (d < bt && d > 0.05) { bt = d; best = what; } } };
    this.npcs.forEach(n => { if (!n.dead && !n.hidden && n !== skipNpc) test(new THREE.Box3().setFromObject(n.g).expandByScalar(0.15), { npc: n }); });
    this.P.objects.forEach(o => { const h = this.hp.get(o.id); const m = h && this.S.nodes.get(o.id); if (h && m && m.visible) test(new THREE.Box3().setFromObject(m).expandByScalar(0.1), { obj: { o, g: m } }); });
    let wall = maxD; this.st.solids.forEach(b => { if (b.isEmpty()) return; const p = ray.intersectBox(b, hitp); if (p) { const d = origin.distanceTo(p); if (d > 0.05 && d < wall) wall = d; } });
    if (best && bt > wall) best = null;
    return { hit: best, d: best ? bt : Math.min(wall, maxD) };
  }
  shoot() {
    if (!this.weapon || this.ended || this.st.state !== "run" || this.gunT > 0) return; this.gunT = 0.22; const st = this.st, S = this.S, mode = this.P.settings.cameraMode;
    let o, d; const pl = st.player.g;
    if (mode === "top" || mode === "side") { o = st.pos.clone().add(new THREE.Vector3(0, 1.2, 0)); d = new THREE.Vector3(Math.sin(pl.rotation.y), 0, Math.cos(pl.rotation.y)); }
    else { const cam = S.camera, cd = new THREE.Vector3(); cam.getWorldDirection(cd); o = cam.position.clone(); d = cd; }
    const r = this.rayHit(o, d.normalize(), 120), end = o.clone().add(d.clone().multiplyScalar(r.d)), muzzle = st.pos.clone().add(new THREE.Vector3(0, 1.3, 0)).add(d.clone().multiplyScalar(0.5));
    this.tracer(muzzle, end); this.sound("click");
    if (r.hit && r.hit.npc) { this.hitNpc(r.hit.npc, this.P.settings.weaponDamage || 34, true); if (r.hit.npc.role !== "enemy") this.noise(); } else if (r.hit && r.hit.obj) this.hitObj(r.hit.obj, this.P.settings.weaponDamage || 34);
    else this.noise(18);
  }
  noise(range) { const p = this.st.pos; this.npcs.forEach(n => { if (!n.dead && n.role === "guard" && n.g.position.distanceTo(p) < (range || 30)) { this.raise(); } }); }
  spawnCopy(srcName, atName, atVec) {
    const at = atVec || this.posOf(atName), live = this.objs(srcName), src = live.find(m => !this.spawned.includes(m.o.id)) || live[0];
    if (!at) return;
    if (!src) { // not in the scene: maybe one of your saved assets (it may be several objects)
      const a = (this.P.prefabs || []).find(x => lc(x.name) === lc(srcName)); if (!a) return;
      const map = new Map(), made = []; a.objs.forEach(o => { const n = JSON.parse(JSON.stringify(o)); n.id = uid(); map.set(o.id, n.id); made.push(n); });
      made.forEach(n => { if (n.parent && map.has(n.parent)) n.parent = map.get(n.parent); else { n.parent = null; n.position = [at.x + (n.position[0] - a.origin[0]), n.position[1], at.z + (n.position[2] - a.origin[1])]; } });
      made.forEach(n => this.addSpawned(n)); return;
    }
    const o2 = JSON.parse(JSON.stringify(src.o)); o2.id = uid(); o2.position = [at.x, at.y, at.z]; this.addSpawned(o2);
  }
  addSpawned(o2) {
    const S = this.S; o2.visible = true;
    const g = S.makeNode(o2); S.updateNode(g, o2); S.nodes.set(o2.id, g); S.scene.add(g); this.P.objects.push(o2); this.spawned.push(o2.id);
    const k = lc(o2.name); if (!this.byName.has(k)) this.byName.set(k, []); const ent = { o: o2, g }; this.byName.get(k).push(ent);
    const b = o2.behaviour || {}; if (b.kind === "npc") { this.addNpc(o2, g, b); } else if (b.kind === "item") this.items.push({ o: o2, g, name: lc(b.item || o2.name), taken: false }); else if (b.health > 0) this.hp.set(o2.id, { hp: b.health, max: b.health });
    if (b.kind === "pickup") S.play.pickups.push({ g, taken: false });
    g.updateMatrixWorld(true);
  }

  // ---------------------------------------------------------------- stealth: seeing, hearing, bodies
  los(from, to) {
    const st = this.st, d = to.clone().sub(from), len = d.length(); if (len < 1e-3) return true; d.divideScalar(len);
    for (const b of st.solids) { if (b.isEmpty()) continue; const r = new THREE.Ray(from, d), hit = r.intersectBox(b, new THREE.Vector3()); if (hit && from.distanceTo(hit) < len - 0.2) return false; }
    return true;
  }
  canSee(n, p, extra) {
    const to = p.clone(); const from = n.g.position.clone(); from.y += 1.5; const dv = to.clone().sub(from); dv.y = 0; const dist = dv.length();
    if (dist > n.vision * (extra || 1)) return false;
    const fwd = new THREE.Vector3(Math.sin(n.g.rotation.y), 0, Math.cos(n.g.rotation.y));
    if (dist > 1.2 && fwd.angleTo(dv.normalize()) > n.fov * D / 2) return false;
    return this.los(from, to);
  }
  trespassing() {
    const c = this.st.pos.clone().add(new THREE.Vector3(0, 0.8, 0));
    return this.zones.some(z => z.restricted && z.box.containsPoint(c) && z.allow.indexOf(this.outfit) < 0);
  }

  // ---------------------------------------------------------------- every frame
  key(code) {
    if (this.ended) return; const k = keyName(code);
    if (k === "F") this.interact(); else if (k === "X") this.takedown(); else if (k === "V") this.disguise(); else if (k === "C") this.throwCoin(); else if (k === "I") this.setInstinct(true);
    this.fire("key", h => String(h.key).toUpperCase() === (k === " " ? "SPACE" : k));
  }
  keyUp(code) { if (keyName(code) === "I") this.setInstinct(false); }
  setInstinct(on) {
    if (!this.hasKit || this.instinct === on) return; this.instinct = on;
    this.npcs.forEach(n => n.g.traverse(m => { if (!m.isMesh) return; (Array.isArray(m.material) ? m.material : [m.material]).forEach(x => { x.depthTest = !on; if (x.emissive) { x.emissive.set(on ? (n.role === "target" ? "#ffb400" : n.dead ? "#444444" : n.role === "guard" ? "#ff3030" : "#30a0ff") : "#000000"); x.emissiveIntensity = on ? 1.2 : 0; } x.needsUpdate = true; }); m.renderOrder = on ? 999 : 0; }));
  }
  nearest(list, maxD, pred) {
    let best = null, bd = maxD; const p = this.st.pos;
    list.forEach(x => { if (pred && !pred(x)) return; const g = x.g; if (!g.visible) return; const d = x.box ? x.box.distanceToPoint(p) : new THREE.Box3().setFromObject(g).distanceToPoint(p); if (d < bd) { bd = d; best = x; } });
    return best;
  }
  candidates() {
    const p = this.st.pos, out = [];
    this.items.forEach(i => { if (!i.taken && i.g.visible && new THREE.Box3().setFromObject(i.g).distanceToPoint(p) < 2.2) out.push({ d: 0, text: "Pick up " + i.o.name, run: () => this.pickUp(i) }); });
    this.doors.forEach(dr => { const d = new THREE.Box3().setFromObject(dr.g).distanceToPoint(p); if (d < 2.6 && dr.g.visible) { const need = lc(dr.o.behaviour.requires); const useH = this.hasUse(dr.o.name); out.push({ d: d + 0.1, text: dr.open ? "Close " + dr.o.name : (need && !this.inv.has(need) ? dr.o.name + " (needs " + need + ")" : "Open " + dr.o.name), run: () => { if (useH) { this.fire("use", h => lc(h.obj) === lc(dr.o.name)); return; } if (dr.open) this.setDoor(dr, false); else if (need && !this.inv.has(need)) this.say("It is locked. You need the " + need + ".", 2.5); else this.setDoor(dr, true); } }); } });
    this.ir.handlers.forEach(h => { if (h.ev.k !== "use") return; const l = this.objs(h.ev.f.obj); l.forEach(m => { if (this.doors.some(d => d.o === m.o) || !m.g.visible) return; const d = new THREE.Box3().setFromObject(m.g).distanceToPoint(p); if (d < 2.6) out.push({ d, text: "Use " + m.o.name, run: () => this.fire("use", q => lc(q.obj) === lc(m.o.name)) }); }); });
    if (this.carry) { const c = this.nearest(this.containers, 2.8); out.push({ d: 0, text: c ? "Hide the body in " + c.o.name : "Drop the body", run: () => { const n = this.carry; this.carry = null; if (c) { n.hidden = true; n.g.visible = false; this.sound("click"); } else { n.g.position.set(p.x + Math.sin(this.st.player.g.rotation.y) * 0.8, n.g.position.y, p.z + Math.cos(this.st.player.g.rotation.y) * 0.8); } } }); }
    else this.npcs.forEach(n => { if (n.dead && !n.hidden && n.g.position.distanceTo(p) < 2.4) out.push({ d: 0.5, text: "Pick up the body", run: () => { this.carry = n; } }); });
    return out;
  }
  hasUse(name) { return this.ir.handlers.some(h => h.ev.k === "use" && lc(h.ev.f.obj) === lc(name)); }
  pickUp(i) { i.taken = true; i.g.visible = false; this.removeObj({ o: i.o, g: i.g }); this.inv.add(i.name); this.sound("coin"); this.say("Picked up: " + i.o.name, 2); this.fire("touch", h => lc(h.obj) === lc(i.o.name)); }
  interact() { const c = this.candidates().sort((a, b) => a.d - b.d)[0]; if (c) c.run(); }
  takedown() {
    if (this.carry) return; const p = this.st.pos; let best = null, bd = 2.1;
    this.npcs.forEach(n => { if (n.dead) return; const d = n.g.position.distanceTo(p); if (d < bd) { bd = d; best = n; } });
    if (!best) return; const witnessed = this.npcs.some(o => o !== best && !o.dead && !o.hidden && (this.canSee(o, best.g.position.clone().add(new THREE.Vector3(0, 1, 0))) || this.canSee(o, p.clone().add(new THREE.Vector3(0, 1, 0)))));
    this.kill(best, true); if (witnessed) this.spot(null, "Someone saw that!");
  }
  disguise() {
    const p = this.st.pos; const n = this.npcs.find(x => x.dead && !x.hidden && x.g.position.distanceTo(p) < 2.4 && x.outfit && x.outfit !== this.outfit && x.outfit !== "stripped"); if (!n) { this.say("No outfit to take here.", 1.5); return; }
    this.setOutfit(n.outfit, n.color || COLORS[n.outfit] || ""); this.say("You are now wearing the " + n.outfit + " outfit.", 2.5); n.outfit = "stripped"; this.tint(n.g, "#d8d8d8"); this.sound("click");
  }
  throwCoin() {
    if (!this.inv.has("coin")) { this.say("You have no coin to throw.", 1.5); return; }
    this.inv.delete("coin"); const pl = this.st.player.g, at = this.st.pos.clone().add(new THREE.Vector3(Math.sin(pl.rotation.y) * 7, 0, Math.cos(pl.rotation.y) * 7)); this.sound("click");
    this.npcs.forEach(n => { if (!n.dead && n.state !== "chase" && n.g.position.distanceTo(at) < 14) { n.state = "goto"; n.goal = new THREE.Vector3(at.x, n.g.position.y, at.z); n.waitT = 3; } });
  }
  spot(n, text) {
    if (this.ended) return; this.stats.spotted++; this.say(text || "Spotted!", 2); this.raise(); this.fire("spotted");
  }
  npcMove(n, dx, dz) {
    const st = this.st, g = n.g, r = 0.35; let moved = false;
    ["x", "z"].forEach((A, i) => {
      const d = i === 0 ? dx : dz; if (!d) return; const old = g.position[A]; g.position[A] += d;
      const lo = new THREE.Vector3(g.position.x - r, g.position.y + 0.2, g.position.z - r), hi = new THREE.Vector3(g.position.x + r, g.position.y + 1.7, g.position.z + r);
      for (const b of st.solids) { if (b.isEmpty()) continue; if (lo.x < b.max.x && hi.x > b.min.x && lo.y < b.max.y && hi.y > b.min.y && lo.z < b.max.z && hi.z > b.min.z) { g.position[A] = old; return; } }
      moved = true;
    });
    return moved;
  }
  // the walk-around map (rebuilt when doors move or a second after it was made if there are movers)
  navFor(y) {
    const key = Math.round(y * 2) / 2, now = this.time; this._nav = this._nav || new Map();
    const dsig = (this.st.doors || []).map(d => d.open ? 1 : 0).join("");
    const moving = (this.st.movers && this.st.movers.length) || (this.tweens && this.tweens.length) || this.vehicleMoving(); let e = this._nav.get(key); if (e && e.sig === dsig && now - e.t < (moving ? 0.35 : 4)) return e.grid;
    const grid = new NavGrid(boxesFrom(this.st.solids.filter(b => !b.isEmpty())), { y0: key + 0.3, y1: key + 1.6 });
    this._nav.set(key, { grid, sig: dsig, t: now }); return grid;
  }
  vehicleMoving() { const V = this.S.vehicles; return !!(V && V.list.some(v => Math.abs(v.speed) > 0.3)); }
  /** floors: markers named "Link 1 bottom" and "Link 1 top" (or "Stairs 2 ...", "Ramp 3 ...") join two levels; characters walk through them */
  links() {
    if (this._links) return this._links; const by = {};
    this.P.objects.forEach(o => { const m = /^(?:link|stairs|ramp|ladder|lift)\s*(\S+)/i.exec(o.name); if (m && o.visible !== false) (by[m[1].toLowerCase()] = by[m[1].toLowerCase()] || []).push(new THREE.Vector3(o.position[0], o.position[1], o.position[2])); });
    this._links = Object.values(by).filter(a => a.length >= 2 && Math.abs(a[0].y - a[1].y) > 0.8); return this._links;
  }
  /** walk across floors: to a link, along it, then on. Returns the point to walk to now (or null for no link needed). */
  viaLink(n, tgt, dt) {
    const g = n.g, L = this.links(); if (!L.length) return null;
    if (n.via) {
      const v = n.via, p = v.stage === 0 ? v.a : v.b;
      if (v.stage === 0) { if (Math.hypot(p.x - g.position.x, p.z - g.position.z) < 0.5) v.stage = 1; else return p; }
      if (v.stage === 1) { const d = p.clone().sub(g.position), len = d.length(); if (len < 0.25) { n.via = null; return null; } g.position.addScaledVector(d, Math.min(1, n.speed * 1.2 * dt / len)); g.rotation.y = Math.atan2(d.x, d.z); n.walking = true; return g.position; }
    }
    if (Math.abs(tgt.y - g.position.y) < 1.2) return null;
    let best = null, bd = 1e9; L.forEach(pair => { for (let i = 0; i < 2; i++) { const a = pair[i], b = pair[1 - i]; if (Math.abs(a.y - g.position.y) < 1.3 && Math.abs(b.y - tgt.y) < 1.3) { const d = a.distanceTo(g.position) + b.distanceTo(tgt); if (d < bd) { bd = d; best = { a, b, stage: 0 }; } } } });
    if (best) { n.via = best; return best.a; } return null;
  }
  // where to step next to get to tgt: straight when the way is clear, round the walls otherwise
  steer(n, tgt, dt) {
    const g = n.g, grid = this.navFor(g.position.y);
    if (grid.clear(g.position.x, g.position.z, tgt.x, tgt.z)) { n.path = null; return tgt; }
    n.pathT = (n.pathT || 0) - dt;
    if (!n.path || !n.path.length || n.pathT <= 0 || !n.pathGoal || Math.hypot(n.pathGoal.x - tgt.x, n.pathGoal.z - tgt.z) > 1.5) {
      n.path = grid.path(g.position.x, g.position.z, tgt.x, tgt.z); n.pathGoal = { x: tgt.x, z: tgt.z }; n.pathT = 0.7;
    }
    while (n.path.length > 1 && Math.hypot(n.path[0].x - g.position.x, n.path[0].z - g.position.z) < 0.4) n.path.shift();
    return n.path.length ? { x: n.path[0].x, z: n.path[0].z } : tgt;
  }
  walkTo(n, tgt0, speed, dt) {
    const g = n.g, fin = Math.hypot(tgt0.x - g.position.x, tgt0.z - g.position.z); if (fin < 0.25 && (tgt0.y == null || Math.abs(tgt0.y - g.position.y) < 1.5)) return true;
    const lk = this.viaLink(n, tgt0, dt); if (lk && n.via && n.via.stage === 1) return false;
    const tgt = this.steer(n, lk || tgt0, dt), dx = tgt.x - g.position.x, dz = tgt.z - g.position.z, d = Math.hypot(dx, dz); if (d < 0.05) return false;
    const step = Math.min(d, speed * dt), vx = dx / d * step, vz = dz / d * step; this.npcMove(n, vx, vz);
    const want = Math.atan2(dx, dz); let da = want - g.rotation.y; da = Math.atan2(Math.sin(da), Math.cos(da)); g.rotation.y += da * Math.min(1, dt * 8); return false;
  }
  updateNpc(n, dt) {
    if (n.dead || n.hidden || n.ragdoll) return; const p = this.st.pos, g = n.g;
    if (n.bt && !n.inHabit) { if (this.st.state === "run") { n.busy = false; n.bt.tick(dt); if (!n.busy && !n.habitUsed) this.playAnim(n, n.walking ? "walk" : "idle"); n.habitUsed = false; } return; }
    if (n.role === "enemy") { this.updateEnemy(n, dt); return; }
    // seeing the player
    if (this.st.state === "run") {
      const illegal = this.trespassing() || !!this.carry; const pc = p.clone(); pc.y += 1;
      const sees = this.canSee(n, pc, this.alert ? 1.5 : 1);
      if (sees && (illegal || this.alert || (n.state === "chase"))) { const dist = g.position.distanceTo(p); n.susp = Math.min(1, n.susp + dt * (this.alert ? 4 : 1.8 / (0.5 + dist * 0.12))); if (n.susp >= 1 && !this.alert) this.spot(n); else if (n.susp >= 1) { this.alertT = 12; } }
      else n.susp = Math.max(0, n.susp - dt * 0.35);
    }
    // behaviour
    let walking = false;
    if (n.state === "chase") { const dist = g.position.distanceTo(p); if (n.role === "guard") { walking = !this.walkTo(n, p, n.speed * 1.9, dt); if (dist < 1.3 && this.st.state === "run") this.caught(); } }
    else if (n.state === "goto" && n.goal) { if (this.walkTo(n, n.goal, n.speed * 1.2, dt)) { n.waitT -= dt; if (n.waitT < -0.0001 || n.waitT > 0) { /* wait a few seconds there */ } if (n.waitT <= 0) { n.state = "patrol"; n.goal = null; } } else walking = true; }
    else if (n.state === "patrol") {
      if (n.pause > 0) n.pause -= dt;
      else if (n.wp.length > 1) { if (this.walkTo(n, n.wp[n.wi], n.speed, dt)) { n.wi = (n.wi + 1) % n.wp.length; n.pause = n.o.behaviour.pause != null ? n.o.behaviour.pause : 2; } else walking = true; }
    }
    this.playAnim(n, walking ? "walk" : "idle");
  }
  updateEnemy(n, dt) {
    const p = this.st.pos, g = n.g; n.cd -= dt; let walking = false;
    if (this.st.state === "run") {
      const pc = p.clone(); pc.y += 1; const sees = this.canSee(n, pc, 1);
      if (sees) { n.aggro = 6; if (n.state !== "chase") n.state = "chase"; } else n.aggro -= dt;
      if (n.state === "chase") {
        const dist = g.position.distanceTo(p), ranged = n.attack === "ranged", stop = ranged ? 7 : 1.4;
        if (dist > stop) walking = !this.walkTo(n, p, n.speed * (ranged ? 1 : 1.5), dt); else { const dx = p.x - g.position.x, dz = p.z - g.position.z; g.rotation.y = Math.atan2(dx, dz); }
        if (n.cd <= 0 && sees) {
          if (!ranged && dist < 1.8) { n.cd = 0.9; this.hurtPlayer(n.dmg); }
          else if (ranged && dist < n.vision) { n.cd = 1.3; const from = g.position.clone(); from.y += 1.3; this.tracer(from, pc, 0xff6a5a); this.sound("click"); if (Math.random() < 0.6) this.hurtPlayer(n.dmg); }
        }
        if (n.aggro <= 0) { n.state = "patrol"; }
      } else if (n.wp.length > 1) { if (n.pause > 0) n.pause -= dt; else if (this.walkTo(n, n.wp[n.wi], n.speed, dt)) { n.wi = (n.wi + 1) % n.wp.length; n.pause = 2; } else walking = true; }
    }
    this.playAnim(n, walking ? "walk" : "idle");
  }
  // ---- behaviour trees: what the boxes can ask and do
  rand() { return Math.random(); }
  btSees(n, range) { const pc = this.st.pos.clone(); pc.y += 1; if (this.canSee(n, pc, 1)) return !(range > 0) || n.g.position.distanceTo(this.st.pos) <= range; return false; }
  btPos(n, target, tree) { const t = lc(target || "player"); if (t === "player") return this.st.pos.clone(); if (t === "home" || t === "start") return tree.home.clone(); if (t === "camera") return this.S.camera.position.clone(); return this.posOf(target); }
  btDist(n, p) { return Math.hypot(p.x - n.g.position.x, p.z - n.g.position.z); }
  btHealth(n) { return n.hp != null ? n.hp : 100; }
  btWalk(n, p, speed, dt, stop) { if (this.btDist(n, p) <= (stop || 0.3)) return true; const arrived = this.walkTo(n, p, n.speed * speed, dt); if (!arrived) n.walking = true; return arrived || this.btDist(n, p) <= (stop || 0.3); }
  btFace(n, p, dt) { const g = n.g, want = Math.atan2(p.x - g.position.x, p.z - g.position.z); let da = want - g.rotation.y; da = Math.atan2(Math.sin(da), Math.cos(da)); g.rotation.y += da * Math.min(1, dt * 8); return Math.abs(da) < 0.12; }
  btClip(n, clip) { const r = n.rig; if (!r) return; if (clip) { if (r.action(clip)) { r.play(clip, { fade: 0.15 }); n.cur = clip; } } else n.cur = null; }
  btAttack(n, amt, reach, tree) { if (this.btDist(n, this.st.pos) > reach) return false; if (tree.t - (tree.lastHit || -9) < 0.9) return true; tree.lastHit = tree.t; this.hurtPlayer(amt); return true; }
  btHabit(n, dt) { n.inHabit = true; n.habitUsed = true; try { this.updateNpc(n, dt); } finally { n.inHabit = false; } }
  btLimp(n) { n.ragdoll = true; this.S.startRagdoll(n.o.id); }
  btPatrol(n, dt, tree) {
    if (n.wp.length < 2) return true; const m = tree.m({ id: "patrol" });
    if (this.walkTo(n, n.wp[n.wi], n.speed, dt)) { n.wi = (n.wi + 1) % n.wp.length; return true; } n.walking = true; return false;
  }
  caught() {
    if (this.ended) return; this.stats.deaths++; if (this.has("caught")) { this.fire("caught"); this.calm(); return; } this.finish(false, "You were caught");
  }
  update(dt) {
    const d = this.dbg; if (d.state === "break" || (d.state === "frozen" && !(dt > 0))) return;
    const t0 = performance.now(); this._update(dt * d.speed); const ms = performance.now() - t0; d.frameMs = d.frameMs * 0.9 + ms * 0.1; if (ms > d.frameMax) d.frameMax = ms;
    const T = d.tests; if (T && T.running && T.cur && this.time - T.t0 > 120) { const r = T.results[T.i]; r.state = "fail"; r.msg = "Took longer than 120 seconds of game time."; const c = T.cur; c.done = true; T.cur = null; this.procs = this.procs.filter(x => x !== c); this.note("error", "Test \"" + r.name + "\" timed out."); this.nextTest(); }
  }
  _update(dt) {
    const st = this.st; this.time += dt; Object.keys(this.cool).forEach(k => { this.cool[k] -= dt; });
    // programs waiting
    this.procs.forEach(p => this.pump(p, dt)); this.procs = this.procs.filter(p => !p.done);
    // tweens
    this.tweens = this.tweens.filter(t => { t.t += dt; const u = Math.min(1, t.t / t.d), e = u * u * (3 - 2 * u); if (t.to) t.m.g.position.lerpVectors(t.from, t.to, e); if (t.ry != null) t.m.g.rotation.y = t.ry0 + t.ry * e; this.syncPhys(t.m); return u < 1; });
    this.doors.forEach(d => { if (d.closing && !this.tweens.some(t => t.m.o === d.o)) { d.closing = false; if (d.box) d.box.copy(new THREE.Box3().setFromObject(d.g)); } });
    // timers
    this.timers.forEach((v, k) => { v -= dt; if (v <= 0) { this.timers.delete(k); this.fire("timer", h => lc(h.name) === k); } else this.timers.set(k, v); });
    // every N seconds
    this.ir.handlers.forEach((h, i) => { if (h.ev.k !== "every") return; const per = Math.max(0.05, h.ev.f.secs || 1), t = (this.everyT.get(i) || 0) + dt; if (t >= per) { this.everyT.set(i, t - per); this.spawn(h.body, h); } else this.everyT.set(i, t); });
    if (this.plug.frame.length) this.plug.frame.forEach(p => { try { p.fn(dt, this.ctx); } catch (err) { this.note("error", "Plugin " + p.plugin + ": " + (err && err.message || err), { line: 0 }, true); } });
    if (!this.started) { this.started = true; this.plug.start.forEach(p => { try { p.fn(this.ctx); } catch (err) { this.note("error", "Plugin " + p.plugin + ": " + (err && err.message || err), { line: 0 }); } }); this.fire("start"); const cl = this.S.curLevel; this.fire("level", h => lc(h.name) === lc(cl)); }
    if (this.remembered.size && (this.rememberT += dt) > 0.8) { this.rememberT = 0; this.writeRemembered(); }
    // touching, entering, leaving
    if (st.state === "run") {
      const pb = this.playerBox();
      this.ir.handlers.forEach(h => {
        const k = h.ev.k; if (k !== "touch" && k !== "enter" && k !== "leave") return;
        this.objs(h.ev.f.obj).forEach(m => {
          const id = k === "leave" ? "enter:" + m.o.id : k + ":" + m.o.id; if (!m.g.visible && k === "touch") return; if (k === "touch" && this.items.some(i => i.o === m.o)) return;
          const hit = pb.intersectsBox(new THREE.Box3().setFromObject(m.g).expandByScalar(k === "touch" ? 0.25 : 0)), was = this.touching.has(id);
          if (k === "leave") { if (!hit && this.touching.has(id)) { this.touching.delete(id); this.spawn(h.body, h); } else if (hit) this.touching.add(id); return; }
          if (hit && !was) { this.touching.add(id); this.spawn(h.body, h); } else if (!hit && was) this.touching.delete(id);
        });
      });
      this.ir.handlers.forEach(h => { if (h.ev.k === "leave") return; });
      // the exit
      st.goals.forEach(gl => { if (pb.intersectsBox(new THREE.Box3().setFromObject(gl.g))) this.exitReached(); });
    }
    // guards and civilians
    if (st.state === "run") {
      this.npcs.forEach(n => this.updateNpc(n, dt));
      // finding bodies
      this.npcs.forEach(b => { if (!b.dead || b.hidden || b.found || b.role === "enemy") return; const c = b.g.position.clone(); c.y += 0.4; if (this.npcs.some(n => !n.dead && !n.hidden && n.role !== "target" && n.role !== "enemy" && this.canSee(n, c))) { b.found = true; this.stats.bodies++; this.say("A body was found!", 2.5); this.raise(); this.fire("bodyfound"); } });
      if (this.alert) { let seen = false; this.npcs.forEach(n => { if (!n.dead && n.state === "chase" && this.canSee(n, st.pos.clone().add(new THREE.Vector3(0, 1, 0)), 1.5)) seen = true; }); if (seen) this.alertT = 12; else { this.alertT -= dt; if (this.alertT <= 0) this.calm(); } }
      // carrying a body
      if (this.carry) { const pl = st.player.g; this.carry.g.position.set(st.pos.x - Math.sin(pl.rotation.y) * 0.6, st.pos.y + 0.5, st.pos.z - Math.cos(pl.rotation.y) * 0.6); }
    }
    this.gunT -= dt; this.drawHp(); this.drawVars();
    // screen
    this.msgs.forEach(m => { m.t -= dt; }); if (this.msgs.some(m => m.t <= 0)) { this.msgs = this.msgs.filter(m => m.t > 0); this.drawMsgs(); }
    if (st.state === "run" && this.ePrompt) { const c = this.candidates().sort((a, b) => a.d - b.d)[0]; this.ePrompt.textContent = c ? "F — " + c.text : ""; if (!c && this.carry) this.ePrompt.textContent = ""; } else if (this.ePrompt) this.ePrompt.textContent = "";
    this.drawObj();
  }
  dispose() { if (this.remembered && this.remembered.size) this.writeRemembered(); if (this.instinct) this.setInstinct(false); if (this.spawned.length) { this.P.objects = this.P.objects.filter(o => this.spawned.indexOf(o.id) < 0); this.S.project.objects = this.P.objects; } }
}
const COLORS = { red: "#e5484d", green: "#3fae5a", blue: "#3b82f6", yellow: "#ffd60a", orange: "#ff8a1f", purple: "#8b5cf6", pink: "#ff5fa2", white: "#ffffff", black: "#14161b", grey: "#8b909c", gray: "#8b909c", brown: "#8a5a34", guard: "#2f3a4f", waiter: "#f1f1f1", suit: "#20232b", chef: "#f5f5f0", staff: "#7a8a6a", janitor: "#6a7f8f" };
function esc(s) { return String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])); }
