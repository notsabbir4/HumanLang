/* HumanLang Play: the game logic engine. It runs the program made from Script or Flow (see script.js),
   and the "stealth kit": guards with vision, civilians, targets, disguises, doors, keycards, bodies, objectives and a mission rating. */
import * as THREE from "three";

const D = Math.PI / 180;
const keyName = code => code.replace(/^Key|^Digit/, "").toUpperCase();
const lc = s => String(s == null ? "" : s).toLowerCase();

export class Logic {
  constructor(stage) {
    this.S = stage; this.P = stage.project; this.st = stage.play;
    const L = this.P.logic || {}; this.ir = L.ir || { vars: [], handlers: [] };
    this.vars = new Map(); this.inv = new Set(); this.outfit = "suit"; this.objectives = []; this.timers = new Map(); this.procs = []; this.tweens = [];
    this.msgs = []; this.time = 0; this.alert = false; this.alertT = 0; this.ended = false; this.touching = new Set(); this.inside = new Set(); this.everyT = new Map();
    this.stats = { kills: 0, targets: 0, innocents: 0, spotted: 0, bodies: 0, deaths: 0 };
    this.carry = null; this.instinct = false; this.cool = {}; this.done = false;
    this.byName = new Map(); this.P.objects.forEach(o => { const g = stage.nodes.get(o.id); if (!g) return; const k = lc(o.name); if (!this.byName.has(k)) this.byName.set(k, []); this.byName.get(k).push({ o, g }); });
    this.npcs = []; this.items = []; this.zones = []; this.containers = []; this.markers = []; this.doors = (this.st.doors || []);
    this.setupKit(); this.buildHud();
    this.active = this.ir.handlers.length > 0 || this.npcs.length > 0 || this.items.length > 0 || this.doors.length > 0;
    this.ir.vars.forEach(v => this.vars.set(v.name, this.ev(v.e)));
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
    const n = { o, g, role: b.role || "guard", outfit: lc(b.outfit || b.role || "guard"), color: b.color || "", state: "patrol", wp: [], wi: 0, pause: 0, speed: b.speed > 0 && b.speed < 30 ? b.speed : 1.8, vision: b.vision > 0 ? b.vision : 12, fov: b.fov > 0 ? b.fov : 110, susp: 0, dead: false, hidden: false, found: false, home: g.position.clone(), goal: null, waitT: 0, rig: g.userData.rig || null, name: o.name };
    if (b.patrol) {
      const pre = lc(b.patrol); const list = this.P.objects.filter(m => lc(m.name).startsWith(pre) && m !== o).sort((x, y) => x.name.localeCompare(y.name, undefined, { numeric: true }));
      n.wp = list.map(m => new THREE.Vector3(m.position[0], g.position.y, m.position[2]));
    }
    this.tint(g, n.color); this.npcs.push(n); this.playAnim(n, "idle");
  }
  tint(g, color) {
    if (!color) return;
    g.traverse(m => { if (!m.isMesh) return; if (!m.userData._tm) { m.material = Array.isArray(m.material) ? m.material.map(x => x.clone()) : m.material.clone(); m.userData._tm = 1; } (Array.isArray(m.material) ? m.material : [m.material]).forEach(x => { if (x.color) x.color.set(color); }); });
  }
  playAnim(n, which) {
    const r = n.rig; if (!r) return; const a = n.o.anim || {}, want = which === "walk" ? (a.walk || "Walk") : (a.idle || "Idle");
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
    this.hasKit = this.npcs.length > 0;
    const help = hud.querySelector('[data-h="help"]'); if (help && (this.hasKit || this.items.length || this.doors.length)) help.innerHTML += " &middot; F use &middot; " + (this.hasKit ? "X take down &middot; V take disguise &middot; C throw coin &middot; hold I instinct " : "");
  }
  say(text, secs) { this.msgs.push({ text: String(text), t: secs > 0 ? secs : 3 }); if (this.msgs.length > 4) this.msgs.shift(); this.drawMsgs(); }
  drawMsgs() { if (!this.eMsg) return; this.eMsg.innerHTML = ""; this.msgs.forEach(m => { const d = document.createElement("div"); d.textContent = m.text; d.style.cssText = "background:#000b;padding:6px 16px;border-radius:8px;max-width:80%"; this.eMsg.appendChild(d); }); }
  drawObj() {
    if (!this.eObj) return; const key = this.objectives.map(o => o.state + o.text).join("|") + this.outfit + [...this.inv].join(",") + this.alert + Math.round(this.maxSusp() * 20);
    if (key === this._ok) return; this._ok = key;
    this.eObj.innerHTML = this.objectives.length ? '<div style="opacity:.75;font-size:12px;letter-spacing:.1em">OBJECTIVES</div>' + this.objectives.map(o => '<div style="' + (o.state === "done" ? "color:#7be08f;text-decoration:line-through" : o.state === "failed" ? "color:#ff7a7a" : "") + '">' + (o.state === "done" ? "✔ " : o.state === "failed" ? "✘ " : "◻ ") + esc(o.text) + "</div>").join("") : "";
    if (this.eAlert) this.eAlert.textContent = this.alert ? "⚠ ALERT" : "";
    if (this.eBar) { const s = Math.round(this.maxSusp() * 100); this.eBar.innerHTML = (this.hasKit || this.inv.size ? 'Outfit: <b>' + esc(this.outfit) + "</b>" + (this.inv.size ? " &middot; Items: <b>" + esc([...this.inv].join(", ")) + "</b>" : "") : "") + (s > 0 ? '<div style="margin-top:4px;width:150px;height:8px;background:#0008;border-radius:4px;overflow:hidden"><div style="width:' + s + '%;height:100%;background:' + (s > 70 ? "#ff4d4d" : "#ffc247") + '"></div></div>' : ""); }
  }
  maxSusp() { let m = 0; this.npcs.forEach(n => { if (!n.dead && n.susp > m) m = n.susp; }); return Math.min(1, m); }

