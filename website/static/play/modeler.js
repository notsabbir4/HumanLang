/* HumanLang Play: the modelling workspace (editor only). Edit Mode works on points, edges and faces of a mesh; Sculpt Mode paints
   shape with brushes. The geometry maths is in meshedit.js, sculpt.js and csg.js. */
import * as THREE from "three";
import { TransformControls } from "three/addons/controls/TransformControls.js";
import * as ME from "./meshedit.js";
import { Sculpt, BRUSHES } from "./sculpt.js";
import { boolean } from "./csg.js";
import * as UVT from "./uvtools.js";
import { UVEditor } from "./uveditor.js";
import * as RT from "./rigtools.js";

let REV = Date.now() % 1e9;
export const nextRev = () => ++REV;
const ORANGE = [1, 0.62, 0.12], DARK = [0.1, 0.11, 0.14], PINK = [1, 0.3, 0.75], BLUE = [0.35, 0.65, 1], RED = [1, 0.22, 0.22], WHITE = [0.92, 0.94, 1];

/** make an object an editable mesh (primitives are converted, same size and look) */
export function toMesh(o) {
  if (o.type === "mesh" && o.mesh) return o.mesh;
  o.mesh = ME.fromPrimitive(o.type); o.mesh.rev = nextRev(); o.type = "mesh"; return o.mesh;
}
const DEG = Math.PI / 180;
function matrixOf(o) { const m = new THREE.Matrix4(); m.compose(new THREE.Vector3(...o.position), new THREE.Quaternion().setFromEuler(new THREE.Euler(o.rotation[0] * DEG, o.rotation[1] * DEG, o.rotation[2] * DEG, "XYZ")), new THREE.Vector3(...o.scale)); return m; }

