/* HumanLang Play: landscape tools (editor only). Sculpt the ground of a Terrain with brushes (raise, lower, smooth, flatten, noise, terrace, erode),
   paint four ground layers, and use whole-land tools (erode, import / export a height picture). The changes are kept as a grid on top of the
   noise the terrain starts from (see world.js), so a terrain can be edited as much as you like. */
import * as THREE from "three";
import { enableTerrainEdit, ensurePaint, refreshTerrainArea, refreshTerrainHeights, writeEdits, terrainSig, vnoise, LAYER_DEFAULTS } from "./world.js";

const FALL = (t, k) => t <= 0 ? 0 : t >= 1 ? 1 : k === "linear" ? t : k === "sharp" ? t * t : k === "constant" ? 1 : t * t * (3 - 2 * t);
export const LAND_BRUSHES = [["raise", "Raise"], ["lower", "Lower"], ["smooth", "Smooth"], ["flatten", "Flatten"], ["noise", "Rough (noise)"], ["terrace", "Terrace (steps)"], ["erode", "Erode (slides)"], ["ridge", "Mountain ridge"]];

export class Landscape {
  constructor(ctx) { this.c = ctx; this.active = false; this.cfg = { brush: "raise", radius: 12, strength: 0.5, falloff: "smooth", mode: "sculpt", layer: 0, paintErase: false, step: 2, flatH: null, flatFromClick: true, hmHeight: 30, erodeIters: 20 }; }
  get S() { return this.c.S; } get stage() { return this.c.S.stage; }
  enter(o) {
    if (!o || o.type !== "terrain") { this.c.toast("Pick a Terrain first (Add > Terrain)."); return; }
    const S = this.S, stage = this.stage; if (this.active) this.exit(true);
    this.o = o; this.bind(); if (!this.T) { this.c.toast("The terrain is still loading. Try again."); return; }
    this.active = true; this.stroke = null; document.body.classList.add("modeling");
    const dom = stage.renderer.domElement; this.h = { down: e => this.pdown(e), move: e => this.pmove(e), up: e => this.pup(e), key: e => this.key(e) };
    dom.addEventListener("pointerdown", this.h.down); dom.addEventListener("pointermove", this.h.move); window.addEventListener("pointerup", this.h.up); document.addEventListener("keydown", this.h.key, true);
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.96, 1, 64), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthTest: false, side: THREE.DoubleSide })); this.ring.rotation.x = -Math.PI / 2; this.ring.visible = false; this.ring.renderOrder = 20; this.ring.userData.helper = true;
    this.ringHolder = new THREE.Group(); this.ringHolder.add(this.ring); this.ringHolder.userData.helper = true; stage.scene.add(this.ringHolder);
    this.cfg.radius = Math.max(2, this.o.terrain.size * 0.03); S.tc.detach && S.tc.detach(); S.orbit.mouseButtons = Object.assign({}, S.orbit.mouseButtons);
    this.ui(); this.c.refreshInspector && this.c.refreshInspector();
  }
  bind() { // find the drawn terrain and its editable grid
    const g = this.stage.nodes.get(this.o.id); this.g = g; this.tg = g && g.userData.terrainGroup; this.T = this.tg && this.tg.userData.terrain; if (!this.T) return;
    enableTerrainEdit(this.tg); this.E = this.T.edit; this.tp = this.T.tp; const n = this.E.res; this.baseGrid = new Float32Array(n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) this.baseGrid[j * n + i] = this.T.base(this.gx(i), this.gx(j));
  }
  rebind() { if (!this.active) return; this.o = this.S.project.objects.find(x => x.id === this.o.id) || this.o; this.bind(); this.ui(); }
  gx(i) { return (i / (this.E.res - 1) - 0.5) * this.tp.size; }
  exit(quiet) {
    if (!this.active) return; const stage = this.stage, dom = stage.renderer.domElement; this.active = false;
    dom.removeEventListener("pointerdown", this.h.down); dom.removeEventListener("pointermove", this.h.move); window.removeEventListener("pointerup", this.h.up); document.removeEventListener("keydown", this.h.key, true);
    stage.scene.remove(this.ringHolder); this.box && this.box.remove(); this.box = null; document.body.classList.remove("modeling"); this.S.orbit.enabled = true; this.finish(true); this.c.refreshInspector && this.c.refreshInspector();
  }
  // ------------------------------------------------------------ saving the grid into the project
  save(tag) { // write the grid to the project and keep the drawn land as it is (so nothing is rebuilt)
    const t = this.o.terrain; writeEdits(t, this.E); this.g.userData.tkey = terrainSig(t); refreshTerrainHeights(this.tg); this.g.userData.heights = this.tg.userData.heights; this.stage.invalidateScatter = true; this.stage.dirty = true; this.c.commit(tag || "landscape");
  }
  finish(quiet) { if (this.dirtyEdit) { this.dirtyEdit = false; this.save("landscape"); } }
  // ------------------------------------------------------------ brushes
  hit(e) {
    const r = this.stage.renderer.domElement.getBoundingClientRect(), rc = new THREE.Raycaster(); rc.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -(((e.clientY - r.top) / r.height) * 2 - 1)), this.stage.camera);
    this.tg.updateMatrixWorld(true); const h = rc.intersectObject(this.tg, true)[0]; if (!h) return null; const l = this.tg.worldToLocal(h.point.clone()); return { world: h.point, x: l.x, z: l.z, y: l.y };
  }
  total(i, j) { const n = this.E.res; return this.baseGrid[j * n + i] + this.E.delta[j * n + i]; }
  region(x, z, r) { const n = this.E.res, k = (n - 1) / this.tp.size, u = (x + this.tp.size / 2) * k, v = (z + this.tp.size / 2) * k, rr = r * k + 1; return { i0: Math.max(0, Math.floor(u - rr)), i1: Math.min(n - 1, Math.ceil(u + rr)), j0: Math.max(0, Math.floor(v - rr)), j1: Math.min(n - 1, Math.ceil(v + rr)) }; }
  dab(x, z, sign, startH) {
    const E = this.E, n = E.res, cfg = this.cfg, r = cfg.radius, R = this.region(x, z, r), a0 = cfg.strength, d = E.delta, mode = cfg.mode === "paint" ? "paint" : cfg.brush;
    if (mode === "paint") return this.paintDab(x, z, R);
    const tot = []; // snapshot of the totals for smoothing / erosion
    const snap = (mode === "smooth" || mode === "erode") ? (() => { const w = R.i1 - R.i0 + 1, h = R.j1 - R.j0 + 1, a = new Float32Array(w * h); for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) a[j * w + i] = this.total(R.i0 + i, R.j0 + j); return { a, w, h }; })() : null;
    const sp = this.tp.size / (n - 1), talus = Math.tan(35 * Math.PI / 180) * sp;
    for (let j = R.j0; j <= R.j1; j++) for (let i = R.i0; i <= R.i1; i++) {
      const px = this.gx(i), pz = this.gx(j), dist = Math.hypot(px - x, pz - z); if (dist >= r) continue; const w = FALL(1 - dist / r, cfg.falloff), a = a0 * w, k = j * n + i, H = this.baseGrid[k] + d[k];
      if (mode === "raise" || mode === "lower") d[k] += (mode === "raise" ? 1 : -1) * sign * a * 0.05 * r;
      else if (mode === "ridge") { const nz = 1 - Math.abs(vnoise(px * 0.08, pz * 0.08, 7) * 2 - 1); d[k] += sign * a * 0.07 * r * (0.3 + nz); }
      else if (mode === "noise") d[k] += (vnoise(px * 0.35, pz * 0.35, 3) * 2 - 1) * a * 0.04 * r + (vnoise(px * 1.1, pz * 1.1, 5) * 2 - 1) * a * 0.012 * r;
      else if (mode === "flatten") { const t = cfg.flatFromClick && startH != null ? startH : (cfg.flatH != null ? cfg.flatH : 0); d[k] += (t - H) * Math.min(1, a * 0.6); }
      else if (mode === "terrace") { const s = Math.max(0.1, cfg.step), t = Math.round(H / s) * s; d[k] += (t - H) * Math.min(1, a * 0.5); }
      else if (mode === "smooth") { const w2 = snap.w, li = i - R.i0, lj = j - R.j0; let s = 0, c = 0; for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const ii = li + di, jj = lj + dj; if (ii < 0 || jj < 0 || ii >= w2 || jj >= snap.h) continue; s += snap.a[jj * w2 + ii]; c++; } d[k] += (s / c - H) * Math.min(1, a * 0.7); }
      else if (mode === "erode") { const w2 = snap.w, li = i - R.i0, lj = j - R.j0; let move = 0; [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([di, dj]) => { const ii = li + di, jj = lj + dj; if (ii < 0 || jj < 0 || ii >= w2 || jj >= snap.h) return; const diff = snap.a[lj * w2 + li] - snap.a[jj * w2 + ii]; if (diff > talus) move -= (diff - talus) * 0.25 * a; else if (-diff > talus) move += (-diff - talus) * 0.25 * a; }); d[k] += move; }
    }
    this.dirtyEdit = true; this.touchArea(x - r, z - r, x + r, z + r);
  }
  paintDab(x, z, R) {
    const E = ensurePaint(this.tg), n = E.res, p = E.paint, cfg = this.cfg, r = cfg.radius;
    for (let j = R.j0; j <= R.j1; j++) for (let i = R.i0; i <= R.i1; i++) { const dist = Math.hypot(this.gx(i) - x, this.gx(j) - z); if (dist >= r) continue; const a = FALL(1 - dist / r, cfg.falloff) * cfg.strength, o = (j * n + i) * 4;
      if (cfg.paintErase) { for (let k = 0; k < 4; k++) p[o + k] = Math.round(p[o + k] * (1 - Math.min(1, a * 0.6))); } else {
        const add = a * 255 * 0.5; p[o + cfg.layer] = Math.min(255, Math.round(p[o + cfg.layer] + add)); let sum = p[o] + p[o + 1] + p[o + 2] + p[o + 3]; if (sum > 255) { const rest = sum - p[o + cfg.layer], want = 255 - p[o + cfg.layer]; for (let k = 0; k < 4; k++) if (k !== cfg.layer) p[o + k] = Math.round(rest > 0 ? p[o + k] * Math.max(0, want) / rest : 0); } } }
    this.dirtyEdit = true; this.touchArea(x - r, z - r, x + r, z + r);
  }
  touchArea(x0, z0, x1, z1) { const m = this.tp.size / (this.E.res - 1) * 2; this.pend = this.pend ? [Math.min(this.pend[0], x0 - m), Math.min(this.pend[1], z0 - m), Math.max(this.pend[2], x1 + m), Math.max(this.pend[3], z1 + m)] : [x0 - m, z0 - m, x1 + m, z1 + m]; this.flush(); }
  flush() { if (this._fl) return; this._fl = requestAnimationFrame(() => { this._fl = 0; if (!this.active || !this.pend) return; const p = this.pend; this.pend = null; refreshTerrainArea(this.tg, p[0], p[1], p[2], p[3]); this.stage.dirty = true; }); }
  // ------------------------------------------------------------ pointer
  ringAt(h) { if (!h) { this.ring.visible = false; return; } this.ring.visible = true; this.ringHolder.position.copy(h.world).add(new THREE.Vector3(0, 0.15, 0)); this.ring.scale.setScalar(this.cfg.radius); this.stage.dirty = true; }
  pdown(e) {
    if (e.button !== 0) return; const h = this.hit(e); if (!h) return; this.S.orbit.enabled = false; this.stroke = { x: h.x, z: h.z, startH: h.y, sign: e.ctrlKey || e.metaKey ? -1 : 1, shift: e.shiftKey, t: 0 };
    if (e.shiftKey && this.cfg.mode === "sculpt" && this.cfg.brush !== "smooth") this.stroke.mode = "smooth";
    this.apply(h); this.loop();
  }
  apply(h) { const st = this.stroke, keep = this.cfg.brush; if (st.mode === "smooth") this.cfg.brush = "smooth"; try { this.dab(h.x, h.z, st.sign, st.startH); } finally { this.cfg.brush = keep; } }
  loop() { const st = this.stroke; if (!st || st.looping) return; st.looping = true; const tick = () => { if (this.stroke !== st) return; if (st.last) this.apply(st.last); setTimeout(() => requestAnimationFrame(tick), 40); }; tick(); }
  pmove(e) {
    const h = this.hit(e); this.ringAt(h); const st = this.stroke; if (!st) return; if (!(e.buttons & 1)) { this.pup(e); return; } if (!h) return; st.last = h;
    const d = Math.hypot(h.x - st.x, h.z - st.z), sp = this.cfg.radius * 0.25; if (d >= sp) { const steps = Math.min(10, Math.floor(d / sp)); for (let i = 1; i <= steps; i++) { const t = i / steps; this.apply({ x: st.x + (h.x - st.x) * t, z: st.z + (h.z - st.z) * t }); } st.x = h.x; st.z = h.z; }
  }
  pup(e) { if (!this.stroke) return; this.stroke = null; this.S.orbit.enabled = true; this.finish(); }
  key(e) {
    if (!this.active || !this.S.project || document.body.dataset.screen !== "editor") return; const t = e.target; if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) && t.type !== "range") return; const k = e.key.toLowerCase(), ctrl = e.ctrlKey || e.metaKey; if (ctrl) return;
    if (k === "[") { this.setR(this.cfg.radius * 0.85); e.preventDefault(); } else if (k === "]") { this.setR(this.cfg.radius / 0.85); e.preventDefault(); } else if (k === "tab" || k === "escape") { e.preventDefault(); e.stopPropagation(); this.exit(); }
  }
  setR(v) { this.cfg.radius = Math.max(0.5, v); this.ui(); }
  // ------------------------------------------------------------ whole-land tools
  forAll(fn, tag) { const n = this.E.res; fn(n); this.dirtyEdit = true; const h = this.tp.size / 2; refreshTerrainArea(this.tg, -h, -h, h, h); this.stage.dirty = true; this.finish(); }
  smoothAll() { this.forAll(n => { const d = this.E.delta, H = new Float32Array(n * n); for (let k = 0; k < n * n; k++) H[k] = this.baseGrid[k] + d[k]; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { let s = 0, c = 0; for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= n || jj >= n) continue; s += H[jj * n + ii]; c++; } d[j * n + i] += (s / c - H[j * n + i]) * 0.7; } }); }
  erodeAll() {
    this.forAll(n => { const d = this.E.delta, sp = this.tp.size / (n - 1), talus = Math.tan(32 * Math.PI / 180) * sp, water = new Float32Array(n * n); const H = new Float32Array(n * n); for (let k = 0; k < n * n; k++) H[k] = this.baseGrid[k] + d[k];
      for (let it = 0; it < this.cfg.erodeIters; it++) { const nx = H.slice(); for (let j = 1; j < n - 1; j++) for (let i = 1; i < n - 1; i++) { const k = j * n + i; [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([di, dj]) => { const q = k + dj * n + di, diff = H[k] - H[q]; if (diff > talus) { const m = (diff - talus) * 0.2; nx[k] -= m; nx[q] += m * 0.9; } }); } H.set(nx); }
      for (let k = 0; k < n * n; k++) d[k] = H[k] - this.baseGrid[k]; }, "erode");
  }
  levelAll(delta) { this.forAll(n => { const d = this.E.delta; for (let k = 0; k < n * n; k++) d[k] += delta; }); }
  flattenAll(level) { this.forAll(n => { const d = this.E.delta; for (let k = 0; k < n * n; k++) d[k] = level - this.baseGrid[k]; }); }
  resetEdits() { this.forAll(n => { this.E.delta.fill(0); }); if (this.E.paint) { this.E.paint.fill(0); } }
  autoPaint() { const E = ensurePaint(this.tg), n = E.res, p = E.paint, sp = this.tp.size / (n - 1), top = this.tp.height; this.forAll(() => { for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const H = this.total(i, j), hx = (this.total(Math.min(n - 1, i + 1), j) - this.total(Math.max(0, i - 1), j)) / (2 * sp), hz = (this.total(i, Math.min(n - 1, j + 1)) - this.total(i, Math.max(0, j - 1))) / (2 * sp), slope = Math.hypot(hx, hz), o = (j * n + i) * 4; p[o] = p[o + 1] = p[o + 2] = p[o + 3] = 0; if (slope > 0.55) p[o + 2] = 255; else if (H < -0.45 * top) p[o + 3] = 255; else if (slope > 0.3) { p[o + 2] = 140; p[o + 1] = 115; } else p[o] = 255; } }, "auto paint"); }
  fillLayer() { const E = ensurePaint(this.tg), p = E.paint; this.forAll(() => { for (let i = 0; i < p.length; i += 4) { p[i] = p[i + 1] = p[i + 2] = p[i + 3] = 0; p[i + this.cfg.layer] = 255; } }); }
  clearPaint() { if (this.E.paint) this.E.paint.fill(0); this.forAll(() => { }); }
  importHeightmap(file) {
    const img = new Image(), url = URL.createObjectURL(file); img.onload = () => { const n = this.E.res, cv = document.createElement("canvas"); cv.width = cv.height = n; const cx = cv.getContext("2d"); cx.drawImage(img, 0, 0, n, n); const px = cx.getImageData(0, 0, n, n).data; URL.revokeObjectURL(url);
      this.forAll(() => { const d = this.E.delta; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const o = (j * n + i) * 4, g = (px[o] + px[o + 1] + px[o + 2]) / 765; d[j * n + i] = g * this.cfg.hmHeight - this.tp.height * 0 - this.baseGrid[j * n + i]; } }); this.c.toast("Height picture loaded. White is the highest ground (" + this.cfg.hmHeight + " m)."); };
    img.onerror = () => { this.c.toast("That picture could not be read."); URL.revokeObjectURL(url); }; img.src = url;
  }
  exportHeightmap() {
    const n = this.E.res; let lo = 1e9, hi = -1e9; for (let k = 0; k < n * n; k++) { const v = this.baseGrid[k] + this.E.delta[k]; lo = Math.min(lo, v); hi = Math.max(hi, v); }
    const cv = document.createElement("canvas"); cv.width = cv.height = n; const cx = cv.getContext("2d"), im = cx.createImageData(n, n); for (let k = 0; k < n * n; k++) { const g = Math.round(((this.baseGrid[k] + this.E.delta[k]) - lo) / (hi - lo || 1) * 255); im.data[k * 4] = im.data[k * 4 + 1] = im.data[k * 4 + 2] = g; im.data[k * 4 + 3] = 255; } cx.putImageData(im, 0, 0);
    const a = document.createElement("a"); a.href = cv.toDataURL("image/png"); a.download = "heightmap_low" + lo.toFixed(1) + "_high" + hi.toFixed(1) + ".png"; a.click(); this.c.toast("Saved. Black is " + lo.toFixed(1) + " m, white is " + hi.toFixed(1) + " m.");
  }
  // ------------------------------------------------------------ toolbox
  ui() {
    const h = this.c.h, host = document.getElementById("stage").parentNode; if (this.box) this.box.remove(); const cfg = this.cfg, t = this.o.terrain;
    const b = (label, title, fn, on) => h("button", { class: "mbtn" + (on ? " on" : ""), title, onclick: () => fn() }, label), row = (...k) => h("div", { class: "mrow" }, ...k), sec = (tt, ...k) => h("div", { class: "msec" }, h("div", { class: "mhead" }, tt), ...k);
    const rg = (label, get, set, min, max, step) => { const out = h("output", {}, ""), inp = h("input", { type: "range", min, max, step, value: get() }); out.textContent = Math.round(get() * 100) / 100; inp.oninput = () => { set(parseFloat(inp.value)); out.textContent = Math.round(parseFloat(inp.value) * 100) / 100; }; return h("label", { class: "mrng" }, h("span", {}, label), inp, out); };
    const fld = (label, get, set, min, max, step, title) => h("label", { class: "mnum", title: title || label }, h("span", {}, label), h("input", { type: "number", min, max, step, value: get(), onchange: e => { const v = parseFloat(e.target.value); if (isFinite(v)) set(v); } }));
    const kids = [h("div", { class: "mtitle" }, h("span", {}, this.o.name + " · Landscape"), h("button", { class: "mdone", title: "Finish (Tab)", onclick: () => this.exit() }, "Done"))];
    kids.push(row(b("Sculpt", "Shape the ground", () => { cfg.mode = "sculpt"; this.ui(); }, cfg.mode === "sculpt"), b("Paint", "Paint ground layers", () => { cfg.mode = "paint"; this.ui(); }, cfg.mode === "paint")));
    const falloff = h("label", { class: "mrng" }, h("span", {}, "Edge"), h("select", { onchange: e => { cfg.falloff = e.target.value; } }, [["smooth", "Soft"], ["linear", "Linear"], ["sharp", "Sharp"], ["constant", "Flat"]].map(([k, n]) => h("option", { value: k, selected: k === cfg.falloff }, n))));
    if (cfg.mode === "sculpt") {
      kids.push(sec("Brush", h("select", { onchange: e => { cfg.brush = e.target.value; this.ui(); } }, LAND_BRUSHES.map(([k, n]) => h("option", { value: k, selected: k === cfg.brush }, n))), row(rg("Size (m)", () => cfg.radius, v => { cfg.radius = v; }, 1, Math.max(20, t.size / 4), 0.5)), row(rg("Strength", () => cfg.strength, v => { cfg.strength = v; }, 0.05, 1, 0.05)), row(falloff),
        ...(cfg.brush === "flatten" ? [row(h("label", { class: "mchk" }, h("input", { type: "checkbox", checked: cfg.flatFromClick, onchange: e => { cfg.flatFromClick = e.target.checked; this.ui(); } }), h("span", {}, "Use the height where I start")), ...(cfg.flatFromClick ? [] : [fld("Height (m)", () => cfg.flatH == null ? 0 : cfg.flatH, v => { cfg.flatH = v; }, -500, 2000, 0.5)]))] : []),
        ...(cfg.brush === "terrace" ? [row(fld("Step height (m)", () => cfg.step, v => { cfg.step = v; }, 0.1, 200, 0.5))] : []),
        h("div", { class: "mhint" }, "Hold the mouse still to keep building. Ctrl does the opposite, Shift smooths. [ ] changes size.")));
      kids.push(sec("Whole land", row(b("Smooth all", "Soften everything", () => this.smoothAll()), b("Erode all", "Wear the hills down like rain and time", () => this.erodeAll()), fld("Rounds", () => cfg.erodeIters, v => { cfg.erodeIters = v; }, 1, 200, 1, "How long the erosion runs")),
        row(b("Raise all +5", "Move the whole ground up", () => this.levelAll(5)), b("Lower all -5", "Move the whole ground down", () => this.levelAll(-5)), b("Flatten to 0", "Make everything flat at height 0", () => this.flattenAll(0))),
        row(b("Import height picture", "A grey picture: white is high, black is low", () => this.pick()), fld("White = (m)", () => cfg.hmHeight, v => { cfg.hmHeight = v; }, 1, 2000, 1), b("Export picture", "Save the ground as a grey picture", () => this.exportHeightmap())),
        row(b("Reset edits", "Throw away all sculpting and painting", () => this.resetEdits()))));
    } else {
      const L = t.layers && t.layers.length === 4 ? t.layers : LAYER_DEFAULTS;
      kids.push(sec("Layers", ...L.map((l, i) => row(h("button", { class: "mbtn" + (cfg.layer === i && !cfg.paintErase ? " on" : ""), title: "Paint with this layer", onclick: () => { cfg.layer = i; cfg.paintErase = false; this.ui(); } }, l.name), h("input", { type: "color", value: l.color, title: "Colour of " + l.name, onchange: e => { t.layers = L.map((x, k) => k === i ? Object.assign({}, x, { color: e.target.value }) : Object.assign({}, x)); this.g.userData.tkey = null; this.recolour(); } }))),
        row(b("Erase", "Go back to the automatic colours (by height and slope)", () => { cfg.paintErase = !cfg.paintErase; this.ui(); }, cfg.paintErase))));
      kids.push(sec("Brush", row(rg("Size (m)", () => cfg.radius, v => { cfg.radius = v; }, 1, Math.max(20, t.size / 4), 0.5)), row(rg("Strength", () => cfg.strength, v => { cfg.strength = v; }, 0.05, 1, 0.05)), row(falloff)));
      kids.push(sec("Whole land", row(b("Auto paint", "Grass on flat ground, rock on slopes, sand low down", () => this.autoPaint()), b("Fill layer", "Cover everything with the chosen layer", () => this.fillLayer()), b("Clear paint", "Back to automatic colours", () => this.clearPaint()))));
    }
    kids.push(h("div", { class: "mstat" }, h("span", { class: "mstat-t" }, Math.round(t.size) + " m land, edit grid " + this.E.res + " x " + this.E.res)));
    this.box = h("div", { class: "mdl", role: "toolbar", "aria-label": "Landscape tools" }, ...kids); host.append(this.box);
  }
  recolour() { const T = this.T; T.tp = Object.assign(T.tp, { layers: this.o.terrain.layers }); T.pieces.forEach(m => { m.userData.tp = T.tp; }); const h = this.tp.size / 2; refreshTerrainArea(this.tg, -h, -h, h, h); this.dirtyEdit = true; this.finish(); }
  pick() { const i = document.createElement("input"); i.type = "file"; i.accept = "image/*"; i.onchange = () => { if (i.files[0]) this.importHeightmap(i.files[0]); }; i.click(); }
}