  // ---------------------------------------------------------------- finding things
  objs(name) { return this.byName.get(lc(name)) || []; }
  posOf(name) { if (lc(name) === "player") return this.st.pos.clone(); const l = this.objs(name); return l.length ? l[0].g.position.clone() : null; }
  distTo(box, p) { return box.distanceToPoint(p); }
  playerBox() { const st = this.st; return new THREE.Box3().setFromCenterAndSize(st.pos.clone().add(st.off), st.half.clone().multiplyScalar(2)); }
  playerPos() { return this.st.pos; }

  // ---------------------------------------------------------------- the small program: values and steps
  ev(e) {
    if (e == null) return 0; if (typeof e === "string" || typeof e === "number") return e;
    switch (e.t) {
      case "num": case "str": case "bool": return e.v;
      case "var": return this.vars.has(e.v) ? this.vars.get(e.v) : 0;
      case "not": return !this.ev(e.a);
      case "bin": {
        const a = this.ev(e.a), b = this.ev(e.b);
        switch (e.op) { case "+": return typeof a === "string" || typeof b === "string" ? String(a) + String(b) : a + b; case "-": return a - b; case "*": return a * b; case "/": return b ? a / b : 0;
          case "==": return lc(a) === lc(b); case "!=": return lc(a) !== lc(b); case ">": return a > b; case "<": return a < b; case ">=": return a >= b; case "<=": return a <= b; case "and": return !!(a && b); case "or": return !!(a || b); }
        return 0;
      }
      case "fn": return this.fn(e.k, e.f || {});
    }
    return 0;
  }
  fn(k, f) {
    const v = x => this.ev(x), st = this.st;
    switch (k) {
      case "has": return this.inv.has(lc(v(f.item)));
      case "wearing": return this.outfit === lc(v(f.item));
      case "inzone": { const z = this.objs(f.obj)[0]; if (!z) return false; return new THREE.Box3().setFromObject(z.g).containsPoint(st.pos.clone().add(new THREE.Vector3(0, 0.8, 0))); }
      case "dist": { const a = this.posOf(f.a), b = this.posOf(f.b); return a && b ? a.distanceTo(b) : 9999; }
      case "dead": { const n = this.npcs.find(x => lc(x.name) === lc(f.obj)); return !!(n && n.dead); }
      case "objdone": { const o = this.objectives.find(x => lc(x.text) === lc(v(f.text))); return !!(o && o.state === "done"); }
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
  *run(list) {
    for (const s of list || []) {
      if (this.ended && s.k !== "wait") { /* still finish cleanly */ }
      const f = s.f || {}, v = x => this.ev(x);
      switch (s.k) {
        case "set": this.vars.set(f.name, v(f.value)); break;
        case "add": this.vars.set(f.name, (Number(this.vars.get(f.name)) || 0) + (Number(v(f.value)) || 0)); break;
        case "if": yield* this.run(v(f.cond) ? s.then : s.else); break;
        case "repeat": { const n = Math.min(1000, Math.max(0, Math.floor(Number(v(f.n)) || 0))); for (let i = 0; i < n; i++) { yield* this.run(s.body); yield 0.0001; } break; }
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
        case "kill": { const n = this.npcs.find(x => lc(x.name) === lc(f.obj)); if (n && !n.dead) this.kill(n, false); break; }
        case "send": this.fire("message", h => lc(h.text) === lc(f.text)); break;
        case "timer": this.timers.set(lc(f.name), Number(v(f.secs)) || 0); break;
      }
    }
  }
  spawn(list) { if (!list || !list.length) return; const gen = this.run(list); this.procs.push({ gen, wait: 0 }); this.pump(this.procs[this.procs.length - 1], 0); }
  pump(p, dt) {
    if (p.done) return; p.wait -= dt; let guard = 0;
    while (p.wait <= 0 && guard++ < 5000) { let r; try { r = p.gen.next(); } catch (e) { console.warn("Play logic error:", e); p.done = true; return; } if (r.done) { p.done = true; return; } p.wait = r.value || 0; }
  }
  fire(kind, match) { this.ir.handlers.forEach(h => { if (h.ev.k === kind && (!match || match(h.ev.f || {}))) this.spawn(h.body); }); }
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
  teleport(p) { const st = this.st; st.pos.copy(p); st.vy = 0; if (st.item) st.item.rb.setTranslation({ x: p.x, y: p.y, z: p.z }, true); }
  setOutfit(name, color) { this.outfit = name; const g = this.st.player && this.st.player.g; if (g && color) this.tint(g, color); this._ok = null; }
  raise() { if (!this.alert) { this.alert = true; this.alertT = 12; this.sound("hurt"); } this.alertT = Math.max(this.alertT, 12); this.npcs.forEach(n => { if (!n.dead && n.role === "guard" && n.state !== "goto") n.state = "chase"; }); }
  calm() { if (!this.alert) return; this.alert = false; this.npcs.forEach(n => { if (!n.dead && n.state === "chase") n.state = "patrol"; n.susp = 0; }); this.say("The guards calm down.", 2.5); this.fire("calm"); }
  kill(n, byPlayer) {
    if (n.dead) return; n.dead = true; n.state = "dead"; n.susp = 0; if (n.rig) n.rig.stop(); n.g.rotation.x = -Math.PI / 2; n.g.position.y += 0.2; this.sound("hurt");
    if (byPlayer) { this.stats.kills++; if (n.role === "target") this.stats.targets++; else this.stats.innocents++; }
    this.fire("eliminated", h => lc(h.obj) === lc(n.name));
    if (this.carry === n) this.carry = null;
  }
  finish(win, text) {
    if (this.ended) return; this.ended = true; const st = this.st; st.state = win ? "won" : "lost"; this.sound(win ? "win" : "hurt");
    const clean = win && this.stats.spotted === 0 && this.stats.innocents === 0 && this.stats.bodies === 0, tm = Math.round(this.time);
    const rating = !win ? "" : clean ? "★★★★★  SILENT ASSASSIN" : this.stats.innocents === 0 && this.stats.spotted <= 1 ? "★★★★  Professional" : "★★★  Messy";
    if (this.eEnd) { this.eEnd.style.display = "grid"; this.eEnd.innerHTML = '<div><div style="font-size:42px;font-weight:800;color:' + (win ? "#7be08f" : "#ff6b6b") + '">' + esc(text || (win ? "Mission complete" : "Mission failed")) + "</div>" + (win ? '<div style="font-size:26px;margin:10px 0">' + rating + "</div>" : "") +
      '<div style="opacity:.85;line-height:1.7">Time ' + Math.floor(tm / 60) + ":" + String(tm % 60).padStart(2, "0") + " &middot; Targets down " + this.stats.targets + " &middot; Innocents hurt " + this.stats.innocents + " &middot; Times spotted " + this.stats.spotted + " &middot; Bodies found " + this.stats.bodies + '</div><div style="margin-top:16px;opacity:.8">Press R to play again</div></div>'; }
    this.S.hudEl && this.S.hudEl("msg") && (this.S.hudEl("msg").textContent = "");
  }
  exitReached() {
    if (this.cool.exit > 0) return; this.cool.exit = 1.2;
    if (this.has("exit")) { this.fire("exit"); return; }
    if (this.objectives.length && !this.objectives.every(o => o.state !== "open")) { this.say("Finish your objectives first.", 2.5); return; }
    this.finish(true, "Mission complete");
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
  walkTo(n, tgt, speed, dt) {
    const g = n.g, dx = tgt.x - g.position.x, dz = tgt.z - g.position.z, d = Math.hypot(dx, dz); if (d < 0.25) return true;
    const step = Math.min(d, speed * dt), vx = dx / d * step, vz = dz / d * step; this.npcMove(n, vx, vz);
    const want = Math.atan2(dx, dz); let da = want - g.rotation.y; da = Math.atan2(Math.sin(da), Math.cos(da)); g.rotation.y += da * Math.min(1, dt * 8); return false;
  }
  updateNpc(n, dt) {
    if (n.dead || n.hidden) return; const p = this.st.pos, g = n.g;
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
  caught() {
    if (this.ended) return; this.stats.deaths++; if (this.has("caught")) { this.fire("caught"); this.calm(); return; } this.finish(false, "You were caught");
  }
  update(dt) {
    const st = this.st; this.time += dt; Object.keys(this.cool).forEach(k => { this.cool[k] -= dt; });
    // programs waiting
    this.procs.forEach(p => this.pump(p, dt)); this.procs = this.procs.filter(p => !p.done);
    // tweens
    this.tweens = this.tweens.filter(t => { t.t += dt; const u = Math.min(1, t.t / t.d), e = u * u * (3 - 2 * u); if (t.to) t.m.g.position.lerpVectors(t.from, t.to, e); if (t.ry != null) t.m.g.rotation.y = t.ry0 + t.ry * e; this.syncPhys(t.m); return u < 1; });
    this.doors.forEach(d => { if (d.closing && !this.tweens.some(t => t.m.o === d.o)) { d.closing = false; if (d.box) d.box.copy(new THREE.Box3().setFromObject(d.g)); } });
    // timers
    this.timers.forEach((v, k) => { v -= dt; if (v <= 0) { this.timers.delete(k); this.fire("timer", h => lc(h.name) === k); } else this.timers.set(k, v); });
    // every N seconds
    this.ir.handlers.forEach((h, i) => { if (h.ev.k !== "every") return; const per = Math.max(0.05, h.ev.f.secs || 1), t = (this.everyT.get(i) || 0) + dt; if (t >= per) { this.everyT.set(i, t - per); this.spawn(h.body); } else this.everyT.set(i, t); });
    if (!this.started) { this.started = true; this.fire("start"); }
    // touching, entering, leaving
    if (st.state === "run") {
      const pb = this.playerBox();
      this.ir.handlers.forEach(h => {
        const k = h.ev.k; if (k !== "touch" && k !== "enter" && k !== "leave") return;
        this.objs(h.ev.f.obj).forEach(m => {
          const id = k === "leave" ? "enter:" + m.o.id : k + ":" + m.o.id; if (!m.g.visible && k === "touch") return; if (k === "touch" && this.items.some(i => i.o === m.o)) return;
          const hit = pb.intersectsBox(new THREE.Box3().setFromObject(m.g).expandByScalar(k === "touch" ? 0.25 : 0)), was = this.touching.has(id);
          if (k === "leave") { if (!hit && this.touching.has(id)) { this.touching.delete(id); this.spawn(h.body); } else if (hit) this.touching.add(id); return; }
          if (hit && !was) { this.touching.add(id); this.spawn(h.body); } else if (!hit && was) this.touching.delete(id);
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
      this.npcs.forEach(b => { if (!b.dead || b.hidden || b.found) return; const c = b.g.position.clone(); c.y += 0.4; if (this.npcs.some(n => !n.dead && !n.hidden && n.role !== "target" && this.canSee(n, c))) { b.found = true; this.stats.bodies++; this.say("A body was found!", 2.5); this.raise(); this.fire("bodyfound"); } });
      if (this.alert) { let seen = false; this.npcs.forEach(n => { if (!n.dead && n.state === "chase" && this.canSee(n, st.pos.clone().add(new THREE.Vector3(0, 1, 0)), 1.5)) seen = true; }); if (seen) this.alertT = 12; else { this.alertT -= dt; if (this.alertT <= 0) this.calm(); } }
      // carrying a body
      if (this.carry) { const pl = st.player.g; this.carry.g.position.set(st.pos.x - Math.sin(pl.rotation.y) * 0.6, st.pos.y + 0.5, st.pos.z - Math.cos(pl.rotation.y) * 0.6); }
    }
    // screen
    this.msgs.forEach(m => { m.t -= dt; }); if (this.msgs.some(m => m.t <= 0)) { this.msgs = this.msgs.filter(m => m.t > 0); this.drawMsgs(); }
    if (st.state === "run" && this.ePrompt) { const c = this.candidates().sort((a, b) => a.d - b.d)[0]; this.ePrompt.textContent = c ? "F — " + c.text : ""; if (!c && this.carry) this.ePrompt.textContent = ""; } else if (this.ePrompt) this.ePrompt.textContent = "";
    this.drawObj();
  }
  dispose() { if (this.instinct) this.setInstinct(false); }
}
const COLORS = { red: "#e5484d", green: "#3fae5a", blue: "#3b82f6", yellow: "#ffd60a", orange: "#ff8a1f", purple: "#8b5cf6", pink: "#ff5fa2", white: "#ffffff", black: "#14161b", grey: "#8b909c", gray: "#8b909c", brown: "#8a5a34", guard: "#2f3a4f", waiter: "#f1f1f1", suit: "#20232b", chef: "#f5f5f0", staff: "#7a8a6a", janitor: "#6a7f8f" };
function esc(s) { return String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])); }
