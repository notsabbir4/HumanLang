// Blender-style controls for the 3D view: middle-mouse orbit/pan/zoom, numpad views, orthographic view,
// an axis gizmo you can click, and G / R / S with X Y Z axis locks and typed numbers.
import * as THREE from "three";

const DEG = Math.PI / 180;
const VIEWS = { front: [0, 0, 1], back: [0, 0, -1], right: [1, 0, 0], left: [-1, 0, 0], top: [0, 1, 0.0001], bottom: [0, -1, 0.0001] };
const AXV = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1) };
const AXC = { x: "#ff4d5a", y: "#7bd84a", z: "#4d8dff" };

export function installBlenderNav(S, H) {
  const el = document.getElementById("stage"); if (!el) return; if (el._bn) { el._bn(); return; }
  const st = () => S.stage, cam = () => S.stage.editCam;
  let altDown = false;
  S.navMode = (() => { try { return localStorage.getItem("hl-nav") || "blender"; } catch (e) { return "blender"; } })();

  // ---------------------------------------------------------------- mouse buttons
  function applyNav() {
    const o = S.orbit; if (!o) return;
    const B = THREE.MOUSE, blender = S.navMode === "blender";
    o.mouseButtons = blender ? { LEFT: altDown ? B.ROTATE : -1, MIDDLE: B.ROTATE, RIGHT: -1 } : { LEFT: B.ROTATE, MIDDLE: B.ROTATE, RIGHT: B.PAN };
    o.zoomToCursor = blender; o.maxPolarAngle = blender ? Math.PI : Math.PI * 0.499; o.minDistance = 0.02; o.maxDistance = 3000;
    const hint = document.getElementById("hint");
    if (hint) hint.innerHTML = blender
      ? "Middle-drag: orbit &middot; Shift+middle-drag: pan &middot; Wheel: zoom &middot; G / R / S: move, rotate, scale (then X Y Z or a number) &middot; Numpad 1 3 7: views &middot; Tab: edit"
      : "Drag: look around &middot; Right-drag or Shift-drag: slide &middot; Wheel: zoom &middot; Click: select &middot; G / R / S: move, rotate, scale";
  }
  S.applyNav = applyNav;
  S.setNavMode = m => { S.navMode = m; try { localStorage.setItem("hl-nav", m); } catch (e) { } applyNav(); H.toast(m === "blender" ? "Blender controls: middle mouse to orbit." : "Easy controls: drag to look around."); };
  window.addEventListener("keydown", e => { if (e.key === "Alt" && !altDown) { altDown = true; applyNav(); } });
  window.addEventListener("keyup", e => { if (e.key === "Alt") { altDown = false; applyNav(); } });
  window.addEventListener("blur", () => { altDown = false; applyNav(); });

  // Ctrl + middle-drag zooms (the orbit controls would pan)
  el.addEventListener("pointerdown", e => {
    if (!S.orbit || S.navMode !== "blender") return;
    if (e.button === 1 && e.ctrlKey) {
      e.stopPropagation(); e.preventDefault(); let y = e.clientY;
      const mv = ev => { const k = Math.exp((ev.clientY - y) * 0.01); y = ev.clientY; dolly(k); };
      const up = () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); };
      window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up);
    } else if (e.button === 1 || (e.button === 0 && e.altKey)) { if (S.ortho && S.orthoAuto) exitOrtho(); }
  }, true);
  el.addEventListener("auxclick", e => { if (e.button === 1) e.preventDefault(); });
  el.addEventListener("mousedown", e => { if (e.button === 1) e.preventDefault(); });
  function dolly(k) {
    const c = cam(), t = S.orbit.target, d = c.position.clone().sub(t);
    const len = Math.min(3000, Math.max(0.02, d.length() * k)); c.position.copy(t).add(d.setLength(len)); S.orbit.update(); st().invalidate();
  }
  function pan(dx, dy) {
    const c = cam(), t = S.orbit.target, d = c.position.distanceTo(t), h = el.clientHeight || 600;
    const f = (c.fov >= 1 ? 2 * Math.tan(c.fov * DEG / 2) * d : 1) / h;
    const r = new THREE.Vector3().setFromMatrixColumn(c.matrix, 0), u = new THREE.Vector3().setFromMatrixColumn(c.matrix, 1);
    const m = r.multiplyScalar(-dx * f).add(u.multiplyScalar(dy * f)); c.position.add(m); t.add(m); S.orbit.update(); st().invalidate();
  }

  // ---------------------------------------------------------------- views, orthographic
  const orthoDist = d => d * Math.tan(S._fov0 * DEG / 2) / Math.tan(0.5 * DEG);
  function enterOrtho(auto) {
    if (S.ortho) return; const c = cam(), t = S.orbit.target, d = c.position.distanceTo(t);
    S._fov0 = c.fov; S._far0 = c.far; const dir = c.position.clone().sub(t).normalize();
    c.fov = 1; c.far = Math.max(c.far, orthoDist(d) * 4); c.position.copy(t).add(dir.multiplyScalar(orthoDist(d))); c.updateProjectionMatrix();
    S.ortho = true; S.orthoAuto = !!auto; S.orbit.minDistance = 0.5; S.orbit.maxDistance = 60000; S.orbit.update(); st().invalidate(); drawGizmo(); label();
  }
  function exitOrtho() {
    if (!S.ortho) return; const c = cam(), t = S.orbit.target, d = c.position.distanceTo(t), dir = c.position.clone().sub(t).normalize();
    const nd = d / (Math.tan(S._fov0 * DEG / 2) / Math.tan(0.5 * DEG));
    c.fov = S._fov0; c.far = S._far0; c.position.copy(t).add(dir.multiplyScalar(nd)); c.updateProjectionMatrix();
    S.ortho = false; S.orbit.minDistance = 0.02; S.orbit.maxDistance = 3000; S.orbit.update(); st().invalidate(); drawGizmo(); label();
  }
  function toggleOrtho() { S.ortho ? exitOrtho() : enterOrtho(false); }
  function goView(name) {
    const c = cam(), t = S.orbit.target, v = VIEWS[name]; if (!v) return;
    leaveCamView();
    const d = S.ortho ? c.position.distanceTo(t) : Math.max(0.5, c.position.distanceTo(t));
    c.position.copy(t).add(new THREE.Vector3(...v).normalize().multiplyScalar(d)); S.orbit.update();
    S.viewName = name[0].toUpperCase() + name.slice(1); if (!S.ortho) enterOrtho(true); else S.orthoAuto = true;
    st().invalidate(); drawGizmo(); label();
  }
  function leaveCamView() { if (S.camView) { S.camView = false; const b = document.getElementById("b-camview"); b && b.classList.remove("on"); st().useEditCamera(); } }
  function orbitStep(az, pol) {
    if (S.ortho && S.orthoAuto) exitOrtho();
    const c = cam(), t = S.orbit.target, off = c.position.clone().sub(t), sp = new THREE.Spherical().setFromVector3(off);
    sp.theta += az * DEG; sp.phi = Math.min(Math.PI - 0.001, Math.max(0.001, sp.phi + pol * DEG)); off.setFromSpherical(sp); c.position.copy(t).add(off); S.orbit.update(); st().invalidate(); drawGizmo();
  }
  function label() { const b = document.getElementById("bn-label"); if (b) b.textContent = (S.ortho ? "Orthographic " : "Perspective ") + (S.viewName && S.ortho ? S.viewName : "").trim(); }

  // ---------------------------------------------------------------- the axis gizmo + hand / zoom buttons
  const wrap = document.createElement("div"); wrap.className = "bn-gizmo";
  wrap.innerHTML = '<canvas width="168" height="168" class="bn-cv" title="Click an axis to look along it. Drag to orbit."></canvas>' +
    '<div class="bn-btns"><button type="button" class="bn-b" data-b="pan" title="Drag here to slide the view">&#9995;</button><button type="button" class="bn-b" data-b="zoom" title="Drag here to zoom">&#128269;</button><button type="button" class="bn-b" data-b="ortho" title="Perspective / Orthographic (Numpad 5)">&#9638;</button><button type="button" class="bn-b" data-b="cam" title="Camera view (Numpad 0)">&#127909;</button></div>' +
    '<div id="bn-label" class="bn-label"></div>';
  el.parentNode.appendChild(wrap);
  const cv = wrap.querySelector("canvas"), g2 = cv.getContext("2d"), hits = [];
  function drawGizmo() {
    if (!S.stage) return; const c = cam(), q = c.quaternion.clone().invert(); g2.clearRect(0, 0, 168, 168);
    const items = [];
    for (const [k, v] of Object.entries(AXV)) { for (const s of [1, -1]) { const p = v.clone().multiplyScalar(s).applyQuaternion(q); items.push({ k, s, x: 84 + p.x * 52, y: 84 - p.y * 52, z: p.z }); } }
    items.sort((a, b) => a.z - b.z); hits.length = 0;
    for (const it of items) {
      if (it.s > 0) { g2.strokeStyle = AXC[it.k]; g2.lineWidth = 3; g2.beginPath(); g2.moveTo(84, 84); g2.lineTo(it.x, it.y); g2.stroke(); }
      g2.beginPath(); g2.arc(it.x, it.y, it.s > 0 ? 14 : 10, 0, 7); g2.fillStyle = it.s > 0 ? AXC[it.k] : "rgba(30,34,42,.85)"; g2.fill();
      if (it.s < 0) { g2.strokeStyle = AXC[it.k]; g2.lineWidth = 2; g2.stroke(); }
      if (it.s > 0) { g2.fillStyle = "#101216"; g2.font = "bold 15px system-ui"; g2.textAlign = "center"; g2.textBaseline = "middle"; g2.fillText(it.k.toUpperCase(), it.x, it.y + 1); }
      hits.push(it);
    }
  }
  cv.addEventListener("pointerdown", e => {
    e.stopPropagation(); const r = cv.getBoundingClientRect(), x = (e.clientX - r.left) * 168 / r.width, y = (e.clientY - r.top) * 168 / r.height;
    let best = null; for (let i = hits.length - 1; i >= 0; i--) { const it = hits[i]; if (Math.hypot(it.x - x, it.y - y) < (it.s > 0 ? 15 : 11)) { best = it; break; } }
    let moved = false, lx = e.clientX, ly = e.clientY;
    const mv = ev => { if (Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) > 4) moved = true; if (moved) { orbitStep(-(ev.clientX - lx) * 0.5, -(ev.clientY - ly) * 0.5); lx = ev.clientX; ly = ev.clientY; } };
    const up = () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); if (!moved && best) goView(best.s > 0 ? { x: "right", y: "top", z: "front" }[best.k] : { x: "left", y: "bottom", z: "back" }[best.k]); };
    window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up);
  });
  wrap.querySelectorAll(".bn-b").forEach(b => {
    b.addEventListener("pointerdown", e => {
      e.stopPropagation(); const w = b.dataset.b;
      if (w === "ortho") { toggleOrtho(); return; }
      if (w === "cam") { document.getElementById("b-camview") && document.getElementById("b-camview").click(); return; }
      let lx = e.clientX, ly = e.clientY; b.classList.add("on");
      const mv = ev => { const dx = ev.clientX - lx, dy = ev.clientY - ly; lx = ev.clientX; ly = ev.clientY; if (w === "pan") pan(dx, dy); else dolly(Math.exp(dy * 0.01)); };
      const up = () => { b.classList.remove("on"); window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); };
      window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up);
    });
  });
  el._bn = () => { S.ortho = false; S.shading = "solid"; S.orbit.addEventListener("change", drawGizmo); applyNav(); drawGizmo(); label(); };
  el._bn();

  // ---------------------------------------------------------------- G / R / S like Blender
  const bar = document.createElement("div"); bar.className = "bn-modal"; bar.hidden = true; el.parentNode.appendChild(bar);
  const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-1, 0, 0), new THREE.Vector3(1, 0, 0)]), new THREE.LineBasicMaterial({ color: 0xffffff, depthTest: false, transparent: true, opacity: 0.9 }));
  line.renderOrder = 999; line.frustumCulled = false; line.visible = false;
  let M = null;
  function active() { return !!M; }
  function ndc(e) { const r = st().renderer.domElement.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * 2 - 1, y: -(((e.clientY - r.top) / r.height) * 2 - 1), px: e.clientX - r.left, py: e.clientY - r.top, w: r.width, h: r.height }; }
  function worldToPx(p, r) { const v = p.clone().project(cam()); return { x: (v.x * 0.5 + 0.5) * r.w, y: (-v.y * 0.5 + 0.5) * r.h }; }
  function start(kind, e0) {
    if (M || S.playing || S.camView) return false;
    const me = S.modeler && S.modeler.active && S.modeler.mode === "edit";
    if (!me && H.busyEdit()) return false;
    let g, o = null;
    if (me) {
      if (!S.modeler.hasPivot) { H.toast("Select some points, edges or faces first."); return false; }
      g = S.modeler.pivot; S.modeler.dragBegin();
    } else {
      o = H.obj(); if (!o) { H.toast("Click an object first, then press " + kind[0].toUpperCase() + "."); return false; }
      g = st().nodes.get(o.id); if (!g) return false;
      if (kind === "scale" && (o.type === "light" || o.type === "camera")) { H.toast("Lights and cameras can't be scaled."); return false; }
      S.dragStart = H.snapshotSel();
    }
    let items = [];
    if (!me) { items = (H.selObjs ? H.selObjs() : [o]).map(x => { const n = st().nodes.get(x.id); return n && { o: x, g: n, p0: n.position.clone(), q0: n.quaternion.clone(), s0: n.scale.clone() }; }).filter(Boolean); if (items.length < 2) items = []; S.noFollow = items.length > 1; }
    S.orbit.enabled = false; S.tc.visible = false; S.tc.enabled = false; if (me) S.modeler.tc.enabled = false;
    const r = { w: el.clientWidth, h: el.clientHeight }, w0 = g.getWorldPosition(new THREE.Vector3());
    if (items.length) { w0.set(0, 0, 0); items.forEach(it => w0.add(it.p0)); w0.divideScalar(items.length); }
    const ctr = worldToPx(w0, r);
    const pinv = g.parent ? new THREE.Matrix4().copy(g.parent.matrixWorld).invert() : new THREE.Matrix4(), pq = g.parent ? g.parent.getWorldQuaternion(new THREE.Quaternion()).invert() : new THREE.Quaternion();
    M = { kind, g, o, me, w0, items, pinv, pq, p0: g.position.clone(), q0: g.quaternion.clone(), s0: g.scale.clone(), axis: null, typed: "", ctr, mx: e0 ? ndc(e0).px : ctr.x + 1, my: e0 ? ndc(e0).py : ctr.y, startPx: null };
    M.startPx = { x: M.mx, y: M.my }; M.d0 = Math.max(8, Math.hypot(M.mx - ctr.x, M.my - ctr.y)); M.a0 = Math.atan2(M.my - ctr.y, M.mx - ctr.x);
    if (line.parent) line.parent.remove(line); st().scene.add(line); bar.hidden = false; update(); return true;
  }
  function planeHit(px, py) {
    const c = cam(), r = st().renderer.domElement.getBoundingClientRect(), ray = new THREE.Raycaster(); ray.setFromCamera({ x: (px / r.width) * 2 - 1, y: -((py / r.height) * 2 - 1) }, c);
    const n = new THREE.Vector3(); c.getWorldDirection(n); const pl = new THREE.Plane().setFromNormalAndCoplanarPoint(n, M.w0), out = new THREE.Vector3();
    return ray.ray.intersectPlane(pl, out) ? out : null;
  }
  function axisVec() { if (!M.axis) return null; const v = AXV[M.axis].clone(); if (M.local && M.kind !== "translate") v.applyQuaternion(M.q0); else if (M.local) v.applyQuaternion(M.q0); return v; }
  function update() {
    if (!M) return; const g = M.g, snap = M.snap, num = M.typed === "" || M.typed === "-" || M.typed === "." ? null : parseFloat(M.typed), ax = axisVec(); let info = "";
    if (M.kind === "translate") {
      let d = new THREE.Vector3();
      if (num != null) { d = (ax || new THREE.Vector3(1, 0, 0)).clone().multiplyScalar(num); }
      else {
        const a = planeHit(M.startPx.x, M.startPx.y), b = planeHit(M.mx, M.my);
        if (a && b) { d = b.clone().sub(a); if (ax) d = ax.clone().multiplyScalar(d.dot(ax)); }
        if (snap) { const q = 0.5; if (ax) d = ax.clone().multiplyScalar(Math.round(d.dot(ax) / q) * q); else d.set(Math.round(d.x / q) * q, Math.round(d.y / q) * q, Math.round(d.z / q) * q); }
        else if (M.fine) d.multiplyScalar(0.1);
      }
      M.par = { d: d.clone() }; g.position.copy(M.p0).add(M.me ? d.applyMatrix3(new THREE.Matrix3().setFromMatrix4(M.pinv)) : d); info = "Move  " + (M.axis ? M.axis.toUpperCase() + ": " : "") + (ax && num != null ? num : d.toArray().map(v => +v.toFixed(3)).join(", "));
    } else if (M.kind === "rotate") {
      let ang;
      if (num != null) ang = num * DEG; else { ang = (Math.atan2(M.my - M.ctr.y, M.mx - M.ctr.x) - M.a0); if (snap) ang = Math.round(ang / (15 * DEG)) * 15 * DEG; else if (M.fine) ang *= 0.1; }
      let axis = ax; if (!axis) { axis = new THREE.Vector3(); cam().getWorldDirection(axis); ang = -ang; } else { const c = cam().getWorldDirection(new THREE.Vector3()); if (axis.dot(c) > 0) ang = -ang; }
      M.par = { qq: new THREE.Quaternion().setFromAxisAngle(axis.clone().normalize(), ang) }; if (M.me) axis = axis.clone().applyQuaternion(M.pq); g.quaternion.copy(M.q0).premultiply(new THREE.Quaternion().setFromAxisAngle(axis.normalize(), ang)); info = "Rotate  " + (M.axis ? M.axis.toUpperCase() + ": " : "") + (+(ang / DEG * (num != null ? 1 : 1)).toFixed(1)) + "\u00b0";
    } else {
      let f;
      if (num != null) f = num; else { f = Math.hypot(M.mx - M.ctr.x, M.my - M.ctr.y) / M.d0; if (snap) f = Math.round(f * 10) / 10; else if (M.fine) f = 1 + (f - 1) * 0.1; }
      const s = M.s0.clone(); if (M.axis) s[M.axis] = M.s0[M.axis] * f; else s.multiplyScalar(f); g.scale.copy(s); M.par = { f: M.axis ? new THREE.Vector3(1, 1, 1).setComponent("xyz".indexOf(M.axis), f) : new THREE.Vector3(f, f, f) }; info = "Scale  " + (M.axis ? M.axis.toUpperCase() + ": " : "") + (+f.toFixed(3));
    }
    // the axis line
    if (M.axis) { line.visible = true; const a = axisVec(); line.position.copy(M.w0); line.scale.setScalar(2000); line.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), a); line.material.color.set(AXC[M.axis]); } else line.visible = false;
    bar.textContent = info + (M.typed ? "   [typed: " + M.typed + "]" : "") + "     X Y Z lock an axis (press again: its own direction) \u00b7 type a number \u00b7 Ctrl: snap \u00b7 Shift: fine \u00b7 click / Enter: done \u00b7 Esc / right-click: cancel";
    if (M.items.length) multi();
    if (M.me) S.modeler.dragMove(); else H.writeBack(); st().invalidate(); st().render();
  }
  function multi() {
    const c = M.w0, P = M.par; if (!P) return;
    M.items.forEach(it => {
      const n = it.g, rel = it.p0.clone().sub(c);
      if (P.d) { n.position.copy(it.p0).add(P.d); n.quaternion.copy(it.q0); n.scale.copy(it.s0); }
      else if (P.qq) { n.position.copy(c).add(rel.applyQuaternion(P.qq)); n.quaternion.copy(it.q0).premultiply(P.qq); n.scale.copy(it.s0); }
      else { n.position.copy(c).add(rel.multiply(P.f)); n.quaternion.copy(it.q0); if (it.o.type !== "light" && it.o.type !== "camera") n.scale.copy(it.s0).multiply(P.f); else n.scale.copy(it.s0); }
    });
  }
  function finish(ok) {
    if (!M) return; const m = M; M = null; S.noFollow = false; if (!ok && st()) st().frozen = null; bar.hidden = true; line.visible = false; S.orbit.enabled = true; S.tc.enabled = true; S.tc.visible = true;
    if (m.me) {
      const md = S.modeler; md.tc.enabled = true;
      if (!ok) { m.g.position.copy(m.p0); m.g.quaternion.copy(m.q0); m.g.scale.copy(m.s0); md.dragMove(); md.base = null; md.moving = false; md.rebuild(); st().invalidate(); return; }
      md.dragEnd(); md.updatePivot(); return;
    }
    if (!ok) { m.items.forEach(it => { it.g.position.copy(it.p0); it.g.quaternion.copy(it.q0); it.g.scale.copy(it.s0); }); m.g.position.copy(m.p0); m.g.quaternion.copy(m.q0); m.g.scale.copy(m.s0); H.writeBack(); H.selObjs().forEach(x => { delete x._p; delete x._r; delete x._s; }); const o = m.o; delete o._p; delete o._r; delete o._s; S.dragStart = null; st().invalidate(); st().render(); H.refreshValues && H.refreshValues(); return; }
    H.endDrag(); S.justDragged = true; setTimeout(() => S.justDragged = false, 80);
  }
  window.addEventListener("pointermove", e => { if (!M) return; const n = ndc(e); M.mx = n.px; M.my = n.py; M.snap = e.ctrlKey || e.metaKey; M.fine = e.shiftKey; update(); }, true);
  window.addEventListener("pointerdown", e => { if (!M) return; e.stopPropagation(); e.preventDefault(); finish(e.button === 0); }, true);
  window.addEventListener("contextmenu", e => { if (M) { e.preventDefault(); } }, true);
  // keys while a move is running (captured before the other key handler)
  window.addEventListener("keydown", e => {
    if (!M) return; const k = e.key; e.preventDefault(); e.stopImmediatePropagation();
    if (k === "Escape") return finish(false); if (k === "Enter") return finish(true);
    const kl = k.toLowerCase();
    if (kl === "x" || kl === "y" || kl === "z") { if (M.axis === kl) M.local = !M.local; else { M.axis = kl; M.local = false; } return update(); }
    if (/^[0-9.]$/.test(k)) { M.typed += k; return update(); }
    if (k === "-") { M.typed = M.typed.startsWith("-") ? M.typed.slice(1) : "-" + M.typed; return update(); }
    if (k === "Backspace") { M.typed = M.typed.slice(0, -1); return update(); }
    if (k === "Control" || k === "Shift") { M.snap = e.ctrlKey; M.fine = e.shiftKey; update(); }
  }, true);
  window.addEventListener("keyup", e => { if (M && (e.key === "Control" || e.key === "Shift")) { M.snap = e.ctrlKey; M.fine = e.shiftKey; update(); } }, true);

  // ---------------------------------------------------------------- the key map (called before the old key handler)
  let mouse = { x: 0, y: 0, ev: null };
  window.addEventListener("pointermove", e => { mouse.ev = e; });
  function key(e) {
    if (document.body.dataset.screen !== "editor" || S.playing) return false;
    const t = e.target; if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) && t.type !== "range") return false;
    const modalEl = document.getElementById("modal"); if (modalEl && !modalEl.hidden) return false;
    const code = e.code || "", k = e.key.toLowerCase();
    // numpad (also works with Ctrl for the opposite side)
    const np = /^Numpad/.test(code);
    if (np || (e.altKey && /^Digit[1-9]$/.test(code))) {
      const n = code.replace("Numpad", "").replace("Digit", "");
      const map = { "1": e.ctrlKey ? "back" : "front", "3": e.ctrlKey ? "left" : "right", "7": e.ctrlKey ? "bottom" : "top" };
      if (map[n]) { goView(map[n]); return true; }
      if (n === "5") { toggleOrtho(); return true; }
      if (n === "0") { document.getElementById("b-camview") && document.getElementById("b-camview").click(); return true; }
      if (n === "Decimal" || n === "Period") { H.focusSel(); return true; }
      if (n === "4") { e.ctrlKey ? pan(60, 0) : orbitStep(-15, 0); return true; } if (n === "6") { e.ctrlKey ? pan(-60, 0) : orbitStep(15, 0); return true; }
      if (n === "8") { e.ctrlKey ? pan(0, 60) : orbitStep(0, -15); return true; } if (n === "2") { e.ctrlKey ? pan(0, -60) : orbitStep(0, 15); return true; }
      if (n === "Add") { dolly(1 / 1.2); return true; } if (n === "Subtract") { dolly(1.2); return true; }
    }
    if (e.ctrlKey || e.metaKey) return false;
    if (!e.altKey && !e.shiftKey && (k === "g" || k === "r" || k === "s") && S.modeler && S.modeler.active && S.modeler.mode === "edit") { start(k === "g" ? "translate" : k === "r" ? "rotate" : "scale", mouse.ev); return true; }
    if (H.busyEdit()) return false;
    if (S.navMode !== "blender" && !e.shiftKey) { /* old keys still work, but G R S do the Blender move too */ }
    if (e.altKey && !H.busyEdit() && (k === "g" || k === "r" || k === "s")) { const o = H.obj(); if (!o) return true; const prop = k === "g" ? "position" : k === "r" ? "rotation" : "scale"; if (prop === "scale" && (o.type === "light" || o.type === "camera")) return true; H.setTransformNow(o, prop, prop === "scale" ? [1, 1, 1] : [0, 0, 0]); return true; }
    if (!e.altKey && (k === "g" || k === "r" || k === "s") && !e.shiftKey) { start(k === "g" ? "translate" : k === "r" ? "rotate" : "scale", mouse.ev); return true; }
    if (k === "d" && e.shiftKey) { H.duplicateSel(); if (H.obj()) start("translate", mouse.ev); return true; }
    if (k === "a" && e.shiftKey) { const b = document.querySelector("#b-add, .menu [data-menu=add] .mbtn, [data-add-menu]"); if (b) { b.click(); return true; } }
    if (k === "." || k === ",") { return false; }
    if (code === "Backquote") { H.viewPie && H.viewPie(); return true; }
    if (k === "z" && !e.shiftKey && !e.altKey) { cycleShading(); return true; }
    if (k === "z" && e.shiftKey) { setShading("wire"); return true; }
    if (k === "a" && !e.shiftKey && !e.altKey) { const all = S.project.objects.filter(o => o.visible !== false && o.type !== "terrain"); if (all.length) { H.select(all[0].id); all.slice(1).forEach(o => H.select(o.id, true)); } return true; }
    if (k === "a" && e.altKey) { H.select(null); return true; }
    if (k === "h" && !e.shiftKey && !e.altKey) { const l = H.selObjs(); if (l.length) { l.forEach(o => o.visible = false); H.changed("hide"); H.select(null); } return true; }
    if (k === "h" && e.altKey) { S.project.objects.forEach(o => o.visible = true); H.changed("show"); return true; }
    return false;
  }
  window.addEventListener("keydown", e => { if (!M && key(e)) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);

  // ---------------------------------------------------------------- shading (solid / wire / rendered)
  function setShading(mode) {
    S.shading = mode; const s = st(); let n = 0;
    s.scene.traverse(o => { if (o.isMesh && o.material && !o.userData.noWire && o.type === "Mesh") { const ms = Array.isArray(o.material) ? o.material : [o.material]; ms.forEach(m => { if ("wireframe" in m) { m.wireframe = mode === "wire"; m.needsUpdate = true; n++; } }); } });
    s.invalidate(); H.toast("Shading: " + (mode === "wire" ? "wireframe" : mode === "solid" ? "solid" : "rendered") + " (Z to change)");
  }
  function cycleShading() { setShading(S.shading === "wire" ? "solid" : "wire"); }
  S.setShading = setShading;


  // ---------------------------------------------------------------- drag a box on empty space to select (Blender controls)
  const rect = document.createElement("div"); rect.className = "bn-box"; rect.hidden = true; el.parentNode.appendChild(rect);
  el.addEventListener("pointerdown", e => {
    if (e.ctrlKey && e.shiftKey) return;   // lasso (selecttools.js)
    if (e.button !== 0 || S.navMode !== "blender" || e.altKey || S.playing || S.camView || H.busyEdit() || M || (S.tc && (S.tc.axis || S.tc.dragging))) return;
    const r0 = st().renderer.domElement.getBoundingClientRect();
    if (st().pick(((e.clientX - r0.left) / r0.width) * 2 - 1, -(((e.clientY - r0.top) / r0.height) * 2 - 1))) return;
    const vr = el.getBoundingClientRect(); let on = false;
    const mv = ev => {
      if (!on && Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) < 5) return; on = true;
      const x0 = Math.min(e.clientX, ev.clientX) - vr.left, y0 = Math.min(e.clientY, ev.clientY) - vr.top, w = Math.abs(ev.clientX - e.clientX), h = Math.abs(ev.clientY - e.clientY);
      Object.assign(rect.style, { left: x0 + "px", top: y0 + "px", width: w + "px", height: h + "px" }); rect.hidden = false;
    };
    const up = ev => {
      window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); rect.hidden = true; if (!on) return;
      const xa = Math.min(e.clientX, ev.clientX), xb = Math.max(e.clientX, ev.clientX), ya = Math.min(e.clientY, ev.clientY), yb = Math.max(e.clientY, ev.clientY), hit = [], v = new THREE.Vector3();
      S.project.objects.forEach(o => { const n = st().nodes.get(o.id); if (!n || o.visible === false || o.type === "terrain") return; n.getWorldPosition(v); const p = v.clone().project(cam()); if (p.z > 1) return; const px = r0.left + (p.x * 0.5 + 0.5) * r0.width, py = r0.top + (-p.y * 0.5 + 0.5) * r0.height; if (px >= xa && px <= xb && py >= ya && py <= yb) hit.push(o.id); });
      S.justDragged = true; setTimeout(() => S.justDragged = false, 80);
      const add = ev.shiftKey || ev.ctrlKey; if (!add) H.select(null); hit.forEach((id, i) => H.select(id, add || i > 0));
    };
    window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up);
  });

  // ---------------------------------------------------------------- right-click menu
  el.addEventListener("contextmenu", e => {
    if (S.navMode !== "blender" || S.playing) return; e.preventDefault();
    if (M) return; const r = st().renderer.domElement.getBoundingClientRect(); const id = st().pick(((e.clientX - r.left) / r.width) * 2 - 1, -(((e.clientY - r.top) / r.height) * 2 - 1)); if (id && id !== S.sel) H.select(id);
    const o = H.obj(); const items = o ? [
      ["Move  (G)", () => start("translate", e)], ["Rotate  (R)", () => start("rotate", e)], ["Scale  (S)", () => start("scale", e)], "-",
      ["Edit shape  (Tab)", () => H.editShape()], ["Attach to the last picked  (Ctrl+P)", () => H.parentSelected()], ["Select similar…  (Shift+G)", () => H.sel && H.sel.objectMenu(e.clientX, e.clientY)], ["Group  (Ctrl+G)", () => H.sel && H.sel.group()], ["Save as my asset", () => H.makeAsset()], ["Duplicate  (Shift+D)", () => { H.duplicateSel(); start("translate", e); }], ["Hide  (H)", () => { o.visible = false; H.changed("hide"); H.select(null); }], ["Focus  (Numpad .)", () => H.focusSel()], "-", ["Delete  (X)", () => H.deleteSel()]
    ] : [["Add something  (Shift+A)", () => { const b = document.getElementById("b-add"); b && b.click(); }], ["Frame everything  (Home)", () => H.fitView()], ["Show all hidden  (Alt+H)", () => { S.project.objects.forEach(x => x.visible = true); H.changed("show"); }]];
    popup(e.clientX, e.clientY, items);
  });
  function popup(x, y, items) {
    document.querySelectorAll(".bn-pop").forEach(n => n.remove()); const m = document.createElement("div"); m.className = "bn-pop";
    items.forEach(it => { if (it === "-") { m.append(Object.assign(document.createElement("hr"))); return; } const b = document.createElement("button"); b.type = "button"; b.textContent = it[0]; b.onclick = () => { m.remove(); it[1](); }; m.append(b); });
    document.body.append(m); m.style.left = Math.min(x, innerWidth - 230) + "px"; m.style.top = Math.min(y, innerHeight - m.offsetHeight - 8) + "px";
    const off = ev => { if (!m.contains(ev.target)) { m.remove(); window.removeEventListener("pointerdown", off, true); } }; setTimeout(() => window.addEventListener("pointerdown", off, true), 0);
  }

  // ---------------------------------------------------------------- style
  const css = document.createElement("style"); css.textContent = `
  #view{position:relative}
  #hint{left:96px !important;max-width:calc(100% - 330px)}
  .bn-gizmo{position:absolute;right:10px;top:10px;width:120px;display:flex;flex-direction:column;align-items:center;gap:4px;z-index:6;user-select:none}
  .bn-cv{width:120px;height:120px;cursor:grab}
  .bn-btns{display:flex;gap:4px}
  .bn-b{width:26px;height:26px;border-radius:50%;border:1px solid #3a4150;background:#1b1f27cc;color:#dfe5f0;font-size:13px;line-height:1;cursor:pointer;padding:0}
  .bn-b:hover,.bn-b.on{background:#2f7dff;border-color:#2f7dff}
  .bn-label{font-size:11px;color:#9aa4b5;text-shadow:0 1px 2px #000}
  .bn-modal{position:absolute;left:0;right:0;bottom:0;background:#101319ee;color:#fff;padding:7px 12px;font:13px system-ui;z-index:7;border-top:2px solid #2f7dff}
  .bn-box{position:absolute;border:1px dashed #ffd98a;background:#ffd98a22;z-index:6;pointer-events:none}
  .bn-pop{position:fixed;z-index:1000;background:#1b1f27;border:1px solid #3a4150;border-radius:8px;padding:4px;min-width:210px;box-shadow:0 8px 28px #000a}
  .bn-pop button{display:block;width:100%;text-align:left;background:none;border:0;color:#e6ebf5;padding:7px 10px;border-radius:5px;font:13px system-ui;cursor:pointer}
  .bn-pop button:hover{background:#2f7dff}.bn-pop hr{border:0;border-top:1px solid #333b4a;margin:4px 2px}`;
  document.head.append(css);
  return { goView, toggleOrtho, start, active, setShading };
}
(() => { const c = document.createElement("style"); c.textContent = `
.ncv{position:relative;height:440px;min-height:240px;overflow:auto;resize:vertical;background:#0f1217 radial-gradient(#1d232d 1px,transparent 1px);background-size:20px 20px;border:1px solid #2a303c;border-radius:8px;margin-top:6px}
.ncv-wires{position:absolute;left:0;top:0;pointer-events:none}.ncv-nodes{position:relative}
.ncv-w{fill:none;stroke-width:2.5;opacity:.9}.ncv-w.live{stroke:#fff;stroke-dasharray:5 4}
.ncv-node{position:absolute;background:#1c212b;border:1px solid #3a4150;border-radius:8px;box-shadow:0 4px 14px #0008;font:12px system-ui;color:#e6ebf5}
.ncv-node.out{border-top:3px solid #ffb02e}
.ncv-h{display:flex;align-items:center;gap:6px;padding:5px 8px;font-weight:600;cursor:grab;position:relative;background:#232936;border-radius:6px 6px 0 0}.ncv-h span:first-child{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ncv-x{background:none;border:0;color:#9aa4b5;cursor:pointer;font-size:15px;padding:0 4px}.ncv-x:hover{color:#ff6b6b}
.ncv-b{padding:6px 8px;display:flex;flex-direction:column;gap:4px}.ncv-row{display:flex;align-items:center;gap:6px;padding:3px 8px}.ncv-b .ncv-row{padding:0}.ncv-l{min-width:60px;color:#b8c2d4}
.ncv-big{position:fixed;inset:4%;z-index:2000;background:#141821;border:1px solid #3a4150;border-radius:12px;padding:12px;display:flex;flex-direction:column;box-shadow:0 20px 80px #000c}.ncv-big .ncv{flex:1;height:auto;resize:none}
.ncv-in,.ncv-out{width:12px;height:12px;border-radius:50%;background:#e6ebf5;border:2px solid #0f1217;flex:none;cursor:crosshair}.ncv-in:hover,.ncv-out:hover{background:#2f7dff}
.ncv-out{position:absolute;right:-7px;top:9px}.ncv-node .f,.ncv-node label.f{margin:0}.ncv-node input[type=number]{width:70px}
`; document.head.append(c); })();
