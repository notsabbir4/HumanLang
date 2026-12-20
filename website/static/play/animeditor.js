// Animation editor for movies: a Dope Sheet (all keys, retime them) and a Graph Editor (curves, drag keys in time and value), like Blender's.
export function openAnimEditor(S, H, C) {
  document.querySelectorAll(".ae").forEach(n => n.remove());
  const A = S.project.anim, dur = () => S.project.settings.duration;
  let mode = S.aeMode || "dope", sel = new Set(), view = { t0: -0.2, t1: Math.max(2, dur()) + 0.2, v0: -5, v1: 5 }, hidden = new Set(), clip = null;
  const COL = ["#ff5a66", "#7bd84a", "#4d8dff"], PROPS = { position: "Position", rotation: "Rotation", scale: "Scale" };
  const box = document.createElement("div"); box.className = "ae";
  box.innerHTML = '<div class="ae-top"><b>Animation editor</b><button class="btn on" data-m="dope">Dope sheet</button><button class="btn" data-m="graph">Graph editor</button><span class="muted ae-hint"></span><span style="flex:1"></span>' +
    '<select class="ae-e" title="How the selected keys move to the next key"></select><button class="btn" data-a="del" title="Delete selected keys (X)">Delete keys</button><button class="btn" data-a="dup" title="Copy the selected keys to the playhead (Shift+D)">Duplicate</button><button class="btn" data-a="frame" title="Show everything (Home)">Frame all</button><button class="btn" data-a="close">Close</button></div>' +
    '<div class="ae-main"><div class="ae-names"></div><canvas class="ae-cv"></canvas></div>';
  document.body.append(box);
  const names = box.querySelector(".ae-names"), cv = box.querySelector("canvas"), g = cv.getContext("2d"), hint = box.querySelector(".ae-hint"), esel = box.querySelector(".ae-e");
  ["smooth", "linear", "in", "out", "inout", "back", "spline", "step", "bezier"].forEach(k => esel.append(Object.assign(document.createElement("option"), { value: k, textContent: k })));
  esel.insertAdjacentHTML("afterbegin", '<option value="">Interpolation…</option>'); esel.value = "";
  const rows = () => { const out = []; S.project.objects.forEach(o => { const tr = A.tracks[o.id]; if (!tr) return; Object.keys(tr).forEach(p => out.push({ o, p, track: tr[p], key: o.id + ":" + p })); }); return out; };
  const id = (r, k) => r.key + "@" + k.t;
  function size() { const r = cv.getBoundingClientRect(); cv.width = Math.max(100, r.width | 0); cv.height = Math.max(100, r.height | 0); }
  const X = t => (t - view.t0) / (view.t1 - view.t0) * cv.width, Y = v => cv.height - 24 - (v - view.v0) / (view.v1 - view.v0) * (cv.height - 24), T = x => view.t0 + x / cv.width * (view.t1 - view.t0), V = y => view.v0 + (cv.height - 24 - y) / (cv.height - 24) * (view.v1 - view.v0);
  const ROWH = 26;
  function drawNames() {
    names.innerHTML = ""; if (mode === "dope") { const head = document.createElement("div"); head.className = "ae-nm head"; head.textContent = "Channels"; names.append(head); }
    rows().forEach((r, i) => { const d = document.createElement("div"); d.className = "ae-nm" + (r.o.id === S.sel ? " on" : ""); d.style.height = mode === "dope" ? ROWH + "px" : "auto";
      if (mode === "graph") { d.innerHTML = "<b></b>"; d.firstChild.textContent = r.o.name + " \u00B7 " + (PROPS[r.p] || r.p); ["X", "Y", "Z"].forEach((a, j) => { const l = document.createElement("label"); l.style.color = COL[j]; const c = document.createElement("input"); c.type = "checkbox"; c.checked = !hidden.has(r.key + j); c.onchange = () => { c.checked ? hidden.delete(r.key + j) : hidden.add(r.key + j); draw(); }; l.append(c, a); d.append(l); }); }
      else d.textContent = r.o.name + " \u00B7 " + (PROPS[r.p] || r.p);
      d.onclick = e => { if (e.target.tagName !== "INPUT") H.select(r.o.id); }; names.append(d); });
  }
  function draw() {
    size(); g.clearRect(0, 0, cv.width, cv.height); g.fillStyle = "#12151b"; g.fillRect(0, 0, cv.width, cv.height);
    const step = (view.t1 - view.t0) > 40 ? 5 : (view.t1 - view.t0) > 12 ? 1 : (view.t1 - view.t0) > 4 ? 0.5 : 0.1;
    g.font = "11px system-ui"; g.textBaseline = "top";
    for (let t = Math.ceil(view.t0 / step) * step; t <= view.t1; t += step) { const x = X(t); g.strokeStyle = "#232936"; g.beginPath(); g.moveTo(x, 18); g.lineTo(x, cv.height); g.stroke(); g.fillStyle = "#8a94a6"; g.fillText(t.toFixed(step < 1 ? 1 : 0) + "s", x + 3, 3); }
    const R = rows();
    if (mode === "dope") {
      R.forEach((r, i) => { const y = 24 + i * ROWH; g.fillStyle = r.o.id === S.sel ? "#1b2230" : i % 2 ? "#151922" : "#12151b"; g.fillRect(0, y, cv.width, ROWH);
        r.track.forEach(k => { const x = X(k.t), on = sel.has(id(r, k)); g.save(); g.translate(x, y + ROWH / 2); g.rotate(Math.PI / 4); g.fillStyle = on ? "#ffb02e" : "#c9d3e6"; g.strokeStyle = "#0c0e12"; g.fillRect(-5, -5, 10, 10); g.strokeRect(-5, -5, 10, 10); g.restore(); }); });
    } else {
      // value axis
      const vs = (view.v1 - view.v0) > 100 ? 50 : (view.v1 - view.v0) > 20 ? 5 : (view.v1 - view.v0) > 5 ? 1 : 0.2;
      for (let v = Math.ceil(view.v0 / vs) * vs; v <= view.v1; v += vs) { const y = Y(v); g.strokeStyle = Math.abs(v) < 1e-9 ? "#3a4560" : "#1d2330"; g.beginPath(); g.moveTo(0, y); g.lineTo(cv.width, y); g.stroke(); g.fillStyle = "#6f7a8e"; g.fillText((+v.toFixed(2)) + "", 3, y - 12); }
      R.forEach(r => [0, 1, 2].forEach(j => {
        if (hidden.has(r.key + j)) return; g.strokeStyle = COL[j]; g.globalAlpha = r.o.id === S.sel ? 1 : 0.55; g.lineWidth = 2; g.beginPath();
        for (let x = 0; x <= cv.width; x += 3) { const v = C.sampleTrack(r.track, T(x)); if (!v) continue; x === 0 ? g.moveTo(x, Y(v[j])) : g.lineTo(x, Y(v[j])); } g.stroke(); g.globalAlpha = 1; g.lineWidth = 1;
        r.track.forEach(k => { const on = sel.has(id(r, k)); g.fillStyle = on ? "#fff" : COL[j]; g.strokeStyle = "#000"; g.beginPath(); g.arc(X(k.t), Y(k.v[j]), on ? 5 : 4, 0, 7); g.fill(); g.stroke(); });
      }));
    }
    const px = X(S.time); g.strokeStyle = "#2f7dff"; g.lineWidth = 2; g.beginPath(); g.moveTo(px, 0); g.lineTo(px, cv.height); g.stroke(); g.lineWidth = 1; g.fillStyle = "#2f7dff"; g.fillRect(px - 20, 0, 40, 16); g.fillStyle = "#fff"; g.fillText(S.time.toFixed(2), px - 15, 2);
    hint.textContent = mode === "dope" ? "Click or drag a box to select keys. Drag keys to retime them. Alt-drag (or middle mouse) pans, wheel zooms." : "Drag a dot up or down to change a value, sideways to change its time. Wheel zooms, Ctrl+wheel zooms the values, middle mouse pans.";
  }
  const keyAt = (mx, my) => {
    const R = rows(); let best = null, bd = 10;
    R.forEach((r, i) => r.track.forEach(k => { if (mode === "dope") { const y = 24 + i * ROWH + ROWH / 2, d = Math.hypot(X(k.t) - mx, y - my); if (d < bd) { bd = d; best = { r, k }; } } else [0, 1, 2].forEach(j => { if (hidden.has(r.key + j)) return; const d = Math.hypot(X(k.t) - mx, Y(k.v[j]) - my); if (d < bd) { bd = d; best = { r, k, j }; } }); }));
    return best;
  };
  const refresh = () => { S.stage.sync(); H.applyTime(true); H.commit("key"); drawNames(); draw(); };
  cv.addEventListener("pointerdown", e => {
    const rc = cv.getBoundingClientRect(), mx = e.clientX - rc.left, my = e.clientY - rc.top; cv.setPointerCapture(e.pointerId);
    if (e.button === 1 || e.altKey) { let lx = e.clientX, ly = e.clientY; const mv = ev => { const dt = (ev.clientX - lx) / cv.width * (view.t1 - view.t0), dv = (ev.clientY - ly) / cv.height * (view.v1 - view.v0); view.t0 -= dt; view.t1 -= dt; view.v0 += dv; view.v1 += dv; lx = ev.clientX; ly = ev.clientY; draw(); }; const up = () => { cv.removeEventListener("pointermove", mv); cv.removeEventListener("pointerup", up); }; cv.addEventListener("pointermove", mv); cv.addEventListener("pointerup", up); return; }
    if (my < 18) { const mv = ev => { H.setTime(Math.max(0, T(ev.clientX - rc.left))); draw(); }; mv(e); const up = () => { cv.removeEventListener("pointermove", mv); cv.removeEventListener("pointerup", up); }; cv.addEventListener("pointermove", mv); cv.addEventListener("pointerup", up); return; }
    const hit = keyAt(mx, my);
    if (hit) {
      const hid = id(hit.r, hit.k); if (!sel.has(hid)) { if (!e.shiftKey) sel.clear(); sel.add(hid); } else if (e.shiftKey) { sel.delete(hid); draw(); return; }
      const start = new Map(); rows().forEach(r => r.track.forEach(k => { if (sel.has(id(r, k))) start.set(k, { t: k.t, v: k.v.slice() }); })); const t0 = T(mx), v0 = hit.j != null ? V(my) : 0; let moved = false;
      const mv = ev => { moved = true; const dt = T(ev.clientX - rc.left) - t0, dv = hit.j != null ? V(ev.clientY - rc.top) - v0 : 0, snap = ev.ctrlKey ? 0.25 : ev.shiftKey ? 0 : 0.05;
        start.forEach((s, k) => { let nt = Math.max(0, s.t + dt); if (snap) nt = Math.round(nt / snap) * snap; k.t = +nt.toFixed(3); if (hit.j != null) k.v[hit.j] = +(s.v[hit.j] + dv).toFixed(4); }); S.stage.sync(); H.applyTime(true); draw(); };
      const up = () => { cv.removeEventListener("pointermove", mv); cv.removeEventListener("pointerup", up); rows().forEach(r => { r.track.sort((a, b) => a.t - b.t); }); if (moved) refresh(); else draw(); };
      cv.addEventListener("pointermove", mv); cv.addEventListener("pointerup", up); draw(); return;
    }
    // empty space: box select (or move the playhead in the graph with a plain click)
    if (!e.shiftKey) sel.clear(); const sx = mx, sy = my; let moved = false;
    const mv = ev => { moved = true; const x = ev.clientX - rc.left, y = ev.clientY - rc.top; draw(); g.strokeStyle = "#ffd98a"; g.setLineDash([4, 3]); g.strokeRect(Math.min(sx, x), Math.min(sy, y), Math.abs(x - sx), Math.abs(y - sy)); g.setLineDash([]); };
    const up = ev => { cv.removeEventListener("pointermove", mv); cv.removeEventListener("pointerup", up); const x = ev.clientX - rc.left, y = ev.clientY - rc.top;
      if (moved) { const xa = Math.min(sx, x), xb = Math.max(sx, x), ya = Math.min(sy, y), yb = Math.max(sy, y); rows().forEach((r, i) => r.track.forEach(k => { let inside = X(k.t) >= xa && X(k.t) <= xb; if (mode === "dope") { const yy = 24 + i * ROWH + ROWH / 2; inside = inside && yy >= ya && yy <= yb; } else inside = inside && [0, 1, 2].some(j => !hidden.has(r.key + j) && Y(k.v[j]) >= ya && Y(k.v[j]) <= yb); if (inside) sel.add(id(r, k)); })); } else if (mode === "dope") H.setTime(Math.max(0, T(x)));
      draw(); };
    cv.addEventListener("pointermove", mv); cv.addEventListener("pointerup", up);
  });
  cv.addEventListener("wheel", e => { e.preventDefault(); const rc = cv.getBoundingClientRect(), f = e.deltaY > 0 ? 1.15 : 1 / 1.15;
    if (mode === "graph" && e.ctrlKey) { const v = V(e.clientY - rc.top); view.v0 = v - (v - view.v0) * f; view.v1 = v + (view.v1 - v) * f; } else { const t = T(e.clientX - rc.left); view.t0 = t - (t - view.t0) * f; view.t1 = t + (view.t1 - t) * f; if (mode === "graph" && !e.ctrlKey) { const v = V(e.clientY - rc.top); view.v0 = v - (v - view.v0) * f; view.v1 = v + (view.v1 - v) * f; } } draw(); }, { passive: false });
  function frame() { let t0 = 0, t1 = Math.max(1, dur()), lo = 1e9, hi = -1e9; rows().forEach(r => r.track.forEach(k => { t1 = Math.max(t1, k.t); k.v.forEach(v => { lo = Math.min(lo, v); hi = Math.max(hi, v); }); })); if (lo > hi) { lo = -1; hi = 1; } const pad = (hi - lo) * 0.15 + 0.5; view = { t0: t0 - 0.2, t1: t1 + 0.2, v0: lo - pad, v1: hi + pad }; draw(); }
  function selKeys() { const out = []; rows().forEach(r => r.track.forEach(k => { if (sel.has(id(r, k))) out.push({ r, k }); })); return out; }
  function del() { const list = selKeys(); if (!list.length) return; list.forEach(({ r, k }) => { const tr = A.tracks[r.o.id]; tr[r.p] = tr[r.p].filter(x => x !== k); if (!tr[r.p].length) delete tr[r.p]; if (!Object.keys(tr).length) delete A.tracks[r.o.id]; }); sel.clear(); refresh(); }
  function dup() { const list = selKeys(); if (!list.length) return; const t0 = Math.min(...list.map(x => x.k.t)); sel.clear(); list.forEach(({ r, k }) => { const nt = +(S.time + (k.t - t0)).toFixed(3); C.setKey(A, r.o.id, r.p, nt, k.v, k.e); sel.add(r.o.id + ":" + r.p + "@" + nt); }); refresh(); }
  esel.onchange = () => { if (!esel.value) return; selKeys().forEach(({ k }) => { k.e = esel.value; }); esel.value = ""; refresh(); };
  box.addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return; if (b.dataset.m) { mode = S.aeMode = b.dataset.m; box.querySelectorAll("[data-m]").forEach(x => x.classList.toggle("on", x === b)); if (mode === "graph") frame(); drawNames(); draw(); } else if (b.dataset.a === "close") close(); else if (b.dataset.a === "del") del(); else if (b.dataset.a === "dup") dup(); else if (b.dataset.a === "frame") frame(); });
  const kd = e => { if (!document.body.contains(box)) return window.removeEventListener("keydown", kd, true); if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return; const k = e.key.toLowerCase(); if (k === "escape") close(); else if (k === "x" || k === "delete") del(); else if (k === "d" && e.shiftKey) dup(); else if (k === "home") frame(); else if (k === "a") { rows().forEach(r => r.track.forEach(x => sel.add(id(r, x)))); draw(); } else return; e.preventDefault(); e.stopImmediatePropagation(); };
  window.addEventListener("keydown", kd, true);
  function close() { box.remove(); window.removeEventListener("keydown", kd, true); S.aeRedraw = null; }
  S.aeRedraw = () => { if (document.body.contains(box)) { drawNames(); draw(); } };
  box.querySelector("[data-m=" + mode + "]").click(); frame(); drawNames();
  new ResizeObserver(draw).observe(cv);
  return { redraw: S.aeRedraw };
}
(() => { const c = document.createElement("style"); c.textContent = `
.ae{position:fixed;left:3%;right:3%;bottom:3%;top:30%;z-index:1500;background:#141821;border:1px solid #3a4150;border-radius:12px;display:flex;flex-direction:column;box-shadow:0 20px 80px #000c;color:#e6ebf5;font:13px system-ui}
.ae-top{display:flex;gap:8px;align-items:center;padding:8px 12px;border-bottom:1px solid #2a303c}.ae-top .on{background:#2f7dff;border-color:#2f7dff}.ae-top select{background:#0e1014;color:#e6ebf5;border:1px solid #333b4a;border-radius:6px;padding:4px}
.ae-main{flex:1;display:flex;min-height:0}.ae-names{width:230px;overflow:auto;border-right:1px solid #2a303c}.ae-nm{padding:4px 10px;border-bottom:1px solid #1d2330;cursor:pointer;display:flex;gap:6px;align-items:center;flex-wrap:wrap;box-sizing:border-box;overflow:hidden;white-space:nowrap}.ae-nm.head{height:24px;color:#8a94a6}.ae-nm.on{background:#1b2230}
.ae-nm b{width:100%;font-weight:600}.ae-nm label{display:flex;align-items:center;gap:2px;font-weight:700}
.ae-cv{flex:1;width:100%;min-width:0;display:block}`; document.head.append(c); })();
