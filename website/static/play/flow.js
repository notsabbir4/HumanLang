/* HumanLang Play: Flow, the visual way to make game logic. Nodes and wires, like Unreal Blueprints but simpler:
   white wires say "then do this", coloured wires carry values. Events start things, actions do things, values answer questions. */
const SC = () => self.HLScript;
const el = (tag, attrs, ...kids) => { const e = document.createElement(tag); Object.keys(attrs || {}).forEach(k => { const v = attrs[k]; if (k === "class") e.className = v; else if (k.startsWith("on")) e.addEventListener(k.slice(2), v); else if (v !== null && v !== undefined && v !== false) e.setAttribute(k, v === true ? "" : v); }); kids.flat().forEach(c => { if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(String(c))); }); return e; };
const EXEC_OUT = { ev: ["then"], st: ["then"], if: ["true", "false", "then"], repeat: ["body", "then"] };
const OPS = { math: [["+", "+ add"], ["-", "− subtract"], ["*", "× multiply"], ["/", "÷ divide"]], cmp: [["==", "is equal to"], ["!=", "is not equal to"], [">", "is more than"], ["<", "is less than"], [">=", "is at least"], ["<=", "is at most"]], logic: [["and", "AND"], ["or", "OR"]] };
const TITLES = { var: "Variable", math: "Math", cmp: "Compare", logic: "And / Or", not: "Not" };
const VALUE_CLASSES = ["var", "math", "cmp", "logic", "not", "fn"];

