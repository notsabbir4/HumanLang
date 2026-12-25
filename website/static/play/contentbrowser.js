// Content Browser (like Unreal's): everything you can put in the world, in one drawer. Drag a tile into the 3D view, or double-click it.
import * as THREE from "three";
import { thumbAsset, thumbShape, thumbMaterial, thumbBuiltin } from "./thumbs.js";

export function installContentBrowser(S, H) {
  const view = document.getElementById("view"); if (!view || view._cb) { view && view._cb && view._cb(); return; }
  const dr = document.createElement("div"); dr.className = "cb"; dr.hidden = true;
  const btn = document.createElement("button"); btn.type = "button"; btn.className = "cb-open"; btn.textContent = "Content"; btn.title = "Content Browser (Ctrl+Space): your assets, shapes, characters, materials and sounds";
  view.append(dr, btn);
  let cat = "My assets", q = "";
  const SHAPES = ["cube", "sphere", "plane", "cylinder", "cone", "torus"];
  const items = () => {
    const P = S.project, out = {};
    out["My assets"] = (P.prefabs || []).map(a => ({ name: a.name, thumb: () => thumbAsset(S.stage, a), icon: "\u2B22", sub: a.base ? "variant of " + ((P.prefabs.find(x => x.id === a.base) || {}).name || "?") : a.objs.length + " obj", asset: a, place: at => H.placeAsset(a, at), del: () => { P.prefabs = P.prefabs.filter(x => x !== a); H.commit("asset"); }, rename: n => { a.name = n; H.commit("asset"); } }));
    out["Models"] = Object.keys(P.assets || {}).filter(k => P.assets[k].lib).map(k => { const nm = P.assets[k].name.replace(/\.(glb|obj)$/, ""); return { name: nm, thumb: () => thumbAsset(S.stage, { id: k, origin: [0, 0], objs: [{ id: "m", type: "model", asset: k, name: nm, position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1], visible: true }] }), icon: "\u25A3", sub: "model (true size)", place: at => H.placeModel(k, at), del: () => { delete P.assets[k]; P.objects = P.objects.filter(o => o.asset !== k); H.commit("lib"); }, rename: n => { P.assets[k].name = n + ".glb"; H.commit("lib"); } }; });
    out["Shapes"] = SHAPES.map(t => ({ name: t[0].toUpperCase() + t.slice(1), thumb: () => thumbShape(t), icon: { cube: "\u25A0", sphere: "\u25CF", plane: "\u25AC", cylinder: "\u25AE", cone: "\u25B2", torus: "\u25CE" }[t], place: at => H.addObject(t, at && { position: [at.x, t === "plane" ? 0 : 0.5, at.z] }) }));
    out["Mesh shapes"] = Object.keys(H.MESHES || {}).map(k => ({ name: k, icon: "\u25C7", sub: "editable", place: at => H.addMesh(k, null, at) }));
    out["Lights"] = [["Sun", "sun"], ["Point", "point"], ["Spot", "spot"]].map(([n, k]) => ({ name: n + " light", icon: "\u2600", place: at => { const o = H.addObject("light", at && { position: [at.x, 5, at.z] }); o.light.kind = k; if (k === "sun") o.light.intensity = 3; else if (k === "spot") o.light.intensity = 120; else o.light.intensity = 40; H.changed("light"); } }));
    out["Characters and vehicles"] = [["Character", "builtin:mannequin"], ["Car", "builtin:car"]].map(([n, a]) => ({ name: n, thumb: () => thumbBuiltin(S.stage, a), icon: n === "Car" ? "\u{1F697}" : "\u{1F9CD}", place: at => H.addObject("model", Object.assign({ name: n, asset: a }, at ? { position: [at.x, 0, at.z] } : {})) }));
    out["Materials"] = (P.matlib || []).map(m => ({ name: m.name, thumb: () => thumbMaterial(m.material, S.stage), icon: "\u25D1", color: m.material.color, sub: "drop on an object", material: m.material, del: () => { P.matlib = P.matlib.filter(x => x !== m); H.commit("mat"); }, rename: n => { m.name = n; H.commit("mat"); } }));
    (H.library ? H.library() : []).forEach(pk => {
      out[pk.title + " (built in)"] = pk.items.map(it => pk.kind === "texture"
        ? { name: it.name, icon: "\u25A6", thumb: () => H.libraryUrl(it.thumb), sub: "drop on an object", texture: it }
        : { name: it.name, icon: "\u2B22", thumb: it.thumb ? () => H.libraryUrl(it.thumb) : null, sub: pk.credit, place: at => H.placeLibraryModel(it, at) });
    });
    out["Sounds"] = (H.soundList ? H.soundList() : []).map(([k, n]) => ({ name: n, icon: "\u266A", sub: "drop on an object", sound: k }));
    return out;
  };
  let chain = Promise.resolve(); const queue = f => { chain = chain.then(f).catch(() => { }); };   // pictures are drawn one at a time
  function draw() {
    if (S.cbGoto) { cat = S.cbGoto; S.cbGoto = null; }
    const all = items(), cats = Object.keys(all); if (!all[cat]) cat = cats[0];
    dr.innerHTML = "";
    const top = document.createElement("div"); top.className = "cb-top";
    top.innerHTML = '<b>Content</b>'; const search = document.createElement("input"); search.placeholder = "Search…"; search.value = q; search.oninput = () => { q = search.value.toLowerCase(); fill(); };
    const add = document.createElement("button"); add.className = "btn"; add.textContent = "Save selection as asset"; add.onclick = () => { H.makeAsset(); draw(); };
    const mat = document.createElement("button"); mat.className = "btn"; mat.textContent = "Save material"; mat.title = "Save the selected object's material in the library"; mat.onclick = () => { const o = H.obj(); if (!o || !o.material) return H.toast("Select an object with a material first."); const P = S.project; P.matlib = P.matlib || []; P.matlib.push({ name: (o.name + " material").slice(0, 40), material: JSON.parse(JSON.stringify(o.material)) }); H.commit("mat"); cat = "Materials"; draw(); };
    const x = document.createElement("button"); x.className = "btn"; x.textContent = "\u00D7"; x.title = "Close"; x.onclick = () => toggle(false);
    top.append(search, add, mat, x); dr.append(top);
    const body = document.createElement("div"); body.className = "cb-body"; const side = document.createElement("div"); side.className = "cb-side";
    cats.forEach(c => { const b = document.createElement("button"); b.className = c === cat ? "on" : ""; b.textContent = c + " (" + all[c].length + ")"; b.onclick = () => { cat = c; draw(); }; side.append(b); });
    const grid = document.createElement("div"); grid.className = "cb-grid"; body.append(side, grid); dr.append(body);
    function fill() {
      grid.innerHTML = ""; const list = all[cat].filter(it => !q || it.name.toLowerCase().includes(q));
      if (!list.length) grid.innerHTML = '<p class="muted pad">' + (cat === "My assets" ? "Nothing here yet. Select what you built and press Save selection as asset." : cat === "Materials" ? "Select an object and press Save material." : "Nothing found.") + "</p>";
      list.forEach(it => {
        const t = document.createElement("div"); t.className = "cb-tile"; t.draggable = true; t.title = (it.sub ? it.sub + ". " : "") + "Drag into the 3D view, or double-click";
        t.innerHTML = '<div class="cb-ic"' + (it.color ? ' style="background:' + it.color + '"' : "") + ">" + it.icon + "</div><span></span>"; t.querySelector("span").textContent = it.name;
        if (it.thumb) { const ic = t.querySelector(".cb-ic"); queue(() => Promise.resolve(it.thumb()).then(u => { if (u && ic.isConnected) { ic.style.background = ""; ic.innerHTML = '<img alt="" draggable="false" src="' + u + '">'; } }).catch(() => { })); }
        t.addEventListener("dragstart", e => { e.dataTransfer.setData("text/plain", "hlcb"); S.cbDrag = it; });
        t.addEventListener("dblclick", () => place(it, null));
        if (it.rename || it.del) t.addEventListener("contextmenu", e => { e.preventDefault(); menu(e.clientX, e.clientY, it); });
        grid.append(t);
      });
    }
    fill();
  }
  function menu(x, y, it) {
    document.querySelectorAll(".bn-pop").forEach(n => n.remove()); const m = document.createElement("div"); m.className = "bn-pop";
    const items = [];
    if (it.rename) items.push(["Rename…", () => { const n = prompt("Name", it.name); if (n) { it.rename(n.slice(0, 40)); draw(); } }]);
    if (it.asset) { const a = it.asset; items.push([a.base ? "Update differences from selection" : "Update from selection (variants follow)", () => { if (H.updateAsset(a)) draw(); }]); if (!a.base) items.push(["Make a variant from selection…", () => { const n = prompt("Name of the variant", a.name + " variant"); if (n && H.makeVariant(a, n.slice(0, 40))) { draw(); } }]); }
    if (it.del) items.push(["Delete", () => { if (confirm("Delete " + it.name + "?")) { it.del(); draw(); } }]);
    items.forEach(i => { const b = document.createElement("button"); b.type = "button"; b.textContent = i[0]; b.onclick = () => { m.remove(); i[1](); }; m.append(b); });
    document.body.append(m); m.style.left = Math.min(x, innerWidth - 260) + "px"; m.style.top = Math.min(y, innerHeight - m.offsetHeight - 8) + "px";
    const off = ev => { if (!m.contains(ev.target)) { m.remove(); window.removeEventListener("pointerdown", off, true); } }; setTimeout(() => window.addEventListener("pointerdown", off, true), 0);
  }
  function place(it, at) {
    if (S.playing) return; const t = at || S.orbit.target;
    if (it.material || it.sound || it.texture) { const o = H.obj(); if (!o) return H.toast("Select an object first, then double-click. (Or drag it onto an object.)"); apply(it, o); return; }
    it.place({ x: t.x, z: t.z });
  }
  function apply(it, o) {
    if (it.material) { o.material = Object.assign({}, o.material, JSON.parse(JSON.stringify(it.material))); H.changed("mat"); H.toast("Material put on " + o.name + "."); }
    else if (it.texture) H.applyLibraryTexture(it.texture, o);
    else if (it.sound) { o.sound = Object.assign({}, o.sound, { clip: it.sound }); H.changed("snd"); H.toast("Sound put on " + o.name + "."); }
  }
  const stage = document.getElementById("stage");
  stage.addEventListener("dragover", e => { if (S.cbDrag) { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; } });
  stage.addEventListener("drop", e => {
    const it = S.cbDrag; S.cbDrag = null; if (!it || S.playing) return; e.preventDefault();
    const st = S.stage, r = st.renderer.domElement.getBoundingClientRect(), nx = ((e.clientX - r.left) / r.width) * 2 - 1, ny = -(((e.clientY - r.top) / r.height) * 2 - 1);
    if (it.material || it.sound || it.texture) { const id = st.pick(nx, ny); const o = id && S.project.objects.find(x => x.id === id); if (!o) return H.toast("Drop it onto an object."); H.select(id); return apply(it, o); }
    const ray = new THREE.Raycaster(); ray.setFromCamera({ x: nx, y: ny }, st.editCam); const hit = new THREE.Vector3(); let at = ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit) ? hit : S.orbit.target;
    it.place({ x: at.x, z: at.z });
  });
  function toggle(on) { dr.hidden = on === undefined ? !dr.hidden : !on; btn.hidden = !dr.hidden; if (!dr.hidden) draw(); }
  btn.onclick = () => toggle(true);
  window.addEventListener("keydown", e => { if (e.ctrlKey && e.code === "Space" && document.body.dataset.screen === "editor") { e.preventDefault(); toggle(); } }, true);
  S.refreshContent = () => { if (!dr.hidden) draw(); };
  view._cb = () => { if (!dr.hidden) draw(); };
  const css = document.createElement("style"); css.textContent = `
  .cb{position:absolute;left:0;right:0;bottom:0;height:230px;background:#14171dee;border-top:2px solid #2f7dff;z-index:8;display:flex;flex-direction:column;backdrop-filter:blur(6px)}
  .cb-top{display:flex;gap:8px;align-items:center;padding:6px 10px;border-bottom:1px solid #2a303c}.cb-top input{flex:1;max-width:260px;background:#0e1014;border:1px solid #333b4a;color:#e6ebf5;border-radius:6px;padding:5px 8px}
  .cb-body{flex:1;display:flex;min-height:0}.cb-side{width:190px;overflow:auto;border-right:1px solid #2a303c;padding:6px;display:flex;flex-direction:column;gap:2px}
  .cb-side button{background:none;border:0;color:#b8c2d4;text-align:left;padding:6px 8px;border-radius:6px;cursor:pointer;font:13px system-ui}.cb-side button.on,.cb-side button:hover{background:#2f7dff33;color:#fff}
  .cb-grid{flex:1;overflow:auto;padding:10px;display:flex;flex-wrap:wrap;gap:10px;align-content:flex-start}
  .cb-tile{width:92px;text-align:center;cursor:grab;color:#dfe5f0;font:12px system-ui}.cb-ic{height:66px;border-radius:10px;background:#232936;border:1px solid #333b4a;display:flex;align-items:center;justify-content:center;font-size:30px;margin-bottom:4px}
  .cb-ic img{width:100%;height:100%;object-fit:contain;pointer-events:none}.cb-ic{overflow:hidden}.cb-tile:hover .cb-ic{border-color:#2f7dff}.cb-tile span{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .cb-open{position:absolute;left:10px;bottom:10px;z-index:7;background:#1b1f27;color:#e6ebf5;border:1px solid #3a4150;border-radius:8px;padding:6px 12px;font:13px system-ui;cursor:pointer}.cb-open:hover{background:#2f7dff}`;
  document.head.append(css);
}
