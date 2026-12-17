/* HumanLang Play: the UV editor window. It shows the UV map of the shape being modelled, works on the faces selected in the 3D view
   (or on everything when nothing is selected) and edits them with the tools from uvtools.js. */
import * as UV from "./uvtools.js";

export class UVEditor {
  constructor(modeler) { this.M = modeler; this.view = { x: 0.5, y: 0.5, s: 300 }; this.show = { stretch: false, checker: true }; this.drag = null; this.build(); }
  get m() { return this.M.m; }
  build() {
    const h = this.M.c.h, host = document.getElementById("stage").parentNode; this.el && this.el.remove();
    this.cv = h("canvas", { class: "uvc", width: 420, height: 420, title: "Drag selected faces to move them. Wheel zooms, middle mouse or Space+drag pans." });
    const b = (label, title, fn) => h("button", { class: "mbtn", title, onclick: fn }, label), mk = (f) => () => this.apply(f);
    const sel = h("select", { onchange: e => { this.method = e.target.value; } }, UV.UNWRAPS.map(([k, n]) => h("option", { value: k }, n))); this.method = UV.UNWRAPS[0][0];
    const chk = (label, key, title) => h("label", { class: "mchk", title }, h("input", { type: "checkbox", checked: this.show[key], onchange: e => { this.show[key] = e.target.checked; this.draw(); } }), h("span", {}, label));
    this.stat = h("span", { class: "mhint" }, "");
    this.el = h("div", { class: "uvwin", role: "dialog", "aria-label": "UV editor" },
      h("div", { class: "mtitle" }, h("span", {}, "UV editor"), h("button", { class: "mdone", title: "Close", onclick: () => this.close() }, "Close")),
      this.cv,
      h("div", { class: "mrow" }, sel, b("Unwrap", "Make new UVs with the chosen method", () => this.unwrap())),
      h("div", { class: "mrow" }, b("Island", "Select the whole piece under the selection", () => this.growIsland()), b("Rotate 90", "Turn the selection a quarter", mk(f => UV.rotateUV(this.m, f, 90))), b("Flip U", "Mirror left and right", mk(f => UV.flipUV(this.m, f, 0))), b("Flip V", "Mirror up and down", mk(f => UV.flipUV(this.m, f, 1)))),
      h("div", { class: "mrow" }, b("Bigger", "Scale up (x1.25)", mk(f => UV.scaleUV(this.m, f, 1.25, 1.25))), b("Smaller", "Scale down", mk(f => UV.scaleUV(this.m, f, 0.8, 0.8))), b("Fit", "Fit the selection into the square", mk(f => this.fit(f))), b("Pack", "Arrange all pieces in the square", () => this.apply(() => UV.pack(this.m, 0.02, true), true))),
      h("div", { class: "mrow" }, chk("Stretch", "stretch", "Colour faces by how much the texture is stretched (blue = squashed, red = stretched)"), chk("Checker", "checker", "Show a test pattern"), this.stat));
    host.append(this.el); this.bindEvents(); this.fitView(); this.draw();
  }
  close() { this.el && this.el.remove(); this.el = null; this.M.uvEd = null; this.M.ui(); }
  ensure() { if (!this.m.uv || this.m.uv.length !== this.m.f.length) { UV.unwrap(this.m, "smart"); this.M.touch(); } }
  faces() { const s = this.M.sel; if (s.k === "f" && s.f.size) return [...s.f]; if (s.k === "v" && s.v.size) return this.m.f.map((f, i) => i).filter(i => this.m.f[i].every(v => s.v.has(v))); return this.m.f.map((_, i) => i); }
  fit(f) { const b = UV.uvBounds(this.m, f), k = 1 / Math.max(b.w, b.h, 1e-9); UV.transformUV(this.m, f, q => [(q[0] - b.u0) * k, (q[1] - b.v0) * k]); }
  apply(fn, whole) { this.ensure(); const f = whole ? this.m.f.map((_, i) => i) : this.faces(); fn(f); this.commit("uv"); }
  commit(tag) { this.M.touch(tag); this.draw(); }
  unwrap() { this.m.uv = null; const method = this.method; UV.unwrap(this.m, method, { seams: this.m.seams || [] }); this.commit("unwrap"); }
  growIsland() { this.ensure(); const f = new Set(this.faces()), out = new Set(); UV.islandsOf(this.m).forEach(g => { if (g.some(x => f.has(x))) g.forEach(x => out.add(x)); }); this.M.sel = { k: "f", v: new Set(), e: new Set(), f: out }; this.M.rebuild(); this.draw(); }
  // ---------------------------------------------------------------- drawing
  toScreen(u, v) { return [(u - this.view.x) * this.view.s + this.cv.width / 2, this.cv.height / 2 - (v - this.view.y) * this.view.s]; }
  toUV(px, py) { return [(px - this.cv.width / 2) / this.view.s + this.view.x, (this.cv.height / 2 - py) / this.view.s + this.view.y]; }
  fitView() { this.view = { x: 0.5, y: 0.5, s: Math.min(this.cv.width, this.cv.height) * 0.85 }; }
  draw() {
    if (!this.el) return; const m = this.m, c = this.cv.getContext("2d"), W = this.cv.width, H = this.cv.height; c.clearRect(0, 0, W, H); c.fillStyle = "#1b1d22"; c.fillRect(0, 0, W, H);
    const [x0, y0] = this.toScreen(0, 1), [x1, y1] = this.toScreen(1, 0);
    if (this.show.checker) { const n = 16, w = (x1 - x0) / n, hh = (y1 - y0) / n; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { c.fillStyle = (i + j) % 2 ? "#363b45" : "#2b2f38"; c.fillRect(x0 + i * w, y0 + j * hh, w + 0.5, hh + 0.5); } } else { c.fillStyle = "#2b2f38"; c.fillRect(x0, y0, x1 - x0, y1 - y0); }
    c.strokeStyle = "#6b7280"; c.lineWidth = 1; c.strokeRect(x0, y0, x1 - x0, y1 - y0);
    if (!m.uv || m.uv.length !== m.f.length) { c.fillStyle = "#9aa3b2"; c.font = "13px sans-serif"; c.textAlign = "center"; c.fillText("No UVs yet. Press Unwrap.", W / 2, H / 2); this.stat.textContent = ""; return; }
    const sel = this.M.sel.k === "f" ? this.M.sel.f : new Set(), dist = this.show.stretch ? UV.distortion(m) : null; let mean = 1; if (dist) { let s = 0, n = 0; dist.forEach(d => { if (d > 0) { s += Math.log(d); n++; } }); mean = Math.exp(s / (n || 1)); }
    m.f.forEach((f, fi) => { const u = m.uv[fi]; c.beginPath(); for (let i = 0; i < f.length; i++) { const [x, y] = this.toScreen(u[i * 2], u[i * 2 + 1]); i ? c.lineTo(x, y) : c.moveTo(x, y); } c.closePath();
      if (dist) { const r = Math.log((dist[fi] || 1e-6) / mean); c.fillStyle = r > 0 ? `rgba(255,${Math.max(60, 180 - r * 120) | 0},60,0.45)` : `rgba(70,${Math.max(80, 170 + r * 40) | 0},255,0.45)`; c.fill(); }
      else if (sel.has(fi)) { c.fillStyle = "rgba(255,176,46,0.35)"; c.fill(); } c.strokeStyle = sel.has(fi) ? "#ffb02e" : "#8fb4ff"; c.lineWidth = sel.has(fi) ? 1.5 : 1; c.stroke(); });
    this.stat.textContent = UV.islandsOf(m).length + " pieces";
  }
  // ---------------------------------------------------------------- mouse
  bindEvents() {
    const cv = this.cv, pos = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * cv.width / r.width, (e.clientY - r.top) * cv.height / r.height]; };
    const hit = q => { const m = this.m; if (!m.uv) return -1; for (let fi = m.f.length - 1; fi >= 0; fi--) { const u = m.uv[fi], n = m.f[fi].length; let inside = false; for (let i = 0, j = n - 1; i < n; j = i++) { const xi = u[i * 2], yi = u[i * 2 + 1], xj = u[j * 2], yj = u[j * 2 + 1]; if ((yi > q[1]) !== (yj > q[1]) && q[0] < (xj - xi) * (q[1] - yi) / (yj - yi) + xi) inside = !inside; } if (inside) return fi; } return -1; };
    cv.addEventListener("wheel", e => { e.preventDefault(); const p = pos(e), before = this.toUV(p[0], p[1]); this.view.s *= e.deltaY < 0 ? 1.15 : 1 / 1.15; const after = this.toUV(p[0], p[1]); this.view.x += before[0] - after[0]; this.view.y += before[1] - after[1]; this.draw(); }, { passive: false });
    cv.addEventListener("pointerdown", e => {
      cv.setPointerCapture(e.pointerId); const p = pos(e), q = this.toUV(p[0], p[1]);
      if (e.button === 1 || e.button === 2 || e.altKey) { this.drag = { mode: "pan", p, v: { ...this.view } }; return; } if (e.button !== 0) return; this.ensure();
      const fi = hit(q), M = this.M; if (M.sel.k !== "f") M.sel = { k: "f", v: new Set(), e: new Set(), f: new Set() };
      if (fi >= 0 && M.sel.f.has(fi) && !e.shiftKey) { this.drag = { mode: "move", p, q, moved: false }; return; }
      if (!e.shiftKey) M.sel.f.clear(); if (fi >= 0) { if (e.shiftKey && M.sel.f.has(fi)) M.sel.f.delete(fi); else M.sel.f.add(fi); if (e.detail > 1) this.growIsland(); this.drag = { mode: "move", p, q, moved: false }; } else this.drag = { mode: "box", p, q };
      M.rebuild(); this.draw();
    });
    cv.addEventListener("pointermove", e => { const d = this.drag; if (!d) return; const p = pos(e), q = this.toUV(p[0], p[1]);
      if (d.mode === "pan") { this.view.x = d.v.x - (p[0] - d.p[0]) / this.view.s; this.view.y = d.v.y + (p[1] - d.p[1]) / this.view.s; this.draw(); }
      else if (d.mode === "move") { const du = q[0] - d.q[0], dv = q[1] - d.q[1]; if (!d.moved && Math.hypot(p[0] - d.p[0], p[1] - d.p[1]) < 3) return; d.moved = true; UV.moveUV(this.m, [...this.M.sel.f], du, dv); d.q = q; this.draw(); }
      else if (d.mode === "box") { this.draw(); const c = cv.getContext("2d"); c.strokeStyle = "#ffb02e"; c.setLineDash([4, 3]); c.strokeRect(d.p[0], d.p[1], p[0] - d.p[0], p[1] - d.p[1]); c.setLineDash([]); } });
    cv.addEventListener("pointerup", e => { const d = this.drag; this.drag = null; if (!d) return; const p = pos(e);
      if (d.mode === "move" && d.moved) this.commit("uv move");
      else if (d.mode === "box") { const a = this.toUV(d.p[0], d.p[1]), b = this.toUV(p[0], p[1]), lo = [Math.min(a[0], b[0]), Math.min(a[1], b[1])], hi = [Math.max(a[0], b[0]), Math.max(a[1], b[1])]; this.m.f.forEach((f, fi) => { const u = this.m.uv[fi]; let cx = 0, cy = 0; for (let i = 0; i < f.length; i++) { cx += u[i * 2] / f.length; cy += u[i * 2 + 1] / f.length; } if (cx >= lo[0] && cx <= hi[0] && cy >= lo[1] && cy <= hi[1]) this.M.sel.f.add(fi); }); this.M.rebuild(); this.draw(); }
      else { this.M.rebuild(); this.draw(); } });
    cv.addEventListener("contextmenu", e => e.preventDefault());
  }
}
