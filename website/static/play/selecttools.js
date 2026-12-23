/* HumanLang Play: stronger selecting, grouping and parenting (like Blender's Select menu and Unreal's World Outliner).
   Keys (when the 3D view is in use):  Ctrl+I invert   Shift+G select similar   ] children   [ parent (add Shift to keep the current ones)
   Numpad /  isolate (local view)   Shift+H hide the rest   Ctrl+G group   Ctrl+Shift+G ungroup   F2 rename   Ctrl+Shift+drag = lasso
   The Outliner also gets: Shift-click range, Ctrl-click toggle, drag a row onto another to attach it, a right-click menu. */
import * as THREE from "three";

export function installSelectTools(S, H) {
  const el0 = document.getElementById("stage"); if (el0 && el0._selt) return el0._selt;
  const st = () => S.stage, P = () => S.project;
  const byId = id => P().objects.find(o => o.id === id);
  const visibleObjs = () => P().objects.filter(o => o.visible !== false);
  const pickSet = (ids, add) => { const list = [...new Set(ids)]; if (!add) H.select(null); list.forEach((id, i) => H.select(id, add || i > 0)); if (!list.length && !add) H.select(null); };
  const curIds = () => H.selObjs().map(o => o.id);
  const kids = id => P().objects.filter(o => o.parent === id);
  const descend = id => { const out = []; const walk = x => kids(x).forEach(k => { out.push(k.id); walk(k.id); }); walk(id); return out; };
  const prefix = n => String(n || "").replace(/[\s_.-]*\d+$/, "").toLowerCase();

  // ---- select similar / related ---------------------------------------------------------------------------------------------
  const SIMILAR = {
    type: ["Same kind of object", (a, b) => a.type === b.type],
    name: ["Same name (Coin 1, Coin 2…)", (a, b) => prefix(a.name) === prefix(b.name)],
    colour: ["Same colour", (a, b) => a.material && b.material && String(a.material.color).toLowerCase() === String(b.material.color).toLowerCase()],
    behaviour: ["Same job (Behaviour)", (a, b) => (a.behaviour && a.behaviour.kind || "none") === (b.behaviour && b.behaviour.kind || "none") && (a.behaviour && a.behaviour.kind || "none") !== "none"],
    asset: ["Same model", (a, b) => a.type === "model" && b.type === "model" && a.asset && a.asset === b.asset],
    siblings: ["Same parent (siblings)", (a, b) => (a.parent || "") === (b.parent || "")],
    level: ["Same level", (a, b) => (a.level || "") === (b.level || "")]
  };
  function similar(how, add) {
    const base = H.selObjs(); if (!base.length) { H.toast("Select something first."); return 0; } const f = SIMILAR[how][1];
    const ids = visibleObjs().filter(o => base.some(b => f(b, o))).map(o => o.id); pickSet([...curIds(), ...ids], false); H.toast(ids.length + " selected: " + SIMILAR[how][0].toLowerCase() + "."); return ids.length;
  }
  function invert() { const have = new Set(curIds()); pickSet(visibleObjs().filter(o => !have.has(o.id) && o.type !== "terrain").map(o => o.id)); }
  function children(keep, deep) { const base = H.selObjs(); const ids = []; base.forEach(o => (deep ? descend(o.id) : kids(o.id).map(k => k.id)).forEach(i => ids.push(i))); if (!ids.length) { H.toast("Nothing is attached to this."); return; } pickSet(keep ? [...curIds(), ...ids] : ids); }
  function parents(keep) { const ids = H.selObjs().map(o => o.parent).filter(Boolean); if (!ids.length) { H.toast("This has no parent."); return; } pickSet(keep ? [...curIds(), ...ids] : ids); }
  const lonely = () => { const sel = new Set(curIds()); return P().objects.filter(o => o.visible !== false && !sel.has(o.id)); };

  // ---- isolate / hide the rest ---------------------------------------------------------------------------------------------
  function isolate() {
    if (S.isolated) { S.isolated.forEach(id => { const o = byId(id); if (o) o.visible = true; }); S.isolated = null; H.changed("isolate"); H.toast("Showing everything again."); return; }
    const sel = H.selObjs(); if (!sel.length) { H.toast("Select what to look at, then press Numpad / (or Isolate in the menu)."); return; }
    const keep = new Set(sel.flatMap(o => [o.id, ...descend(o.id)])); S.isolated = lonely().filter(o => !keep.has(o.id)).map(o => o.id); S.isolated.forEach(id => { byId(id).visible = false; }); H.changed("isolate"); H.toast("Isolated. Press Numpad / again to bring the rest back.");
  }
  function hideRest() { const ids = lonely().map(o => o.id); if (!ids.length) return; ids.forEach(id => { byId(id).visible = false; }); H.changed("hide"); H.toast("Hid " + ids.length + ". Alt+H shows everything."); }

  // ---- groups ---------------------------------------------------------------------------------------------------------------
  function group() {
    const sel = H.selObjs().filter(o => o.type !== "terrain"); if (!sel.length) { H.toast("Select what to put in the group first."); return; }
    const roots = sel.filter(o => !o.parent || !sel.some(x => x.id === o.parent)); st().applyParents();
    const c = new THREE.Vector3(); roots.forEach(o => { const n = st().nodes.get(o.id); if (n) c.add(n.position); }); c.divideScalar(roots.length || 1);
    const parent0 = roots.every(o => o.parent === roots[0].parent) ? roots[0].parent : null;
    const g = H.addObject("group", { name: sel.length === 1 ? sel[0].name + " group" : "Group", position: [Math.round(c.x * 1000) / 1000, Math.round(c.y * 1000) / 1000, Math.round(c.z * 1000) / 1000] });
    if (parent0) H.setParent([g], parent0); H.setParent(roots, g.id); H.select(g.id); H.toast("Grouped " + sel.length + ". Move the group and everything inside moves.");
  }
  function ungroup() {
    const gs = H.selObjs().filter(o => o.type === "group"); if (!gs.length) { H.toast("Select a group first."); return; }
    gs.forEach(g => { const k = kids(g.id); H.setParent(k, g.parent || null); }); const ids = new Set(gs.map(g => g.id));
    P().objects = P().objects.filter(o => !ids.has(o.id)); st().sync(); H.commit("ungroup"); H.select(null); H.toast("Ungrouped.");
  }

  // ---- a small pop-up menu -------------------------------------------------------------------------------------------------
  function popup(x, y, items) {
    document.querySelectorAll(".bn-pop").forEach(n => n.remove()); const m = document.createElement("div"); m.className = "bn-pop";
    items.forEach(it => { if (!it) return; if (it === "-") { m.append(document.createElement("hr")); return; } const b = document.createElement("button"); b.type = "button"; b.textContent = it[0]; b.onclick = () => { m.remove(); it[1](); }; m.append(b); });
    document.body.append(m); m.style.left = Math.min(x, innerWidth - 240) + "px"; m.style.top = Math.max(4, Math.min(y, innerHeight - m.offsetHeight - 8)) + "px";
    const off = ev => { if (!m.contains(ev.target)) { m.remove(); window.removeEventListener("pointerdown", off, true); } }; setTimeout(() => window.addEventListener("pointerdown", off, true), 0);
  }
  const similarMenu = (x, y) => popup(x, y, Object.keys(SIMILAR).map(k => [SIMILAR[k][0], () => similar(k)]));
  function variantMenu(x, y) {
    const base = (H.prefabs ? H.prefabs() : []).filter(a => !a.base); if (!base.length) return H.toast("Save an asset first (Edit > Save the selection as my asset), then change a copy and make a variant.");
    popup(x, y, base.map(a => [a.name, () => { const n = prompt("Name of the variant", a.name + " variant"); if (n) H.makeVariant(a, n.slice(0, 40)); }]));
  }
  function objectMenu(x, y) {
    const one = H.obj(), sel = H.selObjs(), hasKids = sel.some(o => kids(o.id).length), isGroup = sel.some(o => o.type === "group");
    popup(x, y, [["Rename  (F2)", () => one && H.rename(one)], ["Duplicate  (Shift+D)", () => H.duplicateSel()], ["Delete  (X)", () => H.deleteSel()], "-",
      ["Select children", () => children(false, true)], sel.some(o => o.parent) ? ["Select parent", () => parents(false)] : null, ["Select similar…", () => similarMenu(x, y)], ["Invert selection  (Ctrl+I)", invert], "-",
      ["Save as a variant of an asset…", () => variantMenu(x, y)], ["Group  (Ctrl+G)", group], isGroup ? ["Ungroup  (Ctrl+Shift+G)", ungroup] : null, sel.some(o => o.parent) ? ["Free from parent  (Alt+P)", () => H.clearParentSel()] : null, "-",
      [S.isolated ? "Show everything again  (Numpad /)" : "Isolate  (Numpad /)", isolate], ["Hide the rest  (Shift+H)", hideRest], ["Save as my asset", () => H.makeAsset()], H.saveVariant && one ? ["Save as a variant of an asset…", () => H.saveVariant()] : null]);
  }

  // ---- keys ----------------------------------------------------------------------------------------------------------------
  function key(e) {
    if (S.playing || document.body.dataset.screen !== "editor" || e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || H.busyEdit()) return false;
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key, c = e.ctrlKey || e.metaKey, code = e.code;
    if (c && !e.shiftKey && !e.altKey && k === "i") { invert(); return true; }
    if (c && !e.shiftKey && !e.altKey && k === "g") { group(); return true; }
    if (c && e.shiftKey && k === "g") { ungroup(); return true; }
    if (!c && e.shiftKey && !e.altKey && k === "g") { const r = document.getElementById("stage").getBoundingClientRect(); similarMenu(r.left + 80, r.top + 80); return true; }
    if (!c && !e.altKey && (code === "BracketRight")) { children(e.shiftKey, !e.shiftKey ? false : true); return true; }
    if (!c && !e.altKey && (code === "BracketLeft")) { parents(e.shiftKey); return true; }
    if (code === "NumpadDivide") { isolate(); return true; }
    if (!c && e.shiftKey && !e.altKey && k === "h") { hideRest(); return true; }
    if (k === "F2" && !c) { const o = H.obj(); if (o) { H.rename(o); return true; } }
    return false;
  }
  window.addEventListener("keydown", e => { if (key(e)) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);

  // ---- lasso: Ctrl+Shift and drag on empty space -----------------------------------------------------------------------------
  const view = document.getElementById("view"), stageEl = document.getElementById("stage");
  const cv = document.createElement("canvas"); cv.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:6"; cv.hidden = true; if (view) view.append(cv);
  const inPoly = (pt, poly) => { let ins = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a[1] > pt[1]) !== (b[1] > pt[1]) && pt[0] < (b[0] - a[0]) * (pt[1] - a[1]) / (b[1] - a[1]) + a[0]) ins = !ins; } return ins; };
  stageEl && stageEl.addEventListener("pointerdown", e => {
    if (e.button !== 0 || !(e.ctrlKey && e.shiftKey) || S.playing || S.camView || H.busyEdit()) return; e.preventDefault(); e.stopPropagation();
    const vr = view.getBoundingClientRect(), poly = [[e.clientX, e.clientY]]; cv.width = vr.width; cv.height = vr.height; cv.hidden = false; const g = cv.getContext("2d");
    const mv = ev => { poly.push([ev.clientX, ev.clientY]); g.clearRect(0, 0, cv.width, cv.height); g.beginPath(); poly.forEach((p, i) => i ? g.lineTo(p[0] - vr.left, p[1] - vr.top) : g.moveTo(p[0] - vr.left, p[1] - vr.top)); g.closePath(); g.fillStyle = "rgba(255,217,138,.15)"; g.fill(); g.setLineDash([5, 4]); g.strokeStyle = "#ffd98a"; g.stroke(); };
    const up = () => {
      window.removeEventListener("pointermove", mv, true); window.removeEventListener("pointerup", up, true); cv.hidden = true; if (poly.length < 4) return;
      const r0 = st().renderer.domElement.getBoundingClientRect(), v = new THREE.Vector3(), hit = [];
      P().objects.forEach(o => { const n = st().nodes.get(o.id); if (!n || o.visible === false || o.type === "terrain") return; n.getWorldPosition(v); const p = v.clone().project(st().editCam); if (p.z > 1) return; if (inPoly([r0.left + (p.x * 0.5 + 0.5) * r0.width, r0.top + (-p.y * 0.5 + 0.5) * r0.height], poly)) hit.push(o.id); });
      S.justDragged = true; setTimeout(() => { S.justDragged = false; }, 80); pickSet([...curIds(), ...hit]);
    };
    window.addEventListener("pointermove", mv, true); window.addEventListener("pointerup", up, true);
  }, true);

  // ---- Outliner: range select, drag to attach, right-click ---------------------------------------------------------------------
  const api = {
    /** a click on an Outliner row. rows = the visible rows in order (objects). */
    rowClick(o, e, rows) {
      if (e.shiftKey && S.sel && rows.length) { const a = rows.findIndex(x => x.id === S.sel), b = rows.findIndex(x => x.id === o.id); if (a >= 0 && b >= 0) { const [i, j] = a < b ? [a, b] : [b, a]; const ids = rows.slice(i, j + 1).map(x => x.id).filter(id => id !== o.id); pickSet(ids.concat(o.id)); return; } }
      H.select(o.id, e.ctrlKey || e.metaKey);
    },
    dragStart(o, e) { if (!(S.multi && S.multi.has(o.id))) H.select(o.id); S.dragRows = curIds(); e.dataTransfer.setData("text/plain", "hlrows"); e.dataTransfer.effectAllowed = "move"; },
    dropOn(target, e) { const ids = S.dragRows || []; S.dragRows = null; const list = ids.map(byId).filter(Boolean); if (!list.length) return; const n = H.setParent(list, target ? target.id : null); if (n) H.toast(target ? "Attached to " + target.name + "." : "Freed from its parent."); },
    menu(o, e) { e.preventDefault(); if (!(S.multi && S.multi.has(o.id))) H.select(o.id); objectMenu(e.clientX, e.clientY); }
  };
  S.selTools = api;
  const css = document.createElement("style"); css.textContent = `.orow.drop{outline:2px solid #2f7dff;outline-offset:-2px;background:#2f7dff33}.outliner.drop{outline:2px dashed #2f7dff;outline-offset:-3px}`; document.head.append(css);
  const out = { similar, invert, children, parents, isolate, hideRest, group, ungroup, objectMenu, SIMILAR }; if (el0) el0._selt = out; return out;
}