export class Modeler {
  constructor(ctx) { this.c = ctx; this.active = false; this.cfg = { bevel: 0.1, bevelSeg: 2, bevelRound: 1, spinAxis: 1, spinAngle: 360, spinSteps: 16, fatten: 0.05, remeshRes: 48, brush: "draw", radius: 0.18, strength: 0.5, falloff: "smooth", detail: 0, sym: [false, false, false], xray: false, prop: false, propR: 0.3, extrude: 0, inset: 0.25, cuts: 1 }; }
  get S() { return this.c.S; } get stage() { return this.c.S.stage; }
  // ------------------------------------------------------------ opening and closing
  enter(o, mode) {
    if (this.active) this.exit(true);
    const S = this.S, stage = this.stage; if (!o || ["light", "camera", "particles", "terrain", "scatter", "model", "group"].includes(o.type)) { this.c.toast("Pick a shape first. Models from files and terrain cannot be edited here."); return; }
    toMesh(o); this.o = o; this.g = stage.nodes.get(o.id); this.m = o.mesh; this.mode = mode || "edit"; this.active = true;
    this.sel = { k: "v", v: new Set(), e: new Set(), f: new Set() }; this.tool = null; this.sc = null;
    this.c.commit("convert"); stage.sync(); this.g = stage.nodes.get(o.id);
    S.tc.detach(); S.tc.visible = false; this.oldButtons = Object.assign({}, S.orbit.mouseButtons); S.orbit.mouseButtons = { LEFT: -1, MIDDLE: THREE.MOUSE.ROTATE, RIGHT: THREE.MOUSE.PAN };
    this.meshObj = this.g.userData.mesh; this.mat = this.meshObj.material; this.mat.polygonOffset = true; this.mat.polygonOffsetFactor = 1; this.mat.polygonOffsetUnits = 1;
    this.ov = new THREE.Group(); this.ov.userData.helper = true; this.g.add(this.ov);
    this.cage = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })); this.cage.visible = false; this.cage.userData.helper = true; this.g.add(this.cage);
    this.pivot = new THREE.Object3D(); this.g.add(this.pivot);
    this.tc = new TransformControls(stage.editCam, stage.renderer.domElement); stage.scene.add(this.tc); this.tc.setMode(S.tool === "rotate" || S.tool === "scale" ? S.tool : "translate");
    this.tc.addEventListener("dragging-changed", e => { S.orbit.enabled = !e.value; if (e.value) this.dragBegin(); else this.dragEnd(); });
    this.tc.addEventListener("objectChange", () => this.dragMove());
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.96, 1, 64), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthTest: false, side: THREE.DoubleSide })); this.ring.visible = false; this.ring.renderOrder = 20; this.ring.userData.helper = true; stage.scene.add(this.ring);
    const dom = stage.renderer.domElement; this.h = { down: e => this.pdown(e), move: e => this.pmove(e), up: e => this.pup(e), key: e => this.key(e) };
    dom.addEventListener("pointerdown", this.h.down); dom.addEventListener("pointermove", this.h.move); window.addEventListener("pointerup", this.h.up); document.addEventListener("keydown", this.h.key, true);
    if (this.mode === "sculpt") this.sc = new Sculpt(this.m);
    const sz = this.size(); if (!this.cfg._init) { this.cfg._init = true; this.cfg.radius = 0.18 * sz; }
    { const cam = stage.editCam, ctr = new THREE.Vector3(), bb = new THREE.Box3().setFromObject(this.meshObj); bb.getCenter(ctr); const d = Math.max(2.2, bb.getSize(new THREE.Vector3()).length() * 1.6), dir = cam.position.clone().sub(S.orbit.target).normalize(); S.orbit.target.copy(ctr); cam.position.copy(ctr).addScaledVector(dir, d); S.orbit.update(); }
    this.rebuild(); this.ui(); document.body.classList.add("modeling"); this.c.refreshAll && this.c.refreshAll(); this.c.refreshInspector(); stage.dirty = true; this.c.toast(this.mode === "sculpt" ? "Sculpt mode: paint on the shape. Tab to finish." : "Edit mode: click points, edges or faces. Tab to finish.", 3200);
  }
  exit(quiet) {
    if (!this.active) return; const S = this.S, stage = this.stage, dom = stage.renderer.domElement;
    dom.removeEventListener("pointerdown", this.h.down); dom.removeEventListener("pointermove", this.h.move); window.removeEventListener("pointerup", this.h.up); document.removeEventListener("keydown", this.h.key, true);
    this.tc.detach(); stage.scene.remove(this.tc); this.tc.dispose && this.tc.dispose(); stage.scene.remove(this.ring);
    [this.ov, this.cage, this.pivot].forEach(x => { if (x) { this.g && this.g.remove(x); x.traverse && x.traverse(c => { if (c.geometry) c.geometry.dispose(); }); } });
    if (this.mat) { this.mat.polygonOffset = false; this.mat.needsUpdate = true; }
    S.orbit.mouseButtons = this.oldButtons; S.orbit.enabled = true; this.box && this.box.remove(); this.box = null; this.sbox && this.sbox.remove(); if (this.uvEd) { this.uvEd.close(); } if (this.m.disp) { delete this.m.disp; this.cfg.rigWeights = false; this.m.rev = nextRev(); }
    this.active = false; S.tc.visible = true; document.body.classList.remove("modeling"); this.c.commit("mesh"); stage.sync();
    if (S.sel === this.o.id && this.g) S.tc.attach(this.g); this.c.refreshInspector(); stage.dirty = true;
  }
  /** after undo / redo the project objects are new copies */
  rebind() {
    if (!this.active) return; const o = this.S.project.objects.find(x => x.id === this.o.id); if (!o || o.type !== "mesh") { this.exit(true); return; }
    this.o = o; this.m = o.mesh; this.g = this.stage.nodes.get(o.id); if (this.sc) this.sc = new Sculpt(this.m);
    this.sel.v = new Set([...this.sel.v].filter(i => i < ME.vcount(this.m))); this.sel.f = new Set([...this.sel.f].filter(i => i < this.m.f.length)); this.sel.e.clear();
    this.rebuildFrom();
  }
  rebuildFrom() { // after the stage re-made the nodes
    const g = this.stage.nodes.get(this.o.id); if (g !== this.g || !this.ov || this.ov.parent !== g) { this.g = g; g.add(this.ov); g.add(this.cage); g.add(this.pivot); this.meshObj = g.userData.mesh; this.mat = this.meshObj.material; this.mat.polygonOffset = true; this.mat.polygonOffsetFactor = 1; this.mat.polygonOffsetUnits = 1; }
    this.rebuild();
  }
  size() { const b = ME.bounds(this.m), s = this.o.scale; return Math.max((b.hi[0] - b.lo[0]) * Math.abs(s[0]), (b.hi[1] - b.lo[1]) * Math.abs(s[1]), (b.hi[2] - b.lo[2]) * Math.abs(s[2]), 0.01) / (Math.max(Math.abs(s[0]), Math.abs(s[1]), Math.abs(s[2])) || 1); }
  // ------------------------------------------------------------ changing the mesh
  touch(commit) { this.m.rev = nextRev(); this.stage.updateNode(this.g, this.o); this.stage.dirty = true; if (commit) this.c.commit(commit); this.rebuild(); }
  edit(fn, tag) {
    const snap = ME.attrSnapshot(this.m); const r = fn(); if (snap) ME.transferAttrs(snap, this.m); if (this.m.seams && this.m.seams.length) { const em = ME.edgeMap(this.m); this.m.seams = this.m.seams.filter(k => em.has(k)); } this.m.rev = nextRev();
    this.stage.updateNode(this.g, this.o); this.stage.dirty = true; this.c.commit(tag || "mesh"); this.rebuild(); return r;
  }
  // ------------------------------------------------------------ what is shown on the mesh
  rebuild() {
    const m = this.m, sel = this.sel, n = ME.vcount(m);
    for (const k of [...sel.v]) if (k >= n) sel.v.delete(k); for (const k of [...sel.f]) if (k >= m.f.length) sel.f.delete(k);
    // the hidden copy used for clicking
    const tris = ME.triangulate(m, true), pos = new Float32Array(m.v), faceOf = new Uint32Array(tris.length); let t = 0; m.f.forEach((f, fi) => { for (let i = 0; i < f.length - 2; i++) faceOf[t++] = fi; });
    const idx = new Uint32Array(tris.length * 3); tris.forEach((tr, i) => { idx[i * 3] = tr[0]; idx[i * 3 + 1] = tr[1]; idx[i * 3 + 2] = tr[2]; });
    const cg = new THREE.BufferGeometry(); cg.setAttribute("position", new THREE.BufferAttribute(pos, 3)); cg.setIndex(new THREE.BufferAttribute(idx, 1)); this.cage.geometry.dispose(); this.cage.geometry = cg; this.faceOf = faceOf; this.cage.updateMatrixWorld(true);
    // drawing: edges, points, selected faces
    this.ov.children.slice().forEach(c => { this.ov.remove(c); c.geometry.dispose(); });
    if (this.mode === "rig") { if (this.stage.box) this.stage.box.visible = false; this.drawRig(); this.stats(); return; }
    if (this.mode !== "edit") { if (this.stage.box) this.stage.box.visible = false; this.updatePivot(); this.stats(); return; }
    if (this.stage.box) this.stage.box.visible = false;
    this.updateSelEdges(); const em = ME.edgeMap(m), lp = [], lc = []; em.forEach((r, k) => { lp.push(m.v[r.a * 3], m.v[r.a * 3 + 1], m.v[r.a * 3 + 2], m.v[r.b * 3], m.v[r.b * 3 + 1], m.v[r.b * 3 + 2]); const c = sel.e.has(k) ? ORANGE : (m.seams && m.seams.includes(k)) ? RED : (m.cr && m.cr[k]) ? PINK : DARK; lc.push(...c, ...c); });
    const lg = new THREE.BufferGeometry(); lg.setAttribute("position", new THREE.Float32BufferAttribute(lp, 3)); lg.setAttribute("color", new THREE.Float32BufferAttribute(lc, 3));
    const lines = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ vertexColors: true, depthTest: !this.cfg.xray, transparent: true })); lines.renderOrder = 5; lines.userData.helper = true; this.ov.add(lines);
    if (sel.k === "v" || sel.v.size < 4000) {
      const pp = [], pc = []; for (let i = 0; i < n; i++) { const on = sel.v.has(i); if (sel.k !== "v" && !on) continue; pp.push(m.v[i * 3], m.v[i * 3 + 1], m.v[i * 3 + 2]); pc.push(...(on ? ORANGE : WHITE)); }
      const pg = new THREE.BufferGeometry(); pg.setAttribute("position", new THREE.Float32BufferAttribute(pp, 3)); pg.setAttribute("color", new THREE.Float32BufferAttribute(pc, 3));
      const pts = new THREE.Points(pg, new THREE.PointsMaterial({ size: sel.k === "v" ? 7 : 6, sizeAttenuation: false, vertexColors: true, depthTest: !this.cfg.xray, transparent: true })); pts.renderOrder = 6; pts.userData.helper = true; this.ov.add(pts);
    }
    if (sel.f.size) { const fp = []; sel.f.forEach(fi => { ME.triangulate({ v: m.v, f: [m.f[fi]] }, true).forEach(tr => tr.forEach(i => fp.push(m.v[i * 3], m.v[i * 3 + 1], m.v[i * 3 + 2]))); }); const fg = new THREE.BufferGeometry(); fg.setAttribute("position", new THREE.Float32BufferAttribute(fp, 3)); const fm = new THREE.Mesh(fg, new THREE.MeshBasicMaterial({ color: 0xffa01f, transparent: true, opacity: 0.38, depthTest: !this.cfg.xray, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 })); fm.renderOrder = 4; fm.userData.helper = true; this.ov.add(fm); }
    if (this.loopPreview && this.loopPreview.length) { const lp2 = []; this.loopPreview.forEach(([p, q]) => lp2.push(m.v[p * 3] * 0.5 + m.v[q * 3] * 0.5, m.v[p * 3 + 1] * 0.5 + m.v[q * 3 + 1] * 0.5, m.v[p * 3 + 2] * 0.5 + m.v[q * 3 + 2] * 0.5)); /* mid points joined in ring order are drawn as the ring's edges */ const lg2 = new THREE.BufferGeometry(); const pr = []; this.loopPreview.forEach(([p, q]) => pr.push(m.v[p * 3], m.v[p * 3 + 1], m.v[p * 3 + 2], m.v[q * 3], m.v[q * 3 + 1], m.v[q * 3 + 2])); lg2.setAttribute("position", new THREE.Float32BufferAttribute(pr, 3)); const l2 = new THREE.LineSegments(lg2, new THREE.LineBasicMaterial({ color: 0x38e1ff, depthTest: false })); l2.renderOrder = 8; l2.userData.helper = true; this.ov.add(l2); }
    this.updatePivot(); this.stats(); this.stage.dirty = true; if (this.uvEd) this.uvEd.draw();
  }
  updateSelEdges() { // keep the edge selection in step with the vertex or face selection
    const sel = this.sel; if (sel.k === "e") return; sel.e = new Set(); const m = this.m;
    if (sel.k === "v") { const em = ME.edgeMap(m); em.forEach((r, k) => { if (sel.v.has(r.a) && sel.v.has(r.b)) sel.e.add(k); }); }
    else sel.f.forEach(fi => { const f = m.f[fi]; for (let i = 0; i < f.length; i++) sel.e.add(ME.ekey(f[i], f[(i + 1) % f.length])); });
  }
  selVerts() { // every vertex touched by the selection
    const sel = this.sel, s = new Set(); if (sel.k === "v") sel.v.forEach(v => s.add(v)); else if (sel.k === "e") sel.e.forEach(k => ME.unkey(k).forEach(v => s.add(v))); else sel.f.forEach(fi => this.m.f[fi].forEach(v => s.add(v))); return s;
  }
  count() { const s = this.sel; return s.k === "v" ? s.v.size : s.k === "e" ? s.e.size : s.f.size; }
  stats() { if (this.statEl) this.statEl.textContent = ME.vcount(this.m) + " points · " + this.m.f.length + " faces · " + this.count() + " selected"; }
  // ------------------------------------------------------------ the move / turn / scale handle
  updatePivot() {
    const vs = this.mode === "edit" ? this.selVerts() : new Set(); if (!vs.size) { this.tc.detach(); this.hasPivot = false; return; }
    const c = [0, 0, 0]; vs.forEach(v => { c[0] += this.m.v[v * 3]; c[1] += this.m.v[v * 3 + 1]; c[2] += this.m.v[v * 3 + 2]; });
    this.pivot.position.set(c[0] / vs.size, c[1] / vs.size, c[2] / vs.size); this.pivot.rotation.set(0, 0, 0); this.pivot.scale.set(1, 1, 1); this.pivot.updateMatrix(); this.pivot.updateMatrixWorld(true); this.tc.attach(this.pivot); this.hasPivot = true;
  }
  setToolMode(t) { if (this.tc && (t === "translate" || t === "rotate" || t === "scale")) this.tc.setMode(t); }
  dragBegin() {
    if (this.mode === "rig") return this.rigDragBegin();
    this.pivot.updateMatrix(); this.m0 = this.pivot.matrix.clone(); this.m0inv = this.m0.clone().invert(); this.base = new Map(); const vs = this.selVerts(), cfg = this.cfg;
    vs.forEach(v => this.base.set(v, [this.m.v[v * 3], this.m.v[v * 3 + 1], this.m.v[v * 3 + 2], 1]));
    if (cfg.prop) { const R = cfg.propR * this.size(), c = this.pivot.position, n = ME.vcount(this.m); for (let i = 0; i < n; i++) { if (vs.has(i)) continue; let d = Infinity; vs.forEach(v => { const dd = Math.hypot(this.m.v[i * 3] - this.m.v[v * 3], this.m.v[i * 3 + 1] - this.m.v[v * 3 + 1], this.m.v[i * 3 + 2] - this.m.v[v * 3 + 2]); if (dd < d) d = dd; }); if (d < R) { const t = 1 - d / R; this.base.set(i, [this.m.v[i * 3], this.m.v[i * 3 + 1], this.m.v[i * 3 + 2], t * t * (3 - 2 * t)]); } } }
    this.moving = true;
  }
  dragMove() {
    if (this.mode === "rig") return this.rigDragMove();
    if (!this.base) return; this.pivot.updateMatrix(); const M = new THREE.Matrix4().multiplyMatrices(this.pivot.matrix, this.m0inv), p = new THREE.Vector3(), m = this.m;
    this.base.forEach(([x, y, z, w], i) => { p.set(x, y, z).applyMatrix4(M); m.v[i * 3] = x + (p.x - x) * w; m.v[i * 3 + 1] = y + (p.y - y) * w; m.v[i * 3 + 2] = z + (p.z - z) * w; });
    m.rev = nextRev(); this.stage.updateNode(this.g, this.o); this.stage.dirty = true; this.liveOverlay();
  }
  liveOverlay() { // cheap redraw while dragging: only positions
    this.ov.children.forEach(c => { const a = c.geometry.attributes.position; if (c.isPoints) { let k = 0; const n = ME.vcount(this.m); for (let i = 0; i < n; i++) { if (this.sel.k !== "v" && !this.sel.v.has(i) && !this.selVerts().has(i)) continue; } } });
    this.rebuild();
  }
  dragEnd() { if (this.mode === "rig") return this.rigDragEnd(); if (!this.base) return; this.base = null; this.moving = false; this.c.commit("mesh-move"); this.rebuild(); }
  // ------------------------------------------------------------ clicking
  rect() { return this.stage.renderer.domElement.getBoundingClientRect(); }
  toScreen(i, out) { const m = this.m, r = this.rect(), v = out || new THREE.Vector3(); v.set(m.v[i * 3], m.v[i * 3 + 1], m.v[i * 3 + 2]); this.g.localToWorld(v); const w = v.clone(); v.project(this.stage.camera); return [(v.x + 1) / 2 * r.width, (1 - v.y) / 2 * r.height, v.z, w]; }
  visible(world) { // is this point in front of the surface (not hidden behind it)?
    if (this.cfg.xray) return true; const cam = this.stage.camera.position, d = world.clone().sub(cam), dist = d.length(); const rc = new THREE.Raycaster(cam, d.normalize(), 0, dist * 0.995 - 0.002); this.cage.updateMatrixWorld(true); return rc.intersectObject(this.cage, false).length === 0;
  }
  rayAt(e) { const r = this.rect(), rc = new THREE.Raycaster(); rc.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -(((e.clientY - r.top) / r.height) * 2 - 1)), this.stage.camera); return rc; }
  hitAt(e) { this.cage.updateMatrixWorld(true); const h = this.rayAt(e).intersectObject(this.cage, false)[0]; return h || null; }
  pickAt(e) {
    const r = this.rect(), px = e.clientX - r.left, py = e.clientY - r.top, k = this.sel.k, m = this.m;
    if (k === "f") { const h = this.hitAt(e); return h ? { f: this.faceOf[h.faceIndex] } : null; }
    if (k === "v") { const n = ME.vcount(m), c = []; for (let i = 0; i < n; i++) { const s = this.toScreen(i); const d = Math.hypot(s[0] - px, s[1] - py); if (d < 12 && s[2] < 1) c.push([d, i, s[3]]); } c.sort((a, b) => a[0] - b[0]); for (const q of c.slice(0, 8)) if (this.visible(q[2])) return { v: q[1] }; return null; }
    const em = ME.edgeMap(m), c = []; em.forEach((rr, key) => { const a = this.toScreen(rr.a), b = this.toScreen(rr.b); if (a[2] > 1 || b[2] > 1) return; const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / l2)), d = Math.hypot(a[0] + dx * t - px, a[1] + dy * t - py); if (d < 10) c.push([d, key, a[3].clone().lerp(b[3], t)]); });
    c.sort((a, b) => a[0] - b[0]); for (const q of c.slice(0, 8)) if (this.visible(q[2])) return { e: q[1] }; return null;
  }
  pdown(e) {
    if (e.button !== 0 || (this.tc && (this.tc.axis || this.tc.dragging))) return; if (this.mode === "sculpt") return this.sculptDown(e); if (this.mode === "paint") return this.paintDown(e); if (this.mode === "rig") return this.rigDown(e);
    this.down = { x: e.clientX, y: e.clientY, shift: e.shiftKey || e.ctrlKey || e.metaKey, alt: e.altKey, box: false };
  }
  pmove(e) {
    if (this.mode === "sculpt") return this.sculptMove(e); if (this.mode === "paint") return this.paintMove(e); if (this.mode === "rig") return this.rigMove(e);
    if (this.tool === "loop" && !this.down) { const p = (this.rect(), this.pickEdgeAny(e)); const prev = this.loopKey; this.loopKey = p; if (prev !== p) { this.loopPreview = p ? [...ME.edgeRing(this.m, p).ring.values()] : []; this.rebuild(); } return; }
    if (!this.down || !(e.buttons & 1)) return; const dx = e.clientX - this.down.x, dy = e.clientY - this.down.y;
    if (!this.down.box && Math.hypot(dx, dy) > 5) { this.down.box = true; if (!this.sbox) { this.sbox = document.createElement("div"); this.sbox.style.cssText = "position:fixed;border:1px dashed #ffb02e;background:#ffb02e22;pointer-events:none;z-index:50"; document.body.append(this.sbox); } }
    if (this.down.box && this.sbox) { const x0 = Math.min(this.down.x, e.clientX), y0 = Math.min(this.down.y, e.clientY); Object.assign(this.sbox.style, { left: x0 + "px", top: y0 + "px", width: Math.abs(dx) + "px", height: Math.abs(dy) + "px", display: "block" }); }
  }
  pickEdgeAny(e) { const old = this.sel.k; this.sel.k = "e"; const p = this.pickAt(e); this.sel.k = old; return p ? p.e : null; }
  pup(e) {
    if (this.mode === "sculpt") return this.sculptUp(e); if (this.mode === "paint") return this.paintUp(e); if (this.mode === "rig") return this.rigUp(e); const d = this.down; this.down = null; if (this.sbox) this.sbox.style.display = "none"; if (!d || e.button !== 0) return;
    if (this.tool === "loop") { if (this.loopKey && !d.box) { const key = this.loopKey; this.loopPreview = []; const r = this.edit(() => ME.loopCut(this.m, key, this.cfg.cuts, 0.5), "loopcut"); this.sel = { k: "v", v: new Set(r.v), e: new Set(), f: new Set() }; this.rebuild(); this.ui(); } return; }
    if (this.tool === "knife") { if (d.box) this.knifeCut(d, e); return; }
    if (d.box) return this.boxSelect(d, e);
    const hit = this.pickAt(e), s = this.sel;
    if (!d.shift) { s.v.clear(); s.e.clear(); s.f.clear(); }
    if (hit) {
      if (hit.v != null) { if (s.v.has(hit.v) && d.shift) s.v.delete(hit.v); else s.v.add(hit.v); }
      else if (hit.f != null) { if (s.f.has(hit.f) && d.shift) s.f.delete(hit.f); else s.f.add(hit.f); }
      else if (hit.e != null) { const keys = d.alt ? ME.edgeLoop(this.m, hit.e) : [hit.e]; keys.forEach(k => { if (s.e.has(k) && d.shift && !d.alt) s.e.delete(k); else s.e.add(k); }); }
    }
    this.rebuild();
  }
  boxSelect(d, e) {
    const r = this.rect(), x0 = Math.min(d.x, e.clientX) - r.left, x1 = Math.max(d.x, e.clientX) - r.left, y0 = Math.min(d.y, e.clientY) - r.top, y1 = Math.max(d.y, e.clientY) - r.top, s = this.sel, m = this.m, n = ME.vcount(m);
    if (!d.shift) { s.v.clear(); s.e.clear(); s.f.clear(); } const inside = i => { const q = this.toScreen(i); return q[2] < 1 && q[0] >= x0 && q[0] <= x1 && q[1] >= y0 && q[1] <= y1 ? q : null; }; const test = n < 6000 && !this.cfg.xray;
    const pts = new Map(); for (let i = 0; i < n; i++) { const q = inside(i); if (q && (!test || this.visible(q[3]))) pts.set(i, 1); }
    if (s.k === "v") pts.forEach((_, i) => s.v.add(i));
    else if (s.k === "e") ME.edgeMap(m).forEach((rr, k) => { if (pts.has(rr.a) && pts.has(rr.b)) s.e.add(k); });
    else m.f.forEach((f, fi) => { if (f.every(v => pts.has(v))) s.f.add(fi); });
    this.rebuild();
  }
  // ------------------------------------------------------------ selecting
  setKind(k) {
    const s = this.sel; if (s.k === k) return; const vs = this.selVerts(), m = this.m; s.k = k; s.v = new Set(); s.e = new Set(); s.f = new Set();
    if (k === "v") vs.forEach(v => s.v.add(v));
    else if (k === "e") ME.edgeMap(m).forEach((r, key) => { if (vs.has(r.a) && vs.has(r.b)) s.e.add(key); });
    else m.f.forEach((f, fi) => { if (f.every(v => vs.has(v))) s.f.add(fi); });
    this.rebuild(); this.ui();
  }
  selectAll(on) { const s = this.sel; s.v.clear(); s.e.clear(); s.f.clear(); if (on) { if (s.k === "v") for (let i = 0; i < ME.vcount(this.m); i++) s.v.add(i); else if (s.k === "e") ME.edgeMap(this.m).forEach((_, k) => s.e.add(k)); else this.m.f.forEach((_, i) => s.f.add(i)); } this.rebuild(); }
  invert() { const s = this.sel, was = { v: new Set(s.v), e: new Set(s.e), f: new Set(s.f) }; this.selectAll(true); if (s.k === "v") was.v.forEach(i => s.v.delete(i)); else if (s.k === "e") was.e.forEach(i => s.e.delete(i)); else was.f.forEach(i => s.f.delete(i)); this.rebuild(); }
  grow() { const vs = this.selVerts(), nb = ME.vertNeighbours(this.m), k = this.sel.k; const add = new Set(vs); vs.forEach(v => nb[v].forEach(u => add.add(u))); const old = k; this.sel = { k: "v", v: add, e: new Set(), f: new Set() }; if (old !== "v") { const kk = old; this.sel.k = "v"; this.setKind(kk); } this.rebuild(); }
  // ------------------------------------------------------------ the tools
  need(k, msg) { const c = this.count(); if (!c) { this.c.toast(msg || "Select something first."); return false; } if (k && this.sel.k !== k) { this.c.toast("Switch to " + (k === "f" ? "face" : k === "e" ? "edge" : "point") + " mode first (" + (k === "f" ? "3" : k === "e" ? "2" : "1") + ")."); return false; } return true; }
  avgNormal(faces) { let n = [0, 0, 0]; faces.forEach(fi => { const q = ME.faceNormal(this.m, this.m.f[fi]); n[0] += q[0]; n[1] += q[1]; n[2] += q[2]; }); const l = Math.hypot(...n) || 1; return [n[0] / l, n[1] / l, n[2] / l]; }
  moveVerts(vs, d) { vs.forEach(v => { this.m.v[v * 3] += d[0]; this.m.v[v * 3 + 1] += d[1]; this.m.v[v * 3 + 2] += d[2]; }); }
  extrude() {
    const s = this.sel, amt = this.cfg.extrude || 0.2 * this.size();
    if (s.k === "f") { if (!this.need("f")) return; const faces = [...s.f]; const nrm = this.avgNormal(faces); this.edit(() => { ME.extrudeFaces(this.m, faces); const vs = new Set(); faces.forEach(fi => this.m.f[fi].forEach(v => vs.add(v))); this.moveVerts(vs, nrm.map(x => x * amt)); }, "extrude"); }
    else if (s.k === "e") { if (!this.need("e")) return; const keys = [...s.e]; const r = this.edit(() => { const r = ME.extrudeEdges(this.m, keys); const vs = new Set(); r.e.forEach(k => ME.unkey(k).forEach(v => vs.add(v))); this.moveVerts(vs, [0, amt, 0]); return r; }, "extrude"); s.e = new Set(r.e); }
    else { this.c.toast("Extrude works on faces and edges. Press 3 for faces."); return; }
    this.rebuild();
  }
  inset() { if (!this.need("f")) return; const faces = [...this.sel.f]; this.edit(() => ME.insetFaces(this.m, faces, this.cfg.inset, faces.length < 2), "inset"); }
  subdivide() { const s = this.sel; this.edit(() => { const r = ME.subdivide(this.m, s.k === "f" && s.f.size ? [...s.f] : null); if (s.k === "f" && s.f.size) { s.f = new Set(r.f); } else { s.f.clear(); s.v.clear(); s.e.clear(); } }, "subdivide"); }
  remove() {
    const s = this.sel; if (!this.need()) return; const k = s.k, v = [...s.v], e = [...s.e], f = [...s.f];
    this.edit(() => { if (k === "v") ME.deleteVerts(this.m, v); else if (k === "e") ME.deleteEdges(this.m, e); else ME.deleteFaces(this.m, f); }, "delete"); s.v.clear(); s.e.clear(); s.f.clear(); this.rebuild();
  }
  dissolve() { if (!this.need("e")) return; const e = [...this.sel.e]; this.edit(() => ME.dissolveEdges(this.m, e), "dissolve"); this.sel.e.clear(); this.rebuild(); }
  merge(weld) {
    const vs = [...this.selVerts()]; if (!this.need()) return;
    if (weld) { const r = this.edit(() => ME.removeDoubles(this.m, weld * this.size(), vs), "weld"); this.c.toast(r.merged ? r.merged + " points joined." : "Nothing was close enough."); this.sel = { k: "v", v: new Set(), e: new Set(), f: new Set() }; this.rebuild(); this.ui(); return; }
    if (vs.length < 2) { this.c.toast("Pick two or more points to join."); return; } const r = this.edit(() => ME.mergeVerts(this.m, vs, "center"), "merge"); this.sel = { k: "v", v: new Set(r.v), e: new Set(), f: new Set() }; this.rebuild(); this.ui();
  }
  fill() { const vs = [...this.selVerts()]; if (vs.length < 3) { this.c.toast("Pick three or more points to make a face."); return; } const r = this.edit(() => ME.fillVerts(this.m, vs), "fill"); this.sel = { k: "f", v: new Set(), e: new Set(), f: new Set(r.f) }; this.rebuild(); this.ui(); }
  flip() { const f = this.sel.k === "f" && this.sel.f.size ? [...this.sel.f] : this.m.f.map((_, i) => i); this.edit(() => ME.flipFaces(this.m, f), "flip"); }
  recalc() { this.edit(() => ME.recalcNormals(this.m), "normals"); }
  triangulate() { this.edit(() => { ME.cutIntoTriangles(this.m); }, "tri"); this.sel.f.clear(); this.rebuild(); }
  crease(level) { if (!this.need("e", "Pick edges (press 2) and then set how sharp they stay when smoothed.")) return; const e = [...this.sel.e]; this.edit(() => ME.setCrease(this.m, e, level), "crease"); }
  smoothSel() { const vs = this.sel.k && this.count() ? [...this.selVerts()] : null; this.edit(() => ME.smoothVerts(this.m, vs, 0.5, 2), "smooth"); }
  loopTool(on) { this.tool = on ? "loop" : null; this.loopPreview = []; this.loopKey = null; this.rebuild(); this.ui(); }
  applyModifiers() { const ev = ME.evaluate(this.m); if (ev === this.m) { this.c.toast("No modifiers are on."); return; } this.edit(() => { this.m.v = ev.v; this.m.f = ev.f; this.m.cr = ev.cr || {}; this.m.mirror = [false, false, false]; this.m.subsurf = 0; this.m.solidify = 0; this.m.array = null; this.m.mods = null; }, "apply"); this.sel = { k: this.sel.k, v: new Set(), e: new Set(), f: new Set() }; this.rebuild(); this.c.refreshInspector(); }
  // ------------------------------------------------------------ sculpting
  brushWorldRadius() { return this.cfg.radius; }
  sculptHit(e) { const h = this.hitAt(e); if (!h) return null; const n = h.face.normal.clone().transformDirection(this.g.matrixWorld).normalize(); const loc = this.g.worldToLocal(h.point.clone()); return { local: [loc.x, loc.y, loc.z], world: h.point, normal: n, localNormal: h.face.normal.clone().normalize() }; }
  placeRing(h) { if (!h) { this.ring.visible = false; return; } const sc = this.g.matrixWorld.getMaxScaleOnAxis(); this.ring.visible = true; this.ring.position.copy(h.world).addScaledVector(h.normal, 0.002); this.ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), h.normal); this.ring.scale.setScalar(this.cfg.radius * sc); this.stage.dirty = true; }
  sculptDown(e) {
    const h = this.sculptHit(e); if (!h) return; this.stroke = { last: h.local, lastW: h.world, mode: e.shiftKey ? "smooth" : this.cfg.brush, sign: e.ctrlKey || e.metaKey ? -1 : 1, hit: h, plane: new THREE.Plane().setFromNormalAndCoplanarPoint(this.stage.camera.getWorldDirection(new THREE.Vector3()).negate(), h.world), lastP: h.world.clone() };
    this.S.orbit.enabled = false; this.sc = this.sc || new Sculpt(this.m); this.snap = ME.attrSnapshot(this.m);
    if (this.stroke.mode === "grab") { this.sc.grabStart({ center: h.local, normal: h.localNormal.toArray(), radius: this.cfg.radius, falloff: this.cfg.falloff, sym: this.cfg.sym }); }
    else this.dab(h.local, h.localNormal.toArray(), null);
    this.flush();
  }
  dab(c, n, delta) { this.sc.dab({ mode: this.stroke.mode, center: c, normal: n, radius: this.cfg.radius, strength: this.cfg.strength, falloff: this.cfg.falloff, sign: this.stroke.sign, sym: this.cfg.sym, detail: this.cfg.detail > 0 ? this.cfg.detail * this.size() * 0.12 : 0, delta }); }
  sculptMove(e) {
    const st = this.stroke; if (!st) { this.placeRing(this.sculptHit(e)); return; }
    if (!(e.buttons & 1)) { this.sculptUp(e); return; }
    if (st.mode === "grab") { const rc = this.rayAt(e), p = new THREE.Vector3(); if (rc.ray.intersectPlane(st.plane, p)) { const a = this.g.worldToLocal(st.hit.world.clone()), b = this.g.worldToLocal(p); this.sc.grabMove([b.x - a.x, b.y - a.y, b.z - a.z]); this.flush(); } return; }
    const h = this.sculptHit(e); this.placeRing(h || st.hit); if (!h) return;
    const sp = this.cfg.radius * 0.22, dist = Math.hypot(h.local[0] - st.last[0], h.local[1] - st.last[1], h.local[2] - st.last[2]); let steps = Math.min(14, Math.floor(dist / sp));
    const d = [h.local[0] - st.last[0], h.local[1] - st.last[1], h.local[2] - st.last[2]];
    for (let i = 1; i <= steps; i++) { const t = i / (steps + 1), c = [st.last[0] + d[0] * t, st.last[1] + d[1] * t, st.last[2] + d[2] * t]; this.dab(c, h.localNormal.toArray(), st.mode === "move" ? d.map(x => x / (steps + 1)) : null); }
    if (steps > 0 || dist > sp) { if (steps === 0) this.dab(h.local, h.localNormal.toArray(), st.mode === "move" ? d : null); st.last = h.local; this.flush(); }
  }
  sculptUp(e) { if (!this.stroke) return; const st = this.stroke; this.stroke = null; this.S.orbit.enabled = true; if (st.mode === "grab") this.sc.grabEnd(); this.sc.touch(); if (this.snap) { ME.transferAttrs(this.snap, this.m); this.snap = null; } this.m.rev = nextRev(); this.stage.updateNode(this.g, this.o); this.rebuild(); this.c.commit("sculpt"); }
  flush() { if (this._fl) return; this._fl = requestAnimationFrame(() => { this._fl = 0; if (!this.active) return; this.m.rev = nextRev(); this.stage.updateNode(this.g, this.o); this.stage.dirty = true; this.cageSoft(); this.stats(); }); }
  cageSoft() { const m = this.m, pos = this.cage.geometry.attributes.position; if (pos && pos.count === ME.vcount(m) && this.cage.geometry.index.count / 3 >= 0 && !this._topo) { pos.array.set(m.v); pos.needsUpdate = true; this.cage.geometry.computeBoundingSphere(); this.cage.geometry.computeBoundingBox(); } else this.rebuild(); this.cage.updateMatrixWorld(true); }
  // ------------------------------------------------------------ keys
  key(e) {
    if (!this.active || !this.S.project || document.body.dataset.screen !== "editor") return; const t = e.target; if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) && t.type !== "range") return;
    const k = e.key.toLowerCase(), ctrl = e.ctrlKey || e.metaKey; let used = true;
    if (k === "tab") this.exit();
    else if (ctrl && k === "r" && this.mode === "edit") this.loopTool(!this.tool);
    else if (ctrl && k === "i" && this.mode === "edit") this.invert();
    else if (ctrl) used = false;
    else if (this.mode !== "edit") { if (k === "[") this.setCfg("radius", this.cfg.radius * 0.85); else if (k === "]") this.setCfg("radius", this.cfg.radius / 0.85); else used = false; }
    else if (k === "1") this.setKind("v"); else if (k === "2") this.setKind("e"); else if (k === "3") this.setKind("f");
    else if (k === "a" && e.altKey) this.selectAll(false); else if (k === "a") this.selectAll(true);
    else if (k === "e") this.extrude(); else if (k === "i") this.inset(); else if (k === "x" || k === "delete" || k === "backspace") this.remove();
    else if (k === "b" && !e.shiftKey) this.bevel(); else if (k === "k") this.knifeTool(this.tool !== "knife"); else if (k === "m") this.merge(); else if (k === "f") this.fill(); else if (k === "g") { this.setToolMode("translate"); used = false; } else if (k === "r" || k === "s") used = false;
    else if (k === "escape") { if (this.tool === "knife") this.knifeTool(false); else if (this.tool) this.loopTool(false); else this.exit(); } else used = false;
    if (used) { e.preventDefault(); e.stopPropagation(); if (k === "g" || k === "r" || k === "s") used = false; }
  }
  setCfg(k, v) { this.cfg[k] = v; if (this.cfgUi) this.cfgUi(); }
  // ------------------------------------------------------------ the toolbox
  ui() {
    const h = this.c.h, host = document.getElementById("stage").parentNode; if (this.box) this.box.remove();
    const b = (label, title, fn, on) => h("button", { class: "mbtn" + (on ? " on" : ""), title, onclick: () => { fn(); } }, label);
    const num = (label, key, min, max, step, title) => { const inp = h("input", { type: "number", min, max, step, value: this.cfg[key], title: title || label, onchange: e => { let v = parseFloat(e.target.value); if (!isFinite(v)) return; v = Math.max(min, Math.min(max, v)); this.cfg[key] = v; } }); return h("label", { class: "mnum" }, h("span", {}, label), inp); };
    const row = (...k) => h("div", { class: "mrow" }, ...k), sec = (t, ...k) => h("div", { class: "msec" }, h("div", { class: "mhead" }, t), ...k);
    const kids = [h("div", { class: "mtitle" }, h("span", {}, this.o.name + " · " + (this.mode === "sculpt" ? "Sculpt" : this.mode === "paint" ? "Paint" : this.mode === "rig" ? "Rig" : "Edit")), h("button", { class: "mdone", title: "Finish (Tab)", onclick: () => this.exit() }, "Done"))];
    kids.push(row(b("Edit", "Move points, edges and faces", () => this.switchMode("edit"), this.mode === "edit"), b("Sculpt", "Shape the surface with brushes", () => this.switchMode("sculpt"), this.mode === "sculpt"), b("Paint", "Paint colours on the points of the shape", () => this.switchMode("paint"), this.mode === "paint"), b("Rig", "Add bones so the shape can move and be animated", () => this.switchMode("rig"), this.mode === "rig")));
    if (this.mode === "edit") {
      kids.push(sec("Select", row(b("Points", "Select points (1)", () => this.setKind("v"), this.sel.k === "v"), b("Edges", "Select edges (2)", () => this.setKind("e"), this.sel.k === "e"), b("Faces", "Select faces (3)", () => this.setKind("f"), this.sel.k === "f")),
        row(b("All", "Select everything (A)", () => this.selectAll(true)), b("None", "Select nothing (Alt+A)", () => this.selectAll(false)), b("Invert", "Swap selected and not selected (Ctrl+I)", () => this.invert()), b("Grow", "Select the neighbours too", () => this.grow())),
        h("div", { class: "mhint" }, "Click, Shift+click to add, drag a box. Alt+click an edge picks the whole loop.")));
      kids.push(sec("Shape", row(b("Extrude", "Pull faces or edges out (E)", () => this.extrude()), b("Inset", "Make a smaller face inside (I)", () => this.inset()), b("Loop cut", "Add a ring of edges. Hover, then click (Ctrl+R)", () => this.loopTool(!this.tool), this.tool === "loop")),
        row(b("Subdivide", "Split faces into smaller ones", () => this.subdivide()), b("Delete", "Remove the selection (X)", () => this.remove()), b("Dissolve", "Remove edges but keep the faces joined", () => this.dissolve())),
        row(b("Join points", "Join the selected points into one (M)", () => this.merge()), b("Weld close", "Join points that are very close together", () => this.merge(0.01)), b("Fill", "Make a face from the selected points (F)", () => this.fill())),
        row(num("Extrude by", "extrude", 0, 100, 0.05, "How far Extrude pulls (0 = automatic)"), num("Inset", "inset", 0, 0.95, 0.05, "How far Inset goes towards the middle (0 to 1)"), num("Cuts", "cuts", 1, 8, 1, "Edge loops added by Loop cut"))));
      kids.push(sec("Blender-style tools", row(b("Bevel", "Round or chamfer the selected edges (B)", () => this.bevel()), b("Knife", "Drag a line to cut through the shape (K)", () => this.knifeTool(this.tool !== "knife"), this.tool === "knife"), b("Bridge", "Join two loops of edges with faces", () => this.bridge())),
        row(num("Bevel size", "bevel", 0.005, 0.5, 0.005, "Bevel width as a part of the shape size"), num("Round steps", "bevelSeg", 1, 16, 1, "1 = flat chamfer, more = round"), num("Roundness", "bevelRound", 0, 1, 0.1, "0 = straight, 1 = round")),
        row(b("Spin", "Turn the selected edges around an axis to make a lathe shape", () => this.spin()), h("label", { class: "mrng" }, h("span", {}, "Axis"), h("select", { onchange: e => { this.cfg.spinAxis = +e.target.value; } }, ["X", "Y", "Z"].map((n, i) => h("option", { value: i, selected: i === this.cfg.spinAxis }, n)))), num("Angle", "spinAngle", 5, 360, 5, "Degrees to turn"), num("Steps", "spinSteps", 3, 64, 1, "Slices")),
        row(b("Fatten", "Push the selection outwards", () => this.fatten(1)), b("Shrink", "Pull the selection inwards", () => this.fatten(-1)), num("Amount", "fatten", 0.005, 0.5, 0.005, "How far, as a part of the shape size")),
        row(b("Separate", "Move the selected faces into their own shape", () => this.separate()), b("Duplicate", "Copy the selected faces and move them", () => this.duplicate()), b("Symmetrize", "Copy the +X half over to the other side", () => this.mirrorEdit(0))),
        row(b("Remesh", "Rebuild the shape with even, clean faces", () => this.remeshAll()), num("Detail", "remeshRes", 8, 160, 4, "Grid size: bigger = more faces"), b("Clean up", "Merge doubles, remove flat extra edges and tiny faces", () => this.cleanUp()))));
      kids.push(sec("UVs and textures", row(b("Mark seam", "Edges where the surface is cut open for unwrapping (red)", () => this.markSeam(true)), b("Clear seam", "Remove seams from the selected edges", () => this.markSeam(false))),
        row(h("select", { class: "uvsel", onchange: e => { this.cfg.unwrap = e.target.value; } }, UVT.UNWRAPS.map(([k, n]) => h("option", { value: k, selected: k === (this.cfg.unwrap || "smart") }, n))), b("Unwrap", "Make UVs with the chosen method", () => this.unwrapNow(this.cfg.unwrap || "smart"))),
        row(b("UV editor", "Open the UV map window", () => this.openUV(), !!this.uvEd), b("Checker", "Show a test pattern on the shape", () => this.toggleChecker(), !!this.m.checker), b("Auto UV", "Forget the UVs and map automatically", () => this.clearUV()))));
      kids.push(sec("Smooth and sharp", row(b("Smooth points", "Relax the selected points (or all)", () => this.smoothSel()), b("Triangles", "Cut every face into triangles", () => this.triangulate())),
        row(b("Sharp 1", "Keep selected edges sharp when the surface is smoothed (1 level)", () => this.crease(1)), b("Sharp 3", "Keep selected edges sharp through 3 smoothing levels", () => this.crease(3)), b("Soft", "Let selected edges round off", () => this.crease(0))),
        row(b("Flip", "Turn faces inside out", () => this.flip()), b("Fix normals", "Make every face point outwards", () => this.recalc()), b("Bake modifiers", "Make Mirror, Smooth and Solid permanent", () => this.applyModifiers()))));
      kids.push(sec("Moving", row(h("label", { class: "mchk", title: "Points near the selection follow, fading out with distance" }, h("input", { type: "checkbox", checked: this.cfg.prop, onchange: e => { this.cfg.prop = e.target.checked; } }), h("span", {}, "Soft move")), num("Reach", "propR", 0.02, 2, 0.05, "How far a soft move reaches (relative to the shape size)"), h("label", { class: "mchk", title: "See and click through the shape" }, h("input", { type: "checkbox", checked: this.cfg.xray, onchange: e => { this.cfg.xray = e.target.checked; this.rebuild(); } }), h("span", {}, "See through"))), h("div", { class: "mhint" }, "G move, R turn, S scale: use the handle in the view.")));
    } else if (this.mode === "paint") {
      kids.push(...this.paintUi(h, b, row, sec));
    } else if (this.mode === "rig") {
      kids.push(...this.rigUi(h, b, row, sec));
    } else {
      const sel = h("select", { onchange: e => { this.cfg.brush = e.target.value; } }, BRUSHES.map(([k, n]) => h("option", { value: k, selected: k === this.cfg.brush }, n)));
      const rg = (label, key, min, max, step, scale) => { const out = h("output", {}, ""), inp = h("input", { type: "range", min, max, step }); const sync = () => { inp.value = this.cfg[key]; out.textContent = Math.round(this.cfg[key] * 100) / 100; }; sync(); inp.oninput = () => { this.cfg[key] = parseFloat(inp.value); out.textContent = Math.round(this.cfg[key] * 100) / 100; }; this.cfgUi = sync; return h("label", { class: "mrng" }, h("span", {}, label), inp, out); };
      const sz = this.size();
      kids.push(sec("Brush", sel, row(rg("Size", "radius", 0.01 * sz, 0.8 * sz, 0.005 * sz)), row(rg("Strength", "strength", 0.05, 1, 0.05)),
        row(h("label", { class: "mrng" }, h("span", {}, "Edge"), h("select", { onchange: e => { this.cfg.falloff = e.target.value; } }, [["smooth", "Soft"], ["linear", "Linear"], ["sharp", "Sharp"], ["constant", "Flat"]].map(([k, n]) => h("option", { value: k, selected: k === this.cfg.falloff }, n))))),
        row(rg("More detail", "detail", 0, 1, 0.05)), h("div", { class: "mhint" }, "More detail adds small triangles under the brush as you paint (0 = off). Ctrl inverts, Shift smooths, [ ] changes size.")));
      kids.push(sec("Mirror", row(...["X", "Y", "Z"].map((a, i) => h("label", { class: "mchk" }, h("input", { type: "checkbox", checked: this.cfg.sym[i], onchange: e => { this.cfg.sym[i] = e.target.checked; } }), h("span", {}, a))))));
      kids.push(sec("Whole shape", row(b("Add triangles", "Subdivide the shape so there is more to sculpt", () => this.edit(() => { if (this.m.f.some(f => f.length !== 3)) { ME.cutIntoTriangles(this.m); } this.sculptSubdivide(); }, "subdiv")), b("Smooth all", "Relax the whole surface", () => this.edit(() => ME.smoothVerts(this.m, null, 0.5, 3), "smooth"))), row(b("Fewer triangles", "Reduce the number of triangles to a half", () => this.edit(() => ME.decimate(this.m, 0.5), "decimate")))));
    }
    kids.push(h("div", { class: "mstat" }, h("span", { class: "mstat-t" }, "")));
    this.box = h("div", { class: "mdl", role: "toolbar", "aria-label": "Modelling tools" }, ...kids); host.append(this.box); this.statEl = this.box.querySelector(".mstat-t"); this.stats();
  }

  // ------------------------------------------------------------ more Blender-style tools
  edgesOfSelection() { this.updateSelEdges(); return [...this.sel.e]; }
  bevel() {
    const keys = this.edgesOfSelection(); if (!keys.length) { this.c.toast("Pick edges, points or faces first, then Bevel."); return; }
    const w = this.cfg.bevel * this.size(), r = this.edit(() => ME.bevelEdges(this.m, keys, w, this.cfg.bevelSeg, this.cfg.bevelRound), "bevel");
    this.sel = { k: "f", v: new Set(), e: new Set(), f: new Set(r.f) }; this.rebuild(); this.ui();
  }
  bridge() {
    const keys = this.edgesOfSelection(); const r = this.edit(() => ME.bridgeLoops(this.m, keys), "bridge");
    if (r.error) { this.c.toast(r.error); return; } this.sel = { k: "f", v: new Set(), e: new Set(), f: new Set(r.f) }; this.rebuild(); this.ui();
  }
  spin() {
    const keys = this.edgesOfSelection(); if (!keys.length) { this.c.toast("Pick the edges of a profile first, then Spin."); return; }
    const vs = [...this.selVerts()]; let c = [0, 0, 0]; if (this.cfg.spinAround === "selection") { vs.forEach(v => { c[0] += this.m.v[v * 3] / vs.length; c[1] += this.m.v[v * 3 + 1] / vs.length; c[2] += this.m.v[v * 3 + 2] / vs.length; }); }
    const r = this.edit(() => ME.spin(this.m, keys, this.cfg.spinAxis, c, this.cfg.spinAngle, this.cfg.spinSteps), "spin"); this.sel = { k: "f", v: new Set(), e: new Set(), f: new Set(r.f) }; this.rebuild(); this.ui();
  }
  fatten(sign) { const vs = this.sel.k && this.count() ? [...this.selVerts()] : [...Array(ME.vcount(this.m)).keys()]; this.edit(() => ME.shrinkFatten(this.m, vs, sign * this.cfg.fatten * this.size()), "fatten"); }
  separate() {
    if (this.sel.k !== "f" || !this.sel.f.size) { this.c.toast("Pick faces (press 3), then Separate."); return; }
    const faces = [...this.sel.f]; if (faces.length >= this.m.f.length) { this.c.toast("That is the whole shape. Pick some of the faces."); return; }
    let part; this.edit(() => { part = ME.separateFaces(this.m, faces); }, "separate"); this.sel.f.clear(); this.c.addMeshObject(this.o.name + " part", part, this.o); this.rebuild(); this.ui();
  }
  duplicate() {
    if (this.sel.k !== "f" || !this.sel.f.size) { this.c.toast("Pick faces (press 3), then Duplicate."); return; }
    const faces = [...this.sel.f], r = this.edit(() => ME.duplicateFaces(this.m, faces), "duplicate"); this.sel.f = new Set(r.f); this.setToolMode("translate"); this.rebuild();
  }
  remeshAll() { this.edit(() => ME.remesh(this.m, this.cfg.remeshRes), "remesh"); this.sel = { k: this.sel.k, v: new Set(), e: new Set(), f: new Set() }; this.rebuild(); this.c.toast("Rebuilt with even faces: " + this.m.f.length + "."); }
  cleanUp() { const n = this.m.f.length; this.edit(() => { this.m.cr = {}; ME.cleanup(this.m, 1e-4 * this.size()); }, "cleanup"); this.sel = { k: this.sel.k, v: new Set(), e: new Set(), f: new Set() }; this.rebuild(); this.c.toast("Cleaned up: " + n + " faces became " + this.m.f.length + "."); }
  knifeTool(on) { this.tool = on ? "knife" : null; this.rebuild(); this.ui(); if (on) this.c.toast("Knife: drag a line across the shape to cut along it."); }
  knifeCut(d, e) {
    const a = this.rayAt({ clientX: d.x, clientY: d.y }).ray, b = this.rayAt(e).ray, inv = new THREE.Matrix4().copy(this.g.matrixWorld).invert();
    const o = a.origin.clone().applyMatrix4(inv), pa = a.origin.clone().add(a.direction).applyMatrix4(inv).sub(o), pb = b.origin.clone().add(b.direction).applyMatrix4(inv).sub(o);
    const n = pa.clone().cross(pb); if (n.length() < 1e-9) return; n.normalize();
    const r = this.edit(() => ME.knifePlane(this.m, [o.x, o.y, o.z], [n.x, n.y, n.z]), "knife"); this.sel = { k: "v", v: new Set(r.v || []), e: new Set(), f: new Set() }; this.rebuild();
  }
  mirrorEdit(axis) { /* make one half the master: copy it across, then weld the middle */
    const m = this.m; this.edit(() => { const keep = []; const n = ME.vcount(m); const side = i => m.v[i * 3 + axis]; m.f = m.f.filter(f => f.every(v => side(v) >= -1e-6)); ME.compact(m); ME.mirror(m, axis); ME.removeDoubles(m, 1e-5 * this.size()); ME.recalcNormals(m); }, "symmetrize"); this.rebuild();
  }
  // ------------------------------------------------------------ UVs, seams, vertex colours
  markSeam(on) {
    const keys = this.edgesOfSelection(); if (!keys.length) { this.c.toast("Pick edges first (press 2), then mark them as seams."); return; }
    this.m.seams = (this.m.seams || []).filter(k => !keys.includes(k)); if (on) this.m.seams.push(...keys); this.c.commit("seam"); this.rebuild();
  }
  unwrapNow(method) {
    this.edit(() => { this.m.uv = null; UVT.unwrap(this.m, method, { seams: this.m.seams || [] }); }, "unwrap"); if (this.uvEd) this.uvEd.draw(); this.c.toast("UVs made. Turn on Checker to check them.");
  }
  openUV() { if (!this.uvEd) this.uvEd = new UVEditor(this); else this.uvEd.draw(); }
  toggleChecker() { this.m.checker = !this.m.checker; this.touch("checker"); this.ui(); }
  clearUV() { this.edit(() => { this.m.uv = null; }, "uv clear"); if (this.uvEd) this.uvEd.draw(); }
  // ------------------------------------------------------------ rigging: bones, skin weights and clips
  get rig() { if (!this.m.rig) this.m.rig = { bones: [], clips: [], rev: 1 }; return this.m.rig; }
  rigTouch(tag, quiet) { this.rig.rev = nextRev(); this.m.rev = nextRev(); this.stage.updateNode(this.g, this.o); this.stage.dirty = true; if (!quiet) this.c.commit(tag || "rig"); this.rebuild(); this.ui(); }
  bone() { return this.rig.bones[this.rigSel]; }
  proj(p) { const r = this.rect(), v = new THREE.Vector3(p[0], p[1], p[2]); this.g.localToWorld(v); v.project(this.stage.camera); return [(v.x + 1) / 2 * r.width, (1 - v.y) / 2 * r.height, v.z]; }
  bodyPoint(e) { // the middle of the body behind the mouse: halfway between where the ray enters and leaves the shape
    this.cage.updateMatrixWorld(true); const rc = this.rayAt(e), hits = rc.intersectObject(this.cage, false); if (!hits.length) return null;
    const a = hits[0].point.clone(), b = hits.length > 1 ? hits[hits.length - 1].point.clone() : a.clone().addScaledVector(rc.ray.direction, 0.05 * this.size()); const mid = a.add(b).multiplyScalar(0.5); this.g.worldToLocal(mid); return [mid.x, mid.y, mid.z];
  }
  descendants(i) { const out = [i], bs = this.rig.bones; for (let k = 0; k < out.length; k++) bs.forEach((b, j) => { if (b.parent === out[k] && !out.includes(j)) out.push(j); }); return out; }
  uniqueName(base) { const names = new Set(this.rig.bones.map(b => b.name)); let n = this.rig.bones.length + 1, name = base || "Bone_" + n; while (names.has(name)) name = (base || "Bone") + "_" + (++n); return name; }
  addBone(head, tail, parent, name) { const bs = this.rig.bones; bs.push({ name: this.uniqueName(name), parent: parent == null ? -1 : parent, head, tail }); this.rigSel = bs.length - 1; this.rigTouch("add bone"); }
  deleteBone() {
    const i = this.rigSel, bs = this.rig.bones; if (i == null || !bs[i]) { this.c.toast("Pick a bone first."); return; } const par = bs[i].parent, nm = bs[i].name;
    bs.splice(i, 1); bs.forEach(b => { if (b.parent === i) b.parent = par; else if (b.parent > i) b.parent--; }); this.dropBoneRefs(nm, i); this.rigSel = Math.min(i, bs.length - 1); if (this.rigSel < 0) this.rigSel = null; this.rigTouch("delete bone");
  }
  dropBoneRefs(name, idx) { if (this.m.w) this.m.w = this.m.w.map(w => { if (!w) return w; const out = []; for (let k = 0; k < w.length; k += 2) { if (w[k] === idx) continue; out.push(w[k] > idx ? w[k] - 1 : w[k], w[k + 1]); } const s = out.reduce((a, x, k) => k % 2 ? a + x : a, 0) || 1; return out.map((x, k) => k % 2 ? x / s : x); }); (this.rig.clips || []).forEach(c => c.keys.forEach(k => { delete k.pose[name]; })); }
  mirrorBone() {
    const b = this.bone(); if (!b) { this.c.toast("Pick a bone first."); return; } const bs = this.rig.bones, idx = this.descendants(this.rigSel), map = new Map(), flip = (p) => [-p[0], p[1], p[2]], sw = n => /_L$/.test(n) ? n.replace(/_L$/, "_R") : /_R$/.test(n) ? n.replace(/_R$/, "_L") : n + "_mirror";
    idx.forEach(i => { const o = bs[i]; const par = map.has(o.parent) ? map.get(o.parent) : (o.parent >= 0 && i !== this.rigSel ? o.parent : o.parent); bs.push({ name: this.uniqueName(sw(o.name)), parent: par, head: flip(o.head), tail: flip(o.tail) }); map.set(i, bs.length - 1); }); this.rigSel = map.get(this.rigSel); this.rigTouch("mirror bone");
  }
  rigTemplate(kind) {
    const m = this.m, bone = kind === "chain" ? RT.chain(...(() => { const b = ME.bounds(m); const c = [(b.lo[0] + b.hi[0]) / 2, 0, (b.lo[2] + b.hi[2]) / 2]; return [[c[0], b.lo[1], c[2]], [c[0], b.hi[1], c[2]], 6, "Bone"]; })()) : kind === "single" ? RT.chain(...(() => { const b = ME.bounds(m); const c = [(b.lo[0] + b.hi[0]) / 2, (b.lo[1] + b.hi[1]) / 2, (b.lo[2] + b.hi[2]) / 2]; return [c, [c[0], c[1] + 0.2 * this.size(), c[2]], 1, "Root"]; })()) : RT.humanoid(m, kind === "humanoidA" ? "A" : kind === "humanoidD" ? "down" : "T");
    this.rig.bones = bone; this.rigSel = 0; if (this.m.w) delete this.m.w; this.autoWeights(true); this.c.toast(bone.length + " bones added and skinned. Check the weights with Paint weights."); }
  autoWeights(quiet) { if (!this.rig.bones.length) { this.c.toast("Add bones first."); return; } this.edit(() => { RT.autoWeights(this.m, this.rig.bones, { smooth: this.cfg.wSmooth != null ? this.cfg.wSmooth : 4 }); }, "weights"); this.rig.rev = nextRev(); this.rigTouch("rig", quiet); }
  rigidWeights() { if (!this.rig.bones.length) return; this.edit(() => RT.rigidWeights(this.m, this.rig.bones), "weights"); this.rigTouch("rig"); }
  clearRig() { this.edit(() => { delete this.m.rig; delete this.m.w; }, "clear rig"); this.rigSel = null; this.o.pose = {}; this.rigTouch("clear rig"); }
  // ---- picking and moving bones
  rigDown(e) {
    if (e.button !== 0 || (this.tc && (this.tc.axis || this.tc.dragging))) return;
    if (this.cfg.rigWeights && this.rigSel != null) { const h = this.sculptHit(e); if (!h) return; this.S.orbit.enabled = false; this.stroke = { last: h.local, hit: h, weights: true }; this.weightApply(this.paintCenters(h.local), e); this.flush(); return; }
    if (this.tool === "addbone") { const p = this.bodyPoint(e); if (!p) return; this.S.orbit.enabled = false; this.bdown = { x: e.clientX, y: e.clientY, head: p }; return; }
    this.rigPick = { x: e.clientX, y: e.clientY };
  }
  rigMove(e) {
    if (this.cfg.rigWeights) { const st = this.stroke; if (!st) { this.placeRing(this.sculptHit(e)); return; } if (!(e.buttons & 1)) { this.rigUp(e); return; } const h = this.sculptHit(e); this.placeRing(h || st.hit); if (!h) return; const d = [h.local[0] - st.last[0], h.local[1] - st.last[1], h.local[2] - st.last[2]], dist = Math.hypot(...d), sp = this.cfg.radius * 0.25; if (dist < sp) return; const steps = Math.min(12, Math.ceil(dist / sp)); for (let i = 1; i <= steps; i++) { const t = i / steps; this.weightApply(this.paintCenters([st.last[0] + d[0] * t, st.last[1] + d[1] * t, st.last[2] + d[2] * t]), e); } st.last = h.local; this.flush(); }
  }
  rigUp(e) {
    if (this.stroke && this.stroke.weights) { this.stroke = null; this.S.orbit.enabled = true; this.m.rev = nextRev(); this.rig.rev = nextRev(); this.stage.updateNode(this.g, this.o); this.c.commit("weights"); this.rebuild(); return; }
    if (this.bdown) { const d = this.bdown; this.bdown = null; this.S.orbit.enabled = true; let tail = Math.hypot(e.clientX - d.x, e.clientY - d.y) > 8 ? this.bodyPoint(e) : null; if (!tail) tail = [d.head[0], d.head[1] + 0.15 * this.size(), d.head[2]]; this.addBone(d.head, tail, this.rigSel != null && this.cfg.rigChild !== false ? this.rigSel : -1); return; }
    const p = this.rigPick; this.rigPick = null; if (!p || Math.hypot(e.clientX - p.x, e.clientY - p.y) > 5) return;
    const r = this.rect(), x = e.clientX - r.left, y = e.clientY - r.top; let best = -1, bd = 14;
    this.rig.bones.forEach((b, i) => { const a = this.proj(b.head), c = this.proj(b.tail), vx = c[0] - a[0], vy = c[1] - a[1], l2 = vx * vx + vy * vy; let t = l2 > 1e-6 ? ((x - a[0]) * vx + (y - a[1]) * vy) / l2 : 0; t = Math.max(0, Math.min(1, t)); const d = Math.hypot(x - a[0] - vx * t, y - a[1] - vy * t); if (d < bd) { bd = d; best = i; } });
    if (best >= 0) { this.rigSel = best; this.rebuild(); this.ui(); }
  }
  rigDragBegin() { const bs = this.rig.bones, b = this.bone(); if (!b) return; this.rd = { orig: bs.map(x => ({ head: x.head.slice(), tail: x.tail.slice() })), start: this.pivot.position.clone(), tol: 1e-4 * this.size() }; this.moving = true; }
  rigDragMove() {
    const rd = this.rd, bs = this.rig.bones, i = this.rigSel; if (!rd || i == null) return; const d = this.pivot.position.clone().sub(rd.start), D = [d.x, d.y, d.z], add = (p, k = 1) => [p[0] + D[0] * k, p[1] + D[1] * k, p[2] + D[2] * k], near = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < rd.tol, part = this.cfg.rigPart || "head", o = rd.orig[i];
    bs.forEach((b, k) => { b.head = rd.orig[k].head.slice(); b.tail = rd.orig[k].tail.slice(); });
    if (part === "both") this.descendants(i).forEach(k => { bs[k].head = add(rd.orig[k].head); bs[k].tail = add(rd.orig[k].tail); });
    else if (part === "tail") { bs[i].tail = add(o.tail); if (this.cfg.rigConnect !== false) bs.forEach((b, k) => { if (b.parent === i && near(rd.orig[k].head, o.tail)) b.head = add(rd.orig[k].head); }); }
    else { bs[i].head = add(o.head); if (this.cfg.rigConnect !== false && bs[i].parent >= 0 && near(rd.orig[bs[i].parent].tail, o.head)) bs[bs[i].parent].tail = add(rd.orig[bs[i].parent].tail); }
    this.drawRig(true); this.stage.dirty = true;
  }
  rigDragEnd() { if (!this.rd) return; this.rd = null; this.moving = false; this.rigTouch("move bone"); }
  drawRig(live) {
    this.ov.children.slice().forEach(c => { this.ov.remove(c); c.geometry.dispose(); }); const bs = this.rig.bones, lp = [], lc = [], pp = [], pc = [];
    bs.forEach((b, i) => { const on = i === this.rigSel, col = on ? ORANGE : BLUE, par = b.parent >= 0 ? bs[b.parent] : null; const h = b.head, t = b.tail, d = [t[0] - h[0], t[1] - h[1], t[2] - h[2]], L = Math.hypot(...d) || 1, up = Math.abs(d[1] / L) < 0.9 ? [0, 1, 0] : [1, 0, 0], sx = [d[1] * up[2] - d[2] * up[1], d[2] * up[0] - d[0] * up[2], d[0] * up[1] - d[1] * up[0]], sl = Math.hypot(...sx) || 1, w = L * 0.1 / sl, sy = [d[1] * sx[2] - d[2] * sx[1], d[2] * sx[0] - d[0] * sx[2], d[0] * sx[1] - d[1] * sx[0]], yl = Math.hypot(...sy) || 1, k = 0.1 / yl;
      const mid = [h[0] + d[0] * 0.2, h[1] + d[1] * 0.2, h[2] + d[2] * 0.2], ring = [[1, 0], [0, 1], [-1, 0], [0, -1]].map(([a, c]) => [mid[0] + sx[0] * w * a + sy[0] * k * c, mid[1] + sx[1] * w * a + sy[1] * k * c, mid[2] + sx[2] * w * a + sy[2] * k * c]);
      ring.forEach((p, q) => { const n = ring[(q + 1) % 4]; lp.push(...p, ...n, ...h, ...p, ...t, ...p); for (let z = 0; z < 6; z++) lc.push(...col); }); pp.push(...h); pc.push(...(on ? ORANGE : WHITE)); pp.push(...t); pc.push(...(on ? ORANGE : BLUE)); if (par && false) lp.push(...par.tail, ...h); });
    if (lp.length) { const lg = new THREE.BufferGeometry(); lg.setAttribute("position", new THREE.Float32BufferAttribute(lp, 3)); lg.setAttribute("color", new THREE.Float32BufferAttribute(lc, 3)); const ln = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ vertexColors: true, depthTest: false, transparent: true })); ln.renderOrder = 8; ln.userData.helper = true; this.ov.add(ln);
      const pg = new THREE.BufferGeometry(); pg.setAttribute("position", new THREE.Float32BufferAttribute(pp, 3)); pg.setAttribute("color", new THREE.Float32BufferAttribute(pc, 3)); const pt = new THREE.Points(pg, new THREE.PointsMaterial({ size: 8, sizeAttenuation: false, vertexColors: true, depthTest: false, transparent: true })); pt.renderOrder = 9; pt.userData.helper = true; this.ov.add(pt); }
    const b = this.bone(); if (b && !this.cfg.rigWeights) { const part = this.cfg.rigPart || "head", p = part === "tail" ? b.tail : part === "both" ? [(b.head[0] + b.tail[0]) / 2, (b.head[1] + b.tail[1]) / 2, (b.head[2] + b.tail[2]) / 2] : b.head; if (!live || !this.moving) { this.pivot.position.set(p[0], p[1], p[2]); this.pivot.rotation.set(0, 0, 0); this.pivot.scale.set(1, 1, 1); this.pivot.updateMatrix(); this.pivot.updateMatrixWorld(true); } this.tc.setMode("translate"); this.tc.attach(this.pivot); } else if (!this.moving) this.tc.detach();
    this.stage.dirty = true;
  }
  // ---- weights
  weightApply(centers) { const m = this.m, mode = this.cfg.wmode || "add"; const n = ME.paintWeight(m, centers, this.cfg.radius, this.cfg.falloff, this.rigSel, mode, this.cfg.pstrength != null ? this.cfg.pstrength : 0.5, mode === "mix" ? 0 : 1); this.showWeights(); return n; }
  showWeights() { if (this.rigSel == null || !this.cfg.rigWeights) return; Object.defineProperty(this.m, "disp", { value: ME.weightColors(this.m, this.rigSel), configurable: true, writable: true, enumerable: false }); }
  setWeightMode(on) { this.cfg.rigWeights = on; if (on) { if (this.rigSel == null && this.rig.bones.length) this.rigSel = 0; this.showWeights(); } else delete this.m.disp; this.m.rev = nextRev(); this.stage.updateNode(this.g, this.o); this.rebuild(); this.ui(); }
  // ---- clips and posing
  clip() { return (this.rig.clips || []).find(c => c.name === this.cfg.clip) || null; }
  poseAt(c, t) {
    const ks = c.keys.slice().sort((a, b) => a.t - b.t); if (!ks.length) return {}; let a = ks[0], b = ks[ks.length - 1]; for (const k of ks) { if (k.t <= t) a = k; } for (const k of ks) { if (k.t >= t) { b = k; break; } }
    const f = b.t > a.t ? Math.max(0, Math.min(1, (t - a.t) / (b.t - a.t))) : 0, out = {}, names = new Set([...Object.keys(a.pose), ...Object.keys(b.pose)]); names.forEach(n => { const p = a.pose[n] || [0, 0, 0], q = b.pose[n] || [0, 0, 0]; out[n] = p.map((x, i) => x + (q[i] - x) * f); }); return out;
  }
  applyPose() { this.stage.refreshRig && this.g.userData.rig && this.stage.refreshRig(this.g, this.o); this.stage.dirty = true; }
  setPoseValue(name, i, v) { const p = this.o.pose = this.o.pose || {}, cur = (p[name] || [0, 0, 0]).slice(); cur[i] = v; p[name] = cur; this.o.anim.clip = ""; this.applyPose(); }
  setTimeCursor(t) { this.cfg.ct = t; const c = this.clip(); if (c) { this.o.pose = this.poseAt(c, t); this.o.anim.clip = ""; this.applyPose(); } this.ui(); }
  addClip(name, c) { const clips = this.rig.clips = this.rig.clips || []; let n = name || "clip", k = 1; while (clips.some(x => x.name === n)) n = (name || "clip") + "_" + (++k); const clip = c || { name: n, duration: 1, loop: true, keys: [] }; clip.name = n; clips.push(clip); this.cfg.clip = n; this.cfg.ct = 0; this.rigTouch("clip"); }
  presetClip(kind) { const c = RT.presetClip(kind, this.rig.bones); if (!c.keys.some(k => Object.keys(k.pose).length)) { this.c.toast("This clip is made for the person skeleton. Add one with the Person template first."); return; } this.addClip(c.name, c); }
  deleteClip() { const c = this.clip(); if (!c) return; this.rig.clips = this.rig.clips.filter(x => x !== c); this.cfg.clip = this.rig.clips[0] ? this.rig.clips[0].name : ""; this.rigTouch("clip"); }
  setKey() { const c = this.clip(); if (!c) { this.c.toast("Make a clip first."); return; } const t = Math.round((this.cfg.ct || 0) * 1000) / 1000, pose = {}; Object.keys(this.o.pose || {}).forEach(n => { const p = this.o.pose[n]; if (p && (p[0] || p[1] || p[2])) pose[n] = p.slice(); }); c.keys = c.keys.filter(k => Math.abs(k.t - t) > 1e-3); c.keys.push({ t, pose }); c.keys.sort((a, b) => a.t - b.t); c.duration = Math.max(c.duration, t); this.rigTouch("key"); }
  delKey() { const c = this.clip(); if (!c) return; const t = this.cfg.ct || 0; const n = c.keys.length; c.keys = c.keys.filter(k => Math.abs(k.t - t) > 0.02); if (c.keys.length === n) { this.c.toast("There is no key at this time."); return; } this.rigTouch("key"); }
  playClip(on) { const c = this.clip(); this.o.anim.clip = on && c ? c.name : ""; this.o.anim.loop = true; if (!on) { const cc = this.clip(); this.o.pose = cc ? this.poseAt(cc, this.cfg.ct || 0) : {}; } this.stage.sync(); this.stage.dirty = true; this.ui(); }
  rigUi(h, b, row, sec) {
    const rig = this.rig, bs = rig.bones, sel = this.bone(), sz = this.size(), r3 = x => Math.round(x * 1000) / 1000;
    const fld = (label, get, set, min, max, step, title) => h("label", { class: "mnum", title: title || label }, h("span", {}, label), h("input", { type: "number", min, max, step, value: get(), onchange: e => { const v = parseFloat(e.target.value); if (isFinite(v)) set(v); } }));
    const rgi = (label, get, set, min, max, step) => { const out = h("output", {}, ""), inp = h("input", { type: "range", min, max, step, value: get() }); out.textContent = Math.round(get() * 100) / 100; inp.oninput = () => { set(parseFloat(inp.value)); out.textContent = Math.round(parseFloat(inp.value) * 100) / 100; }; return h("label", { class: "mrng" }, h("span", {}, label), inp, out); };
    const out = [];
    out.push(sec("Skeleton", row(b("Person", "Add a person skeleton (arms out, T pose) and skin the shape to it", () => this.rigTemplate("humanoid")), b("Person (A)", "Arms slightly down", () => this.rigTemplate("humanoidA")), b("Arms down", "Arms at the sides", () => this.rigTemplate("humanoidD"))),
      row(b("Chain", "A line of bones from bottom to top: tails, ropes, tentacles", () => this.rigTemplate("chain")), b("One bone", "A single bone in the middle", () => this.rigTemplate("single")), b("Clear rig", "Remove bones, weights and clips", () => this.clearRig())),
      row(b("Add bone", "Drag on the shape from where a bone starts to where it ends. It joins the picked bone.", () => { this.tool = this.tool === "addbone" ? null : "addbone"; this.cfg.rigWeights = false; delete this.m.disp; this.rebuild(); this.ui(); }, this.tool === "addbone"), b("Delete bone", "Remove the picked bone", () => this.deleteBone()), b("Mirror bone", "Copy the picked bone (and its children) to the other side", () => this.mirrorBone())),
      h("div", { class: "mhint" }, bs.length ? bs.length + " bones. Click a bone to pick it, then move it with the handle." : "Pick a template, or use Add bone and drag on the shape.")));
    if (sel) {
      const rr = (p, a) => [fld("x", () => r3(sel[p][0]), v => { sel[p][0] = v; this.rigTouch("bone"); }, -999, 999, 0.01), fld("y", () => r3(sel[p][1]), v => { sel[p][1] = v; this.rigTouch("bone"); }, -999, 999, 0.01), fld("z", () => r3(sel[p][2]), v => { sel[p][2] = v; this.rigTouch("bone"); }, -999, 999, 0.01)];
      out.push(sec("Bone: " + sel.name, row(h("input", { type: "text", value: sel.name, title: "Bone name", onchange: e => { const old = sel.name, n = e.target.value.replace(/[^A-Za-z0-9_]/g, "_") || old; if (bs.some(x => x !== sel && x.name === n)) { this.c.toast("That name is used."); return; } sel.name = n; (rig.clips || []).forEach(c => c.keys.forEach(k => { if (k.pose[old]) { k.pose[n] = k.pose[old]; delete k.pose[old]; } })); if (this.o.pose && this.o.pose[old]) { this.o.pose[n] = this.o.pose[old]; delete this.o.pose[old]; } this.rigTouch("bone"); } })),
        row(h("label", { class: "mrng" }, h("span", {}, "Parent"), h("select", { onchange: e => { const p = +e.target.value; if (p === this.rigSel || this.descendants(this.rigSel).includes(p)) { this.c.toast("A bone cannot be its own child."); return; } sel.parent = p; this.rigTouch("bone"); } }, [h("option", { value: -1 }, "(none)"), ...bs.map((x, i) => h("option", { value: i, selected: i === sel.parent }, x.name))].filter((_, i) => i === 0 || i - 1 !== this.rigSel)))),
        row(b("Move start", "The handle moves the start of the bone", () => { this.cfg.rigPart = "head"; this.rebuild(); this.ui(); }, (this.cfg.rigPart || "head") === "head"), b("Move end", "The handle moves the end of the bone", () => { this.cfg.rigPart = "tail"; this.rebuild(); this.ui(); }, this.cfg.rigPart === "tail"), b("Move all", "Move the bone and everything attached below it", () => { this.cfg.rigPart = "both"; this.rebuild(); this.ui(); }, this.cfg.rigPart === "both")),
        h("div", { class: "mhint" }, "Start"), row(...rr("head")), h("div", { class: "mhint" }, "End"), row(...rr("tail"))));
    }
    out.push(sec("Skin weights", row(b("Auto weights", "Work out how much each bone moves each point", () => this.autoWeights()), b("Rigid", "Every point follows only its nearest bone", () => this.rigidWeights()), fld("Smooth", () => this.cfg.wSmooth != null ? this.cfg.wSmooth : 4, v => { this.cfg.wSmooth = v; }, 0, 20, 1, "How much the weights are blended over the surface")),
      row(b(this.cfg.rigWeights ? "Done painting" : "Paint weights", "Paint how strongly the picked bone moves the shape (blue none, red full)", () => this.setWeightMode(!this.cfg.rigWeights), !!this.cfg.rigWeights)),
      ...(this.cfg.rigWeights ? [row(h("select", { onchange: e => { this.cfg.wmode = e.target.value; } }, [["add", "Add"], ["subtract", "Remove"], ["smooth", "Smooth"], ["mix", "Set to zero"]].map(([k, n]) => h("option", { value: k, selected: k === (this.cfg.wmode || "add") }, n)))), row(rgi("Size", () => this.cfg.radius, v => { this.cfg.radius = v; }, 0.01 * sz, 0.8 * sz, 0.005 * sz)), row(rgi("Strength", () => this.cfg.pstrength != null ? this.cfg.pstrength : 0.5, v => { this.cfg.pstrength = v; }, 0.05, 1, 0.05)), h("div", { class: "mhint" }, "Pick a bone, then paint where it should move the shape. Mirror options work too.")] : [])));
    const clips = rig.clips || [], c = this.clip(), dur = c ? c.duration : 1, ct = this.cfg.ct || 0;
    if (!c && clips.length) this.cfg.clip = clips[0].name;
    out.push(sec("Animation", row(h("select", { onchange: e => { this.cfg.clip = e.target.value; this.cfg.ct = 0; this.setTimeCursor(0); } }, clips.length ? clips.map(x => h("option", { value: x.name, selected: x.name === this.cfg.clip }, x.name)) : [h("option", {}, "(no clips)")]), b("New", "A new empty clip", () => this.addClip()), b("Delete", "Remove this clip", () => this.deleteClip())),
      row(h("select", { id: "mpre" }, ["idle", "walk", "run", "wave", "jump"].map(k => h("option", { value: k }, k))), b("Add ready-made", "Walk, run, idle, wave and jump for the person skeleton", () => this.presetClip(document.getElementById("mpre").value))),
      ...(this.clip() ? [row(fld("Length (s)", () => this.clip().duration, v => { this.clip().duration = Math.max(0.1, v); this.rigTouch("clip"); }, 0.1, 60, 0.1), h("label", { class: "mchk" }, h("input", { type: "checkbox", checked: this.clip().loop !== false, onchange: e => { this.clip().loop = e.target.checked; this.rigTouch("clip"); } }), h("span", {}, "Repeat"))),
        row(rgi("Time", () => this.cfg.ct || 0, v => { this.cfg.ct = v; const cc = this.clip(); if (cc) { this.o.pose = this.poseAt(cc, v); this.o.anim.clip = ""; this.applyPose(); } }, 0, dur, 0.01)),
        row(b("Set key", "Store the current pose at this time", () => this.setKey()), b("Delete key", "Remove the key at this time", () => this.delKey()), b(this.o.anim && this.o.anim.clip ? "Stop" : "Play", "Preview the clip", () => this.playClip(!(this.o.anim && this.o.anim.clip)))),
        row(...this.clip().keys.map(k => h("button", { class: "mbtn", title: "Go to this key", onclick: () => this.setTimeCursor(k.t) }, k.t.toFixed(2))))] : []),
      ...(sel ? [h("div", { class: "mhint" }, "Pose: turn " + sel.name), row(...["X", "Y", "Z"].map((a, i) => rgi(a, () => ((this.o.pose || {})[sel.name] || [0, 0, 0])[i], v => this.setPoseValue(sel.name, i, v), -180, 180, 1)))] : []),
      h("div", { class: "mhint" }, "Turn bones, move the time, press Set key. Clips show up in the Rig tab for the Player.")));
    return out;
  }
  // ------------------------------------------------------------ vertex painting
  hex(c) { const v = parseInt((c || "#ff5533").slice(1), 16); return [(v >> 16 & 255) / 255, (v >> 8 & 255) / 255, (v & 255) / 255]; }
  paintUi(h, b, row, sec) {
    const rg = (label, key, min, max, step, scale) => { const out = h("output", {}, ""), inp = h("input", { type: "range", min, max, step }); const sync = () => { inp.value = this.cfg[key]; out.textContent = Math.round(this.cfg[key] * 100) / 100; }; sync(); inp.oninput = () => { this.cfg[key] = parseFloat(inp.value); out.textContent = Math.round(this.cfg[key] * 100) / 100; }; return h("label", { class: "mrng" }, h("span", {}, label), inp, out); };
    const sz = this.size(), modes = [["mix", "Paint"], ["add", "Add"], ["subtract", "Subtract"], ["multiply", "Multiply"], ["lighten", "Lighten"], ["darken", "Darken"], ["blur", "Blur"], ["erase", "Erase to white"]];
    const colorIn = h("input", { type: "color", value: this.cfg.paintColor || "#ff5533", title: "Brush colour", oninput: e => { this.cfg.paintColor = e.target.value; } });
    const out = [sec("Colour", row(colorIn, h("select", { onchange: e => { this.cfg.paintMode = e.target.value; } }, modes.map(([k, n]) => h("option", { value: k, selected: k === (this.cfg.paintMode || "mix") }, n)))),
      row(rg("Size", "radius", 0.01 * sz, 0.8 * sz, 0.005 * sz)), row(rg("Strength", "pstrength", 0.05, 1, 0.05)),
      row(h("label", { class: "mrng" }, h("span", {}, "Edge"), h("select", { onchange: e => { this.cfg.falloff = e.target.value; } }, [["smooth", "Soft"], ["linear", "Linear"], ["sharp", "Sharp"], ["constant", "Flat"]].map(([k, n]) => h("option", { value: k, selected: k === this.cfg.falloff }, n))))),
      h("div", { class: "mhint" }, "Drag on the shape. Colours sit on the points, so a shape with more points holds finer paint. [ ] changes size.")),
      sec("Whole shape", row(b("Fill", "Paint every point with the colour", () => this.paintFill()), b("Clear", "Remove all painted colour", () => this.paintClear()), b("Blur all", "Soften the colours", () => this.paintBlurAll())),
        row(b("Subdivide", "Add points so there is more to paint on", () => this.edit(() => ME.subdivide(this.m, null), "subdivide"))), h("div", { class: "mhint" }, "Painted colour shows in the game too, on top of the material colour.")),
      sec("Mirror", row(...["X", "Y", "Z"].map((a, i) => h("label", { class: "mchk" }, h("input", { type: "checkbox", checked: this.cfg.sym[i], onchange: e => { this.cfg.sym[i] = e.target.checked; } }), h("span", {}, a)))))];
    return out;
  }
  paintCenters(local) { const cs = [local]; this.cfg.sym.forEach((on, ax) => { if (!on) return; const n = cs.length; for (let i = 0; i < n; i++) { const c = cs[i].slice(); c[ax] = -c[ax]; cs.push(c); } }); return cs; }
  paintApply(centers) { const mode = this.cfg.paintMode || "mix"; return ME.paintColor(this.m, centers, this.cfg.radius, this.cfg.falloff, this.hex(this.cfg.paintColor), mode, this.cfg.pstrength != null ? this.cfg.pstrength : 0.5); }
  paintDown(e) { const h = this.sculptHit(e); if (!h) return; this.S.orbit.enabled = false; this.stroke = { last: h.local, hit: h, paint: true }; this.paintApply(this.paintCenters(h.local)); this.flush(); }
  paintMove(e) {
    const st = this.stroke; if (!st) { this.placeRing(this.sculptHit(e)); return; } if (!(e.buttons & 1)) { this.paintUp(e); return; }
    const h = this.sculptHit(e); this.placeRing(h || st.hit); if (!h) return; const d = [h.local[0] - st.last[0], h.local[1] - st.last[1], h.local[2] - st.last[2]], dist = Math.hypot(...d), sp = this.cfg.radius * 0.25;
    if (dist < sp) return; const steps = Math.min(12, Math.ceil(dist / sp)); for (let i = 1; i <= steps; i++) { const t = i / steps; this.paintApply(this.paintCenters([st.last[0] + d[0] * t, st.last[1] + d[1] * t, st.last[2] + d[2] * t])); } st.last = h.local; this.flush();
  }
  paintUp() { if (!this.stroke) return; this.stroke = null; this.S.orbit.enabled = true; this.m.rev = nextRev(); this.stage.updateNode(this.g, this.o); this.c.commit("paint"); this.rebuild(); }
  paintFill() { this.edit(() => ME.fillColor(this.m, this.hex(this.cfg.paintColor)), "paint fill"); }
  paintClear() { this.edit(() => { delete this.m.col; }, "paint clear"); }
  paintBlurAll() { this.edit(() => { const all = [this.m.v.length ? [0, 0, 0] : [0, 0, 0]]; ME.paintColor(this.m, all, 1e9, "constant", [1, 1, 1], "blur", 0.6); }, "paint blur"); }
  sculptSubdivide() { const m = this.m, tri = m.f.every(f => f.length === 3); if (!tri) ME.cutIntoTriangles(m); const e = ME.edgeMap(m), mids = new Map(); e.forEach((r, k) => { mids.set(k, m.v.length / 3); m.v.push((m.v[r.a * 3] + m.v[r.b * 3]) / 2, (m.v[r.a * 3 + 1] + m.v[r.b * 3 + 1]) / 2, (m.v[r.a * 3 + 2] + m.v[r.b * 3 + 2]) / 2); }); const nf = []; m.f.forEach(f => { const a = mids.get(ME.ekey(f[0], f[1])), b = mids.get(ME.ekey(f[1], f[2])), c = mids.get(ME.ekey(f[2], f[0])); nf.push([f[0], a, c], [f[1], b, a], [f[2], c, b], [a, b, c]); }); m.f = nf; m.cr = {}; this.sc && this.sc.touch(); }
  switchMode(mode) { if (this.mode === mode) return; this.mode = mode; this.tool = null; this.sc = mode === "sculpt" ? new Sculpt(this.m) : null; this.ring.visible = false; if (mode !== "edit") { this.tc.detach(); } if (this.m.disp) { delete this.m.disp; this.cfg.rigWeights = false; this.m.rev = nextRev(); this.stage.updateNode(this.g, this.o); } if (mode === "rig" && !this.m.rig) { this.m.rig = { bones: [], clips: [], rev: 1 }; } this.rebuild(); this.ui(); }
}
// ------------------------------------------------------------ whole-object tools (used from the inspector)
function worldMesh(o) { const base = o.type === "mesh" && o.mesh ? o.mesh : ME.fromPrimitive(o.type), ev = ME.evaluate(base), M = matrixOf(o), v = new THREE.Vector3(), out = { v: [], f: ev.f.map(f => f.slice()), cr: {} }; for (let i = 0; i < ev.v.length; i += 3) { v.set(ev.v[i], ev.v[i + 1], ev.v[i + 2]).applyMatrix4(M); out.v.push(v.x, v.y, v.z); } if (M.determinant() < 0) out.f.forEach(f => f.reverse()); return out; }
/** A op B, both in the scene; the result replaces A (in A's own space). op: union | subtract | intersect */
export function booleanOp(a, b, op) {
  const r = boolean(worldMesh(a), worldMesh(b), op), inv = matrixOf(a).invert(), v = new THREE.Vector3(); for (let i = 0; i < r.v.length; i += 3) { v.set(r.v[i], r.v[i + 1], r.v[i + 2]).applyMatrix4(inv); r.v[i] = v.x; r.v[i + 1] = v.y; r.v[i + 2] = v.z; }
  if (matrixOf(a).determinant() < 0) r.f.forEach(f => f.reverse());
  const keep = a.mesh || null; const nm = ME.newMeshData(r); ME.cleanup(nm, 1e-4); a.mesh = Object.assign(nm, { smooth: keep ? keep.smooth : 35 }); a.mesh.rev = nextRev(); a.type = "mesh"; return a.mesh;
}
export function applyScale(o) { const m = toMesh(o), s = o.scale; for (let i = 0; i < m.v.length; i += 3) { m.v[i] *= s[0]; m.v[i + 1] *= s[1]; m.v[i + 2] *= s[2]; } if (s[0] * s[1] * s[2] < 0) m.f.forEach(f => f.reverse()); o.scale = [1, 1, 1]; m.rev = nextRev(); }
export function originToCenter(o) {
  const m = toMesh(o), b = ME.bounds(m), c = b.lo.map((x, i) => (x + b.hi[i]) / 2), q = new THREE.Quaternion().setFromEuler(new THREE.Euler(o.rotation[0] * DEG, o.rotation[1] * DEG, o.rotation[2] * DEG, "XYZ")), d = new THREE.Vector3(c[0] * o.scale[0], c[1] * o.scale[1], c[2] * o.scale[2]).applyQuaternion(q);
  for (let i = 0; i < m.v.length; i += 3) { m.v[i] -= c[0]; m.v[i + 1] -= c[1]; m.v[i + 2] -= c[2]; } o.position = [o.position[0] + d.x, o.position[1] + d.y, o.position[2] + d.z]; m.rev = nextRev();
}
export function exportOBJ(o) {
  const ev = ME.evaluate(o.type === "mesh" ? o.mesh : ME.fromPrimitive(o.type)), lines = ["# HumanLang Play", "o " + o.name.replace(/\s+/g, "_")]; for (let i = 0; i < ev.v.length; i += 3) lines.push("v " + ev.v[i].toFixed(5) + " " + ev.v[i + 1].toFixed(5) + " " + ev.v[i + 2].toFixed(5)); ev.f.forEach(f => lines.push("f " + f.map(i => i + 1).join(" "))); return lines.join("\n") + "\n";
}