export function mountFlow(host, ctx) {
  host.innerHTML = ""; host.classList.add("flow");
  const view = { x: 30, y: 24, k: 1 }; let sel = null, drag = null, menu = null;
  const status = el("span", { class: "fl-status" });
  const tb = el("div", { class: "fl-bar" },
    el("button", { class: "btn sm", type: "button", onclick: e => openMenu(e.currentTarget.getBoundingClientRect().left, e.currentTarget.getBoundingClientRect().bottom, null) }, "+ Add node"),
    el("button", { class: "btn sm", type: "button", onclick: fit }, "Fit"),
    el("button", { class: "btn sm", type: "button", onclick: () => { if (sel) removeNode(sel); } }, "Delete node"),
    status, el("span", { class: "fl-help" }, "Drag from a dot to connect. White wires = what happens next. Coloured wires = values. Drag the background to move around, scroll to zoom, right-click to add a node."));
  const vp = el("div", { class: "fl-view", tabindex: "0" }), world = el("div", { class: "fl-world" }), svg = document.createElementNS("http://www.w3.org/2000/svg", "svg"); svg.setAttribute("class", "fl-wires");
  world.append(svg); vp.append(world); host.append(tb, vp);
  const G = () => ctx.graph();
  const names = () => ctx.names();
  const byId = id => G().nodes.find(n => n.id === id);
  function changed() { clearTimeout(changed.t); changed.t = setTimeout(() => { ctx.onChange(); showStatus(); }, 150); showStatus(); }
  function showStatus() { try { const r = SC().graphToIr(G()); status.textContent = r.errors.length ? "⚠ " + r.errors[0].msg : G().nodes.length ? "✔ " + r.ir.handlers.length + " event" + (r.ir.handlers.length === 1 ? "" : "s") : "Empty: add an event node to start."; status.className = "fl-status" + (r.errors.length ? " bad" : ""); } catch (e) { status.textContent = ""; } }
  function applyView() { world.style.transform = "translate(" + view.x + "px," + view.y + "px) scale(" + view.k + ")"; }

  // ---- drawing the nodes
  function isValue(n) { return VALUE_CLASSES.indexOf(n.cls) >= 0; }
  function titleOf(n) { const d = SC().defOf(n); return d ? d.title : (TITLES[n.cls] || n.cls); }
  function render() {
    world.querySelectorAll(".fl-node").forEach(e => e.remove());
    const g = G(), wired = {}; g.wires.forEach(w => { wired[w.b + ":" + w.bp] = true; });
    g.nodes.forEach(n => {
      const cls = n.cls === "ev" ? "ev" : n.cls === "st" ? "st" : "val";
      const node = el("div", { class: "fl-node " + cls + (sel === n.id ? " sel" : ""), "data-id": n.id, style: "left:" + n.x + "px;top:" + n.y + "px" });
      const head = el("div", { class: "fl-head", onpointerdown: e => startMove(e, n) }, el("span", {}, titleOf(n)));
      if (isValue(n)) head.append(pin(n, "out", "out", "data"));
      else if (n.cls === "st") head.prepend(pin(n, "in", "in", "exec"));
      node.append(head);
      const ex = n.cls === "ev" ? ["then"] : n.cls === "st" ? (n.k === "if" ? ["true", "false", "then"] : (n.k === "repeat" || n.k === "forEach") ? ["body", "then"] : ["then"]) : [];
      ex.forEach(p => node.append(el("div", { class: "fl-row out" }, el("span", {}, p === "then" ? (n.cls === "st" && (n.k === "if" || n.k === "repeat" || n.k === "forEach") ? "after" : (n.cls === "ev" ? "then" : "next")) : p === "true" ? "if yes" : p === "false" ? "if no" : "each time"), pin(n, p, "out", "exec"))));
      if (n.cls === "var") node.append(el("div", { class: "fl-row" }, el("input", { type: "text", list: "fl-vars", value: (n.v && n.v.name) || "score", placeholder: "variable", onchange: e => { n.v.name = e.target.value.trim() || "score"; changed(); }, onpointerdown: e => e.stopPropagation() })));
      if (OPS[n.cls]) { const sel2 = el("select", { onchange: e => { n.v.op = e.target.value; changed(); }, onpointerdown: e => e.stopPropagation() }, OPS[n.cls].map(o => el("option", { value: o[0], selected: (n.v.op || OPS[n.cls][0][0]) === o[0] }, o[1]))); node.append(el("div", { class: "fl-row" }, sel2)); }
      SC().fieldsOf(n).forEach(fl => node.append(fieldRow(n, fl, wired[n.id + ":" + fl[0]])));
      world.append(node);
    });
    requestAnimationFrame(drawWires);
  }
  function pin(n, name, dir, kind) { return el("span", { class: "fl-pin " + kind + " " + dir, "data-node": n.id, "data-pin": name, "data-dir": dir, "data-kind": kind, onpointerdown: e => startWire(e, n, name, dir, kind), title: kind === "exec" ? "white wire: what happens next" : "value" }); }
  function fieldRow(n, fl, isWired) {
    const [name, label, type, def] = fl, v = n.v && n.v[name] != null ? n.v[name] : def;
    let input;
    const set = val => { n.v = n.v || {}; n.v[name] = val; changed(); };
    if (isWired) input = el("em", {}, "from wire");
    else if (type === "obj") { const list = names().slice(); if (name === "a" || n.k === "dist") list.unshift("player"); input = el("select", { onchange: e => set(e.target.value), onpointerdown: e => e.stopPropagation() }, el("option", { value: "" }, "(choose)"), list.map(o => el("option", { value: o, selected: o === v }, o))); if (v && list.indexOf(v) < 0) input.append(el("option", { value: v, selected: true }, v)); }
    else if (type === "bool") input = el("select", { onchange: e => set(e.target.value === "true"), onpointerdown: e => e.stopPropagation() }, [["true", "yes"], ["false", "no"]].map(o => el("option", { value: o[0], selected: String(v === true || v === "true") === o[0] }, o[1])));
    else if (n.cls === "st" && n.k === "sound" || (n.cls === "st" && n.k === "paint")) { const opts = n.k === "sound" ? SC().SOUNDS : Object.keys(SC().COLORS); input = el("select", { onchange: e => set(e.target.value), onpointerdown: e => e.stopPropagation() }, opts.map(o => el("option", { value: o, selected: o === v }, o))); }
    else input = el("input", { type: (type === "num" || type === "lit" && typeof def === "number") ? "number" : "text", step: "any", value: v == null ? "" : String(v), onchange: e => set(e.target.value), oninput: e => { n.v = n.v || {}; n.v[name] = e.target.value; changed(); }, onpointerdown: e => e.stopPropagation() });
    const row = el("div", { class: "fl-row" });
    if (n.cls !== "ev" && type !== "lit" && !(n.cls === "fn" && false)) row.append(pin(n, name, "in", "data"));
    row.append(el("label", {}, label), input); return row;
  }

  // ---- wires
  function pinCenter(id, name, dir) {
    const p = world.querySelector('.fl-pin[data-node="' + id + '"][data-pin="' + name + '"][data-dir="' + dir + '"]'); if (!p) return null;
    const r = p.getBoundingClientRect(), w = world.getBoundingClientRect(); return { x: (r.left + r.width / 2 - w.left) / view.k, y: (r.top + r.height / 2 - w.top) / view.k };
  }
  function pathD(a, b) { const dx = Math.max(40, Math.abs(b.x - a.x) * 0.5); return "M" + a.x + " " + a.y + " C" + (a.x + dx) + " " + a.y + " " + (b.x - dx) + " " + b.y + " " + b.x + " " + b.y; }
  function drawWires() {
    svg.innerHTML = ""; let maxX = 800, maxY = 400;
    G().wires.forEach(w => {
      const a = pinCenter(w.a, w.ap, "out"), b = pinCenter(w.b, w.bp, "in"); if (!a || !b) return; maxX = Math.max(maxX, a.x, b.x) + 200; maxY = Math.max(maxY, a.y, b.y) + 200;
      const exec = w.ap !== "out", path = document.createElementNS("http://www.w3.org/2000/svg", "path"); path.setAttribute("d", pathD(a, b)); path.setAttribute("class", "fl-wire " + (exec ? "exec" : "data")); path.addEventListener("dblclick", () => { G().wires.splice(G().wires.indexOf(w), 1); render(); changed(); }); path.addEventListener("pointerdown", e => e.stopPropagation()); svg.append(path);
    });
    if (drag && drag.wire) { const path = document.createElementNS("http://www.w3.org/2000/svg", "path"); path.setAttribute("d", pathD(drag.from, drag.to)); path.setAttribute("class", "fl-wire temp"); svg.append(path); }
    svg.setAttribute("width", maxX); svg.setAttribute("height", maxY);
  }
  function startWire(e, n, name, dir, kind) {
    e.stopPropagation(); e.preventDefault(); let from = { n, name, dir, kind };
    if (dir === "in") {   // picking up an existing wire moves its loose end
      const w = G().wires.find(x => x.b === n.id && x.bp === name);
      if (w) { G().wires.splice(G().wires.indexOf(w), 1); from = { n: byId(w.a), name: w.ap, dir: "out", kind: w.ap === "out" ? "data" : "exec" }; render(); }
    }
    const start = pinCenter(from.n.id, from.name, from.dir) || { x: 0, y: 0 };
    drag = { wire: true, from: start, to: start }; vp.setPointerCapture(e.pointerId);
    const mv = ev => { drag.to = toWorld(ev); drawWires(); };
    const up = ev => {
      vp.removeEventListener("pointermove", mv); vp.removeEventListener("pointerup", up); const d = drag; drag = null;
      const t = document.elementFromPoint(ev.clientX, ev.clientY), pe = t && t.closest && t.closest(".fl-pin");
      if (pe && pe.dataset.kind === from.kind && pe.dataset.dir !== from.dir && pe.dataset.node !== from.n.id) {
        const out = from.dir === "out" ? { id: from.n.id, pin: from.name } : { id: pe.dataset.node, pin: pe.dataset.pin }, inn = from.dir === "out" ? { id: pe.dataset.node, pin: pe.dataset.pin } : { id: from.n.id, pin: from.name };
        const g = G(); g.wires = g.wires.filter(w => !(w.b === inn.id && w.bp === inn.pin) && !(from.kind === "exec" && w.a === out.id && w.ap === out.pin));
        g.wires.push({ a: out.id, ap: out.pin, b: inn.id, bp: inn.pin }); changed();
      } else if (!pe && from.dir === "out" && Math.hypot(d.to.x - d.from.x, d.to.y - d.from.y) > 30) { openMenu(ev.clientX, ev.clientY, { n: from.n, pin: from.name, kind: from.kind }); }
      render();
    };
    vp.addEventListener("pointermove", mv); vp.addEventListener("pointerup", up);
  }
  function toWorld(ev) { const w = world.getBoundingClientRect(); return { x: (ev.clientX - w.left) / view.k, y: (ev.clientY - w.top) / view.k }; }

  // ---- moving, panning, zooming
  function startMove(e, n) {
    if (e.button !== 0) return; e.stopPropagation(); select(n.id); const x0 = e.clientX, y0 = e.clientY, nx = n.x, ny = n.y, node = world.querySelector('.fl-node[data-id="' + n.id + '"]'); node.setPointerCapture(e.pointerId);
    const mv = ev => { n.x = Math.round(nx + (ev.clientX - x0) / view.k); n.y = Math.round(ny + (ev.clientY - y0) / view.k); node.style.left = n.x + "px"; node.style.top = n.y + "px"; drawWires(); };
    const up = () => { node.removeEventListener("pointermove", mv); node.removeEventListener("pointerup", up); changed(); };
    node.addEventListener("pointermove", mv); node.addEventListener("pointerup", up);
  }
  vp.addEventListener("pointerdown", e => {
    if (e.button !== 0 || e.target.closest(".fl-node") || e.target.closest(".fl-menu")) return; closeMenu(); select(null); const x0 = e.clientX, y0 = e.clientY, vx = view.x, vy = view.y; vp.setPointerCapture(e.pointerId); vp.classList.add("pan");
    const mv = ev => { view.x = vx + ev.clientX - x0; view.y = vy + ev.clientY - y0; applyView(); }, up = () => { vp.classList.remove("pan"); vp.removeEventListener("pointermove", mv); vp.removeEventListener("pointerup", up); };
    vp.addEventListener("pointermove", mv); vp.addEventListener("pointerup", up);
  });
  vp.addEventListener("wheel", e => { e.preventDefault(); const r = vp.getBoundingClientRect(), k = Math.max(0.35, Math.min(1.8, view.k * (e.deltaY < 0 ? 1.1 : 0.9))), mx = e.clientX - r.left, my = e.clientY - r.top; view.x = mx - (mx - view.x) * (k / view.k); view.y = my - (my - view.y) * (k / view.k); view.k = k; applyView(); }, { passive: false });
  vp.addEventListener("contextmenu", e => { e.preventDefault(); openMenu(e.clientX, e.clientY, null); });
  vp.addEventListener("keydown", e => { if (/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return; if ((e.key === "Delete" || e.key === "Backspace" || e.key.toLowerCase() === "x") && sel) { e.preventDefault(); removeNode(sel); } else if (e.key.toLowerCase() === "d" && (e.ctrlKey || e.metaKey) && sel) { e.preventDefault(); dup(sel); } });
  function select(id) { sel = id; world.querySelectorAll(".fl-node").forEach(n => n.classList.toggle("sel", n.dataset.id === id)); }
  function removeNode(id) { const g = G(); g.nodes = g.nodes.filter(n => n.id !== id); g.wires = g.wires.filter(w => w.a !== id && w.b !== id); sel = null; render(); changed(); }
  function dup(id) { const n = byId(id); if (!n) return; const c = JSON.parse(JSON.stringify(n)); c.id = "n" + Math.random().toString(36).slice(2, 8); c.x += 30; c.y += 30; G().nodes.push(c); sel = c.id; render(); changed(); }
  function fit() {
    const g = G(); if (!g.nodes.length) { view.x = 30; view.y = 24; view.k = 1; applyView(); return; }
    const xs = g.nodes.map(n => n.x), ys = g.nodes.map(n => n.y), minX = Math.min(...xs), minY = Math.min(...ys), maxX = Math.max(...xs) + 240, maxY = Math.max(...ys) + 200, r = vp.getBoundingClientRect();
    view.k = Math.max(0.7, Math.min(1, Math.min((r.width - 40) / (maxX - minX), (r.height - 40) / (maxY - minY)))); view.x = 20 - minX * view.k; view.y = 20 - minY * view.k; applyView(); drawWires();
  }

  // ---- the "add a node" menu
  function catalog() {
    const S = SC(), out = [];
    Object.keys(S.EVENTS).forEach(k => out.push({ cat: "Events (start something)", title: S.EVENTS[k].title, cls: "ev", k }));
    Object.keys(S.STMTS).forEach(k => out.push({ cat: "Actions: " + S.STMTS[k].cat, title: S.STMTS[k].title, cls: "st", k }));
    Object.keys(S.FNS).forEach(k => out.push({ cat: "Values", title: S.FNS[k].title, cls: "fn", k }));
    [["var", "Variable"], ["math", "Math (+ − × ÷)"], ["cmp", "Compare (is, more than…)"], ["logic", "And / Or"], ["not", "Not"]].forEach(a => out.push({ cat: "Values", title: a[1], cls: a[0], k: "" }));
    return out;
  }
  function closeMenu() { if (menu) { menu.remove(); menu = null; } }
  function openMenu(cx, cy, from) {
    closeMenu(); const r = vp.getBoundingClientRect(); const at = { x: (cx - r.left - view.x) / view.k, y: (cy - r.top - view.y) / view.k };
    const all = catalog(), list = el("div", { class: "fl-list" }), q = el("input", { type: "search", placeholder: "Search nodes… (try: message, door, guard)", "aria-label": "Search nodes" });
    function fill() { const s = q.value.trim().toLowerCase(); list.innerHTML = ""; let last = ""; all.filter(a => !s || (a.title + " " + a.cat).toLowerCase().includes(s)).filter(a => !from || (from.kind === "exec" ? (a.cls === "st") : isValue(a)) ).forEach(a => { if (a.cat !== last) { last = a.cat; list.append(el("div", { class: "fl-cat" }, a.cat)); } list.append(el("button", { type: "button", onclick: () => { add(a, at, from); closeMenu(); } }, a.title)); }); }
    q.addEventListener("input", fill); fill();
    menu = el("div", { class: "fl-menu", style: "left:" + Math.min(cx - r.left, r.width - 280) + "px;top:" + Math.min(cy - r.top, r.height - 330) + "px" }, q, list); vp.append(menu); q.focus();
    menu.addEventListener("pointerdown", e => e.stopPropagation()); menu.addEventListener("wheel", e => e.stopPropagation());
  }
  function add(a, at, from) {
    const S = SC(), n = { id: "n" + Math.random().toString(36).slice(2, 8), cls: a.cls, k: a.k, x: Math.round(at.x), y: Math.round(at.y), v: {} };
    S.fieldsOf(n).forEach(fl => { n.v[fl[0]] = fl[2] === "obj" ? (fl[3] || "") : fl[3]; }); if (a.cls === "math") n.v.op = "+"; if (a.cls === "cmp") n.v.op = "=="; if (a.cls === "logic") n.v.op = "and"; if (a.cls === "var") n.v.name = "score";
    G().nodes.push(n);
    if (from) { const g = G(); if (from.kind === "exec") { g.wires = g.wires.filter(w => !(w.a === from.n.id && w.ap === from.pin)); g.wires.push({ a: from.n.id, ap: from.pin, b: n.id, bp: "in" }); } }
    sel = n.id; render(); changed();
  }
  host.append(el("datalist", { id: "fl-vars" }));
  const refreshVars = () => { const dl = host.querySelector("#fl-vars"); if (!dl) return; const set = new Set(); G().nodes.forEach(n => { if (n.cls === "var" && n.v.name) set.add(n.v.name); if (n.cls === "st" && (n.k === "set" || n.k === "add") && n.v.name) set.add(n.v.name); }); (G().vars || []).forEach(v => set.add(v.name)); dl.innerHTML = ""; set.forEach(v => dl.append(el("option", { value: v }))); };
  const baseRender = render; render = function () { refreshVars(); baseRender(); };
  applyView(); render(); setTimeout(() => { fit(); showStatus(); }, 30);
  return { refresh: () => { render(); fit(); showStatus(); }, fit };
}
