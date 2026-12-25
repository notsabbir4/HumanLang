/* HumanLang Play: the editor. Pick Movie or Game, build a 3D scene with the mouse, then play it, render it or export it. */
import * as AG from "./animgraph.js";
import * as BT from "./btree.js";
import * as MG from "./matgraph.js";
import * as THREE from "three";
import { PRESETS as FXP, PRESET_LIST, TEXTURES, defaults, normalize } from "./particles.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { TransformControls } from "three/addons/controls/TransformControls.js";
import { Stage } from "./stage.js";
import { openUIDesigner } from "./uidesign.js";
import { mountFlow } from "./flow.js";
import * as ME from "./meshedit.js";
import { installBlenderNav } from "./blendernav.js";
import { installContentBrowser } from "./contentbrowser.js";
import { openAnimEditor } from "./animeditor.js";
import * as GN from "./geonodes.js";
import * as CV from "./curves.js";
import { installFolderProjects } from "./folderproj.js";
import { installDebugger } from "./debugger.js";
import { installSelectTools } from "./selecttools.js";
import { readModelFiles, readModel, expandPicked, MODEL_ACCEPT } from "./importers.js";
import { installRigUI } from "./riggui.js";
let RIGUI = null;
import { SLOTS, classify, pickSet, normalIsDirectX, mapDataURL, hasMaps } from "./pbr.js";
import { Landscape } from "./landscape.js";
import { Modeler, toMesh, booleanOp, applyScale, originToCenter, exportOBJ, nextRev } from "./modeler.js";
const HS = () => self.HLScript;

const C = window.HLStudioCore, DEG = Math.PI / 180;
const $ = (s, r) => (r || document).querySelector(s);
const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const k in attrs || {}) {
    const v = attrs[k];
    if (k === "class") e.className = v; else if (k === "html") e.innerHTML = v; else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else if (v === true) e.setAttribute(k, ""); else if (v !== false && v != null) e.setAttribute(k, v);
  }
  kids.flat().forEach(c => { if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(c)); });
  return e;
}
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const r3 = n => Math.round(n * 1000) / 1000;
const desktop = !!(window.hlDesktop || /Electron/.test(navigator.userAgent));
const CINE = desktop || /[?&]cinematic/.test(location.search);   // Ultra and Cinematic (path tracing) are the desktop app's top quality

// ---------------------------------------------------------------- state
const S = {
  project: null, stage: null, orbit: null, tc: null, sel: null, tab: "object", tool: "translate", snap: false, space: "world",
  time: 0, autokey: true, camView: false, loop: true, tlPlaying: false, selKey: null, playing: false, undo: [], redo: [], cur: "", lastTag: "", lastT: 0, updaters: [], saved: true
};
window.__studio = S;

// ---------------------------------------------------------------- toast and modal
let toastT;
function modeler() { if (!S.modeler) S.modeler = new Modeler({ S, h, toast, commit, refreshInspector, refreshAll, addMeshObject }); return S.modeler; }
function landscape() { if (!S.landscape) S.landscape = new Landscape({ S, h, toast, commit, refreshInspector, refreshAll, addObject, select }); return S.landscape; }
const busyEdit = () => (S.modeler && S.modeler.active) || (S.landscape && S.landscape.active);
function editShape(mode) { const o = obj(); if (!o) { toast("Click a shape first, then press Tab."); return; } if (S.playing) return; if (o.mesh && (o.mesh.gn || o.mesh.curve)) { S.tab = "mesh"; refreshInspector(); toast("This shape is made by nodes or a curve. Press Bake to an editable shape first to edit its points."); return; } if (o.type === "terrain") { landscape().enter(o); return; } modeler().enter(o, mode); }
function addMeshObject(name, mesh, from) { const o = C.makeObject("mesh", { name, mesh: Object.assign(ME.newMeshData(mesh), { smooth: from && from.mesh ? from.mesh.smooth : 35 }) }); S.project.objects.push(o); if (from) { o.position = from.position.slice(); o.rotation = from.rotation.slice(); o.scale = from.scale.slice(); if (from.material) o.material = JSON.parse(JSON.stringify(from.material)); } o.mesh.rev = nextRev(); S.stage.sync(); commit("separate"); return o; }
function addMesh(kind, name, at) { const o = addObject("mesh", Object.assign(at ? { position: [at.x, 0.5, at.z] } : {}, { name: name || kind[0].toUpperCase() + kind.slice(1), mesh: ME.newMeshData(ME.PRIMITIVES[kind]()) })); o.mesh.smooth = (kind === "cube" || kind === "plane" || kind === "grid" || kind === "circle") ? 35 : 60; o.mesh.rev = nextRev(); S.stage.sync(); S.tab = "mesh"; refreshInspector(); return o; }
function toast(msg, ms) { const t = $("#toast"); t.textContent = msg; t.classList.add("on"); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("on"), ms || 2600); }
function modal(title, body, buttons) {
  const m = $("#modal"); m.innerHTML = ""; m.hidden = false;
  const box = h("div", { class: "box", role: "dialog", "aria-label": title }, h("h2", {}, title), body, h("div", { class: "row end" }, (buttons || []).map(b => h("button", { class: "btn" + (b.primary ? " primary" : ""), onclick: () => { if (!b.keep) closeModal(); b.run && b.run(); } }, b.label))));
  m.append(box); const first = $("input,select,button.primary", box); if (first) first.focus();
  return box;
}
function closeModal() { const m = $("#modal"); m.hidden = true; m.innerHTML = ""; }

// ---------------------------------------------------------------- storage (recent projects)
const DB = { db: null,
  open() { return new Promise(res => { try { const r = indexedDB.open("hl-studio", 2); r.onupgradeneeded = () => { const db = r.result; if (!db.objectStoreNames.contains("projects")) db.createObjectStore("projects", { keyPath: "id" }); if (!db.objectStoreNames.contains("history")) db.createObjectStore("history", { keyPath: "key", autoIncrement: true }).createIndex("pid", "pid"); }; r.onsuccess = () => { DB.db = r.result; res(true); }; r.onerror = () => res(false); } catch (e) { res(false); } }); },
  put(p) { return new Promise(res => { if (!DB.db) return res(false); try { const tx = DB.db.transaction("projects", "readwrite"); tx.objectStore("projects").put({ id: p.id, name: p.name, kind: p.kind, modified: Date.now(), data: p }); tx.oncomplete = () => res(true); tx.onerror = () => res(false); } catch (e) { res(false); } }); },
  all() { return new Promise(res => { if (!DB.db) return res([]); try { const r = DB.db.transaction("projects").objectStore("projects").getAll(); r.onsuccess = () => res(r.result.sort((a, b) => b.modified - a.modified)); r.onerror = () => res([]); } catch (e) { res([]); } }); },
  /** keep a copy of the project as it is now (the newest 12 per project are kept): your way back if something breaks */
  snap(p, why) { return new Promise(res => { if (!DB.db || !p || !p.id) return res(false); try {
    const tx = DB.db.transaction("history", "readwrite"), st = tx.objectStore("history"); st.put({ pid: p.id, name: p.name, kind: p.kind, t: Date.now(), why: why || "auto", objects: (p.objects || []).length, data: p });
    const q = st.index("pid").getAllKeys(IDBKeyRange.only(p.id)); q.onsuccess = () => { const keys = q.result.sort((a, b) => a - b); keys.slice(0, Math.max(0, keys.length - 12)).forEach(k => st.delete(k)); };
    tx.oncomplete = () => res(true); tx.onerror = () => res(false); } catch (e) { res(false); } }); },
  history(pid) { return new Promise(res => { if (!DB.db) return res([]); try { const r = DB.db.transaction("history").objectStore("history").index("pid").getAll(IDBKeyRange.only(pid)); r.onsuccess = () => res(r.result.sort((a, b) => b.t - a.t)); r.onerror = () => res([]); } catch (e) { res([]); } }); },
  del(id) { return new Promise(res => { if (!DB.db) return res(); try { const tx = DB.db.transaction("projects", "readwrite"); tx.objectStore("projects").delete(id); tx.oncomplete = () => res(); } catch (e) { res(); } }); }
};
let saveT;
function autosave() { clearTimeout(saveT); saveT = setTimeout(async () => { const ok = await DB.put(S.project); if (ok && Date.now() - (S.lastSnap || 0) > 10 * 60 * 1000) { S.lastSnap = Date.now(); DB.snap(S.project, "auto"); } $("#savestate").textContent = ok ? "Saved in this browser" : "Not saved here: use File > Save to computer"; S.saved = true; if (S.folderSave) S.folderSave(); }, 700); $("#savestate").textContent = "Saving…"; }

// ---------------------------------------------------------------- trust: earlier versions, and a report to send when something goes wrong
const PLAY_VERSION = "1.0 Forge";
const ERRLOG = []; let lastCalm = 0;
function noteErr(kind, msg) { ERRLOG.push({ t: new Date().toISOString(), kind, msg: String(msg).slice(0, 400) }); if (ERRLOG.length > 40) ERRLOG.shift(); if (Date.now() - lastCalm > 60000 && !navigator.webdriver) { lastCalm = Date.now(); try { toast("Something went wrong in Play. Your project is saved automatically (File > Earlier versions). Help > Report a problem copies the details.", 9000); } catch (e) { } } }
addEventListener("error", e => noteErr("error", (e.message || "") + " @" + String(e.filename || "").split("/").pop() + ":" + (e.lineno || 0)));
addEventListener("unhandledrejection", e => noteErr("promise", e.reason && e.reason.message || e.reason));
async function versionsDialog() {
  if (!S.project) return; const list = await DB.history(S.project.id), why = { opened: "When you opened it", auto: "Saved automatically while you worked", manual: "Kept by you" };
  const rows = list.length ? list.map(e => h("div", { class: "ver", style: "display:flex;gap:10px;align-items:center;padding:6px 0;border-bottom:1px solid var(--line)" }, h("div", { style: "flex:1" }, h("b", {}, new Date(e.t).toLocaleString()), h("div", { class: "muted" }, (why[e.why] || e.why) + " · " + e.objects + " object" + (e.objects === 1 ? "" : "s"))),
    h("button", { class: "btn sm", onclick: () => { const p = C.validate(JSON.parse(JSON.stringify(e.data))); p.id = C.uid(); p.name = (p.name || "Project") + " (earlier version)"; openProject(p, true); toast("Opened as a copy. Your current project is untouched.", 5000); } }, "Open as a copy"))) : [h("p", { class: "muted" }, "No earlier versions yet. Play keeps one when you open a project and one every 10 minutes while you work (the newest 12).")];
  modal("Earlier versions of " + (S.project.name || "this project"), h("div", {}, h("p", { class: "muted" }, "Play keeps copies of your project in this " + (window.hlDesktop ? "app" : "browser") + ". Opening one makes a new project, so nothing is overwritten."), ...rows), [["Keep a version now", async () => { await DB.snap(S.project, "manual"); closeModal(); versionsDialog(); }], ["Close", closeModal]]);
}
function reportText() {
  const L = [], st = S.stage, nav = navigator; let gl = "unknown";
  try { const c = st && st.renderer && st.renderer.getContext(), e = c && c.getExtension("WEBGL_debug_renderer_info"); gl = e ? c.getParameter(e.UNMASKED_RENDERER_WEBGL) + " (" + c.getParameter(e.UNMASKED_VENDOR_WEBGL) + ")" : c ? c.getParameter(c.RENDERER) : "unknown"; } catch (e) { }
  L.push("HumanLang Play " + PLAY_VERSION + (window.hlDesktop ? " (desktop app)" : " (web)"), "Time: " + new Date().toISOString(), "System: " + nav.userAgent, "Language: " + nav.language + ", cores: " + (nav.hardwareConcurrency || "?") + ", memory: " + (nav.deviceMemory || "?") + " GB", "Screen: " + screen.width + "x" + screen.height + " @" + (devicePixelRatio || 1) + "x",
    "Graphics: " + gl + (/swiftshader|llvmpipe|software|warp|basic render/i.test(gl) ? "  [software drawing: slow, no graphics card in use]" : ""));
  if (S.project) { const p = S.project, ri = st && st.renderer && st.renderer.info; L.push("", "Project: " + p.kind + ", " + (p.objects || []).length + " objects, " + Object.keys(p.assets || {}).length + " assets, " + (p.plugins || []).length + " plugins, logic: " + (p.logic ? p.logic.mode : "none") + ", format version " + p.version, "Drawing: " + (ri ? ri.render.calls + " draw calls, " + ri.render.triangles + " triangles" : "n/a")); }
  const d = S.lastDbg; if (d) { const bad = d.log.filter(m => m.lvl !== "info").slice(-15); L.push("", "Last game run, problems (" + bad.length + "):"); bad.forEach(m => L.push("  [" + m.lvl + "] " + m.text + (m.where ? " (" + m.where + ")" : ""))); }
  L.push("", "Recent errors in Play (" + ERRLOG.length + "):"); ERRLOG.forEach(e => L.push("  " + e.t + " " + e.kind + ": " + e.msg));
  L.push("", "This report holds counts and error messages only. It does not contain your project, scripts or pictures.");
  return L.join("\n");
}
function reportDialog() {
  const text = reportText(), ta = h("textarea", { readonly: true, style: "width:min(640px,80vw);height:300px;font:12px/1.4 ui-monospace,Menlo,Consolas,monospace" }); ta.value = text;
  modal("Report a problem", h("div", {}, h("p", { class: "muted" }, "Copy this and paste it into a new issue at github.com/notsabbir4/HumanLang/issues, with a sentence about what you were doing."), ta), [["Copy", () => { navigator.clipboard && navigator.clipboard.writeText(text).then(() => toast("Copied.", 1500)); }], ["Download .txt", () => download("play-report.txt", text, "text/plain")], ["Close", closeModal]]);
}

// ---------------------------------------------------------------- the gate: make or open a project
function showGate() {
  stopEverything();
  document.body.dataset.screen = "gate"; $("#app").hidden = true; $("#gate").hidden = false;
  gatePane("recent"); renderRecent();
}
function gatePane(name) {
  const ids = { recent: "#pane-recent", new: "#pane-new", app: "#dl" };
  Object.keys(ids).forEach(k => { const el = $(ids[k]); if (el) el.hidden = k !== name; });
  $$(".g-nav[data-pane]").forEach(b => b.classList.toggle("on", b.dataset.pane === name));
  $("#b-new").classList.toggle("on", name === "new");
  if (name === "new") buildNewPane();
}
/** a small picture for a template or project, drawn as SVG (no image files needed) */
function thumbSvg(kind, tpl) {
  const sky = kind === "movie" ? ["#2b2250", "#7a5cc4"] : ["#2f6fb5", "#9fd0f2"], gnd = kind === "movie" ? "#3a3550" : "#4c8a45";
  let g = "";
  const tree = (x, y, k) => '<path d="M' + x + ' ' + y + 'l' + (-9 * k) + ' ' + (22 * k) + 'h' + (18 * k) + 'z" fill="#1f6b3a"/><path d="M' + x + ' ' + (y + 10 * k) + 'l' + (-12 * k) + ' ' + (24 * k) + 'h' + (24 * k) + 'z" fill="#2a8a4b"/><rect x="' + (x - 2 * k) + '" y="' + (y + 33 * k) + '" width="' + (4 * k) + '" height="' + (6 * k) + '" fill="#5a3b22"/>';
  if (tpl === "blank") g = '<g stroke="#ffffff22" stroke-width="1">' + [20, 40, 60, 80].map(y => '<path d="M0 ' + y + 'H200"/>').join("") + [25, 50, 75, 100, 125, 150, 175].map(x => '<path d="M' + x + ' 0V100"/>').join("") + '</g><path d="M100 30v40M80 50h40" stroke="#ffffffaa" stroke-width="3" stroke-linecap="round"/>';
  else if (tpl === "world") g = '<path d="M0 78 Q50 52 90 68 T180 60 V100 H0z" fill="#3e7d3a"/><path d="M0 88 Q60 70 120 84 T200 78 V100 H0z" fill="' + gnd + '"/>' + tree(34, 48, 1) + tree(60, 54, .8) + tree(140, 44, 1.1) + tree(166, 56, .8) + '<ellipse cx="102" cy="82" rx="5" ry="3" fill="#00000040"/><rect x="99" y="66" width="6" height="14" rx="3" fill="#e8ecf5"/><circle cx="102" cy="63" r="4" fill="#e8ecf5"/>';
  else if (tpl === "physics") g = '<rect x="0" y="80" width="200" height="20" fill="' + gnd + '"/>' + [0, 1, 2, 3].map(i => '<rect x="' + (60 + i * 16) + '" y="64" width="16" height="16" fill="#b5833c" stroke="#7a5524"/>').join("") + [0, 1, 2].map(i => '<rect x="' + (68 + i * 16) + '" y="48" width="16" height="16" fill="#c8923f" stroke="#7a5524"/>').join("") + '<rect x="76" y="32" width="16" height="16" fill="#d9a24a" stroke="#7a5524"/><circle cx="140" cy="72" r="8" fill="#e5484d"/><circle cx="160" cy="40" r="7" fill="#e5484d"/><path d="M150 46 l4 8" stroke="#fff6" stroke-dasharray="2 3"/>';
  else if (tpl === "coins") g = '<rect x="0" y="86" width="200" height="14" fill="' + gnd + '"/><rect x="40" y="66" width="44" height="8" rx="2" fill="#8b6b4a"/><rect x="110" y="48" width="44" height="8" rx="2" fill="#8b6b4a"/>' + [[56, 58], [72, 58], [126, 40], [142, 40], [96, 78]].map(p => '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="5" fill="#ffd34d" stroke="#c9961a"/>').join("") + '<rect x="18" y="70" width="14" height="16" rx="2" fill="#e5484d"/><path d="M166 86 l8 -14 8 14z" fill="#7a7f8c"/>';
  else if (tpl === "showcase") g = '<rect x="0" y="82" width="200" height="18" fill="' + gnd + '"/><rect x="40" y="58" width="26" height="26" fill="#e5484d" stroke="#8a2528"/><circle cx="104" cy="66" r="14" fill="#4fa3ff"/><ellipse cx="156" cy="72" rx="20" ry="7" fill="none" stroke="#ffd34d" stroke-width="5"/><path d="M0 0 L200 0" stroke="none"/>';
  else g = '<rect x="0" y="80" width="200" height="20" fill="' + gnd + '"/><rect x="82" y="58" width="26" height="26" fill="#e5484d" stroke="#8a2528"/><circle cx="170" cy="22" r="9" fill="#fff4c2"/>';
  const cam = kind === "movie" && tpl !== "world" ? '<g transform="translate(20 20)" fill="#ffffffd0"><rect width="18" height="12" rx="2"/><path d="M18 3l8-4v14l-8-4z"/></g>' : "";
  const id = "sk" + kind + tpl;
  return '<svg viewBox="0 0 200 100" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><defs><linearGradient id="' + id + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + sky[0] + '"/><stop offset="1" stop-color="' + sky[1] + '"/></linearGradient></defs><rect width="200" height="100" fill="url(#' + id + ')"/>' + g + cam + '</svg>';
}
function thumb(kind, tpl) {   // a real picture of the sample project (falls back to a drawn one)
  window.__thumbSvg = thumbSvg;
  return '<img class="pic" src="play/thumbs/' + kind + '-' + tpl + '.jpg" alt="" loading="lazy" onerror="this.outerHTML=window.__thumbSvg(\'' + kind + '\',\'' + tpl + '\')">';
}
const TEMPLATES = {
  game: [
    ["blank", "Blank project", "Nothing at all. An empty world where you place every shape, light, character and rule yourself. Start from zero.", ["An empty world", "Add anything from the Add menu", "Write the rules with Script or Flow"]],
    ["empty", "Starter meadow", "A small meadow with a path, pine trees, rocks, glowing gems to collect and a character you can walk and jump with. A good place to start.", ["A meadow with trees, rocks and mountains", "Gems to collect", "A walking, jumping character"]],
    ["coins", "Sky islands", "Hop across floating islands above a lava sea. Collect the coins, dodge the spinners and reach the golden ring.", ["Floating islands and a lava sea", "12 coins and spinning hazards", "A goal ring to reach"]],
    ["world", "Open world", "A hilly valley with a forest, a cabin, a campfire, a pond and standing stones. Walk around it as a character.", ["Terrain with thousands of trees", "A cabin, campfire and pond", "Crates and glowing crystals to find"]],
    ["physics", "Physics toys", "A bowling lane, a row of dominoes and a pyramid of crates. Roll, push and knock everything over.", ["Real rigid-body physics", "A bowling lane with 10 pins", "Dominoes and a crate pyramid"]],
    ["arena", "Arena survival (shooter)", "Click to shoot waves of zombies in an arena. Take cover, grab health packs, smash crates, and survive until 10 are down. The rules are plain Script or Flow, so you can turn it into any shooter.", ["A gun, health and enemies that chase and bite", "Spawners, health packs and destroyable crates", "Win and lose rules you can edit"]],
    ["heist", "Villa job (stealth)", "A Hitman-style job. Sneak into a villa, take a guard's disguise, find the keycard, eliminate Mr Black and slip away unseen. Everything is made with your chosen system, so you can change the rules.", ["Guards with vision, civilians and a target", "Disguises, a keycard door and hiding places", "Objectives and a Silent Assassin rating"]]],
  movie: [
    ["blank", "Blank project", "Nothing at all. An empty set with no camera and no lights. Add everything yourself, then animate it on the timeline.", ["An empty set", "Add shapes, lights, cameras and characters", "A timeline to animate on"]],
    ["empty", "Empty studio", "A studio with a backdrop, three lights, an actor and a camera. Add things, animate them, render a video.", ["Studio floor, backdrop and lights", "A character standing on set", "A movie camera"]],
    ["showcase", "Animated showcase", "A product shot: shiny objects spinning under coloured lights, two cameras and music. Great for learning the timeline.", ["Keyframed objects and lights", "Two camera cuts", "Music and depth of field"]],
    ["world", "Open world", "A golden-hour scene: a hero waves, then walks past a campfire to the cabin. An establishing shot, then a follow shot.", ["Terrain, forest, cabin and campfire", "A character that waves and walks", "Two cameras and wind sound"]],
    ["physics", "Physics shot", "A heavy ball rolls down a ramp and smashes a brick wall. The physics is baked into keyframes for you.", ["56 bricks and a wrecking ball", "Physics baked into the timeline", "Two cameras and a boom sound"]]],
};
const NP = { kind: "game", tpl: "blank", logic: "script" };
function buildSysPicker() {
  const box = $("#np-sys"); if (!box) return; box.innerHTML = ""; box.hidden = NP.kind !== "game"; if (NP.kind !== "game") return;
  const card = (id, title, sub, text, extra) => h("button", { type: "button", class: "sys" + (NP.logic === id ? " on" : ""), role: "radio", "aria-checked": String(NP.logic === id), onclick: () => { NP.logic = id; buildNewPane(); } }, h("b", {}, title, h("i", {}, sub)), h("span", {}, text), extra);
  box.append(h("h3", {}, "1 · How will you make your game's rules?"), h("div", { class: "sysrow", role: "radiogroup", "aria-label": "How you make the game's rules" },
    card("script", "Script", "write HumanLang", "Type plain English, like a short recipe. Best if you like writing.", h("code", {}, 'when the player touches Keycard\n    give the player "keycard"\n    show message "Got it!"')),
    card("flow", "Flow", "connect blocks", "Join blocks with wires, like Unreal Blueprints but simpler. Best if you like seeing how things connect.", h("div", { class: "mini" }, h("i", {}, "When player touches"), h("u"), h("i", {}, "Give keycard"), h("u"), h("i", {}, "Show message")))), h("h3", { style: "margin-top:16px" }, "2 · Pick a starting point"));
}
function buildNewPane() {
  const tiles = $("#np-tiles"), prev = $("#np-prev"), name = $("#np-name"); buildSysPicker();
  $$(".np-cats .kind").forEach(b => b.classList.toggle("on", b.classList.contains(NP.kind)));
  if (!TEMPLATES[NP.kind].some(t => t[0] === NP.tpl)) NP.tpl = "blank";
  tiles.innerHTML = "";
  TEMPLATES[NP.kind].forEach(t => tiles.append(h("button", { class: "tile" + (t[0] === NP.tpl ? " on" : ""), type: "button", role: "option", "aria-selected": String(t[0] === NP.tpl), ondblclick: createFromGate, onclick: () => { NP.tpl = t[0]; buildNewPane(); } },
    h("span", { class: "th", html: thumb(NP.kind, t[0]) }), h("span", { class: "t" }, t[1]))));
  const t = TEMPLATES[NP.kind].find(x => x[0] === NP.tpl);
  prev.innerHTML = ""; prev.append(h("div", { class: "big", html: thumb(NP.kind, t[0]) }), h("h2", {}, t[1]), h("p", {}, t[2]), h("h4", {}, "What you get"), h("ul", {}, ...t[3].map(x => h("li", {}, x))), NP.kind === "game" ? h("h4", {}, "Game rules") : null, NP.kind === "game" ? h("p", {}, NP.logic === "flow" ? "Flow: connect blocks with wires." : "Script: write HumanLang in plain English.") : null, h("h4", {}, "Type"), h("p", {}, NP.kind === "movie" ? "Movie: a camera, a timeline, and a video file at the end." : "Game: press Play and walk around. Export it as a web page."));
  if (/^My first (game|movie)$/.test(name.value) || !name.value) name.value = NP.kind === "movie" ? "My first movie" : "My first game";
}
function createFromGate() {
  const name = $("#np-name").value.trim() || "Untitled";
  const p = C.newProject(name, NP.kind, NP.tpl, NP.logic); p.id = C.uid(); openProject(p, true);
}
async function renderRecent() {
  const box = $("#recent"); box.innerHTML = "";
  const list = await DB.all();
  if (!list.length) { box.append(h("div", { class: "empty-rec" }, "No projects yet. Press ", h("b", {}, "New project"), " to make your first one.")); return; }
  list.slice(0, 12).forEach(r => box.append(h("div", { class: "rec" },
    h("button", { class: "rec-open", onclick: () => openProject(C.validate(r.data)) }, h("span", { class: "th", html: thumb(r.kind, (r.data && r.data.template) || "empty") }), h("span", { class: "meta" }, h("b", {}, r.name), h("small", {}, new Date(r.modified).toLocaleString()))),
    h("span", { class: "tagk " + r.kind }, r.kind === "movie" ? "Movie" : "Game"),
    h("button", { class: "rec-del", title: "Remove from this list", "aria-label": "Remove " + r.name, onclick: async () => { if (confirm("Remove \"" + r.name + "\" from this browser? A saved .hlstudio file is not touched.")) { await DB.del(r.id); renderRecent(); } } }, "×"))));
}
function newProjectDialog() { if (document.body.dataset.screen !== "gate") showGate(); gatePane("new"); }
function openFileDialog() {
  const f = h("input", { type: "file", accept: ".hlstudio,.json,application/json", hidden: true });
  f.onchange = async () => {
    const file = f.files[0]; if (!file) return;
    try { const p = C.validate(JSON.parse(await file.text())); if (!p.id) p.id = C.uid(); openProject(p, true); }
    catch (e) { toast(e.message || "That file could not be opened.", 5000); }
  };
  document.body.append(f); f.click(); setTimeout(() => f.remove(), 60000);
}

// ---------------------------------------------------------------- opening a project in the editor
function stopEverything() { if (S.stage) { S.tlPlaying = false; S.stage.stopPlay(); } }
function openProject(p, fresh) {
  if (!p.id) p.id = C.uid();
  if (S.folder && !S._keepFolder && S.folderUnbind) S.folderUnbind();
  stopEverything(); if (S.modeler && S.modeler.active) S.modeler.exit(true); S.modeler = null; if (S.landscape && S.landscape.active) S.landscape.exit(true); S.landscape = null;
  if (S.stage) { S.stage.dispose(); S.stage = null; $("#stage").innerHTML = ""; }
  closeModal();
  if (!fresh && !S._keepFolder && p.id) { S.lastSnap = Date.now(); DB.snap(p, "opened"); } else if (fresh) S.lastSnap = Date.now();
  S.pluginsOk = false; S.project = p; S.sel = null; S.multi = new Set(); S.time = 0; S.camView = false; S.selKey = null; S.undo = []; S.redo = []; S.cur = JSON.stringify(strip(p)); S.tab = "object"; S.playing = false;
  document.body.dataset.screen = "editor"; document.body.dataset.kind = p.kind;
  $("#gate").hidden = true; $("#app").hidden = false;
  $("#app").dataset.kind = p.kind;
  const stage = S.stage = new Stage($("#stage"), p); stage.canLive = CINE; stage.onShaderError = msg => { toast("Your shader code has a problem:\n" + msg, 9000); const L = stage.logic; if (L) L.note("error", "Shader problem: " + msg.replace(/\n/g, " "), { line: 0 }, true); };
  S.orbit = new OrbitControls(stage.editCam, stage.renderer.domElement);
  S.orbit.enableDamping = true; S.orbit.dampingFactor = 0.12; S.orbit.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.ROTATE, RIGHT: THREE.MOUSE.PAN };
  S.orbit.target.set(0, 0.8, 0); S.orbit.maxPolarAngle = Math.PI * 0.499; S.orbit.addEventListener("change", () => { if (S.curveRedraw) S.curveRedraw(); stage.invalidate(); if (stage.ptActive) stage.ptCameraMoved(); });
  const tc = S.tc = new TransformControls(stage.editCam, stage.renderer.domElement);
  tc.addEventListener("dragging-changed", e => { S.orbit.enabled = !e.value; if (!e.value) endDrag(); else S.dragStart = snapshotSel(); });
  tc.addEventListener("objectChange", () => { writeBack(); stage.render(); });
  stage.scene.add(tc); tc.setMode(S.tool);
  installContentBrowser(S, { library: () => LIBRARY.packs, libraryUrl, placeLibraryModel, applyLibraryTexture, placeModel, makeVariant, updateAsset, addObject, addMesh, placeAsset, makeAsset, obj, select, commit, changed, toast, MESHES: ME.PRIMITIVES, soundList: () => { const o = []; Object.keys(C.SOUNDS).forEach(k => o.push(["builtin:" + k, C.SOUNDS[k]])); return o; } });
  RIGUI = installRigUI(S, { h, sect, numField, selField, checkField, toast, commit, refreshInspector });
const SELT = installSelectTools(S, { prefabs: () => S.project.prefabs || [], makeVariant, makeAsset, selObjs, obj, select, toast, changed, commit, addObject, setParent, busyEdit, duplicateSel, deleteSel, clearParentSel, rename });
  installBlenderNav(S, { sel: SELT, makeAsset, selObjs, parentSelected, clearParentSel, toast, busyEdit, obj, snapshotSel, writeBack, endDrag, focusSel, duplicateSel, deleteSel, editShape, fitView, select, changed, refreshValues, setTransformNow: (o, prop, v) => { setTransform(o, prop, v); changed("reset"); } });
  setSnap(S.snap); tc.setSpace(S.space);
  S.lgTab = "logic"; buildChrome(); document.body.classList.toggle("nobottom", p.kind === "game" && p.template !== "heist"); if (p.kind === "game" && p.template === "heist") { S.layout = S.layout || loadLayout(); if (S.layout.bottom < 320) S.layout.bottom = 340; } applyLayout(); resize(); fitView(); applyQuality();
  if (p.kind === "movie") stage.applyPose(0);
  stage.sync();
  refreshAll();
  if (fresh) { autosave(); }
  if (p.anim && p.anim.autobake) { delete p.anim.autobake; setTimeout(() => { if (S.stage && S.project === p) bakePhysics().then(() => { S.time = 0; applyTime(true); }); }, 700); return; }
  toast(p.kind === "movie" ? "Movie project ready. Add objects, then animate them on the timeline." : "Game project ready. Give an object the behaviour Player, then press Play.", 4200);
}
function strip(p) { return Object.assign({}, p, { assets: {} }); }

// ---------------------------------------------------------------- changes, undo and redo
function commit(tag) {
  const now = JSON.stringify(strip(S.project)); if (now === S.cur) return;
  const t = Date.now();
  if (!(tag && tag === S.lastTag && t - S.lastT < 800)) { S.undo.push(S.cur); if (S.undo.length > 120) S.undo.shift(); }
  S.cur = now; if (S.refreshContent) S.refreshContent(); S.lastTag = tag || ""; S.lastT = t; S.redo = []; S.saved = false; autosave(); updUndoBtns();
}
function restore(json) {
  const keepAssets = S.project.assets, p = JSON.parse(json); p.assets = keepAssets; S.project = p; S.stage.project = p; S.cur = json;
  if (S.sel && !p.objects.some(o => o.id === S.sel)) S.sel = null;
  S.stage.sync(); if (S.modeler && S.modeler.active) S.modeler.rebind(); if (S.landscape && S.landscape.active) S.landscape.rebind(); if (p.kind === "movie") applyTime(); refreshAll(); curveHandles(); if (p.kind === "game") buildBottom(); autosave(); updUndoBtns();
}
function undo() { if (!S.undo.length) return; S.redo.push(S.cur); restore(S.undo.pop()); S.lastTag = ""; }
function redo() { if (!S.redo.length) return; S.undo.push(S.cur); restore(S.redo.pop()); S.lastTag = ""; }
function updUndoBtns() { const u = $("#b-undo"), r = $("#b-redo"); if (u) { u.disabled = !S.undo.length; r.disabled = !S.redo.length; } }
const selObjs = () => S.project.objects.filter(o => S.multi && S.multi.has(o.id));
function obj(id) { return S.project.objects.find(o => o.id === (id || S.sel)); }
function changed(tag) { S.stage.sync(); if (S.project.kind === "movie") applyTime(true); commit(tag); refreshLists(); refreshValues(); }

// ---------------------------------------------------------------- gizmo -> project
function snapshotSel() {
  const o = obj(); if (!o) return null; if (S.stage) S.stage.frozen = new Set(S.multi); const all = {};
  const wall = {}; selObjs().forEach(x => { all[x.id] = { position: x.position.slice(), rotation: x.rotation.slice(), scale: x.scale.slice() }; const n = S.stage.nodes.get(x.id); if (n) wall[x.id] = { position: n.position.toArray(), rotation: [n.rotation.x / DEG, n.rotation.y / DEG, n.rotation.z / DEG], scale: n.scale.toArray() }; });
  return { id: o.id, position: o.position.slice(), rotation: o.rotation.slice(), scale: o.scale.slice(), all, wall };
}
const _M1 = new THREE.Matrix4(), _M2 = new THREE.Matrix4(), _Q = new THREE.Quaternion(), _V1 = new THREE.Vector3(), _V2 = new THREE.Vector3(), _E = new THREE.Euler();
function readNode(o, g) {
  const pn = o.parent && S.stage.nodes.get(o.parent);
  if (pn) { pn.updateMatrix(); _M1.copy(pn.matrix).invert(); _M2.compose(g.position, g.quaternion, g.scale); _M2.premultiply(_M1); _M2.decompose(_V1, _Q, _V2); _E.setFromQuaternion(_Q); o._p = _V1.toArray().map(r3); o._r = [_E.x / DEG, _E.y / DEG, _E.z / DEG].map(r3); o._s = _V2.toArray().map(r3); return; }
  o._p = g.position.toArray().map(r3); o._r = [g.rotation.x / DEG, g.rotation.y / DEG, g.rotation.z / DEG].map(r3); o._s = g.scale.toArray().map(r3); }
function writeBack() {
  const o = obj(), g = o && S.stage.nodes.get(o.id); if (!g) return;
  readNode(o, g); if (S.curveRedraw) S.curveRedraw();
  if (S.noFollow) selObjs().forEach(x => { const n = S.stage.nodes.get(x.id); if (n && x !== o) readNode(x, n); });
  // the other selected objects follow the one you are moving
  const d = S.dragStart; if (!S.noFollow && d && d.wall && S.multi.size > 1) {
    const ref = d.wall[o.id]; if (ref) {
      const dp = g.position.clone().sub(new THREE.Vector3(...ref.position)), dq = g.quaternion.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(ref.rotation[0] * DEG, ref.rotation[1] * DEG, ref.rotation[2] * DEG)).invert()), ds = g.scale.toArray().map((v, i) => ref.scale[i] ? v / ref.scale[i] : 1);
      selObjs().forEach(x => { if (x === o) return; const n = S.stage.nodes.get(x.id), b = d.wall[x.id]; if (!n || !b) return;
        n.position.set(b.position[0] + dp.x, b.position[1] + dp.y, b.position[2] + dp.z);
        if (S.tool === "rotate") n.quaternion.copy(dq).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(b.rotation[0] * DEG, b.rotation[1] * DEG, b.rotation[2] * DEG)));
        if (S.tool === "scale" && x.type !== "light" && x.type !== "camera") n.scale.set(b.scale[0] * ds[0], b.scale[1] * ds[1], b.scale[2] * ds[2]);
        readNode(x, n); });
    }
  }
  setField("position", o._p); setField("rotation", o._r); if (o.type !== "light" && o.type !== "camera") setField("scale", o._s);
}
function endDrag() {
  const before = S.dragStart; S.dragStart = null; let any = false; if (S.stage) S.stage.frozen = null;
  selObjs().forEach(o => {
    if (!o._p) return; const np = o._p, nr = o._r, ns = o._s; delete o._p; delete o._r; delete o._s;
    const b = before && before.all && before.all[o.id] || (before && before.id === o.id ? before : null); if (!b) return;
    const cP = np.some((v, i) => Math.abs(v - b.position[i]) > 1e-4), cR = nr.some((v, i) => Math.abs(v - b.rotation[i]) > 1e-4), cS = ns.some((v, i) => Math.abs(v - b.scale[i]) > 1e-4);
    if (cP) setTransform(o, "position", np); if (cR) setTransform(o, "rotation", nr); if (cS && o.type !== "light" && o.type !== "camera") setTransform(o, "scale", ns);
    any = true;
  });
  if (any) changed("drag");
}
/** write a position/rotation/scale; in a movie, an animated value becomes a keyframe at the playhead */
function setTransform(o, prop, v) {
  if (S.project.kind === "movie") {
    const tr = S.project.anim.tracks[o.id], has = tr && tr[prop];
    if (has || S.autokey) {
      if (!S.autokey) { toast("This is animated. Turn on Auto-key (or press I) to save the move as a keyframe."); return; }
      if (!has && S.time > 0.001) C.setKey(S.project.anim, o.id, prop, 0, o[prop]);
      C.setKey(S.project.anim, o.id, prop, S.time, v); o[prop] = v.slice(); return;
    }
  }
  o[prop] = v.slice();
}

// ---------------------------------------------------------------- tools
function setTool(t) { S.tool = t; if (S.tc) S.tc.setMode(t); if (S.modeler && S.modeler.active) S.modeler.setToolMode(t); $$("[data-tool]").forEach(b => b.classList.toggle("on", b.dataset.tool === t)); S.stage && S.stage.invalidate(); }
function setSnap(on) { S.snap = on; if (S.tc) { S.tc.setTranslationSnap(on ? 0.5 : null); S.tc.setRotationSnap(on ? 15 * DEG : null); S.tc.setScaleSnap(on ? 0.1 : null); } const b = $("#b-snap"); if (b) b.classList.toggle("on", on); }
function select(id, add) {
  if (!S.multi) S.multi = new Set();
  if (add && id) { if (S.multi.has(id)) { S.multi.delete(id); id = S.multi.size ? [...S.multi].pop() : null; } else S.multi.add(id); }
  else S.multi = new Set(id ? [id] : []);
  S.sel = id || null; S.selKey = null; S.stage.select(S.sel, [...S.multi].filter(x => x !== S.sel));
  const g = S.sel && S.stage.nodes.get(S.sel); const o = S.sel && obj();
  if (g && !S.playing) { S.tc.attach(g); S.tc.visible = true; } else { S.tc.detach(); }
  if (o && (o.type === "light" || o.type === "camera") && S.tool === "scale") setTool("translate");
  refreshAll(); curveHandles();
}
function addObject(type, over) {
  const o = C.makeObject(type, over); S.project.objects.push(o);
  const t = S.orbit.target; if (!over || !over.position) { o.position = [r3(t.x), type === "light" || type === "camera" ? o.position[1] : (type === "plane" ? 0 : 0.5), r3(t.z)]; if (type === "light" || type === "camera") o.position[0] = r3(t.x + (type === "camera" ? 8 : 3)); }
  if (S.project.kind === "game" && type === "cube" && !S.project.objects.some(x => x.behaviour.kind === "none" && x !== o)) { /* default kind none */ }
  S.stage.sync(); commit("add"); select(o.id); return o;
}
function deleteSel() {
  if (busyEdit()) return;
  if (S.selKey) { C.removeKey(S.project.anim, S.selKey.id, S.selKey.prop, S.selKey.t); S.selKey = null; applyTime(true); commit("key"); refreshAll(); return; }
  const gone = selObjs(); if (!gone.length) return; const ids = new Set(gone.map(x => x.id));
  S.stage.applyParents(); S.project.objects.forEach(x => { if (x.parent && ids.has(x.parent) && !ids.has(x.id)) { const w = worldOf(x); if (w) { const e = new THREE.Euler().setFromQuaternion(w.q); x.position = w.p.toArray().map(r3); x.rotation = [e.x / DEG, e.y / DEG, e.z / DEG].map(r3); x.scale = w.s.toArray().map(r3); } x.parent = null; } });
  S.project.objects = S.project.objects.filter(x => !ids.has(x.id)); ids.forEach(id => { delete S.project.anim.tracks[id]; }); S.project.anim.cuts = S.project.anim.cuts.filter(c => !ids.has(c.id));
  S.sel = null; S.multi = new Set(); S.stage.sync(); S.tc.detach(); S.stage.select(null, []); commit("del"); refreshAll();
}
const worldOf = o => { const n = S.stage.nodes.get(o.id); return n ? { p: n.position.clone(), q: n.quaternion.clone(), s: n.scale.clone() } : null; };
function descendants(id) { const out = new Set(); let grow = true; while (grow) { grow = false; S.project.objects.forEach(x => { if (x.parent && (x.parent === id || out.has(x.parent)) && !out.has(x.id)) { out.add(x.id); grow = true; } }); } return out; }
/** attach objects to a parent and keep them where they are */
function setParent(kids, parentId) {
  S.stage.applyParents();
  const list = kids.filter(o => o.id !== parentId && !(parentId && descendants(o.id).has(parentId)));
  list.forEach(o => {
    const n = S.stage.nodes.get(o.id); if (!n) return; n.updateMatrix(); const w = new THREE.Matrix4().compose(n.position, n.quaternion, n.scale), pn = parentId && S.stage.nodes.get(parentId);
    if (pn) { pn.updateMatrix(); w.premultiply(new THREE.Matrix4().copy(pn.matrix).invert()); }
    const p = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3(); w.decompose(p, q, sc); const e = new THREE.Euler().setFromQuaternion(q);
    o.parent = parentId || null; o.position = p.toArray().map(r3); o.rotation = [e.x / DEG, e.y / DEG, e.z / DEG].map(r3); if (o.type !== "light" && o.type !== "camera") o.scale = sc.toArray().map(r3);
  });
  S.stage.sync(); commit("parent"); refreshAll(); return list.length;
}
function parentSelected() { const a = obj(); if (!a) return toast("Select the things to attach, then the parent last."); const kids = selObjs().filter(o => o !== a); if (!kids.length) return toast("Select the things to attach first, then the parent last (Shift-click)."); const n = setParent(kids, a.id); toast(n + " attached to " + a.name + ". They move with it now (Alt+P frees them)."); }
function clearParentSel() { const k = selObjs().filter(o => o.parent); if (!k.length) return; setParent(k, null); toast("Freed."); }
// ---------------------------------------------------------------- my assets: anything you build can be saved and placed again
function makeAsset(name) {
  const list = selObjs(); if (!list.length) { toast("Select what you built first (Shift-click for several things)."); return; }
  const ids = new Set(list.map(o => o.id)); S.stage.applyParents();
  const roots = list.filter(o => !o.parent || !ids.has(o.parent)); const c = [0, 0]; roots.forEach(o => { c[0] += o.position[0]; c[1] += o.position[2]; }); c[0] /= roots.length; c[1] /= roots.length;
  S.project.prefabs = S.project.prefabs || [];
  const a = { id: C.uid(), name: name || (list.length === 1 ? list[0].name : "My asset " + (S.project.prefabs.length + 1)), origin: c, objs: list.map(o => { const n = JSON.parse(JSON.stringify(o)); if (n.parent && !ids.has(n.parent)) n.parent = null; return n; }) };
  S.project.prefabs.push(a); commit("asset"); toast("Saved as \"" + a.name + "\". Add > My assets puts it in again."); return a;
}
/** a variant keeps pointing at its base asset and only remembers what is different; change the base and every variant follows */
function makeVariant(base, name) {
  const list = selObjs(); if (!list.length) { toast("Select the changed copy first."); return null; }
  S.stage.applyParents(); const ids = new Set(list.map(o => o.id)), roots = list.filter(o => !o.parent || !ids.has(o.parent)), c = [0, 0];
  roots.forEach(o => { c[0] += o.position[0]; c[1] += o.position[2]; }); c[0] /= roots.length; c[1] /= roots.length;
  const objs = list.map(o => { const n = JSON.parse(JSON.stringify(o)); if (n.parent && !ids.has(n.parent)) n.parent = null; return n; });
  let over; try { over = C.variantOver(base.objs, base.origin, objs, c); } catch (e) { toast(e.message); return null; }
  const a = { id: C.uid(), name: name || base.name + " variant", origin: base.origin.slice(), base: base.id, over, objs: [] };
  S.project.prefabs.push(a); C.resolveVariants(S.project); commit("asset"); toast("Saved \"" + a.name + "\" as a variant of \"" + base.name + "\"."); return a;
}
/** put the selection back into an asset (variants of it update too) */
function updateAsset(a) {
  const list = selObjs(); if (!list.length) { toast("Select the changed objects first."); return false; }
  if (a.base) { const b = S.project.prefabs.find(x => x.id === a.base); if (!b) return false; S.stage.applyParents(); const ids = new Set(list.map(o => o.id)), roots = list.filter(o => !o.parent || !ids.has(o.parent)), c = [0, 0]; roots.forEach(o => { c[0] += o.position[0]; c[1] += o.position[2]; }); c[0] /= roots.length; c[1] /= roots.length; try { a.over = C.variantOver(b.objs, b.origin, list.map(o => { const n = JSON.parse(JSON.stringify(o)); if (n.parent && !ids.has(n.parent)) n.parent = null; return n; }), c); } catch (e) { toast(e.message); return false; } }
  else { const ids = new Set(list.map(o => o.id)); S.stage.applyParents(); const roots = list.filter(o => !o.parent || !ids.has(o.parent)), c = [0, 0]; roots.forEach(o => { c[0] += o.position[0]; c[1] += o.position[2]; }); c[0] /= roots.length; c[1] /= roots.length; a.origin = c; a.objs = list.map(o => { const n = JSON.parse(JSON.stringify(o)); if (n.parent && !ids.has(n.parent)) n.parent = null; return n; }); }
  C.resolveVariants(S.project); commit("asset"); toast("\"" + a.name + "\" updated" + (a.base ? "." : " (its variants follow).")); return true;
}
function placeAsset(a, at) {
  const t = at || S.orbit.target, map = new Map(), made = []; const dx = t.x - a.origin[0], dz = t.z - a.origin[1];
  a.objs.forEach(o => { const n = JSON.parse(JSON.stringify(o)); n.id = C.uid(); map.set(o.id, n.id); made.push(n); });
  made.forEach(n => { if (n.parent && map.has(n.parent)) n.parent = map.get(n.parent); else { n.parent = null; n.position = [r3(n.position[0] + dx), n.position[1], r3(n.position[2] + dz)]; } S.project.objects.push(n); });
  S.stage.sync(); commit("asset"); select(made[0].id); made.slice(1).forEach(n => select(n.id, true)); return made;
}
function assetsDialog() {
  const P = S.project; P.prefabs = P.prefabs || [];
  const body = h("div", {}, h("p", { class: "muted" }, "Build something once (shapes, lights, characters, anything), select it, and save it here. Then place it as many times as you like."),
    h("div", { class: "row" }, h("button", { class: "btn primary", onclick: () => { closeModal(); makeAsset(); } }, "Save the selection as an asset")),
    P.prefabs.length ? h("div", { class: "assets" }, P.prefabs.map(a => h("div", { class: "row", style: "align-items:center;gap:8px;margin:6px 0" },
      h("b", { style: "flex:1" }, a.name), h("span", { class: "muted" }, a.objs.length + (a.objs.length === 1 ? " object" : " objects")),
      h("button", { class: "btn", onclick: () => { closeModal(); placeAsset(a); } }, "Place"),
      h("button", { class: "btn", onclick: () => { const n = prompt("New name", a.name); if (n) { a.name = n.slice(0, 40); commit("asset"); assetsDialog(); } } }, "Rename"),
      h("button", { class: "btn", onclick: () => { P.prefabs = P.prefabs.filter(x => x !== a); commit("asset"); assetsDialog(); } }, "Delete")))) : h("p", { class: "muted" }, "Nothing saved yet."));
  modal("My assets", body, [{ label: "Close" }]);
}
function duplicateSel() {
  const list = selObjs(); if (!list.length) return; const ids = [], map = new Map();
  list.forEach(o => { const n = C.clone(o); n.id = C.uid(); n.name = o.name.replace(/ copy( \d+)?$/, "") + " copy"; map.set(o.id, n.id); if (list.length === 1) n.position = [o.position[0] + 1, o.position[1], o.position[2] + 1]; S.project.objects.push(n); ids.push(n.id); });
  S.project.objects.forEach(n => { if (ids.includes(n.id) && n.parent && map.has(n.parent)) n.parent = map.get(n.parent); });
  S.stage.sync(); commit("dup"); select(ids[0]); ids.slice(1).forEach(id => select(id, true));
}
function fitView() {
  const st = S.stage; const box = new THREE.Box3(), one = new THREE.Box3(), v = new THREE.Vector3();
  // frame the things you work with, not the huge scenery (terrain, forests, mountains, clouds, the lava sea)
  st.nodes.forEach(g => { const t = g.userData.type; if (t === "light" || t === "camera" || t === "plane" || t === "terrain" || t === "scatter" || t === "water") return; one.setFromObject(g); if (one.isEmpty()) return; one.getSize(v); if (Math.max(v.x, v.y, v.z) > 60) return; one.getCenter(v); if (Math.abs(v.x) > 70 || Math.abs(v.z) > 70 || v.y > 25 || v.y < -4) return; box.union(one); });
  if (box.isEmpty()) { st.editCam.position.set(9, 7, 11); S.orbit.target.set(0, 0.8, 0); return; }
  const c = box.getCenter(new THREE.Vector3()), sz = box.getSize(new THREE.Vector3()), r = Math.min(30, Math.max(3, Math.max(sz.x, sz.z, sz.y) * 0.5));
  S.orbit.target.copy(c); st.editCam.position.copy(c).add(new THREE.Vector3(1, 0.75, 1.15).normalize().multiplyScalar(r * 2.2)); S.orbit.update(); st.invalidate();
}
function focusSel() {
  const g = S.sel && S.stage.nodes.get(S.sel); if (!g) return fitView();
  const b = new THREE.Box3().setFromObject(g), c = b.getCenter(new THREE.Vector3()), r = Math.max(1.5, b.getSize(new THREE.Vector3()).length());
  const dir = S.stage.editCam.position.clone().sub(S.orbit.target).normalize();
  S.orbit.target.copy(c); S.stage.editCam.position.copy(c).add(dir.multiplyScalar(r * 2)); S.orbit.update(); S.stage.invalidate();
}
function viewFrom(dir) {
  const t = S.orbit.target, d = S.stage.editCam.position.distanceTo(t);
  S.stage.editCam.position.copy(t).add(new THREE.Vector3(...dir).normalize().multiplyScalar(d)); S.orbit.update(); S.camView = false; $("#b-camview") && $("#b-camview").classList.remove("on"); S.stage.useEditCamera(); resize();
}

// ---------------------------------------------------------------- the chrome (menus, panels)
function menu(label, items, o) {
  o = o || {};
  const wrap = h("div", { class: "menu " + (o.cls || "") }), btn = h("button", { class: "mbtn", type: "button", "aria-haspopup": "true", title: o.title || null }, label), list = h("div", { class: "mlist", role: "menu" });
  if (o.html) btn.innerHTML = o.html;
  const fill = () => {
    list.innerHTML = "";
    items.forEach(it => {
      if (it === "-") list.append(h("hr")); else if (it.head) list.append(h("div", { class: "mhead" }, it.head));
      else { const on = typeof it.check === "function" ? it.check() : it.check; list.append(h("button", { role: it.check !== undefined ? "menuitemcheckbox" : "menuitem", "aria-checked": it.check !== undefined ? String(!!on) : null, type: "button", disabled: it.disabled || null, onclick: () => { wrap.classList.remove("open"); it.run && it.run(); } },
        h("span", {}, it.check !== undefined ? h("span", { class: "ck" }, on ? "✓" : "") : null, it.label), it.key ? h("kbd", {}, it.key) : null)); }
    });
  };
  fill();
  btn.onclick = e => { e.stopPropagation(); const op = wrap.classList.contains("open"); $$(".menu.open").forEach(m => m.classList.remove("open")); if (!op) { fill(); wrap.classList.add("open"); } };
  wrap.append(btn, list); return wrap;
}
const ICO = {
  save: '<path d="M5 4h11l3 3v13H5z"/><path d="M8 4v5h7V4M8 20v-6h8v6"/>', plus: '<path d="M12 5v14M5 12h14"/>', help: '<circle cx="12" cy="12" r="9"/><path d="M9.500 9.500a2.500 2.500 0 1 1 3.500 2.300c-.7.400-1 .900-1 1.700M12 17h.01"/>',
  cam: '<rect x="3" y="7" width="13" height="10" rx="2"/><path d="M16 11l5-3v8l-5-3z"/>', search: '<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.500-4.500"/>', panel: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 15h18"/>',
  eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>', cube: '<path d="M12 3l8 4.500v9L12 21l-8-4.500v-9z"/><path d="M12 12l8-4.500M12 12v9M12 12L4 7.500"/>',
};
const icon = (d, n) => '<svg viewBox="0 0 24 24" width="' + (n || 18) + '" height="' + (n || 18) + '" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + "</svg>";
document.addEventListener("click", () => $$(".menu.open").forEach(m => m.classList.remove("open")));


// ---- viewport pills (like Unreal's Perspective / Lit / Show), status bar, bottom panel
function setShow(what, on) {
  if (what === "grid") { S.showGrid = on; if (S.stage && S.stage.grid) { S.stage.grid.visible = on; S.stage.dirty = true; } }
  if (what === "hint") { S.showHint = on; $("#hint").hidden = !on; }
}
function toggleBottom() { document.body.classList.toggle("nobottom"); if (S.project && S.project.kind === "game" && !document.body.classList.contains("nobottom") && S.layout && S.layout.bottom < 300) { S.layout.bottom = 320; applyLayout(); } const b = $("#st-panel"); if (b) b.classList.toggle("on", !document.body.classList.contains("nobottom")); resize(); }
function buildOverlay() {
  const view = $("#view"), old = $("#vo"); if (old) old.remove();
  const movie = S.project.kind === "movie", q = () => (S.project.settings.quality === "ultra" && CINE) ? "Ultra" : "Lit";
  const litItems = [{ head: "How the picture is drawn" }, { label: "Standard (fast, good for editing)", check: () => !(CINE && S.project.settings.quality === "ultra"), run: () => { S.project.settings.quality = "standard"; applyQuality(); commit("cine"); litBtn(); } },
    CINE ? { label: "Ultra (ambient occlusion, bounce light, film look)", check: () => S.project.settings.quality === "ultra", run: () => { S.project.settings.quality = "ultra"; applyQuality(); commit("cine"); litBtn(); } }
      : { label: "Ultra (desktop app only)", disabled: true, run: null }];
  const persp = menu("", [{ head: "Camera view" }, { label: "Perspective (free look)", run: () => { S.viewName = "Perspective"; vname(); } }, { label: "Front", run: () => viewFrom([0, 0.2, 1]) }, { label: "Right", run: () => viewFrom([1, 0.2, 0]) }, { label: "Top", run: () => viewFrom([0.001, 1, 0.001]) }, "-", { label: "Frame everything", key: "Home", run: fitView }, { label: "Animation editor (dope sheet, graph)", run: animEditor }, { label: "Blender controls (middle mouse orbits)", check: () => S.navMode === "blender", run: () => S.setNavMode("blender") }, { label: "Easy controls (drag to look around)", check: () => S.navMode !== "blender", run: () => S.setNavMode("easy") }, { label: "Orthographic / perspective", key: "Numpad 5", run: () => S.orbit && document.querySelector(".bn-b[data-b=ortho]").dispatchEvent(new PointerEvent("pointerdown")) }, { label: "Wireframe / solid", key: "Z", run: () => S.setShading(S.shading === "wire" ? "solid" : "wire") },
    ...(movie ? [{ label: "Look through the movie camera", run: toggleCamView }] : [])], { cls: "pillmenu", html: '<span id="vname">Perspective</span> <i class="caret">▼</i>' });
  const lit = menu("", litItems, { cls: "pillmenu", html: '<span id="litname">' + q() + '</span> <i class="caret">▼</i>' });
  const show = menu("", [{ head: "Show in the 3D view" }, { label: "Grid", check: () => S.showGrid !== false, run: () => setShow("grid", S.showGrid === false) }, { label: "Hint bar", check: () => S.showHint !== false, run: () => setShow("hint", S.showHint === false) }, { label: "Gizmos and helpers", check: () => S.stage.helpers !== false, run: () => S.stage.setHelpers(S.stage.helpers === false) }], { cls: "pillmenu", html: 'Show <i class="caret">▼</i>' });
  const hamb = menu("", viewItemsForPill(), { cls: "pillmenu", html: icon('<path d="M4 7h16M4 12h16M4 17h16"/>', 15), title: "View options" });
  function litBtn() { const e = $("#litname"); if (e) e.textContent = q(); const sb = $("#st-q"); if (sb) sb.textContent = q() === "Ultra" ? "Ultra quality" : "Standard quality"; }
  function vname() { const e = $("#vname"); if (e) e.textContent = S.viewName || "Perspective"; }
  S.vname = vname;
  view.append(h("div", { id: "vo" }, hamb, persp, lit, show));
  if (!S._vpHook) { S._vpHook = true; $("#stage").addEventListener("pointerdown", () => { if (S.viewName && S.viewName !== "Perspective") { S.viewName = "Perspective"; S.vname && S.vname(); } }); }
}
function viewItemsForPill() { return [{ label: "Show the bottom panel", check: () => !document.body.classList.contains("nobottom"), run: toggleBottom }, { label: "Quick tour", run: () => startTour(true) }, { label: "Keyboard shortcuts", run: shortcutsDialog }]; }
function buildStatus() {
  const st = $("#status"); st.innerHTML = "";
  st.append(h("button", { id: "st-panel", class: "on", title: "Show or hide the bottom panel", onclick: toggleBottom, html: icon(ICO.panel, 13) + (S.project.kind === "movie" ? "Timeline" : (S.project.logic && S.project.logic.mode === "flow" ? "Flow" : "Script")) }),
    h("span", { id: "st-count" }, ""), h("span", { class: "grow" }), h("span", { id: "st-q" }, (S.project.settings.quality === "ultra" && CINE) ? "Ultra quality" : "Standard quality"),
    h("span", { id: "st-save" }, h("span", { class: "dot" }), "Autosaved"));
  updCount();
}
function updCount() { const e = $("#st-count"); if (!e || !S.project) return; const n = S.project.objects.length; e.textContent = n + (n === 1 ? " object" : " objects") + (S.sel ? " (1 selected)" : ""); }
// ---- help: shortcuts and the quick tour
function shortcutsDialog() {
  const rows = [["G", "Move"], ["R", "Rotate"], ["S", "Scale"], ["F", "Frame what is selected"], ["Home", "Frame everything"], ["Shift+D", "Duplicate"], ["X or Delete", "Delete"], ["Ctrl+Z / Ctrl+Y", "Undo / redo"], ["Ctrl+S", "Save to your computer"], ["Drag", "Look around"], ["Right-drag", "Slide the view"], ["Wheel", "Zoom"], ["W A S D", "Walk (when playing)"], ["Space", "Jump (game) / play (movie)"], ["Esc", "Stop playing"]];
  modal("Keyboard shortcuts", h("dl", { class: "keys" }, ...rows.flatMap(r => [h("dt", {}, r[0]), h("dd", {}, r[1])])), [{ label: "Close", primary: true }]);
}
function startTour(force) {
  try { if (!force && (localStorage.getItem("hl-play-tour") || navigator.webdriver)) return; localStorage.setItem("hl-play-tour", "1"); } catch (e) { if (!force && navigator.webdriver) return; }
  const movie = S.project.kind === "movie";
  const steps = [
    ["#view", "This is your world", "Drag to look around, scroll to zoom, right-drag to slide. Click a thing to select it, then drag its coloured arrows."],
    ["#side .pane:first-child", "The Outliner lists everything", "Every shape, light and character in your project. Click a name to select it. The eye hides it."],
    ["#side .pane.grow", "Details: change anything", "Position, colour, physics, sound. Click a section title to fold it. " + (movie ? "" : "Use the Behaviour tab to make a Player, coins and hazards.")],
    ["#top .tmenu", "Add things", "Shapes, lights, cameras, terrain, forests, a walking character, your own 3D models and sounds."],
    [movie ? "#b-render" : "#b-play", movie ? "Render your movie" : "Press Play", movie ? "Turns your timeline into a video file you can share." : "Try your game right here. Walk with W A S D and jump with Space. Press Esc to stop."],
    ["#bottom", movie ? "The timeline" : "Your game as code", movie ? "Drag along the ruler to move in time. Move something and press Insert key to animate it." : "Play writes HumanLang code for you. Download it to run with the HumanLang engine."]];
  let i = 0; const root = h("div", { id: "tour" }); document.body.append(root);
  const end = () => root.remove();
  const show = () => {
    const [sel, title, text] = steps[i], el = $(sel); if (!el || el.offsetParent === null && sel !== "#bottom") { if (++i < steps.length) show(); else end(); return; }
    const r = el.getBoundingClientRect(), pad = 4; root.innerHTML = "";
    const spot = h("div", { class: "spot", style: "left:" + (r.left - pad) + "px;top:" + (r.top - pad) + "px;width:" + (r.width + pad * 2) + "px;height:" + (r.height + pad * 2) + "px" });
    const card = h("div", { class: "card", role: "dialog", "aria-label": title }, h("h3", {}, title), h("p", {}, text),
      h("div", { class: "row" }, h("span", { class: "n" }, (i + 1) + " of " + steps.length), h("button", { class: "btn sm", onclick: end }, "Skip"), h("button", { class: "btn sm primary", onclick: () => { if (++i < steps.length) show(); else end(); } }, i === steps.length - 1 ? "Done" : "Next")));
    root.append(spot, card);
    const W = innerWidth, H = innerHeight; let x = r.right + 14, y = r.top; if (x + 310 > W) x = Math.max(10, r.left - 314); if (x < 10 || x + 310 > W) { x = Math.min(W - 310, Math.max(10, r.left)); y = r.bottom + 12; }
    if (y + 190 > H) y = Math.max(10, H - 200); card.style.left = x + "px"; card.style.top = y + "px";
  };
  show();
}

function buildChrome() {
  const p = S.project, movie = p.kind === "movie";
  const top = $("#top"); top.innerHTML = "";
  const nameIn = h("input", { id: "pname", type: "text", value: p.name, maxlength: 60, "aria-label": "Project name", onchange: e => { p.name = e.target.value.trim() || "Untitled"; commit("name"); } });
  const addItems = [{ label: "My assets…", run: assetsDialog }, "-", { head: "Procedural" }, { label: "Curve (pipe, road, rail)", run: () => addProcedural("curve") }, { label: "Geometry nodes shape", run: () => addProcedural("gn", "rock") }, "-", { head: "Shapes" }, ...["cube", "sphere", "plane", "cylinder", "cone", "torus"].map(t => ({ label: t[0].toUpperCase() + t.slice(1), run: () => addObject(t) })), "-", { head: "Lights and cameras" },
    { label: "Sun light", run: () => addObject("light", { name: "Sun", light: { kind: "sun", color: "#fff4e0", intensity: 3, distance: 0, angle: 45 }, position: [8, 14, 6] }) },
    { label: "Point light", run: () => addObject("light") }, { label: "Spot light", run: () => addObject("light", { name: "Spot", light: { kind: "spot", color: "#ffffff", intensity: 120, distance: 0, angle: 35 }, position: [0, 8, 0] }) },
    { label: "Camera", run: () => addObject("camera") }, "-", { head: "Effects" },
    ...PRESET_LIST.map(([k, n]) => ({ label: n, run: () => addEffect(k) })),
    "-", { head: "Modelling (editable shapes)" },
    ...[["cube", "Cube"], ["plane", "Plane"], ["grid", "Grid (10 x 10)"], ["circle", "Circle"], ["cylinder", "Cylinder"], ["cone", "Cone"], ["sphere", "Sphere"], ["icosphere", "Ico sphere (even triangles)"], ["torus", "Torus (ring)"]].map(([k, n]) => ({ label: n, run: () => addMesh(k) })),
    "-", { head: "Worlds and characters" },
    { label: "Terrain (hills, any size)", run: () => { const o = addObject("terrain", { position: [0, 0, 0] }); S.tab = "terrain"; refreshInspector(); } },
    { label: "Water (lake, sea, river)", run: () => { const o = addObject("water", { position: [S.orbit.target.x, 0, S.orbit.target.z] }); S.tab = "water"; refreshInspector(); } },
    { label: "Forest, rocks, grass (scatter)", run: () => { const o = addObject("scatter", { position: [0, 0, 0] }); S.tab = "scatter"; refreshInspector(); } },
    { label: "Vehicle (drivable car)", run: () => { const o = addObject("model", { name: "Car", asset: "builtin:car", position: [S.orbit.target.x, 0, S.orbit.target.z] }); o.behaviour = Object.assign({}, o.behaviour, { kind: "vehicle", top: 26, accel: 11, turn: 1.9, grip: 6, color: "#c0392b" }); S.stage.sync(); changed("beh"); } },
    { label: "Character (rigged, with animations)", run: () => { const o = addObject("model", { name: "Character", asset: "builtin:mannequin", position: [S.orbit.target.x, 0, S.orbit.target.z] }); o.anim.clip = "Idle"; S.stage.sync(); changed("anim"); } },
    "-", { label: "Import 3D model (.glb .gltf .fbx .obj .dae .stl .ply .zip)…", run: importModel }, { label: "Import sound (.wav, .mp3, .ogg)…", run: () => importSound() }];
  const mb = h("div", { class: "menubar" }), tbr = h("div", { class: "toolbar" });
  const viewItems = [{ label: "Reset panel sizes", run: resetLayout }, "-", { label: "Frame everything", key: "Home", run: fitView }, { label: "Front view", run: () => viewFrom([0, 0.2, 1]) }, { label: "Right view", run: () => viewFrom([1, 0.2, 0]) }, { label: "Top view", run: () => viewFrom([0.001, 1, 0.001]) }, "-",
    { label: "Show the grid", check: () => S.showGrid !== false, run: () => setShow("grid", S.showGrid === false) }, { label: "Show the hint bar", check: () => S.showHint !== false, run: () => setShow("hint", S.showHint === false) }, { label: "Show the bottom panel", check: () => !document.body.classList.contains("nobottom"), run: toggleBottom }];
  const helpItems = [{ label: "Quick tour of Play", run: () => startTour(true) }, { label: "Report a problem (copy the details)…", run: reportDialog }, { label: "What is in the app and what is coming", run: roadmapDialog }, { label: "Keyboard shortcuts", run: shortcutsDialog }, "-", { label: "Play guide on the website", run: () => window.open("https://github.com/notsabbir4/HumanLang/blob/main/docs/play.md", "_blank", "noopener") }];
  mb.append(
    h("a", { class: "brand", href: desktop ? "#" : "index.html", title: desktop ? "HumanLang Play" : "Back to the HumanLang website", onclick: desktop ? e => e.preventDefault() : null }, h("img", { class: "logo", src: new URL("./play-icon.png", import.meta.url).href, alt: "", width: 26, height: 26 }), h("span", { class: "bt" }, "Play")),
    menu("File", [{ label: "New project…", run: () => { if (confirmLeave()) showGate(); } }, { label: "Open project file…", run: openFileDialog }, ...(FP ? [{ label: "Open project folder…", run: () => FP.openFolder() }, { label: "Save project as a folder…", run: () => FP.saveAsFolder() }, { label: "Show the project folder", run: () => FP.isBound() ? FP.reveal() : toast("This project is not saved in a folder yet.") }, { label: "Stop saving to the folder", run: () => FP.isBound() ? (FP.unbind(), toast("Not saving to the folder any more.")) : null }] : []), { label: "Save to computer", key: "Ctrl+S", run: saveFile }, { label: "Earlier versions of this project…", run: versionsDialog }, "-",
      { head: "Export" }, { label: "HumanLang script (.hum)", run: exportHL }, ...(movie ? [{ label: "Render video (.webm)…", run: () => renderDialog("video") }, { label: "Render picture frames (.zip)…", run: () => renderDialog("frames") }, { label: "Save current picture (.png)", run: savePicture }, ...(CINE ? [{ label: "Cinematic still, path traced (.png)…", run: () => stillDialog() }] : [])]
        : [{ label: "Game as a web page (.html)", run: exportGame }, ...(window.hlDesktop && window.hlDesktop.exportGame ? [{ label: "Game as a program (a folder that runs on its own)…", run: exportProgram }] : []), { label: "Save current picture (.png)", run: savePicture }, ...(CINE ? [{ label: "Cinematic still, path traced (.png)…", run: () => stillDialog() }] : [])]), "-", { label: "Back to project list", run: () => { if (confirmLeave()) showGate(); } }]),
    menu("Edit", [{ label: "Undo", key: "Ctrl+Z", run: undo }, { label: "Redo", key: "Ctrl+Y", run: redo }, "-", { label: "Attach selected to the last one picked", key: "Ctrl+P", run: parentSelected }, { label: "Free from parent", key: "Alt+P", run: clearParentSel }, { label: "Save the selection as my asset…", run: () => makeAsset() }, "-", { label: "Duplicate", key: "Shift+D", run: duplicateSel }, { label: "Delete", key: "X", run: deleteSel }, { label: "Frame selected", key: "F", run: focusSel }]),
    menu("Add", addItems), menu("View", viewItems), menu("Help", helpItems),
    h("span", { class: "grow" }), nameIn, h("span", { id: "savestate", class: "muted" }, ""));
  const tsep = () => h("span", { class: "tsep" });
  tbr.append(
    h("button", { class: "tbtn", id: "b-save", title: "Save to your computer (Ctrl+S)", html: icon(ICO.save, 19) + "<span>Save</span>", onclick: saveFile }), tsep(),
    h("button", { id: "b-undo", class: "tbtn", title: "Undo (Ctrl+Z)", "aria-label": "Undo", html: icon('<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>', 19) + "<span>Undo</span>", onclick: undo }),
    h("button", { id: "b-redo", class: "tbtn", title: "Redo (Ctrl+Y)", "aria-label": "Redo", html: icon('<path d="M15 14l5-5-5-5"/><path d="M20 9H10a6 6 0 0 0 0 12h3"/>', 19) + "<span>Redo</span>", onclick: redo }), tsep(),
    menu("", addItems, { cls: "tmenu", title: "Add shapes, lights, characters, terrain and more", html: icon(ICO.plus, 19) + "<span>Add <i class=\"caret\">▼</i></span>" }),
    movie ? null : h("button", { class: "tbtn", id: "b-ui", title: "Menus, buttons and the on-screen display", html: icon('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 12h10"/>', 19) + "<span>Menus</span>", onclick: () => openUIDesigner({ S, h, commit, pickFile, readDataURL, uid: C.uid }) }),
    movie ? null : h("button", { class: "tbtn", id: "b-logic", title: "Write the rules of your game", html: icon('<path d="M8 6l-6 6 6 6M16 6l6 6-6 6"/>', 19) + "<span>" + (p.logic && p.logic.mode === "flow" ? "Flow" : "Script") + "</span>", onclick: () => { S.lgTab = "logic"; if (document.body.classList.contains("nobottom")) toggleBottom(); else buildBottom(); } }),
    movie ? null : h("button", { class: "tbtn", id: "b-console", title: "Console and debugger: messages, errors, variables, profiler, tests (press the backtick key while playing)", html: icon('<path d="M4 5h16v14H4zM7 10l3 2-3 2M12 15h5"/>', 19) + "<span>Console</span>", onclick: () => { if (S.playing) DBG.open(); else { S.lgTab = "console"; if (document.body.classList.contains("nobottom")) toggleBottom(); else buildBottom(); } } }),
    h("span", { class: "kindbadge " + p.kind }, movie ? "Movie" : "Game"),
    h("span", { class: "grow" }),
    movie ? h("button", { class: "playbtn render", id: "b-render", title: "Render your movie to a video file", onclick: () => renderDialog("video"), html: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="7"/></svg>Render movie' })
      : h("button", { class: "playbtn", id: "b-play", title: "Try your game", onclick: togglePlay, html: '<svg viewBox="0 0 24 24"><path d="M7 4l13 8-13 8z"/></svg>Play' }),
    h("span", { class: "grow" }),
    h("button", { class: "tbtn", title: "Take the quick tour", html: icon(ICO.help, 19) + "<span>Tour</span>", onclick: () => startTour(true) }));
  top.append(mb, tbr);
  updUndoBtns();
  // left tools
  const tools = $("#tools"); tools.innerHTML = "";
  const ic = (d) => '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + d + "</svg>";
  const tb = (key, label, svg, run, tip) => h("button", { class: "tool", "data-tool": key, title: tip || label, "aria-label": label, html: ic(svg) + "<span>" + label + "</span>", onclick: run });
  tools.append(...[
    tb("translate", "Move", '<path d="M12 3v18M3 12h18M12 3l-3 3M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3"/>', () => setTool("translate"), "Move (G)"),
    tb("rotate", "Rotate", '<path d="M20 12a8 8 0 1 1-3-6.2M20 4v5h-5"/>', () => setTool("rotate"), "Rotate (R)"),
    tb("scale", "Scale", '<path d="M4 20V4h16M4 20l7-7M14 8h6v6"/><rect x="4" y="12" width="8" height="8"/>', () => setTool("scale"), "Scale (S)"),
    h("hr"),
    h("button", { class: "tool", id: "b-snap", title: "Snap to a grid", html: ic('<path d="M4 4h16v16H4zM4 12h16M12 4v16"/>') + "<span>Snap</span>", onclick: () => setSnap(!S.snap) }),
    h("button", { class: "tool", id: "b-space", title: "Move along world or local axes", html: ic('<circle cx="12" cy="12" r="8"/><path d="M12 4v16M4 12h16"/>') + "<span>World</span>", onclick: e => { S.space = S.space === "world" ? "local" : "world"; S.tc.setSpace(S.space); e.currentTarget.querySelector("span").textContent = S.space === "world" ? "World" : "Local"; } }),
    h("hr"),
    CINE ? h("button", { class: "tool", id: "b-pt", title: "Preview with the path tracer (real bouncing light)", html: ic('<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/>') + "<span>Trace</span>", onclick: togglePT }) : null,
    h("button", { class: "tool", title: "Frame everything (Home)", html: ic('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>') + "<span>Frame</span>", onclick: fitView }),
    h("button", { class: "tool", title: "Front view", html: ic('<rect x="5" y="5" width="14" height="14"/>') + "<span>Front</span>", onclick: () => viewFrom([0, 0.2, 1]) }),
    h("button", { class: "tool", title: "Right view", html: ic('<path d="M5 5h14v14H5zM5 5l5 5"/>') + "<span>Right</span>", onclick: () => viewFrom([1, 0.2, 0]) }),
    h("button", { class: "tool", title: "Top view", html: ic('<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/>') + "<span>Top</span>", onclick: () => viewFrom([0.001, 1, 0.001]) }),
    !movie ? null : h("button", { class: "tool", id: "b-camview", title: "Look through the movie camera", html: ic('<rect x="3" y="7" width="13" height="10" rx="2"/><path d="M16 11l5-3v8l-5-3z"/>') + "<span>Camera</span>", onclick: toggleCamView })].filter(Boolean));
  setTool(S.tool); setSnap(S.snap);
  // right side
  buildSide(); buildBottom();
  if (!$("#ptinfo")) $("#view").append(h("div", { id: "ptinfo", class: "ptinfo", hidden: true }));
  buildOverlay(); buildStatus();
  S.applyNav ? S.applyNav() : ($("#hint").innerHTML = "Drag: look around &middot; Wheel: zoom &middot; Click: select");
}
function confirmLeave() { return true; }

// ---- right side: outliner + inspector
function buildSide() {
  const side = $("#side"); side.innerHTML = "";
  const search = h("div", { class: "osearch", html: icon(ICO.search, 14) }, h("input", { type: "text", placeholder: "Search objects…", "aria-label": "Search objects", oninput: e => { S.filter = e.target.value.trim().toLowerCase(); refreshLists(); } }));
  side.append(h("div", { class: "pane" }, h("div", { class: "ph" }, "Outliner", h("span", { class: "cnt", id: "o-count" }, "")), search, h("div", { class: "ohead" }, h("span", {}, "Label"), h("span", {}, "Type")), h("div", { id: "outliner", class: "outliner", role: "listbox", "aria-label": "Objects in the scene" })),
    h("div", { class: "pane grow" }, h("div", { class: "tabs", id: "tabs", role: "tablist" }), h("div", { id: "inspector", class: "inspector" })));
  refreshLists(); refreshInspector();
}
const ICON = { cube: "■", sphere: "●", plane: "▬", cylinder: "▮", cone: "▲", torus: "◎", light: "☀", camera: "▣", model: "◆", group: "▦" };
function refreshLists() {
  setTimeout(refreshLogicNames, 0);
  const ol = $("#outliner"); if (!ol) return; ol.innerHTML = "";
  const flt = S.filter || "", TYPE = { particles: "Particles", cube: "Cube", sphere: "Sphere", plane: "Plane", cylinder: "Cylinder", cone: "Cone", torus: "Torus", light: "Light", camera: "Camera", model: "Model", terrain: "Terrain", scatter: "Scatter", group: "Group" };
  const ordered = [], seen = new Set(), kidsOf = id => S.project.objects.filter(x => x.parent === id), ids0 = new Set(S.project.objects.map(x => x.id));
  const walk = (o, d) => { if (seen.has(o.id)) return; seen.add(o.id); ordered.push([o, d]); if (!(S.folded && S.folded.has(o.id))) kidsOf(o.id).forEach(k => walk(k, d + 1)); };
  S.project.objects.filter(x => !x.parent || !ids0.has(x.parent)).forEach(o => walk(o, 0));
  const shown = ordered.filter(([o]) => !(flt && o.name.toLowerCase().indexOf(flt) < 0 && (TYPE[o.type] || "").toLowerCase().indexOf(flt) < 0)).map(x => x[0]), ST = () => S.selTools;
  ol.ondragover = e => { if (S.dragRows) { e.preventDefault(); ol.classList.add("drop"); } }; ol.ondragleave = e => { if (e.target === ol) ol.classList.remove("drop"); };
  ol.ondrop = e => { ol.classList.remove("drop"); if (S.dragRows && e.target === ol) { e.preventDefault(); ST().dropOn(null, e); } };
  ordered.forEach(([o, depth]) => {
    if (flt && o.name.toLowerCase().indexOf(flt) < 0 && (TYPE[o.type] || "").toLowerCase().indexOf(flt) < 0) return;
    const row = h("div", { class: "orow" + (S.multi && S.multi.has(o.id) ? " on" : "") + (o.id === S.sel ? " active" : ""), role: "option", style: depth ? "padding-left:" + (8 + depth * 16) + "px" : null, "aria-selected": String(o.id === S.sel), tabindex: 0, draggable: "true", onclick: e => ST() ? ST().rowClick(o, e, shown) : select(o.id, e.shiftKey || e.ctrlKey || e.metaKey), onkeydown: e => { if (e.key === "Enter") select(o.id); }, ondblclick: () => rename(o),
      ondragstart: e => ST().dragStart(o, e), ondragend: () => { S.dragRows = null; document.querySelectorAll(".orow.drop").forEach(x => x.classList.remove("drop")); },
      ondragover: e => { if (S.dragRows && !S.dragRows.includes(o.id)) { e.preventDefault(); e.stopPropagation(); e.currentTarget.classList.add("drop"); } }, ondragleave: e => e.currentTarget.classList.remove("drop"),
      ondrop: e => { e.preventDefault(); e.stopPropagation(); e.currentTarget.classList.remove("drop"); ST().dropOn(o, e); }, oncontextmenu: e => ST().menu(o, e) },
      kidsOf(o.id).length ? h("button", { class: "fold", title: "Show or hide what is attached", onclick: e => { e.stopPropagation(); S.folded = S.folded || new Set(); S.folded.has(o.id) ? S.folded.delete(o.id) : S.folded.add(o.id); refreshLists(); } }, S.folded && S.folded.has(o.id) ? "▸" : "▾") : null, h("span", { class: "oi" }, ICON[o.type] || "■"), h("span", { class: "on" }, o.name), S.project.kind === "game" && o.behaviour && o.behaviour.kind !== "none" ? h("span", { class: "bh" }, o.behaviour.kind) : null,
      h("span", { class: "otype" }, TYPE[o.type] || o.type),
      h("button", { class: "eye", title: o.visible ? "Hide" : "Show", "aria-label": (o.visible ? "Hide " : "Show ") + o.name, onclick: e => { e.stopPropagation(); o.visible = !o.visible; changed("vis"); } }, o.visible ? "👁" : "·"));
    ol.append(row);
  });
  if (!S.project.objects.length) ol.append(h("p", { class: "muted pad" }, "Empty. Press Add in the toolbar."));
  const oc = $("#o-count"); if (oc) oc.textContent = S.project.objects.length; updCount();
}
function rename(o) {
  const inp = h("input", { type: "text", value: o.name, maxlength: 40, "aria-label": "Object name" });
  modal("Rename", inp, [{ label: "Cancel" }, { label: "Rename", primary: true, run: () => { o.name = inp.value.trim() || o.name; commit("name"); refreshAll(); } }]);
  inp.onkeydown = e => { if (e.key === "Enter") { o.name = inp.value.trim() || o.name; closeModal(); commit("name"); refreshAll(); } };
}
function tabsFor() {
  const o = obj(), movie = S.project.kind === "movie", t = [["object", "Object"]];
  if (o && o.material) t.push(["material", "Material"]);
  if (!movie && o && o.type !== "light" && o.type !== "camera" && o.type !== "particles" && o.type !== "group") t.push(["game", "Behaviour"]);
  if (o && (o.type === "mesh" || C.SHAPES.indexOf(o.type) >= 0)) t.push(["mesh", "Mesh"]);
  if (o && (o.type === "model" || (o.type === "mesh" && o.mesh && o.mesh.rig && o.mesh.rig.bones.length))) t.push(["rig", "Rig"]);
  if (o && o.type === "terrain") t.push(["terrain", "Terrain"]);
  if (o && o.type === "scatter") t.push(["scatter", "Scatter"]);
  if (o && o.type === "water") t.push(["water", "Water"]);
  if (o && o.type === "particles") t.push(["fx", "Particles"]);
  if (movie && o) t.push(["keys", "Keys"]);
  t.push(["world", "World"], ["project", movie ? "Movie" : "Game"]);
  return t;
}
function refreshInspector() {
  const tabs = $("#tabs"), ins = $("#inspector"); if (!tabs) return;
  const list = tabsFor(); if (!list.some(x => x[0] === S.tab)) S.tab = list[0][0];
  tabs.innerHTML = ""; list.forEach(([k, l]) => tabs.append(h("button", { role: "tab", class: k === S.tab ? "on" : "", "aria-selected": String(k === S.tab), onclick: () => { S.tab = k; refreshInspector(); } }, l)));
  ins.innerHTML = ""; S.updaters = [];
  ({ object: panelObject, material: panelMaterial, game: panelBehaviour, keys: panelKeys, world: panelWorld, project: panelProject, rig: panelRig, terrain: panelTerrain, scatter: panelScatter, water: panelWater, fx: panelFx, mesh: panelMesh }[S.tab])(ins);
}
function refreshValues() { S.updaters.forEach(f => f()); }
function refreshAll() { refreshLists(); refreshInspector(); refreshTimeline(); updPlayBtn(); S.stage && S.stage.invalidate(); }

// small form controls; every control registers an updater so values follow the scene
const CLOSED = new Set();
function sect(title, ...kids) { return h("section", { class: "sect" + (CLOSED.has(title) ? " closed" : "") }, h("h3", { role: "button", tabindex: 0, title: "Click to fold or unfold", onclick: e => { const sc = e.currentTarget.parentNode; sc.classList.toggle("closed"); if (sc.classList.contains("closed")) CLOSED.add(title); else CLOSED.delete(title); }, onkeydown: e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.currentTarget.click(); } } }, title), ...kids); }
function codeField(label, get, set) {
  const ta = h("textarea", { spellcheck: false, rows: 8, "aria-label": label, style: "width:100%;box-sizing:border-box;font:12px/1.45 ui-monospace,Menlo,Consolas,monospace;background:var(--field);color:inherit;border:1px solid var(--line);border-radius:6px;padding:6px;resize:vertical" }), err = h("div", { class: "pr", style: "white-space:pre-wrap;color:#ff7a7a;font-size:12px" });
  ta.value = get(); let t = null; ta.addEventListener("input", () => { clearTimeout(t); t = setTimeout(() => set(ta.value), 800); }); ta.addEventListener("keydown", e => { if (e.key === "Tab") { e.preventDefault(); const a = ta.selectionStart; ta.value = ta.value.slice(0, a) + "  " + ta.value.slice(ta.selectionEnd); ta.selectionStart = ta.selectionEnd = a + 2; ta.dispatchEvent(new Event("input")); } e.stopPropagation(); });
  const sync = () => { err.textContent = S.stage && S.stage.shaderError ? "Shader problem: " + S.stage.shaderError : ""; }; sync(); S.updaters.push(sync); const iv = setInterval(() => { if (!ta.isConnected) clearInterval(iv); else sync(); }, 700);
  return h("label", { class: "fld", style: "display:block" }, h("span", {}, label), ta, err);
}
function txtField(label, get, set, ph) { const inp = h("input", { type: "text", placeholder: ph || "", maxlength: 60 }); const sync = () => { if (document.activeElement !== inp) inp.value = get(); }; sync(); S.updaters.push(sync); inp.onchange = () => set(inp.value.trim()); return h("label", { class: "f" }, h("span", {}, label), inp); }
/** the modifier stack: each one changes the shape without touching the points; order matters, top runs first */
function modStack(m, bump) {
  if (!m.mods) { m.mods = ME.modsOf(m).map(x => JSON.parse(JSON.stringify(x))); m.mirror = [false, false, false]; m.subsurf = 0; m.solidify = 0; m.array = null; }
  const NF = { mirror: [["axis", "Axis (0 X, 1 Y, 2 Z)", 0, 2, 1]], array: [["count", "Copies", 1, 64, 1]], solidify: [["thickness", "Thickness", 0, 5, 0.02], ["offset", "Direction (-1 in, 1 out)", -1, 1, 0.1]], subsurf: [["levels", "Levels", 0, 4, 1]],
    bevel: [["width", "Width", 0.001, 1, 0.01], ["segments", "Segments", 1, 8, 1], ["angle", "Only edges sharper than (degrees)", 1, 180, 1]], smooth: [["amount", "Amount", 0, 1, 0.1], ["passes", "Passes", 1, 20, 1]],
    displace: [["strength", "Strength", -2, 2, 0.02], ["scale", "Noise size", 0.1, 20, 0.1], ["seed", "Seed", 0, 999, 1]], decimate: [["ratio", "Keep (0.1 = 10% of the points)", 0.02, 1, 0.02]], triangulate: [],
    wave: [["strength", "Height", -2, 2, 0.02], ["length", "Wave length", 0.1, 20, 0.1], ["axis", "Axis (0 X, 1 Y, 2 Z)", 0, 2, 1]], twist: [["degrees", "Twist (degrees)", -720, 720, 5], ["axis", "Along axis (0 X, 1 Y, 2 Z)", 0, 2, 1]], taper: [["amount", "Amount", -1, 1, 0.05], ["axis", "Along axis (0 X, 1 Y, 2 Z)", 0, 2, 1]] };
  let sec; const redraw = () => { sec.replaceWith(modStack(m, bump)); };
  const rows = m.mods.map((md, i) => {
    const info = ME.MODS[md.t] || { title: md.t };
    const fields = (NF[md.t] || []).map(([k, lab, lo, hi, st]) => numField(lab, () => md[k], v => { md[k] = Math.max(lo, Math.min(hi, v)); bump("mod"); }, { step: st, min: lo, max: hi }));
    if (md.t === "array") fields.push(h("div", { class: "vec" }, h("span", { class: "vl" }, "Gap"), ...[0, 1, 2].map(j => { const inp = h("input", { type: "number", step: 0.1, value: md.offset[j] }); inp.onchange = () => { md.offset[j] = parseFloat(inp.value) || 0; bump("mod"); }; return inp; })));
    return h("div", { class: "modrow" }, h("div", { class: "row", style: "align-items:center;gap:6px" },
      h("input", { type: "checkbox", checked: md.on !== false, title: "Turn on or off", onchange: e => { md.on = e.target.checked; bump("mod"); } }), h("b", { style: "flex:1" }, info.title),
      h("button", { class: "btn sm", title: "Move up (runs earlier)", disabled: i === 0, onclick: () => { m.mods.splice(i - 1, 0, m.mods.splice(i, 1)[0]); bump("mod"); redraw(); } }, "\u2191"),
      h("button", { class: "btn sm", title: "Move down", disabled: i === m.mods.length - 1, onclick: () => { m.mods.splice(i + 1, 0, m.mods.splice(i, 1)[0]); bump("mod"); redraw(); } }, "\u2193"),
      h("button", { class: "btn sm", title: "Remove", onclick: () => { m.mods.splice(i, 1); bump("mod"); redraw(); } }, "\u00D7")), ...fields);
  });
  const add = h("select", { "aria-label": "Add a modifier", onchange: e => { const t = e.target.value; if (!t) return; m.mods.push(Object.assign({ t, on: true }, JSON.parse(JSON.stringify(ME.MODS[t].d)))); bump("mod"); redraw(); } }, h("option", { value: "" }, "+ Add a modifier…"), ...Object.keys(ME.MODS).map(k => h("option", { value: k }, ME.MODS[k].title)));
  sec = sect("Modifiers", h("p", { class: "muted" }, "A stack that changes how the shape looks without changing its points. They run from the top. Use Bake modifiers in Edit mode to make them permanent."), ...rows, add);
  return sec;
}
function numField(label, get, set, o) {
  o = o || {}; const inp = h("input", { type: "number", step: o.step || 0.1, min: o.min, max: o.max, "aria-label": label });
  const sync = () => { if (document.activeElement !== inp) inp.value = r3(get()); }; sync(); S.updaters.push(sync);
  inp.onchange = () => { let v = parseFloat(inp.value); if (!isFinite(v)) v = get(); if (o.min != null) v = Math.max(o.min, v); if (o.max != null) v = Math.min(o.max, v); set(v); inp.value = r3(v); };
  return h("label", { class: "f" }, h("span", {}, label), inp);
}
function rangeField(label, get, set, min, max, step, tag) {
  const out = h("output", {}), inp = h("input", { type: "range", min, max, step, "aria-label": label });
  const sync = () => { inp.value = get(); out.textContent = r3(get()); }; sync(); S.updaters.push(sync);
  inp.oninput = () => { set(parseFloat(inp.value)); out.textContent = r3(parseFloat(inp.value)); };
  inp.onchange = () => { };
  return h("label", { class: "f r" }, h("span", {}, label), inp, out);
}
function colorField(label, get, set) {
  const inp = h("input", { type: "color", "aria-label": label }); const sync = () => { inp.value = get(); }; sync(); S.updaters.push(sync);
  inp.oninput = () => set(inp.value); return h("label", { class: "f" }, h("span", {}, label), inp);
}
function checkField(label, get, set) { const inp = h("input", { type: "checkbox" }); const sync = () => { inp.checked = !!get(); }; sync(); S.updaters.push(sync); inp.onchange = () => set(inp.checked); return h("label", { class: "f c" }, inp, h("span", {}, label)); }
function selField(label, opts, get, set) { const s = h("select", { "aria-label": label }, opts.map(o => h("option", { value: o[0] }, o[1]))); const sync = () => { s.value = get(); }; sync(); S.updaters.push(sync); s.onchange = () => set(s.value); return h("label", { class: "f" }, h("span", {}, label), s); }
const fieldInputs = {};
function vec3(label, prop, o, step) {
  const row = h("div", { class: "vec" }, h("span", { class: "vl" }, label));
  ["x", "y", "z"].forEach((ax, i) => {
    const inp = h("input", { type: "number", step: step || 0.1, "aria-label": label + " " + ax, class: "ax" + ax });
    const sync = () => { if (document.activeElement !== inp) inp.value = r3(o[prop][i]); }; sync(); S.updaters.push(sync);
    (fieldInputs[prop] = fieldInputs[prop] || [])[i] = inp;
    inp.onchange = () => { const v = parseFloat(inp.value); if (!isFinite(v)) { sync(); return; } const nv = o[prop].slice(); nv[i] = v; setTransform(o, prop, nv); changed("t-" + prop); };
    row.append(inp);
  });
  return row;
}
function setField(prop, vals) { const f = fieldInputs[prop]; if (!f) return; f.forEach((inp, i) => { if (inp && inp.isConnected) inp.value = r3(vals[i]); }); }

function panelObject(ins) {
  panelObjectBase(ins); const o = obj(); if (!o) return;
  if (S.project.kind === "game" && (S.project.levels || []).length && o.type !== "light" && o.type !== "camera") ins.append(sect("Level", selField("Belongs to", [["", "Every level"]].concat(S.project.levels.map(l => [l, l])), () => o.level || "", v => { o.level = v; S.stage.sync(); commit("lv"); }), h("p", { class: "muted" }, "Things that belong to a level only exist while that level plays. The player, lights and the sky can stay on “Every level”. Put an object named Start (behaviour: Marker) in a level to say where the player appears.")));
  if (o.type !== "light" && o.type !== "camera") ins.append(physicsSection(o));
  if (o.type !== "camera") ins.append(soundSection(o));
  if (o.type !== "light" && o.type !== "camera" && o.type !== "terrain" && o.type !== "scatter" && S.stage.groundAt(0, 0) != null) ins.append(sect("Ground", h("button", { class: "btn", onclick: () => { const g = S.stage.groundAt(o.position[0], o.position[2]); if (g == null) { toast("There is no ground under this object."); return; } const bb = new THREE.Box3().setFromObject(S.stage.nodes.get(o.id)); const low = o.position[1] - bb.min.y; o.position[1] = r3(g + low); changed("ground"); } }, "Put on the ground")));
}
function panelObjectBase(ins) {
  const o = obj();
  if (!o) { ins.append(h("div", { class: "empty-ins", html: icon(ICO.cube, 46) }, h("b", {}, "Nothing selected"), h("span", {}, "Click something in the 3D view or in the Outliner to change its position, colour and more. Or press Add to make something new."))); return; }
  ins.append(sect("Object", h("label", { class: "f" }, h("span", {}, "Name"), h("input", { type: "text", value: o.name, maxlength: 40, onchange: e => { o.name = e.target.value.trim() || o.name; commit("name"); refreshLists(); } })), checkField("Visible", () => o.visible, v => { o.visible = v; changed("vis"); })));
  { const bad = new Set([o.id, ...descendants(o.id)]); ins.append(sect("Parent", selField("Attached to", [["", "Nothing (free)"], ...S.project.objects.filter(x => !bad.has(x.id)).map(x => [x.id, x.name])], () => o.parent || "", v => { setParent([o], v || null); refreshInspector(); }), h("p", { class: "muted" }, "An attached object moves, turns and grows with its parent. Its numbers below are measured from the parent."))); }
  ins.append(sect("Transform", vec3("Position", "position", o, 0.1), vec3("Rotation", "rotation", o, 5), o.type === "light" || o.type === "camera" ? null : vec3("Scale", "scale", o, 0.1)));
  if (o.type === "light") {
    const d = o.light;
    ins.append(sect("Light", selField("Type", [["sun", "Sun (far away, parallel)"], ["point", "Point (bulb)"], ["spot", "Spot (cone)"]], () => d.kind, v => { d.kind = v; if (v === "sun") d.intensity = 3; else if (v === "spot") d.intensity = 120; else d.intensity = 40; changed("light"); refreshInspector(); }),
      colorField("Colour", () => d.color, v => { d.color = v; S.stage.sync(); commit("light"); }), rangeField("Strength", () => d.intensity, v => { d.intensity = v; S.stage.sync(); commit("light"); }, 0, d.kind === "sun" ? 12 : 400, d.kind === "sun" ? 0.1 : 1),
      d.kind === "spot" ? rangeField("Cone angle", () => d.angle, v => { d.angle = v; S.stage.sync(); commit("light"); }, 5, 80, 1) : null,
      checkField("Casts shadows", () => o.castShadow, v => { o.castShadow = v; changed("light"); })));
  } else if (o.type === "camera") {
    ins.append(sect("Camera", rangeField("Lens (field of view)", () => o.camera.fov, v => { o.camera.fov = v; S.stage.sync(); if (S.camView) applyTime(true); commit("cam"); }, 15, 100, 1),
      S.project.kind === "movie" ? h("button", { class: "btn", onclick: () => { toggleCamView(true, o.id); } }, "Look through this camera") : null,
      S.project.kind === "movie" ? h("button", { class: "btn", onclick: () => addCut(o.id) }, "Cut to this camera at " + S.time.toFixed(2) + " s") : null));
  } else {
    ins.append(sect("Shadows", checkField("Casts shadows", () => o.castShadow, v => { o.castShadow = v; changed("sh"); }), checkField("Receives shadows", () => o.receiveShadow, v => { o.receiveShadow = v; changed("sh"); })));
  }
}
const PRESETS = [["Plastic", { metalness: 0, roughness: 0.35 }], ["Rough", { metalness: 0, roughness: 0.9 }], ["Metal", { metalness: 1, roughness: 0.25 }], ["Mirror", { metalness: 1, roughness: 0.02 }], ["Glass-like", { metalness: 0, roughness: 0.05, opacity: 0.35 }], ["Glow", { emissiveIntensity: 3, emissive: "#ffffff" }]];
function panelMaterial(ins) {
  const o = obj(); if (!o || !o.material) return; const m = o.material, ch = () => { S.stage.sync(); commit("mat"); };
  if (o.type === "model") {
    ins.append(h("p", { class: "muted pad" }, m.mapsOn ? "This model uses your own surface maps on every part." : "This model uses the materials it came with. Turn on your own maps below to replace them. Shadows are in the Object tab."));
    ins.append(pbrSection(o, ch)); ins.append(matGraphSection(o)); return;
  }
  ins.append(sect("Surface", h("div", { class: "chips" }, PRESETS.map(([n, v]) => h("button", { class: "chip", onclick: () => { Object.assign(m, v); if (n === "Glow" && m.emissive === "#000000") m.emissive = "#ffffff"; ch(); refreshValues(); } }, n))),
    colorField("Colour", () => m.color, v => { m.color = v; ch(); }), rangeField("Metal", () => m.metalness, v => { m.metalness = v; ch(); }, 0, 1, 0.01), rangeField("Roughness", () => m.roughness, v => { m.roughness = v; ch(); }, 0, 1, 0.01),
    rangeField("Opacity", () => m.opacity, v => { m.opacity = v; ch(); }, 0.05, 1, 0.01)));
  ins.append(sect("Glow", colorField("Glow colour", () => m.emissive, v => { m.emissive = v; ch(); }), rangeField("Glow strength", () => m.emissiveIntensity, v => { m.emissiveIntensity = v; ch(); }, 0, 10, 0.1)));
  ins.append(matGraphSection(o));
  ins.append(pbrSection(o, ch));
}
// ---------------------------------------------------------------- PBR surface maps (see pbr.js)
const IMG_ACCEPT = ".png,.jpg,.jpeg,.webp,.tga,.zip";
async function loadMap(m, slot, file) {
  const key = "tex" + C.uid(); S.project.assets[key] = { name: file.name, kind: "image", data: await mapDataURL(file, slot) };
  if (slot === "color") m.texture = key; else { m.maps = m.maps || {}; m.maps[slot] = key; }
  if (slot === "roughness") m.roughness = 1; if (slot === "metalness") m.metalness = 1;
  if (slot === "normal" && normalIsDirectX(file.name)) m.normalFlip = true;
  return key;
}
/** several files (or zips) of one material -> every slot found by name; returns the names it used and the ones it could not place */
async function loadMapSet(m, picked) {
  const ex = await expandPicked(picked), imgs = ex.files.filter(f => /\.(png|jpe?g|webp|tga)$/i.test(f.name)), set = pickSet(imgs), used = [], left = imgs.filter(f => !Object.values(set).includes(f));
  for (const slot of Object.keys(set)) {
    if (slot === "packed") { const key = await loadMap(m, "ao", set.packed); m.maps = m.maps || {}; m.maps.roughness = key; m.maps.metalness = key; m.roughness = 1; m.metalness = 1; used.push(set.packed.name + " (AO, roughness, metal)"); continue; }
    if (slot === "ao" && set.packed) continue;
    if ((slot === "roughness" || slot === "metalness") && set.packed) continue;
    await loadMap(m, slot, set[slot]); used.push(set[slot].name);
  }
  return { used, left: left.map(f => f.name) };
}
function pbrSection(o, ch) {
  const m = o.material, assets = S.project.assets, isModel = o.type === "model";
  m.maps = m.maps || {}; const keyOf = slot => slot === "color" ? m.texture : m.maps[slot];
  const rows = SLOTS.map(([slot, label, , , hint]) => {
    const k = keyOf(slot), a = k && assets[k];
    return h("div", { class: "row2 pbr-row", title: hint },
      a ? h("img", { class: "pbr-thumb", src: a.data, alt: "", style: "width:26px;height:26px;object-fit:cover;border-radius:4px;border:1px solid #0004" }) : h("span", { class: "pbr-thumb", style: "display:inline-block;width:26px;height:26px;border-radius:4px;border:1px dashed #8886" }),
      h("span", { style: "flex:1;min-width:0" }, h("b", {}, label), h("br"), h("span", { class: "muted", style: "font-size:11px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;display:block" }, a ? a.name : "none")),
      h("button", { class: "btn", onclick: () => pickFile(IMG_ACCEPT.replace(",.zip", ""), async f => { await loadMap(m, slot, f); if (isModel) m.mapsOn = true; ch(); refreshInspector(); }) }, a ? "Change" : "Load…"),
      a ? h("button", { class: "btn", title: "Remove", onclick: () => { if (slot === "color") m.texture = null; else delete m.maps[slot]; ch(); refreshInspector(); } }, "\u00D7") : null);
  });
  const any = hasMaps(m), flip = checkField("Normal map from DirectX / Unreal (flip green)", () => m.normalFlip, v => { m.normalFlip = v; ch(); });
  const tile = (i, label) => numField(label, () => (m.tile || [1, 1])[i], v => { m.tile = (m.tile || [1, 1]).slice(); m.tile[i] = v || 1; ch(); }, { step: 0.25, min: 0.01, max: 200 });
  const offs = (i, label) => numField(label, () => (m.offset || [0, 0])[i], v => { m.offset = (m.offset || [0, 0]).slice(); m.offset[i] = v; ch(); }, { step: 0.05, min: -50, max: 50 });
  return sect("Surface maps (PBR)",
    h("p", { class: "muted" }, "A real material: colour, normal, roughness, metal, occlusion, height, glow and opacity pictures. Drop a whole set at once (a folder's files or a .zip from ambientCG, Poly Haven, Quixel…) and Play finds which picture is which from its name."),
    isModel ? checkField("Use these maps on every part of this model", () => m.mapsOn, v => { m.mapsOn = v; ch(); refreshInspector(); }) : null,
    h("div", { class: "row" }, h("button", { class: "btn primary", onclick: () => pickFiles(IMG_ACCEPT, async files => { toast("Reading the maps…", 3000); try { const r = await loadMapSet(m, files); if (isModel && r.used.length) m.mapsOn = true; ch(); refreshInspector(); toast(r.used.length ? "Loaded " + r.used.length + " map" + (r.used.length === 1 ? "" : "s") + ": " + r.used.join(", ") + (r.left.length ? ". Not placed: " + r.left.join(", ") : "") : "No picture here has a name Play recognises (colour, normal, rough, metal, ao, height…). Load them one by one below.", 9000); } catch (e) { toast("Could not read those: " + (e && e.message || e), 6000); } }) }, "Load a PBR set…"),
      h("button", { class: "btn", title: "One picture that holds AO (red), roughness (green) and metal (blue), as glTF and Unreal use", onclick: () => pickFile(IMG_ACCEPT.replace(",.zip", ""), async f => { const key = await loadMap(m, "ao", f); m.maps.roughness = key; m.maps.metalness = key; m.roughness = 1; m.metalness = 1; if (isModel) m.mapsOn = true; ch(); refreshInspector(); }) }, "Packed ORM…")),
    ...rows,
    any ? h("div", {}, tile(0, "Tiling across"), tile(1, "Tiling up"), offs(0, "Shift across"), offs(1, "Shift up"), numField("Turn (degrees)", () => m.rot || 0, v => { m.rot = v; ch(); }, { step: 5, min: -360, max: 360 }),
      rangeField("Normal strength", () => m.normalScale == null ? 1 : m.normalScale, v => { m.normalScale = v; ch(); }, 0, 3, 0.05), flip,
      rangeField("Height strength", () => m.bump == null ? 1 : m.bump, v => { m.bump = v; ch(); }, 0, 5, 0.05), rangeField("Occlusion strength", () => m.aoStrength == null ? 1 : m.aoStrength, v => { m.aoStrength = v; ch(); }, 0, 1, 0.05),
      m.maps.opacity ? checkField("Opacity cuts holes (leaves, fences) instead of fading", () => m.cutout, v => { m.cutout = v; ch(); }) : null) : null,
    h("p", { class: "muted" }, "With a roughness or metal map, the Roughness and Metal sliders above are set to 1 so the picture decides. Pictures over 2048 px are scaled down to keep the project small."));
}
const BEH = [["none", "Nothing (just stands there)"], ["player", "Player (you control it)"], ["solid", "Solid (floor, wall, platform)"], ["pickup", "Pickup (coin, collect it)"], ["goal", "Goal (touch it to win)"], ["hazard", "Hazard (touch it: back to start)"], ["spinner", "Spinner (spins, and hurts)"], ["spin", "Spin (decoration)"], ["bounce", "Bob up and down (decoration)"], ["npc", "Character (guard, civilian, target)"], ["item", "Item (pick up with F)"], ["door", "Door (can be locked)"], ["zone", "Area (restricted zone)"], ["container", "Hiding place (for bodies)"], ["marker", "Marker (waypoint, hidden in game)"], ["vehicle", "Vehicle (drive it with F)"]];
function panelBehaviour(ins) {
  const o = obj(); if (!o) { ins.append(h("p", { class: "muted pad" }, "Select an object first.")); return; } const b = o.behaviour;
  ins.append(sect("What does it do in the game?", selField("Behaviour", BEH, () => b.kind, v => { if (v === "player") S.project.objects.forEach(x => { if (x !== o && x.behaviour.kind === "player") x.behaviour.kind = "none"; }); b.kind = v; changed("beh"); refreshInspector(); }),
    ["spinner", "spin"].includes(b.kind) ? numField("Turn speed (degrees a second)", () => b.speed, v => { b.speed = v; commit("beh"); }, { step: 10 }) : null,
    b.kind === "spinner" || b.kind === "spin" ? selField("Turns around", [["x", "X"], ["y", "Up (Y)"], ["z", "Z"]], () => b.axis, v => { b.axis = v; commit("beh"); }) : null,
    b.kind === "npc" ? selField("Job", [["guard", "Guard (chases you when alerted)"], ["civilian", "Civilian"], ["target", "Target (the one to eliminate)"], ["enemy", "Enemy (attacks you on sight)"]], () => b.role || "guard", v => { b.role = v; commit("beh"); }) : null,
    b.kind === "vehicle" ? selField("Kind of vehicle", [["car", "Car"], ["truck", "Pickup truck"], ["buggy", "Buggy (open)"], ["boat", "Boat (floats on water)"]], () => b.style || "car", v => { b.style = v; S.stage.sync(); commit("beh"); }) : null,
    b.kind === "vehicle" ? colorField("Paint colour", () => b.color || "#c0392b", v => { b.color = v; S.stage.sync(); commit("beh"); }) : null,
    b.kind === "vehicle" ? txtField("Tows (name of a trailer object)", () => b.tows || "", v => { b.tows = v; commit("beh"); }, "Trailer") : null,
    b.kind === "vehicle" ? numField("Top speed (m/s)", () => b.top || 26, v => { b.top = v; commit("beh"); }, { step: 1, min: 3, max: 90 }) : null,
    b.kind === "vehicle" ? numField("Acceleration", () => b.accel || 11, v => { b.accel = v; commit("beh"); }, { step: 1, min: 2, max: 40 }) : null,
    b.kind === "vehicle" ? numField("Steering", () => b.turn || 1.9, v => { b.turn = v; commit("beh"); }, { step: 0.1, min: 0.5, max: 4 }) : null,
    b.kind === "vehicle" ? numField("Grip (low = drifts)", () => b.grip || 6, v => { b.grip = v; commit("beh"); }, { step: 0.5, min: 1, max: 14 }) : null,
    b.kind === "npc" ? txtField("Outfit name", () => b.outfit || "", v => { b.outfit = v; commit("beh"); }, "guard") : null,
    b.kind === "npc" ? colorField("Outfit colour", () => b.color || "#2f3a4f", v => { b.color = v; commit("beh"); }) : null,
    b.kind === "npc" ? txtField("Walks along markers named", () => b.patrol || "", v => { b.patrol = v; commit("beh"); }, "Lobby Path") : null,
    b.kind === "npc" ? numField("Walk speed", () => b.speed > 0 && b.speed < 30 ? b.speed : 1.8, v => { b.speed = v; commit("beh"); }, { step: 0.2, min: 0.2, max: 8 }) : null,
    b.kind === "npc" ? numField("Sees up to (metres)", () => b.vision || 12, v => { b.vision = v; commit("beh"); }, { step: 1, min: 2, max: 40 }) : null,
    b.kind === "npc" ? numField("Field of view (degrees)", () => b.fov || 110, v => { b.fov = v; commit("beh"); }, { step: 5, min: 30, max: 180 }) : null,
    b.kind === "npc" && b.role === "enemy" ? selField("Attack", [["melee", "Hits when close"], ["ranged", "Shoots from a distance"]], () => b.attack || "melee", v => { b.attack = v; commit("beh"); }) : null,
    b.kind === "npc" && b.role === "enemy" ? numField("Damage each hit", () => b.damage || 10, v => { b.damage = v; commit("beh"); }, { step: 1, min: 1, max: 500 }) : null,
    b.kind === "npc" ? numField("Health", () => b.health || (b.role === "enemy" ? 60 : 30), v => { b.health = v; commit("beh"); }, { step: 10, min: 1, max: 10000 }) : (b.kind !== "player" ? numField("Health (0 = cannot be destroyed)", () => b.health || 0, v => { b.health = Math.max(0, v); commit("beh"); }, { step: 10, min: 0, max: 10000 }) : null),
    b.kind === "item" ? txtField("Item name", () => b.item || "", v => { b.item = v; commit("beh"); }, "keycard") : null,
    b.kind === "door" ? txtField("Needs this item (blank = unlocked)", () => b.requires || "", v => { b.requires = v; commit("beh"); }, "keycard") : null,
    b.kind === "zone" ? txtField("Allowed outfits (comma list)", () => b.allow || "", v => { b.allow = v; commit("beh"); }, "guard, waiter") : null,
    b.kind === "zone" ? checkField("Restricted (guards notice trespassers)", () => b.restricted !== false, v => { b.restricted = v; commit("beh"); }) : null,
    b.kind === "bounce" ? numField("Height", () => b.distance, v => { b.distance = v; commit("beh"); }, { step: 0.5 }) : null,
    b.kind === "bounce" ? numField("Speed", () => b.speed, v => { b.speed = v; commit("beh"); }, { step: 10 }) : null,
    h("p", { class: "muted" }, { player: "Move with W A S D or the arrow keys, jump with Space. Only one object can be the player.", solid: "The player stands on it and cannot walk through it. Use it for ground, walls and platforms.", pickup: "Disappears when touched and adds to the score. Collect them all to win (if there is no Goal).", goal: "Touching it wins the game.", hazard: "Touching it sends the player back to the start.", spinner: "Turns around all the time. Touching it sends the player back to the start.", spin: "Turns around. Does no harm.", bounce: "Floats up and down. Does no harm.", none: "A decoration. Nothing happens when you touch it.", npc: "A person in the world. Guards and civilians walk between markers and watch for trouble. The target is who you must eliminate. Set an outfit name and colour; a player can take the outfit from a body (V).", item: "Pick it up with F. It goes into the player's bag under the item name. Scripts can check for it.", door: "Blocks the way. Open it with F, or with a script. Set an item name to lock it.", zone: "An invisible box. Guards notice you inside unless your outfit is allowed. Scripts can react when you enter.", container: "A wardrobe or crate where you can hide a body (carry it with F, then F again near it).", marker: "An invisible point. Name markers \"Lobby Path 1\", \"Lobby Path 2\"… and set a character to walk along \"Lobby Path\"." }[b.kind])));
  if (b.kind === "npc") ins.append(treeSection(o));
}


// ---- node graph editor (node materials and post-process) --------------------------------------------------------------------------------
const GEO_COLOR = { Shapes: "#5ec27a", Place: "#8fa3c8", Points: "#f2b84b", Change: "#b58cff" };
const MG_COLOR = { Value: "#8fa3c8", Where: "#5ec27a", Pattern: "#f2b84b", Maths: "#b58cff", Colour: "#ff7a9c", Screen: "#46d0d0" };
/** boxes inside boxes: each output slot can be connected to a node, and each node's inputs to other nodes */
/** a node canvas like Blender's Shader Editor or Unreal's Material Editor: boxes you drag, wires you pull from a node's dot to another node's input dot */
function nodeCanvas(g, outs, ctx, redo, ch, lib) {
  const L = lib || MG, colorOf = grp => MG_COLOR[grp] || GEO_COLOR[grp] || "#888";
  g.free = g.free || [];
  const BW = 210, COLW = 260, ROWH = 18, PAD = 14, kinds = k => { const K = L.KINDS[k]; return K.post ? ctx === "post" : !(ctx === "post" && K.only === "surface"); };
  const wrap = h("div", { class: "ncv", tabindex: 0 }), svg = document.createElementNS("http://www.w3.org/2000/svg", "svg"); svg.setAttribute("class", "ncv-wires");
  const layer = h("div", { class: "ncv-nodes" }); wrap.append(svg, layer);
  const nodes = []; // { n, holder, key, el, depth, x, y }
  // find every node: those wired to an output, then the free ones
  const place = (n, holder, key, depth, free) => { const rec = { n, holder, key, depth, free }; nodes.push(rec); Object.entries(n.in || {}).forEach(([k, c]) => place(c, n.in, k, depth + 1, free)); return rec; };
  outs.forEach(([k]) => { if (g.out[k]) place(g.out[k], g.out, k, 1, false); });
  g.free.forEach((n, i) => place(n, g.free, i, 1, true));
  const named = []; nodes.forEach(r => { if (r.n.name) named.push([r.n.name, r.n.name]); });
  // auto layout for anything that was never dragged
  const colY = {}; nodes.slice().sort((a, b) => a.depth - b.depth).forEach(r => { if (r.n.pos) return; const c = r.depth; const y = colY[c] || 0; r.auto = [PAD + (6 - Math.min(5, c)) * COLW * 0.0 + (Math.max(...nodes.map(q => q.depth)) - c + 0) * COLW, PAD + y]; colY[c] = y + 40 + ((L.KINDS[r.n.type].p || []).length + (L.KINDS[r.n.type].i || []).length) * 30 + 30; });
  const maxD = Math.max(1, ...nodes.map(r => r.depth)), outX = PAD + maxD * COLW;
  const sockets = new Map(); // "id:input" -> element
  const outBox = h("div", { class: "ncv-node out", style: "left:" + outX + "px;top:" + PAD + "px;width:" + BW + "px" }, h("div", { class: "ncv-h" }, "Output"),
    ...outs.map(([k, label]) => { const dot = h("span", { class: "ncv-in", "data-sink": k, title: "Drop a wire here" }); sockets.set("out:" + k, dot); return h("div", { class: "ncv-row" }, dot, h("span", {}, label)); }));
  layer.append(outBox);
  let uid = 0;
  nodes.forEach(r => {
    const n = r.n, K = L.KINDS[n.type] || L.KINDS.number, col = colorOf(K.g); r.id = ++uid;
    const pos = n.pos || r.auto || [PAD, PAD];
    const el = h("div", { class: "ncv-node", style: "left:" + pos[0] + "px;top:" + pos[1] + "px;width:" + BW + "px;border-top:3px solid " + col }); r.el = el;
    const head = h("div", { class: "ncv-h" }, h("span", {}, K.label), h("button", { class: "ncv-x", title: "Delete this node", onclick: () => { if (r.free) g.free.splice(g.free.indexOf(n), 1); else delete r.holder[r.key]; redo(); } }, "×"));
    head.addEventListener("pointerdown", e => {
      if (e.target.closest("button")) return; e.preventDefault(); const sx = e.clientX, sy = e.clientY, ox = parseFloat(el.style.left), oy = parseFloat(el.style.top);
      const mv = ev => { const x = Math.max(0, ox + ev.clientX - sx), y = Math.max(0, oy + ev.clientY - sy); el.style.left = x + "px"; el.style.top = y + "px"; n.pos = [Math.round(x), Math.round(y)]; wires(); };
      const up = () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); ch(); }; window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up);
    });
    el.append(head);
    // output dot: pull a wire from here
    const od = h("span", { class: "ncv-out", title: "Pull a wire from here to an input" }); sockets.set("o:" + r.id, od); head.append(od);
    od.addEventListener("pointerdown", e => {
      e.preventDefault(); e.stopPropagation(); const rc = wrap.getBoundingClientRect(), a = od.getBoundingClientRect(); const line = document.createElementNS("http://www.w3.org/2000/svg", "path"); line.setAttribute("class", "ncv-w live"); svg.append(line);
      const draw = ev => { const x1 = a.left - rc.left + wrap.scrollLeft + 5, y1 = a.top - rc.top + wrap.scrollTop + 5, x2 = ev.clientX - rc.left + wrap.scrollLeft, y2 = ev.clientY - rc.top + wrap.scrollTop; line.setAttribute("d", "M" + x1 + "," + y1 + " C" + (x1 + 60) + "," + y1 + " " + (x2 - 60) + "," + y2 + " " + x2 + "," + y2); };
      const mv = ev => draw(ev);
      const up = ev => {
        window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); line.remove();
        const t = document.elementFromPoint(ev.clientX, ev.clientY), dot = t && t.closest && t.closest(".ncv-in"); if (!dot) return;
        // take the node (with everything feeding it) out of where it is now
        const unplug = () => { if (r.free) g.free.splice(g.free.indexOf(n), 1); else delete r.holder[r.key]; };
        if (dot.dataset.sink) { unplug(); g.out[dot.dataset.sink] = n; redo(); return; }
        const tid = +dot.dataset.node, tr = nodes.find(q => q.id === tid); if (!tr || tr.n === n) return;
        let bad = false; L.walk(n, x => { if (x === tr.n) bad = true; }); if (bad) { toast("That would make a loop."); return; }
        unplug(); tr.n.in = tr.n.in || {}; const old = tr.n.in[dot.dataset.in]; if (old) g.free.push(old); tr.n.in[dot.dataset.in] = n; redo();
      };
      window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up); draw(e);
    });
    const body = h("div", { class: "ncv-b" });
    (K.p || []).forEach(([k, label, kind, def]) => body.append(kind === "text" ? txtField(label, () => n[k] == null ? def : n[k], v => { n[k] = v; ch(); }, "") : kind === "glsl" ? codeField(label, () => n[k] == null ? def : n[k], v => { n[k] = v; ch(); }) : kind === "ref" ? selField(label, [["", "Choose…"]].concat(named.filter(x => x[0] !== n.name)), () => n[k] || "", v => { n[k] = v; ch(); }) : kind === "num" ? numField(label, () => n[k] == null ? def : n[k], v => { n[k] = v; ch(); }, { step: 0.1 }) : kind === "color" ? colorField(label, () => n[k] || def, v => { n[k] = v; ch(); }) : String(kind).startsWith("opt:") ? selField(label, kind.slice(4).split(";").map(x => x.split(":")), () => n[k] || def, v => { n[k] = v; ch(); }) : null));
    (K.i || []).forEach(([name, label, def]) => {
      const dot = h("span", { class: "ncv-in", "data-node": String(r.id), "data-in": name, title: n.in && n.in[name] ? "Connected. Click to unplug." : "Drop a wire here" }); sockets.set(r.id + ":" + name, dot);
      if (n.in && n.in[name]) dot.addEventListener("click", () => { g.free.push(n.in[name]); delete n.in[name]; redo(); });
      const val = n.in && n.in[name] ? h("span", { class: "muted" }, "\u2190 connected") : typeof def === "string" && def[0] === "#" ? colorField("", () => (n.d && n.d[name]) || def, v => { (n.d = n.d || {})[name] = v; ch(); }) : typeof def === "number" ? numField("", () => n.d && n.d[name] != null ? n.d[name] : def, v => { (n.d = n.d || {})[name] = v; ch(); }, { step: 0.1 }) : h("span", { class: "muted" }, "automatic");
      body.append(h("div", { class: "ncv-row" }, dot, h("span", { class: "ncv-l" }, label), val));
    });
    body.append(txtField("Name (reuse)", () => n.name || "", v => { if (v) n.name = v; else delete n.name; redo(); }, "optional"));
    el.append(body); layer.append(el);
  });
  function wires() {
    svg.innerHTML = ""; const rc = wrap.getBoundingClientRect(), sl = wrap.scrollLeft, st = wrap.scrollTop; let W = 600, H2 = 300;
    const pt = el => { const b = el.getBoundingClientRect(); return [b.left - rc.left + sl + 5, b.top - rc.top + st + 5]; };
    const link = (a, b, col) => { if (!a || !b) return; const [x1, y1] = pt(a), [x2, y2] = pt(b), p = document.createElementNS("http://www.w3.org/2000/svg", "path"); p.setAttribute("d", "M" + x1 + "," + y1 + " C" + (x1 + 70) + "," + y1 + " " + (x2 - 70) + "," + y2 + " " + x2 + "," + y2); p.setAttribute("class", "ncv-w"); p.setAttribute("stroke", col); svg.append(p); };
    nodes.forEach(r => { Object.keys(r.n.in || {}).forEach(k => { const c = nodes.find(q => q.n === r.n.in[k]); if (c) link(sockets.get("o:" + c.id), sockets.get(r.id + ":" + k), colorOf((L.KINDS[c.n.type] || {}).g)); }); if (!r.free && r.holder === g.out) link(sockets.get("o:" + r.id), sockets.get("out:" + r.key), colorOf((L.KINDS[r.n.type] || {}).g)); });
    layer.querySelectorAll(".ncv-node").forEach(e => { W = Math.max(W, e.offsetLeft + e.offsetWidth + 40); H2 = Math.max(H2, e.offsetTop + e.offsetHeight + 40); }); svg.setAttribute("width", W); svg.setAttribute("height", H2); layer.style.width = W + "px"; layer.style.height = H2 + "px";
  }
  setTimeout(() => { wrap.scrollLeft = 99999; wires(); }, 0); setTimeout(wires, 120);
  const add = h("select", { "aria-label": "Add a node", onchange: e => { const t = e.target.value; if (!t) return; const nn = L.node(t); nn.pos = [PAD + wrap.scrollLeft + 20, PAD + wrap.scrollTop + 20]; g.free.push(nn); redo(); } }, h("option", { value: "" }, "+ Add a node…"), L.GROUPS.map(gr => { const ks = Object.keys(L.KINDS).filter(k => L.KINDS[k].g === gr && kinds(k)); return ks.length ? h("optgroup", { label: gr }, ks.map(k => h("option", { value: k }, L.KINDS[k].label))) : null; }));
  return h("div", {}, h("div", { class: "row", style: "gap:6px;align-items:center" }, add, h("span", { class: "muted" }, "Drag a box by its title. Pull a wire from a box's right dot to an input dot. Click an input dot to unplug.")), wrap);
}
function graphEditor(g, outs, ctx, redo, ch) {
  const kinds = k => { const K = MG.KINDS[k]; return K.post ? ctx === "post" : !(ctx === "post" && K.only === "surface"); };
  const pick = (placeholder, onpick) => { const s = h("select", {}, h("option", { value: "" }, placeholder), MG.GROUPS.map(gr => { const ks = Object.keys(MG.KINDS).filter(k => MG.KINDS[k].g === gr && kinds(k)); return ks.length ? h("optgroup", { label: gr }, ks.map(k => h("option", { value: k }, MG.KINDS[k].label))) : null; }).filter(Boolean)); s.value = ""; s.onchange = () => { if (s.value) onpick(s.value); }; return s; };
  const typeSel = (cur, onpick) => { const s = pick("", onpick); s.firstChild.remove(); s.value = cur; return s; };
  const card = (n, holder, key, depth) => {
    const K = MG.KINDS[n.type] || MG.KINDS.number, col = MG_COLOR[K.g] || "#888";
    const named = []; Object.values(g.out).forEach(r0 => MG.walk(r0, x => { if (x.name && x !== n) named.push([x.name, x.name]); }));
    const params = (K.p || []).map(([k, label, kind, def]) => kind === "glsl" ? codeField(label, () => n[k] == null ? def : n[k], v => { n[k] = v; ch(); }) : kind === "ref" ? selField(label, [["", "Choose…"]].concat(named), () => n[k] || "", v => { n[k] = v; ch(); }) : kind === "num" ? numField(label, () => n[k] == null ? def : n[k], v => { n[k] = v; ch(); }, { step: 0.1 }) : kind === "color" ? colorField(label, () => n[k] || def, v => { n[k] = v; ch(); }) : String(kind).startsWith("opt:") ? selField(label, kind.slice(4).split(";").map(x => x.split(":")), () => n[k] || def, v => { n[k] = v; ch(); }) : null);
    const ins = (K.i || []).map(([name, label, def]) => {
      const sub = n.in && n.in[name];
      return h("div", { class: "gin", style: "margin-left:8px" }, h("div", { class: "muted", style: "font-size:11px" }, label),
        sub ? card(sub, n.in, name, depth + 1)
          : h("div", { class: "row", style: "gap:4px;flex-wrap:wrap" }, typeof def === "string" && def[0] === "#" ? colorField("", () => (n.d && n.d[name]) || def, v => { (n.d = n.d || {})[name] = v; ch(); }) : typeof def === "number" ? numField("", () => n.d && n.d[name] != null ? n.d[name] : def, v => { (n.d = n.d || {})[name] = v; ch(); }, { step: 0.1 }) : h("span", { class: "muted" }, "(automatic)"),
            pick("Connect a node…", t => { n.in = n.in || {}; n.in[name] = MG.node(t); redo(); })));
    });
    return h("div", { class: "btbox", style: "border-left:4px solid " + col + ";margin:4px 0;padding:6px 8px;background:rgba(255,255,255,.04);border-radius:6px" },
      h("div", { class: "row", style: "gap:4px" }, typeSel(n.type, t => { const nn = MG.node(t); nn.in = {}; Object.entries(n.in || {}).forEach(([k, v]) => { if ((MG.KINDS[t].i || []).some(x => x[0] === k)) nn.in[k] = v; }); Object.keys(n).forEach(k => delete n[k]); Object.assign(n, nn); redo(); }),
        h("button", { class: "btn", title: "Remove this node", onclick: () => { if (holder === g.out) delete g.out[key]; else delete holder[key]; redo(); } }, "×")), txtField("Name (to reuse it elsewhere)", () => n.name || "", v => { if (v) n.name = v; else delete n.name; redo(); }, "optional"), ...params, ...ins);
  };
  return h("div", {}, ...outs.map(([key, label, def]) => {
    const n = g.out[key];
    return h("div", { class: "gout", style: "margin:6px 0;padding:4px 0;border-top:1px solid rgba(255,255,255,.08)" }, h("div", { style: "font-weight:600" }, label), n ? card(n, g.out, key, 0) : h("div", { class: "row", style: "gap:4px" }, h("span", { class: "muted" }, ctx === "post" ? "Not set: the picture is left alone" : "Using the normal setting"), pick("Connect a node…", t => { g.out[key] = MG.node(t); redo(); })));
  }));
}
function bigGraph(title, make) {
  document.querySelectorAll(".ncv-big").forEach(n => n.remove());
  const holder = h("div", { style: "flex:1;display:flex;flex-direction:column;min-height:0" }), box = h("div", { class: "ncv-big" }, h("div", { class: "row", style: "align-items:center;gap:8px" }, h("b", { style: "flex:1;font-size:15px" }, title), h("button", { class: "btn", onclick: () => { box.remove(); refreshInspector(); } }, "Close")), holder);
  const draw = () => holder.replaceChildren(make(draw)); draw(); document.body.append(box);
}
function matGraphSection(o) {
  const m = o.material, redo = () => { S.stage.sync(); commit("matgraph"); refreshInspector(); }, ch = () => { S.stage.sync(); commit("matgraph"); };
  if (!m.graph) return sect("Node material", h("p", { class: "muted" }, "Build the surface from nodes, like in Unreal's Material Editor: noise, stripes, cells, colour ramps, edge glow. Nodes can drive colour, shine, metal, glow, see-through and bumps. Start from a ready one."),
    h("div", { class: "chips" }, ...Object.keys(MG.MATERIALS).map(k => h("button", { class: "btn" + (k === "marble" ? " pri" : ""), onclick: () => { m.graph = MG.MATERIALS[k].make(); redo(); } }, MG.MATERIALS[k].name)), h("button", { class: "btn", onclick: () => { m.graph = { out: {} }; redo(); } }, "Start empty")));
  return sect("Node material", h("p", { class: "muted" }, "Each line below is something the surface can get from a node. Boxes inside boxes feed the one above. “Where” nodes use the object's own position, so patterns stick to it."),
    (S.listGraph ? graphEditor : nodeCanvas)(m.graph, MG.OUTPUTS, "surface", redo, ch), h("div", { class: "row" }, h("button", { class: "btn pri", onclick: () => bigGraph("Node material: " + o.name, draw => nodeCanvas(m.graph, MG.OUTPUTS, "surface", () => { S.stage.sync(); commit("matgraph"); draw(); }, ch)) }, "Open big editor"), h("button", { class: "btn", onclick: () => { S.listGraph = !S.listGraph; refreshInspector(); } }, S.listGraph ? "Show as canvas" : "Show as list"), h("button", { class: "btn", onclick: () => { delete m.graph; redo(); } }, "Remove the node material")));
}
function postSection() {
  const s = S.project.settings, p = s.post = s.post || { on: false }, ch = () => { S.stage.applyPost(s); commit("post"); }, redo = () => { ch(); refreshInspector(); };
  p.graph = p.graph || null;
  const row = (label, key, min, max, step, def) => rangeField(label, () => p[key] == null ? def : p[key], v => { p[key] = v; ch(); }, min, max, step);
  return sect("Post-process (the whole picture)", h("p", { class: "muted" }, "Effects applied to the finished picture, like a Post Process Volume in Unreal. They work in the editor, in games and in exports."),
    checkField("Turn on post-process", () => !!p.on, v => { p.on = v; redo(); }),
    p.on ? h("div", {}, row("Vignette (dark corners)", "vignette", 0, 1, 0.01, 0.32), row("Film grain", "grain", 0, 0.2, 0.002, 0.018), row("Contrast", "contrast", 0.5, 1.8, 0.01, 1.06), row("Colour strength", "saturation", 0, 2, 0.01, 1.06),
      row("Warm (+) or cool (−)", "warmth", -1, 1, 0.01, 0), row("Colour fringes (lens)", "chroma", 0, 0.03, 0.001, 0), row("Pixel size (0 = off)", "pixel", 0, 24, 1, 0), row("Scan lines", "scan", 0, 1, 0.01, 0), row("Depth of field (blurry far and near)", "dof", 0, 3, 0.05, 0), row("Focus distance (m, 0 = the middle of the picture)", "focus", 0, 100, 0.5, 0), row("Motion blur (camera moving)", "motion", 0, 3, 0.05, 0), row("Reflections on floors and water", "reflections", 0, 1, 0.05, 0),
      h("div", { class: "chips" }, ...Object.keys(MG.POSTS).map(k => h("button", { class: "btn", onclick: () => { p.graph = MG.POSTS[k].make(); redo(); } }, MG.POSTS[k].name)), h("button", { class: "btn", onclick: () => { p.graph = { out: {} }; redo(); } }, "Custom effect")),
      p.graph ? h("div", {}, h("p", { class: "muted" }, "Your own effect. Use “The picture so far” as the start."), (S.listGraph ? graphEditor : nodeCanvas)(p.graph, [["color", "Final picture", "#000000"]], "post", redo, ch), h("button", { class: "btn", onclick: () => { p.graph = null; redo(); } }, "Remove the custom effect")) : null) : null);
}

const BT_COLOR = { Flow: "#6a8cff", Wrap: "#b58cff", Ask: "#f2b84b", Do: "#5ec27a" };
/** the behaviour tree editor: boxes inside boxes, each with its own settings */
setInterval(() => {   // while a game plays, light up the boxes that are running (green), worked (blue) or failed (red)
  const L = S.playing && S.stage && S.stage.logic; document.querySelectorAll(".btbox[data-btid]").forEach(e => { e.style.boxShadow = ""; });
  if (!L || !S.sel) return; const o = obj(), n = o && L.npcs && L.npcs.find(m => m.o === o); if (!n || !n.bt) return;
  Object.keys(n.bt.status).forEach(id => { const e = document.querySelector('.btbox[data-btid="' + id + '"]'); if (e) e.style.boxShadow = "0 0 0 2px " + ({ running: "#5ec27a", success: "#6a8cff", failure: "#e5604d" }[n.bt.status[id]] || "transparent"); });
}, 250);
function treeSection(o) {
  const redo = () => { commit("btree"); refreshInspector(); }, ch = () => commit("btree");
  if (!o.btree) return sect("Behaviour tree (visual AI)", h("p", { class: "muted" }, "A behaviour tree tells a character what to do, step by step: look, decide, walk, wait, attack. It replaces the built-in guard and enemy habits for this character. Start from a ready tree and change it."),
    h("div", { class: "chips" }, ...Object.keys(BT.TEMPLATES).map(k => h("button", { class: "btn" + (k === "guard" ? " pri" : ""), onclick: () => { o.btree = BT.TEMPLATES[k].make(); redo(); } }, BT.TEMPLATES[k].name))));
  const kindOpts = BT.GROUPS.map(g => [g, Object.keys(BT.KINDS).filter(k => BT.KINDS[k].g === g)]);
  const typeSel = (cur, onpick) => { const s = h("select", {}, kindOpts.map(([g, ks]) => h("optgroup", { label: { Flow: "Decide", Wrap: "Change a box", Ask: "Ask a question", Do: "Do something" }[g] }, ks.map(k => h("option", { value: k }, BT.KINDS[k].label))))); s.value = cur; s.onchange = () => onpick(s.value); return s; };
  const draw = (nd, parent, depth) => {
    const K = BT.KINDS[nd.type] || BT.KINDS.wait, col = BT_COLOR[K.g];
    const params = (K.p || []).map(([key, label, kind]) => kind === "num" ? numField(label, () => nd[key], v => { nd[key] = v; ch(); }, { step: 0.5 }) : kind === "bool" ? checkField(label, () => nd[key] !== false, v => { nd[key] = v; ch(); }) : kind === "op" ? selField(label, BT.OPS, () => nd[key], v => { nd[key] = v; ch(); }) : txtField(label, () => nd[key] || "", v => { nd[key] = v; ch(); }));
    const box = h("div", { class: "btbox", "data-btid": nd.id, style: "border-left:4px solid " + col + ";margin:6px 0 6px " + Math.min(depth, 6) * 10 + "px;padding:6px 8px;background:rgba(255,255,255,.04);border-radius:6px" },
      h("div", { class: "row", style: "gap:4px;flex-wrap:wrap" }, typeSel(nd.type, v => { const kn = BT.node(v); Object.assign(nd, kn, { id: nd.id, kids: BT.KINDS[v].kids === "none" ? undefined : (nd.kids || []).slice(0, BT.KINDS[v].kids === "one" ? 1 : 99) }); if (BT.KINDS[v].kids === "none") delete nd.kids; redo(); }),
        parent ? h("button", { class: "btn", title: "Move up", onclick: () => { const a = parent.kids, i = a.indexOf(nd); if (i > 0) { [a[i - 1], a[i]] = [a[i], a[i - 1]]; redo(); } } }, "↑") : null,
        parent ? h("button", { class: "btn", title: "Move down", onclick: () => { const a = parent.kids, i = a.indexOf(nd); if (i < a.length - 1) { [a[i + 1], a[i]] = [a[i], a[i + 1]]; redo(); } } }, "↓") : null,
        parent ? h("button", { class: "btn", title: "Delete this box", onclick: () => { parent.kids.splice(parent.kids.indexOf(nd), 1); redo(); } }, "×") : null),
      h("p", { class: "muted", style: "margin:2px 0" }, K.help), ...params,
      K.kids === "many" || (K.kids === "one" && !(nd.kids && nd.kids.length)) ? (() => { const s = typeSel("wait", v => { nd.kids = nd.kids || []; nd.kids.push(BT.node(v)); redo(); }); const first = h("option", { value: "", selected: true }, "+ Add a box inside…"); s.insertBefore(first, s.firstChild); s.value = ""; return s; })() : null);
    return h("div", {}, box, ...(nd.kids || []).map(c => draw(c, nd, depth + 1)));
  };
  return sect("Behaviour tree (visual AI)", h("p", { class: "muted" }, "Read from the top. Blue boxes decide, purple change a box, yellow ask questions, green do things. Each box answers success, failure or running."),
    draw(o.btree, null, 0), h("div", { class: "row" }, h("button", { class: "btn", onclick: () => { delete o.btree; redo(); } }, "Remove the tree")),
    h("p", { class: "muted" }, "Targets can be “player”, “home”, “camera” or the name of any object. In Script: “set flag alarm of Guard to on”."));
}
// ---- physics, sound, rig, terrain and scatter panels --------------------------------------------------------------------------------------
function physicsSection(o) {
  const ph = o.physics, ch = () => commit("phys");
  return sect("Physics", selField("Body", [["none", "None (not part of the physics)"], ["fixed", "Fixed (floor, wall)"], ["dynamic", "Dynamic (falls, rolls, can be pushed)"], ["kinematic", "Moves only by animation"]], () => ph.body, v => { ph.body = v; ch(); refreshInspector(); }),
    ph.body !== "none" ? selField("Shape", [["auto", "Fits the object"], ["box", "Box"], ["sphere", "Ball"], ["cylinder", "Cylinder"], ["capsule", "Capsule"], ["cone", "Cone"], ["hull", "Wrap the mesh (convex)"]], () => ph.shape, v => { ph.shape = v; ch(); }) : null,
    ph.body === "dynamic" ? numField("Floats in water (0 sinks, 1.6 half out, 3 on top)", () => ph.buoyancy == null ? 1.6 : ph.buoyancy, v => { ph.buoyancy = Math.max(0, v); ch(); }, { step: 0.2, min: 0, max: 6 }) : null,
    ph.body === "dynamic" ? numField("Mass (0 = by size)", () => ph.mass, v => { ph.mass = Math.max(0, v); ch(); }, { step: 0.5, min: 0 }) : null,
    ph.body !== "none" ? rangeField("Friction", () => ph.friction, v => { ph.friction = v; ch(); }, 0, 2, 0.05) : null,
    ph.body !== "none" ? rangeField("Bounciness", () => ph.bounce, v => { ph.bounce = v; ch(); }, 0, 1, 0.05) : null,
    S.project.kind === "movie" && ph.body === "dynamic" ? h("p", { class: "muted" }, "In a movie, press Physics on the timeline to turn the simulation into keyframes.") : null,
    S.project.kind === "game" && ph.body === "none" && o.behaviour.kind === "solid" ? h("p", { class: "muted" }, "Solids are fixed automatically.") : null);
}
function soundSection(o) {
  const sd = o.sound, ch = () => commit("snd");
  return sect("Sound from this object", selField("Sound", soundOptions(true), () => sd.clip, v => { sd.clip = v; ch(); refreshInspector(); }),
    sd.clip ? checkField("Repeat", () => sd.loop, v => { sd.loop = v; ch(); }) : null, sd.clip ? rangeField("Volume", () => sd.volume, v => { sd.volume = v; ch(); }, 0, 2, 0.05) : null,
    sd.clip ? rangeField("Hearing distance", () => sd.range, v => { sd.range = v; ch(); }, 3, 100, 1) : null,
    sd.clip ? h("button", { class: "btn", onclick: () => previewSound(sd.clip, sd.volume) }, "▶ Listen") : null,
    sd.clip ? h("p", { class: "muted" }, "It comes from where the object is: louder when you are close, from the left or right.") : null);
}
function soundOptions(none) {
  const o = []; if (none) o.push(["", "None"]); else o.push(["", "None"]);
  Object.keys(C.SOUNDS).forEach(k => o.push(["builtin:" + k, C.SOUNDS[k]]));
  Object.keys(S.project.assets).forEach(k => { if (S.project.assets[k].kind === "audio") o.push([k, "File: " + S.project.assets[k].name]); });
  return o;
}
async function previewSound(key, vol) { try { const { Sound } = await import("./audio.js"); if (S.pv) S.pv.stop(); S.pv = new Sound(S.project); await S.pv.play(key, { volume: vol == null ? 1 : vol }); } catch (e) { toast("Could not play the sound."); } }
function importSound(after) {
  pickFile(".wav,.mp3,.ogg,.m4a,.flac,audio/*", async f => {
    if (f.size > 25 * 1024 * 1024) { toast("That sound file is over 25 MB.", 5000); return; }
    const key = "snd" + C.uid(); S.project.assets[key] = { name: f.name, kind: "audio", data: await readDataURL(f) };
    commit("snd"); toast("Sound added: " + f.name + ". Choose it from any Sound list.", 4000); refreshInspector(); if (after) after(key);
  });
}
function panelRig(ins) {
  const o = obj(); if (!o || !(o.type === "model" || (o.type === "mesh" && o.mesh && o.mesh.rig))) return; const st = S.stage, clips = st.clipNames(o.id), a = o.anim, bones = st.bonesOf(o.id), movie = S.project.kind === "movie";
  if (!st.nodes.get(o.id) || !st.nodes.get(o.id).userData.rig) { ins.append(h("p", { class: "muted pad" }, "Loading the model…")); st.onRig = id => { if (id === o.id) refreshInspector(); }; return; }
  const clipOpts = [["", "None"]].concat(clips.map(c => [c, c]));
  ins.append(sect("Animation clips (" + clips.length + ")", clips.length ? null : h("p", { class: "muted" }, "This model has no animation clips. You can still pose its bones below."),
    clips.length ? selField(movie ? "Plays from the start" : "Plays all the time", clipOpts, () => a.clip, v => { a.clip = v; S.stage.sync(); if (movie) applyTime(true); commit("anim"); }) : null,
    clips.length ? rangeField("Speed", () => a.speed, v => { a.speed = v; S.stage.sync(); commit("anim"); }, 0.1, 3, 0.05) : null,
    clips.length ? checkField("Repeat", () => a.loop, v => { a.loop = v; S.stage.sync(); commit("anim"); }) : null,
    clips.length ? checkField("Preview in the editor", () => S.stage.previewAnim !== false, v => { S.stage.previewAnim = v; S.stage.sync(); }) : null));
  if (o.type === "model" && o.asset && !String(o.asset).startsWith("builtin:")) { ins.append(RIGUI.skeletonSection(o)); ins.append(RIGUI.carSection(o)); }
  if (!movie && clips.length) ins.append(sect("When this is the Player", h("p", { class: "muted" }, "Pick the clip for each thing the player does. They blend smoothly."),
    ...[["idle", "Standing"], ["walk", "Walking"], ["run", "Running (hold Shift)"], ["jump", "Jumping up"], ["fall", "Falling"]].map(([k, l]) => selField(l, clipOpts, () => a[k], v => { a[k] = v; commit("anim"); }))));
  if (movie && clips.length) {
    const mine = S.project.anim.clips.filter(c => c.id === o.id).sort((x, y) => x.t - y.t);
    ins.append(sect("Clips on the timeline", h("p", { class: "muted" }, "At each time a new clip starts. Move the playhead, pick a clip, press Add."),
      (() => { const sel = selField("Clip", clipOpts.slice(1), () => S.addClip || clips[0], v => { S.addClip = v; }); return sel; })(),
      h("button", { class: "btn primary", onclick: () => { const c = S.addClip || clips[0]; S.project.anim.clips = S.project.anim.clips.filter(x => !(x.id === o.id && Math.abs(x.t - S.time) < 1e-3)); S.project.anim.clips.push({ id: o.id, t: r3(S.time), clip: c, speed: 1, loop: !/wave|jump/i.test(c) }); commit("clip"); applyTime(true); refreshInspector(); refreshTimeline(); } }, "Add at " + S.time.toFixed(2) + " s"),
      ...mine.map(c => h("div", { class: "krow" }, h("button", { class: "link", onclick: () => setTime(c.t) }, c.t.toFixed(2) + " s"), h("span", {}, c.clip + (c.loop ? " (repeats)" : "")), h("button", { class: "ib", "aria-label": "Remove clip", onclick: () => { S.project.anim.clips = S.project.anim.clips.filter(x => x !== c); commit("clip"); applyTime(true); refreshInspector(); } }, "×")))));
  }
  animExtras(ins, o, clips, movie);
  // bones
  const sk = S.skelHelpers = S.skelHelpers || {};
  ins.append(sect("Skeleton (" + bones.length + " bones)", checkField("Show the bones", () => !!sk[o.id], v => { const g = st.nodes.get(o.id); if (v) { const hlp = new THREE.SkeletonHelper(g.userData.holder); hlp.userData.helper = true; hlp.material.linewidth = 2; sk[o.id] = hlp; st.scene.add(hlp); } else if (sk[o.id]) { st.scene.remove(sk[o.id]); sk[o.id] = null; } st.invalidate(); }),
    bones.length ? selField("Bone to pose", [["", "Choose a bone…"]].concat(bones.map(b => [b.name, b.name])), () => S.bone || "", v => { S.bone = v; refreshInspector(); attachBone(o); }) : h("p", { class: "muted" }, "This model has no skeleton.")));
  if (S.bone && bones.some(b => b.name === S.bone)) {
    const pose = o.pose = o.pose || {}, cur = () => pose[S.bone] || [0, 0, 0], tr = S.project.anim.tracks[o.id] || {}, keyed = movie && tr["bone:" + S.bone];
    const setP = (i, v) => { const n = cur().slice(); n[i] = v; applyBone(o, S.bone, n); };
    ins.append(sect("Pose: " + S.bone, ...["x", "y", "z"].map((ax, i) => rangeField("Turn " + ax.toUpperCase(), () => cur()[i], v => setP(i, v), -180, 180, 1)),
      h("div", { class: "row" }, h("button", { class: "btn", onclick: () => { delete pose[S.bone]; S.stage.sync(); commit("pose"); refreshInspector(); } }, "Reset bone"),
        movie ? h("button", { class: "btn primary", onclick: () => { const A = S.project.anim; if (!A.tracks[o.id] || !A.tracks[o.id]["bone:" + S.bone]) C.setKey(A, o.id, "bone:" + S.bone, 0, [0, 0, 0]); C.setKey(A, o.id, "bone:" + S.bone, S.time, cur().map(r3)); commit("key"); refreshTimeline(); toast("Bone key saved", 1200); } }, "◆ Key this bone") : null),
      movie ? h("p", { class: "muted" }, keyed ? "This bone is keyframed. Move the playhead, turn it, press Key." : "Turn the bone, then press Key to animate it over time.") : h("p", { class: "muted" }, "The pose is added on top of the clip. Rotation is in degrees.")));
  }
}
/** animation graph, IK and ragdoll sections of the Rig tab */
function animExtras(ins, o, clips, movie) {
  const ch = tag => { S.stage.sync(); commit(tag); }, redo = () => { commit("animgraph"); refreshInspector(); };
  const clipOpts = [["", "None"]].concat(clips.map(c => [c, c]));
  // ---- animation graph
  const G = o.animGraph, stOpts = G ? G.states.map(x => [x.id, x.name]) : [];
  if (movie) { /* movies have no graph */ } else if (!G) ins.append(sect("Animation graph", h("p", { class: "muted" }, "A graph picks the right clip for you: Idle, Walk, Jump… It changes state when things happen (moving, jumping, falling, hurt) and blends smoothly. It works for the player and for any character."),
    h("div", { class: "chips" }, clips.length ? h("button", { class: "btn pri", onclick: () => { o.animGraph = AG.locomotion(clips); redo(); } }, "Make a walking graph") : null, h("button", { class: "btn", onclick: () => { o.animGraph = AG.newGraph(); redo(); } }, "Start empty"))));
  else {
    const rows = G.states.map(st => h("div", { class: "krow", style: "flex-wrap:wrap;gap:4px" },
      h("input", { class: "grow", value: st.name, onchange: e => { st.name = e.target.value || "State"; redo(); } }),
      st.blend ? h("div", { style: "flex-basis:100%" }, selField("Blend by", AG.STD_PARAMS.map(x => [x[0], x[1]]).concat((G.params || []).map(x => [x.name, x.name])), () => st.blend.param, v => { st.blend.param = v; ch("animgraph"); }),
        selField("and also by (2D blend space)", [["", "Nothing (one number)"]].concat(AG.STD_PARAMS.map(x => [x[0], x[1]]).concat((G.params || []).map(x => [x.name, x.name]))), () => st.blend.param2 || "", v => { st.blend.param2 = v || undefined; redo(); }),
        ...st.blend.points.map((pt, i) => h("div", { class: "row", style: "gap:4px" }, selField("Clip", clipOpts, () => pt.clip, v => { pt.clip = v; ch("animgraph"); }), numField("At", () => pt.at, v => { pt.at = v; ch("animgraph"); }, { step: 0.1 }), st.blend.param2 ? numField("and", () => pt.y || 0, v => { pt.y = v; ch("animgraph"); }, { step: 0.1 }) : null, h("button", { class: "btn", onclick: () => { st.blend.points.splice(i, 1); redo(); } }, "×"))),
        h("button", { class: "btn", onclick: () => { st.blend.points.push({ at: 1, y: 0, clip: clips[0] || "" }); redo(); } }, "+ clip in the blend")) : selField("Clip", clipOpts, () => st.clip, v => { st.clip = v; ch("animgraph"); }),
      checkField("Repeat", () => st.loop !== false, v => { st.loop = v; ch("animgraph"); }),
      h("button", { class: "btn", title: "Start here", onclick: () => { G.start = st.id; redo(); } }, G.start === st.id ? "Start ✓" : "Start"),
      h("button", { class: "btn", onclick: () => { st.blend = st.blend ? null : { param: "speed", points: [{ at: 0.1, clip: st.clip || clips[0] || "" }, { at: 5, clip: clips[1] || st.clip || "" }] }; redo(); } }, st.blend ? "One clip" : "Blend by speed"),
      h("button", { class: "btn", onclick: () => { AG.removeState(G, st.id); redo(); } }, "Delete")));
    ins.append(sect("Animation graph: states", h("p", { class: "muted" }, "Each state plays a clip. The graph starts in the Start state."), ...rows,
      h("div", { class: "row" }, h("button", { class: "btn pri", onclick: () => { AG.addState(G, "State " + (G.states.length + 1), clips[0] || ""); redo(); } }, "Add a state"),
        h("button", { class: "btn", onclick: () => { delete o.animGraph; redo(); } }, "Remove the graph"))));
    const pOpts = AG.STD_PARAMS.map(p => [p[0], p[1]]).concat((G.params || []).map(p => [p.name, p.name]));
    const trs = G.transitions.map(t => h("div", { class: "krow", style: "flex-wrap:wrap;gap:4px" },
      selField("From", [["*", "Any state"]].concat(stOpts), () => t.from, v => { t.from = v; redo(); }), selField("To", stOpts, () => t.to, v => { t.to = v; redo(); }),
      ...t.when.map((c, i) => h("div", { class: "row" }, selField("When", pOpts, () => c.p, v => { c.p = v; redo(); }), selField("", AG.OPS, () => c.op, v => { c.op = v; redo(); }),
        ["true", "false"].includes(c.op) ? null : numField("", () => Number(c.v) || 0, v => { c.v = v; commit("animgraph"); }, { step: 0.1 }), h("button", { class: "btn", onclick: () => { t.when.splice(i, 1); redo(); } }, "×"))),
      h("button", { class: "btn", onclick: () => { t.when.push({ p: "moving", op: "true" }); redo(); } }, "+ condition"),
      numField("Blend time (s)", () => t.duration, v => { t.duration = Math.max(0, v); commit("animgraph"); }, { step: 0.05, min: 0 }),
      checkField("Wait for the clip to end", () => !!t.exit, v => { t.exit = v; redo(); }),
      h("button", { class: "btn", onclick: () => { G.transitions = G.transitions.filter(x => x !== t); redo(); } }, "Delete")));
    ins.append(sect("Animation graph: transitions", h("p", { class: "muted" }, "A transition moves from one state to another when all its conditions are true. The first one that fits wins. Your Script can set your own values with “set animation value … of …”."), ...trs,
      G.states.length > 1 ? h("button", { class: "btn pri", onclick: () => { AG.addTransition(G, G.states[0].id, G.states[1].id, [{ p: "moving", op: "true" }], 0.2); redo(); } }, "Add a transition") : h("p", { class: "muted" }, "Add two states to connect them.")));
  }
  // ---- IK and looking
  const ik = o.ik = o.ik || {}; ik.feet = ik.feet || { on: false, weight: 1 }; ik.look = ik.look || { on: false, target: "player", weight: 1, limit: 70, range: 12 }; ik.hands = ik.hands || [];
  ins.append(sect("Feet, hands and looking (IK)", h("p", { class: "muted" }, "Inverse kinematics moves arms and legs to reach a point. Feet stay on bumpy ground and steps, hands reach for things, and the head follows what you choose."),
    checkField("Feet follow the ground", () => ik.feet.on, v => { ik.feet.on = v; ch("ik"); }), ik.feet.on ? rangeField("Strength", () => ik.feet.weight, v => { ik.feet.weight = v; ch("ik"); }, 0, 1, 0.05) : null,
    checkField("Head looks at something", () => ik.look.on, v => { ik.look.on = v; refreshInspector(); ch("ik"); }),
    ik.look.on ? h("div", {}, txtField("Looks at (player, camera or an object name)", () => ik.look.target, v => { ik.look.target = v; ch("ik"); }), rangeField("Turn limit (degrees)", () => ik.look.limit, v => { ik.look.limit = v; ch("ik"); }, 10, 120, 1), rangeField("Looks when closer than (m)", () => ik.look.range, v => { ik.look.range = v; ch("ik"); }, 2, 60, 1), rangeField("Strength", () => ik.look.weight, v => { ik.look.weight = v; ch("ik"); }, 0, 1, 0.05)) : null,
    ...ik.hands.map((hd, i) => h("div", { class: "krow", style: "flex-wrap:wrap;gap:4px" }, selField("Hand", [["R", "Right"], ["L", "Left"]], () => hd.side, v => { hd.side = v; ch("ik"); }), txtField("Reaches for (object name)", () => hd.target, v => { hd.target = v; ch("ik"); }), rangeField("Strength", () => hd.weight == null ? 1 : hd.weight, v => { hd.weight = v; ch("ik"); }, 0, 1, 0.05), h("button", { class: "btn", onclick: () => { ik.hands.splice(i, 1); ch("ik"); refreshInspector(); } }, "Remove"))),
    h("button", { class: "btn", onclick: () => { ik.hands.push({ side: "R", target: "", weight: 1 }); refreshInspector(); } }, "Add a reaching hand")));
  if (movie) { movieRigExtras(ins, o); return; }
  // ---- ragdoll
  const rg = o.ragdoll = o.ragdoll || { onDeath: false };
  ins.append(sect("Ragdoll", h("p", { class: "muted" }, "A ragdoll makes the body go limp: every limb becomes a physics body joined like a skeleton. Use it for falls, knock-outs and big hits. In Script: “make Guard go limp”, “get up Guard”."),
    checkField("Go limp when eliminated", () => rg.onDeath, v => { rg.onDeath = v; ch("ragdoll"); }),
    h("p", { class: "muted" }, "Joints are ball joints without angle limits, so a ragdoll can bend knees and elbows the wrong way. It is meant for a moment of impact, not for acting.")));
}
function applyBone(o, name, v) {
  if (S.project.kind === "movie" && S.project.anim.tracks[o.id] && S.project.anim.tracks[o.id]["bone:" + name]) { if (S.autokey) C.setKey(S.project.anim, o.id, "bone:" + name, S.time, v.map(r3)); }
  else (o.pose = o.pose || {})[name] = v.map(r3);
  if (S.project.kind === "movie") S.stage.applyPose(S.time); else S.stage.sync(); commit("pose");
}
function attachBone(o) { /* the sliders pose bones; the gizmo stays on the object */ }
function panelTerrain(ins) {
  const o = obj(); if (!o || o.type !== "terrain") return; const t = o.terrain, ch = () => { S.stage.sync(); commit("terrain"); };
  ins.append(sect("Land", h("div", { class: "chips" }, [["Rolling hills", { height: 16, scale: 0.012, octaves: 5 }], ["Mountains", { height: 60, scale: 0.007, octaves: 6 }], ["Gentle plains", { height: 5, scale: 0.01, octaves: 4 }], ["Rugged", { height: 28, scale: 0.02, octaves: 7 }]].map(([n, v]) => h("button", { class: "chip", onclick: () => { Object.assign(t, v); ch(); refreshValues(); } }, n))),
    numField("Size (metres across)", () => t.size, v => { t.size = clamp(v, 40, 4000); ch(); }, { step: 20, min: 40, max: 4000 }),
    rangeField("Height", () => t.height, v => { t.height = v; ch(); }, 1, 120, 1), rangeField("Hill size (small = big hills)", () => t.scale * 1000, v => { t.scale = v / 1000; ch(); }, 2, 40, 0.5),
    rangeField("Detail", () => t.octaves, v => { t.octaves = v; ch(); }, 1, 8, 1), numField("Seed (a different land)", () => t.seed, v => { t.seed = Math.round(v); ch(); }, { step: 1 }),
    rangeField("Flat area in the middle", () => t.flat, v => { t.flat = v; ch(); }, 0, 80, 1),
    h("div", { class: "chips" }, h("button", { class: "btn pri", onclick: () => editShape() }, "Sculpt and paint the land (Tab)")),
    numField("Sculpting detail (metres per point, smaller = finer; set before the first sculpt)", () => t.editStep || 1.5, v => { t.editStep = Math.max(0.25, Math.min(4, v)); ch(); }, { step: 0.25, min: 0.25, max: 4 }),
    h("div", { class: "muted" }, "Holes (cave mouths, pits, tunnel entrances). You can fall in, so build the cave with meshes underneath."),
    ...(t.holes = t.holes || []).map((hl, i) => h("div", { class: "krow", style: "flex-wrap:wrap;gap:4px" }, numField("X", () => hl.x, v => { hl.x = v; ch(); }, { step: 1 }), numField("Z", () => hl.z, v => { hl.z = v; ch(); }, { step: 1 }), numField("Radius", () => hl.r, v => { hl.r = Math.max(0.5, v); ch(); }, { step: 0.5, min: 0.5 }), h("button", { class: "btn", onclick: () => { t.holes.splice(i, 1); ch(); refreshInspector(); } }, "×"))),
    h("button", { class: "btn", onclick: () => { const tg = S.orbit.target; t.holes.push({ x: r3(tg.x - o.position[0]), z: r3(tg.z - o.position[2]), r: 3 }); ch(); refreshInspector(); } }, "Cut a hole where I am looking"),
    h("p", { class: "muted" }, "Big lands are cut into pieces that become simpler with distance, so even 4 km stays smooth. Colours follow height and slope; the Material tab tints them. Heavy lands need a strong graphics card.")));
}
function addEffect(k) {
  const hi = ["snow", "rain", "leaves"].includes(k), t = S.orbit.target;
  const o = addObject("particles", { name: FXP[k].name.replace(/ \(.*/, ""), particles: defaults(k), position: [r3(t.x), hi ? 10 : (k === "fireflies" ? 1.5 : 0.05), r3(t.z)] });
  S.tab = "fx"; refreshInspector(); return o;
}

// ---------------------------------------------------------------- geometry nodes and curves (both write ordinary mesh data, so everything else works on them)
function regenProc(o) {
  const m = o.mesh; let r;
  if (m.gn) r = GN.evaluate(m.gn); else if (m.curve) r = CV.build(m.curve); else return;
  m.v = r.v; m.f = r.f; m.cr = {}; delete m.uv; delete m.col; delete m.w; m.rev = nextRev(); S.stage.sync(); if (S.curveRedraw) S.curveRedraw();
}
function addProcedural(kind, sample) {
  const o = addObject("mesh", { name: kind === "curve" ? "Curve" : "Procedural shape", mesh: Object.assign(ME.newMeshData({ v: [], f: [] }), { smooth: kind === "curve" ? 60 : 35 }) });
  if (kind === "curve") o.mesh.curve = CV.defaults(); else o.mesh.gn = GN.SAMPLES[sample || "rock"].make();
  regenProc(o); commit("proc"); S.tab = "mesh"; refreshInspector(); return o;
}
function panelProc(ins, o) {
  const m = o.mesh, redo = () => { regenProc(o); commit("proc"); refreshInspector(); }, ch = () => { regenProc(o); commit("proc"); };
  const bake = h("button", { class: "btn", title: "Make it an ordinary shape you can edit point by point", onclick: () => { delete m.gn; delete m.curve; commit("bake"); refreshInspector(); toast("Baked. You can edit its points now (Tab)."); } }, "Bake to an editable shape");
  if (m.gn) {
    ins.append(sect("Geometry nodes", h("p", { class: "muted" }, "Build the shape from boxes. Wire the last box into Output. Shapes, then move/turn/size, scatter points, put copies on points, and change it. Nothing here is a preset: every box has its own settings."),
      h("div", { class: "chips" }, ...Object.keys(GN.SAMPLES).map(k => h("button", { class: "btn", onclick: () => { m.gn = GN.SAMPLES[k].make(); redo(); } }, GN.SAMPLES[k].name)), h("button", { class: "btn", onclick: () => { m.gn = { out: {}, free: [] }; redo(); } }, "Empty")),
      nodeCanvas(m.gn, GN.OUTPUTS, "geo", redo, ch, GN),
      h("div", { class: "row" }, h("button", { class: "btn pri", onclick: () => bigGraph("Geometry nodes: " + o.name, draw => nodeCanvas(m.gn, GN.OUTPUTS, "geo", () => { regenProc(o); commit("proc"); draw(); }, ch, GN)) }, "Open big editor"), bake),
      h("p", { class: "muted" }, ME.vcount(m) + " points, " + m.f.length + " faces.")));
  } else if (m.curve) {
    const c = m.curve, P = c.points, N = (label, key, lo, hi, st) => numField(label, () => c[key], v => { c[key] = Math.max(lo, Math.min(hi, v)); ch(); }, { step: st, min: lo, max: hi });
    ins.append(sect("Curve", h("p", { class: "muted" }, "A smooth line through points, turned into a pipe, road or plank. Drag the white dots in the 3D view, or type the numbers below."),
      selField("Shape", [["pipe", "Pipe (round)"], ["ribbon", "Flat strip (road, ribbon)"], ["plank", "Plank (flat with thickness)"]], () => c.shape, v => { c.shape = v; redo(); }),
      c.shape === "pipe" ? N("Thickness at the start", "radius", 0.005, 5, 0.01) : N("Width", "width", 0.05, 30, 0.05), c.shape === "pipe" ? N("Thickness at the end", "radius2", 0.005, 5, 0.01) : null, c.shape === "plank" ? N("Plank thickness", "thick", 0.005, 2, 0.01) : null,
      c.shape === "pipe" ? N("Sides", "sides", 3, 48, 1) : null, N("Smoothness (steps per section)", "res", 1, 64, 1), N("Twist along it (degrees)", "twist", -1440, 1440, 10),
      checkField("Smooth curve (off = straight sections)", () => c.smooth, v => { c.smooth = v; ch(); }), checkField("Closed loop", () => c.closed, v => { c.closed = v; ch(); }), c.shape !== "ribbon" ? checkField("Closed ends", () => c.caps, v => { c.caps = v; ch(); }) : null,
      h("b", {}, "Points"), ...P.map((pt, i) => h("div", { class: "vec" }, h("span", { class: "vl" }, i + 1), ...[0, 1, 2].map(j => { const inp = h("input", { type: "number", step: 0.1, value: r3(pt[j]) }); inp.onchange = () => { pt[j] = parseFloat(inp.value) || 0; ch(); }; return inp; }),
        h("button", { class: "btn sm", title: "Add a point after this one", onclick: () => { const nx = P[(i + 1) % P.length] || pt; P.splice(i + 1, 0, [r3((pt[0] + nx[0]) / 2 + (i === P.length - 1 ? 1 : 0)), r3((pt[1] + nx[1]) / 2), r3((pt[2] + nx[2]) / 2)]); redo(); } }, "+"), h("button", { class: "btn sm", title: "Remove this point", disabled: P.length <= 2, onclick: () => { P.splice(i, 1); redo(); } }, "\u00D7"))),
      h("div", { class: "row" }, bake), h("p", { class: "muted" }, "Length " + CV.length(c).toFixed(2) + " m.")));
  }
}
// white dots on a curve's points: drag them in the 3D view
function curveHandles() {
  const st = S.stage, o = obj(); if (S.curveGroup) { S.curveGroup.parent && S.curveGroup.parent.remove(S.curveGroup); S.curveGroup = null; }
  if (!st || !o || !o.mesh || !o.mesh.curve || S.playing || busyEdit()) { S.curveRedraw = null; return; }
  const g = st.nodes.get(o.id); if (!g) return; const grp = new THREE.Group(); grp.userData.helper = true; S.curveGroup = grp; st.scene.add(grp);
  const draw = () => { grp.clear(); o.mesh.curve.points.forEach((p, i) => { const s = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), new THREE.MeshBasicMaterial({ color: i === 0 ? 0x7bd84a : 0xffffff, depthTest: false })); s.renderOrder = 30; s.userData.helper = true; s.userData.pi = i; const w = g.localToWorld(new THREE.Vector3(...p)); s.position.copy(w); const sc = Math.max(0.5, st.editCam.position.distanceTo(w) * 0.25); s.scale.setScalar(sc); grp.add(s); }); st.invalidate(); };
  S.curveRedraw = draw; draw();
}
function setupCurveDrag() {
  const el = $("#stage");
  el.addEventListener("pointerdown", e => {
    const o = obj(), st = S.stage; if (e.button !== 0 || !o || !o.mesh || !o.mesh.curve || !S.curveGroup || S.playing) return;
    const r = st.renderer.domElement.getBoundingClientRect(), nx = ((e.clientX - r.left) / r.width) * 2 - 1, ny = -(((e.clientY - r.top) / r.height) * 2 - 1), ray = new THREE.Raycaster(); ray.setFromCamera({ x: nx, y: ny }, st.editCam);
    const hit = ray.intersectObjects(S.curveGroup.children, false)[0]; if (!hit) return; e.stopPropagation(); e.preventDefault(); S.orbit.enabled = false;
    const g = st.nodes.get(o.id), i = hit.object.userData.pi, pt = o.mesh.curve.points[i], dir = new THREE.Vector3(); st.editCam.getWorldDirection(dir); const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(dir, hit.object.position);
    const mv = ev => { const q = ((ev.clientX - r.left) / r.width) * 2 - 1, w = -(((ev.clientY - r.top) / r.height) * 2 - 1); ray.setFromCamera({ x: q, y: w }, st.editCam); const p = new THREE.Vector3(); if (!ray.ray.intersectPlane(plane, p)) return; g.worldToLocal(p); pt[0] = r3(p.x); pt[1] = r3(p.y); pt[2] = r3(p.z); regenProc(o); };
    const up = () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); S.orbit.enabled = true; commit("curve"); refreshInspector(); };
    window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up);
  }, true);
}
function panelMesh(ins) {
  const o = obj(); if (!o) return;
  const isMesh = o.type === "mesh" && o.mesh, M = () => { toMesh(o); return o.mesh; }, bump = tag => { o.mesh.rev = nextRev(); S.stage.sync(); commit(tag || "mesh"); if (S.modeler && S.modeler.active) S.modeler.rebuild(); };
  ins.append(sect("Model it", h("p", { class: "muted" }, "Shape it with points, edges and faces, or sculpt it like clay. Press Tab with the shape selected."),
    h("div", { class: "chips" }, h("button", { class: "btn pri", onclick: () => editShape("edit") }, "Edit shape (Tab)"), h("button", { class: "btn", onclick: () => editShape("sculpt") }, "Sculpt"))));
  if (!isMesh) { ins.append(sect("Note", h("p", { class: "muted" }, "This is a basic shape. Editing turns it into a mesh you can shape freely (it looks the same until you change it)."))); return; }
  const m = o.mesh;
  if (m.gn || m.curve) panelProc(ins, o);
  ins.append(sect("Look", rangeField("Smooth shading angle", () => m.smooth != null ? m.smooth : 35, v => { m.smooth = Math.round(v); bump("shade"); }, 0, 180, 1),
    h("p", { class: "muted" }, "0 = faceted, 180 = fully smooth. Edges sharper than this angle stay sharp.")));
  ins.append(modStack(m, bump));
  const others = S.project.objects.filter(x => x.id !== o.id && (x.type === "mesh" || C.SHAPES.indexOf(x.type) >= 0));
  if (others.length) {
    const sel = h("select", { "aria-label": "Other shape" }, others.map(x => h("option", { value: x.id }, x.name)));
    const op = kind => { const b = S.project.objects.find(x => x.id === sel.value); if (!b) return; booleanOp(o, b, kind); S.project.objects = S.project.objects.filter(x => x !== b); S.stage.sync(); commit("boolean"); select(o.id); toast("Done. The other shape was used up (Undo brings it back)."); };
    ins.append(sect("Combine shapes", h("p", { class: "muted" }, "Cut one shape with another, or join them. The other shape is used up."), sel, h("div", { class: "chips" }, h("button", { class: "btn", onclick: () => op("union") }, "Join"), h("button", { class: "btn", onclick: () => op("subtract") }, "Cut out"), h("button", { class: "btn", onclick: () => op("intersect") }, "Keep overlap"))));
  }
  ins.append(sect("Tidy and share", h("div", { class: "chips" },
    h("button", { class: "btn", title: "Make the current size the real size (scale becomes 1)", onclick: () => { applyScale(o); S.stage.sync(); commit("applyscale"); refreshAll(); } }, "Apply size"),
    h("button", { class: "btn", title: "Put the pivot point in the middle of the shape", onclick: () => { originToCenter(o); S.stage.sync(); commit("origin"); refreshAll(); } }, "Pivot to middle"),
    h("button", { class: "btn", onclick: () => { const t = exportOBJ(o), a = h("a", { href: URL.createObjectURL(new Blob([t], { type: "text/plain" })), download: o.name.replace(/\W+/g, "_") + ".obj" }); document.body.append(a); a.click(); a.remove(); } }, "Export .obj")),
    h("p", { class: "muted" }, ME.vcount(m) + " points, " + m.f.length + " faces.")));
}
function panelFx(ins) {
  const o = obj(); if (!o || o.type !== "particles") return; o.particles = normalize(o.particles); const t = o.particles, ch = () => { S.stage.sync(); commit("fx"); };
  const N = (label, key, min, max, step) => rangeField(label, () => t[key], v => { t[key] = v; ch(); }, min, max, step), K = (label, key) => colorField(label, () => t[key], v => { t[key] = v; ch(); });
  const Sel = (label, key, opts, re) => selField(label, opts, () => t[key], v => { t[key] = v; ch(); if (re) refreshInspector(); }), Chk = (label, key) => checkField(label, () => !!t[key], v => { t[key] = v; ch(); });
  const fxo = () => { const g = S.stage.nodes.get(o.id); return g && g.userData.fx; };
  ins.append(sect("Effect",
    selField("Start from", PRESET_LIST, () => t.preset, v => { o.particles = defaults(v); S.stage.sync(); commit("fx"); refreshInspector(); }),
    Chk("Running", "playing"),
    h("div", { class: "row2" }, h("button", { class: "btn", onclick: () => { const f = fxo(); if (f) { f.restart(); S.stage.invalidate(); } } }, "Restart"), h("button", { class: "btn", onclick: () => { const f = fxo(); if (f) { f.burstNow(); S.stage.invalidate(); } } }, "Burst now")),
    Chk("Run on the graphics card (huge amounts, no bouncing off objects)", "gpu"),
    ...(t.gpu ? [numField("How many (up to 2,000,000)", () => t.gpuCount, v => { t.gpuCount = clamp(Math.round(v), 100, 2000000); ch(); }, { step: 10000, min: 100, max: 2000000 })] : [numField("Most particles at once", () => t.max, v => { t.max = clamp(Math.round(v), 10, 20000); ch(); }, { step: 100, min: 10, max: 20000 }), Chk("Already running when it starts", "prewarm")])));
  ins.append(sect("Where it comes from",
    Sel("Shape", "shape", [["point", "A point (every direction)"], ["sphere", "Sphere"], ["box", "Box"], ["cone", "Cone"], ["disc", "Disc"], ["ring", "Ring"], ["mesh", "The surface of an object"]], true),
    ...(t.shape === "box" ? [N("Width", "boxX", 0.1, 80, 0.1), N("Height", "boxY", 0, 40, 0.1), N("Depth", "boxZ", 0.1, 80, 0.1)] : t.shape === "mesh" ? [selField("Object", [["", "(pick one)"]].concat(S.project.objects.filter(x => x !== o && x.type !== "particles" && x.type !== "light" && x.type !== "camera").map(x => [x.name, x.name])), () => t.meshOf, v => { t.meshOf = v; ch(); })] : t.shape === "point" ? [] : [N("Size (radius)", "radius", 0, 40, 0.05)]),
    ...(t.shape === "cone" ? [N("Opening angle", "angle", 0, 90, 1)] : []), ...(t.shape === "sphere" || t.shape === "disc" ? [Chk("Only the edge", "edge")] : [])));
  ins.append(sect("How many and how long",
    N("Per second", "rate", 0, 1500, 1), N("Burst: all at once", "burst", 0, 2000, 1), N("Repeat the burst every (s, 0 = once)", "burstEvery", 0, 20, 0.1),
    N("Lives for (s)", "life", 0.1, 20, 0.1), N("Life varies", "lifeVar", 0, 1, 0.05), N("Stops after (s, 0 = never)", "duration", 0, 60, 0.5), Chk("Starts again after that", "loop")));
  ins.append(sect("Movement",
    N("Start speed", "speed", 0, 30, 0.1), N("Speed varies", "speedVar", 0, 1, 0.05), N("Pulled down (gravity; negative floats up)", "gravity", -10, 30, 0.1), N("Air drag", "drag", 0, 6, 0.05),
    N("Wind left/right", "windX", -10, 10, 0.1), N("Wind up/down", "windY", -10, 10, 0.1), N("Wind forward/back", "windZ", -10, 10, 0.1),
    N("Turbulence (wobble)", "turb", 0, 8, 0.05), N("Turbulence size", "turbScale", 0.1, 4, 0.05), N("Pull to the centre (negative pushes away)", "attract", -8, 8, 0.1), N("Swirl around", "swirl", -8, 8, 0.1), N("Carry the object's own speed", "inherit", 0, 1, 0.05)));
  ins.append(sect("Bouncing off things",
    Sel("Hits", "collide", [["none", "Nothing"], ["ground", "A flat ground (height below)"], ["world", "Objects and terrain"], ["both", "Objects, terrain and the flat ground"]], true),
    ...(t.collide === "none" ? [] : [...(t.collide === "ground" || t.collide === "both" ? [N("Ground height", "groundY", -50, 100, 0.1)] : []), N("Bounciness", "bounce", 0, 1, 0.05), N("Rubbing (friction)", "friction", 0, 1, 0.05), N("Life lost on a hit (1 = disappears)", "hitLife", 0, 1, 0.05),
      Sel("On a hit or on death, also make", "sub", [["none", "Nothing"], ["sparks", "A small spray"], ["splash", "A splash"]], true),
      ...(t.sub === "none" ? [] : [Sel("When", "subOn", [["collide", "It hits something"], ["death", "It dies"]]), N("How many", "subCount", 1, 40, 1), N("Speed", "subSpeed", 0, 12, 0.1), N("Size", "subSize", 0.01, 0.6, 0.01), N("Lives for (s)", "subLife", 0.1, 3, 0.05), K("Colour", "subColor")])])));
  ins.append(sect("Look",
    Sel("Drawn as", "render", [["sprite", "Flat pictures facing you"], ["stretch", "Streaks (stretched along the way they move)"], ["mesh", "Small 3D shapes"]], true),
    ...(t.render === "mesh" ? [Sel("Shape", "meshShape", [["cube", "Cube"], ["sphere", "Ball"], ["shard", "Shard"], ["leaf", "Leaf"], ["cone", "Cone"]]), Chk("Lit by the scene's lights", "lit")] : [Sel("Picture", "tex", TEXTURES.concat([["image", "My own picture or sprite sheet…"]]), true), ...(t.tex === "image" ? [h("button", { class: "btn", onclick: () => pickFile(".png,.jpg,.jpeg,.webp,.gif", async f => { const key = "fx" + C.uid(); S.project.assets[key] = { name: f.name, kind: "image", data: await readDataURL(f) }; t.image = key; ch(); refreshInspector(); }) }, t.image ? "Change picture…" : "Choose a picture…"), N("Sheet: columns", "sheetX", 1, 16, 1), N("Sheet: rows", "sheetY", 1, 16, 1), Sel("Plays", "sheetMode", [["life", "Once over its life"], ["loop", "Looping (frames per second)"]]), ...(t.sheetMode === "loop" ? [N("Frames per second", "sheetFps", 1, 60, 1)] : [])] : []), Sel("Blend", "blend", [["add", "Glow (adds light)"], ["alpha", "Solid (smoke, snow)"]]), ...(t.render === "stretch" ? [N("Streak length", "stretch", 0.1, 8, 0.1)] : []), Chk("Draw far ones first (no flicker)", "sort")]),
    ...(t.gpu ? [] : [N("Trail behind each one (0 = none)", "trail", 0, 30, 1), ...(t.trail > 0 ? [N("Trail width", "trailWidth", 0.05, 2, 0.05)] : [])]),
    N("Fade out where it touches things (soft edges, 0 = off)", "soft", 0, 3, 0.05),
    N("Size at the start", "size", 0.01, 6, 0.01), N("Size at the end", "sizeEnd", 0, 8, 0.01), N("Size varies", "sizeVar", 0, 1, 0.05), N("Turning speed (deg/s)", "spin", -720, 720, 5), N("Turning varies", "spinVar", 0, 720, 5)));
  ins.append(sect("Colour over its life", K("At birth", "c0"), N("See-through at birth", "a0", 0, 1, 0.05), K("In the middle", "c1"), N("Opacity in the middle", "a1", 0, 1, 0.05), K("At the end", "c2"), N("Opacity at the end", "a2", 0, 1, 0.05)));
  ins.append(sect("Light", N("Light it gives off (0 = none)", "light", 0, 60, 0.5), K("Light colour", "lightColor"), N("Flicker", "flicker", 0, 1, 0.05),
    h("p", { class: "muted" }, "Effects are drawn live; in a movie they follow the timeline and look the same on every render. Particles hit objects as boxes, balls, terrain and models' bounding boxes.")));
}
function panelScatter(ins) {
  const o = obj(); if (!o || o.type !== "scatter") return; const t = o.scatter, ch = () => { S.stage.sync(); commit("scatter"); };
  const terr = S.project.objects.filter(x => x.type === "terrain").map(x => [x.id, x.name]);
  ins.append(sect("What to plant", selField("Kind", [["pine", "Pine trees"], ["rock", "Rocks"], ["bush", "Bushes"], ["grass", "Grass tufts"], ["cube", "Cubes"], ["sphere", "Spheres"]], () => t.shape, v => { t.shape = v; ch(); }),
    numField("How many", () => t.count, v => { t.count = clamp(Math.round(v), 1, 200000); ch(); }, { step: 100, min: 1, max: 200000 }), numField("Spread (radius in metres)", () => t.radius, v => { t.radius = Math.max(1, v); ch(); }, { step: 10, min: 1 }),
    rangeField("Smallest size", () => t.scaleMin, v => { t.scaleMin = v; ch(); }, 0.1, 4, 0.05), rangeField("Biggest size", () => t.scaleMax, v => { t.scaleMax = v; ch(); }, 0.1, 6, 0.05),
    colorField("Tint", () => t.tint, v => { t.tint = v; ch(); }), numField("Seed (a different pattern)", () => t.seed, v => { t.seed = Math.round(v); ch(); }, { step: 1 })));
  ins.append(sect("Where", terr.length ? selField("Grow on", [["", "The first terrain"]].concat(terr), () => t.terrain, v => { t.terrain = v; ch(); }) : h("p", { class: "muted" }, "No terrain yet: these grow on flat ground at the object's height."),
    rangeField("Steepest slope", () => t.maxSlope, v => { t.maxSlope = v; ch(); }, 0.05, 2, 0.05), numField("Keep clear around the centre", () => t.avoid, v => { t.avoid = Math.max(0, v); ch(); }, { step: 2, min: 0 }),
    rangeField("Draw distance", () => t.distance, v => { t.distance = v; commit("scatter"); S.stage.invalidate(); }, 20, 1000, 10),
    h("p", { class: "muted" }, "Thousands of copies are drawn together in a few steps, and groups that are far away or out of view are skipped. Their shadows are real.")));
}
function panelWater(ins) {
  const o = obj(); if (!o || o.type !== "water") return; const w = o.water, ch = () => { S.stage.sync(); commit("water"); };
  ins.append(sect("Water", numField("Size (metres across)", () => w.size, v => { w.size = clamp(v, 10, 8000); ch(); }, { step: 20, min: 10, max: 8000 }),
    colorField("Shallow colour", () => w.color, v => { w.color = v; ch(); }), colorField("Deep colour", () => w.deep, v => { w.deep = v; ch(); }),
    rangeField("See-through", () => 1 - w.opacity, v => { w.opacity = 1 - v; ch(); }, 0, 0.9, 0.02),
    rangeField("Wave height", () => w.waves, v => { w.waves = v; ch(); }, 0, 3, 0.05), rangeField("Wave size (small = long waves)", () => w.scale, v => { w.scale = v; ch(); }, 0.02, 1, 0.01),
    rangeField("Speed", () => w.speed, v => { w.speed = v; ch(); }, 0, 4, 0.1), rangeField("Ripples", () => w.ripple, v => { w.ripple = v; ch(); }, 0, 2, 0.05), rangeField("Shine", () => w.shine, v => { w.shine = v; ch(); }, 0, 1, 0.05), rangeField("Shore foam", () => w.foam == null ? 0.8 : w.foam, v => { w.foam = v; ch(); }, 0, 2, 0.05), rangeField("Clear at the edges (depth fade)", () => w.fade == null ? 1 : w.fade, v => { w.fade = v; ch(); }, 0, 1, 0.05), rangeField("River flow speed", () => w.flow || 0, v => { w.flow = v; ch(); }, 0, 6, 0.1), rangeField("River flow direction (degrees)", () => w.flowDir || 0, v => { w.flowDir = v; ch(); }, 0, 360, 5),
    h("p", { class: "muted" }, "Move the water up and down with its height in the Object tab. The player wades in shallow water and swims in deep water (Space swims up). In Script: when the player is swimming.")));
}
function panelKeys(ins) {
  const o = obj(); if (!o) { ins.append(h("p", { class: "muted pad" }, "Select an object to see its keyframes.")); ins.append(sequencesSection()); return; }
  const tr = S.project.anim.tracks[o.id] || {};
  ins.append(sect("Keyframes", h("button", { class: "btn primary", onclick: () => insertKey() }, "Insert key at " + S.time.toFixed(2) + " s  (I)"),
    h("p", { class: "muted" }, "A key remembers position, rotation and size at one moment. Between two keys the object moves smoothly.")));
  const rows = [];
  ["position", "rotation", "scale"].forEach(prop => (tr[prop] || []).forEach(k => rows.push({ prop, k })));
  rows.sort((a, b) => a.k.t - b.k.t);
  ins.append(sect("List", rows.length ? rows.map(({ prop, k }) => h("div", { class: "krow" }, h("button", { class: "link", onclick: () => setTime(k.t) }, k.t.toFixed(2) + " s"), h("span", {}, prop), selFor(o, prop, k), h("button", { class: "ib", title: "Delete key", "aria-label": "Delete key", onclick: () => { C.removeKey(S.project.anim, o.id, prop, k.t); applyTime(true); commit("key"); refreshAll(); } }, "×"))) : h("p", { class: "muted" }, "No keys yet.")));
  ins.append(sequencesSection());
}
function selFor(o, prop, k) {
  const s = h("select", { "aria-label": "Easing" }, C.EASES.map(x => h("option", { value: x[0] }, x[1]))); s.value = k.e || "smooth";
  s.onchange = () => { k.e = s.value; if (k.e === "bezier" && !k.bz) k.bz = [0.42, 0, 0.58, 1]; applyTime(true); commit("key"); refreshInspector(); };
  return k.e === "bezier" ? h("div", {}, s, bezierEditor(k)) : s;
}
/** drag the two handles to draw how a move speeds up and slows down (like a CSS cubic-bezier) */
function bezierEditor(k) {
  const W = 150, H = 110, pad = 12, cv = h("canvas", { width: W, height: H, style: "background:#15181f;border-radius:6px;cursor:crosshair;touch-action:none;display:block;margin:4px 0" }), x = cv.getContext("2d");
  const bz = k.bz = k.bz || [0.42, 0, 0.58, 1], px = u => pad + u * (W - 2 * pad), py = v => H - pad - Math.max(-0.5, Math.min(1.5, v)) * (H - 2 * pad) * 0.7 - 6;
  const draw = () => {
    x.clearRect(0, 0, W, H); x.strokeStyle = "#333a48"; x.strokeRect(px(0), py(1), px(1) - px(0), py(0) - py(1));
    x.strokeStyle = "#6a8cff"; x.lineWidth = 2; x.beginPath(); x.moveTo(px(0), py(0)); x.bezierCurveTo(px(bz[0]), py(bz[1]), px(bz[2]), py(bz[3]), px(1), py(1)); x.stroke(); x.lineWidth = 1;
    x.strokeStyle = "#8a93a6"; x.beginPath(); x.moveTo(px(0), py(0)); x.lineTo(px(bz[0]), py(bz[1])); x.moveTo(px(1), py(1)); x.lineTo(px(bz[2]), py(bz[3])); x.stroke();
    [[bz[0], bz[1]], [bz[2], bz[3]]].forEach(p => { x.fillStyle = "#f2b84b"; x.beginPath(); x.arc(px(p[0]), py(p[1]), 5, 0, 7); x.fill(); });
  }; draw();
  let drag = -1;
  const at = e => { const r = cv.getBoundingClientRect(), mx = (e.clientX - r.left) * W / r.width, my = (e.clientY - r.top) * H / r.height; return [(mx - pad) / (W - 2 * pad), (H - pad - 6 - my) / ((H - 2 * pad) * 0.7)]; };
  cv.onpointerdown = e => { const [u, v] = at(e); drag = Math.hypot(u - bz[0], v - bz[1]) < Math.hypot(u - bz[2], v - bz[3]) ? 0 : 2; cv.setPointerCapture(e.pointerId); cv.onpointermove(e); };
  cv.onpointermove = e => { if (drag < 0) return; const [u, v] = at(e); bz[drag] = Math.max(0, Math.min(1, +u.toFixed(2))); bz[drag + 1] = Math.max(-0.5, Math.min(1.5, +v.toFixed(2))); draw(); applyTime(true); };
  cv.onpointerup = () => { if (drag >= 0) { drag = -1; commit("key"); } };
  return cv;
}
// ---- rigs in movies: whole-pose keys, a pose library, mirroring, and keys for IK -----------------------------------------------------------------
function movieRigExtras(ins, o) {
  const A = S.project.anim, st = S.stage, bones = st.bonesOf(o.id), poses = A.poses = A.poses || {}, redo = () => { applyTime(true); commit("rig"); refreshInspector(); };
  const names = () => { const n = new Set(Object.keys(o.pose || {})); Object.keys((A.tracks[o.id] || {})).forEach(k => { if (k.indexOf("bone:") === 0) n.add(k.slice(5)); }); return [...n]; };
  const valueOf = b => { const v = C.trackAt(A, o.id, "bone:" + b, S.time); return v || (o.pose && o.pose[b]) || [0, 0, 0]; };
  ins.append(sect("Pose tools", h("p", { class: "muted" }, "Pose bones with the sliders above, then key the whole pose at once, save it for later, or flip it left to right."),
    h("div", { class: "chips" }, h("button", { class: "btn pri", onclick: () => { names().forEach(b => C.setKey(A, o.id, "bone:" + b, S.time, valueOf(b).map(r3))); redo(); } }, "Key the whole pose at " + S.time.toFixed(2) + " s"),
      h("button", { class: "btn", onclick: () => { const m = {}, flip = n => /(L|Left)$/.test(n) ? n.replace(/L$/, "R").replace(/Left$/, "Right") : /(R|Right)$/.test(n) ? n.replace(/R$/, "L").replace(/Right$/, "Left") : n; names().forEach(b => { const v = valueOf(b), side = flip(b) !== b; m[flip(b)] = side ? [v[0], -v[1], -v[2]] : [v[0], -v[1], -v[2]]; }); o.pose = Object.assign({}, o.pose || {}); Object.keys(m).forEach(b => { if (C.trackAt(A, o.id, "bone:" + b, S.time) && A.tracks[o.id] && A.tracks[o.id]["bone:" + b]) C.setKey(A, o.id, "bone:" + b, S.time, m[b].map(r3)); else o.pose[b] = m[b].map(r3); }); redo(); } }, "Mirror the pose")),
    txtField("Save this pose as", () => S.poseName || "", v => { S.poseName = v; }, "Hands up"),
    h("button", { class: "btn", onclick: () => { const n = (S.poseName || "").trim() || "Pose " + (Object.keys(poses).length + 1), p = {}; names().forEach(b => { p[b] = valueOf(b).map(r3); }); poses[n] = p; commit("pose"); refreshInspector(); } }, "Save pose"),
    ...Object.keys(poses).map(n => h("div", { class: "krow" }, h("span", {}, n), h("button", { class: "btn", onclick: () => { o.pose = Object.assign({}, o.pose || {}, poses[n]); Object.keys(poses[n]).forEach(b => { if (A.tracks[o.id] && A.tracks[o.id]["bone:" + b]) C.setKey(A, o.id, "bone:" + b, S.time, poses[n][b]); }); redo(); } }, "Use"), h("button", { class: "btn", onclick: () => { delete poses[n]; commit("pose"); refreshInspector(); } }, "×")))));
  const ik = o.ik || {}, track = (name, label, def) => h("div", { class: "krow" }, h("span", {}, label), h("button", { class: "btn", onclick: () => { C.setKey(A, o.id, "ik:" + name, S.time, [def]); redo(); } }, "Key on"), h("button", { class: "btn", onclick: () => { C.setKey(A, o.id, "ik:" + name, S.time, [0]); redo(); } }, "Key off"));
  const rows = []; if (ik.look && ik.look.on) rows.push(track("look", "Head looks at its target", 1)); if (ik.feet && ik.feet.on) rows.push(track("feet", "Feet follow the ground", 1)); (ik.hands || []).forEach((hd, i) => rows.push(track("hand" + i, "Hand " + (hd.side === "L" ? "left" : "right") + " reaches", 1)));
  if (rows.length) ins.append(sect("Fade the IK in and out", h("p", { class: "muted" }, "Key a strength at the playhead; it blends between keys. Use “camera” as the look target to make a character glance at the camera."), ...rows));
}
// ---- sub-sequences ----------------------------------------------------------------------------------------------------------------------------
function sequencesSection() {
  const A = S.project.anim, seqs = A.seqs = A.seqs || [], shots = A.shots = A.shots || [], redo = () => { applyTime(true); commit("seq"); refreshTimeline(); refreshInspector(); };
  const dur = S.project.settings.duration, a = S.seqA == null ? Math.max(0, S.time) : S.seqA, b = S.seqB == null ? Math.min(dur, a + 2) : S.seqB;
  const name = id => (seqs.find(q => q.id === id) || {}).name || "?";
  return sect("Sequences (reusable pieces of animation)", h("p", { class: "muted" }, "Save part of the timeline as a named sequence, then place it again anywhere, faster, looping, moved or turned. Edit the sequence once and every place changes."),
    numField("From (s)", () => a, v => { S.seqA = v; }, { step: 0.1, min: 0 }), numField("To (s)", () => b, v => { S.seqB = v; }, { step: 0.1, min: 0 }),
    txtField("Name", () => S.seqName || "", v => { S.seqName = v; }, "Door opens"),
    h("div", { class: "chips" }, h("button", { class: "btn pri", onclick: () => { const x0 = S.seqA == null ? a : S.seqA, x1 = S.seqB == null ? b : S.seqB; if (x1 <= x0) { toast("“To” must be later than “From”."); return; } C.makeSequence(A, (S.seqName || "").trim() || "Sequence " + (seqs.length + 1), x0, x1, S.sel ? [S.sel] : []); S.seqName = ""; redo(); } }, S.sel ? "Make a sequence of the selected object" : "Make a sequence of everything")),
    ...seqs.map(q => h("div", { class: "krow" }, h("b", {}, q.name), h("span", { class: "muted" }, q.dur.toFixed(1) + " s, " + Object.keys(q.tracks).length + " objects"),
      h("button", { class: "btn", onclick: () => { C.addShot(A, q.id, S.time); redo(); } }, "Place at playhead"),
      h("button", { class: "btn", onclick: () => { A.seqs = seqs.filter(x => x !== q); A.shots = shots.filter(x => x.seq !== q.id); redo(); } }, "Delete"))),
    shots.length ? h("div", { class: "muted", style: "margin-top:6px" }, "Placed on the timeline") : null,
    ...shots.slice().sort((x, y) => x.t - y.t).map(sh => h("div", { class: "krow", style: "flex-wrap:wrap;gap:4px" }, h("b", {}, name(sh.seq)),
      numField("At (s)", () => sh.t, v => { sh.t = Math.max(0, v); redo(); }, { step: 0.1, min: 0 }), numField("Speed", () => sh.speed, v => { sh.speed = Math.max(0.05, v); redo(); }, { step: 0.1, min: 0.05 }),
      checkField("Repeat", () => !!sh.loop, v => { sh.loop = v; redo(); }), numField("Blend in and out (s)", () => sh.blend || 0, v => { sh.blend = Math.max(0, v); applyTime(true); commit("seq"); }, { step: 0.1, min: 0 }),
      h("div", { class: "vec" }, h("span", { class: "vl" }, "Move by"), ...[0, 1, 2].map(i => { const inp = h("input", { type: "number", step: 0.5, value: sh.offset[i] }); inp.onchange = () => { sh.offset[i] = +inp.value || 0; applyTime(true); commit("seq"); }; return inp; })),
      numField("Turn (degrees)", () => sh.turn || 0, v => { sh.turn = v; applyTime(true); commit("seq"); }, { step: 5 }), h("button", { class: "btn", onclick: () => { A.shots = shots.filter(x => x !== sh); redo(); } }, "Remove"))));
}
function panelWorld(ins) {
  const s = S.project.settings, ch = () => { S.stage.applyWorld(); S.stage.invalidate(); commit("world"); };
  const hasSun = S.project.objects.some(o => o.type === "light" && o.light.kind === "sun" && o.visible);
  ins.append(sect("Look", h("div", { class: "chips" }, [["Day", { background: "sky", sunElevation: 50, exposure: 1, environment: 0.6, fog: 0, bloom: 0.25 }], ["Sunset", { background: "sky", sunElevation: 6, exposure: 0.9, environment: 0.5, fog: 0.06, bloom: 0.45 }], ["Night", { background: "color", skyColor: "#070a14", exposure: 0.8, environment: 0.12, fog: 0.04, bloom: 0.7 }], ["Studio", { background: "color", skyColor: "#2a2d34", exposure: 1, environment: 0.8, fog: 0, bloom: 0.2 }]].map(([n, v]) => h("button", { class: "chip", onclick: () => { Object.assign(s, v); S.stage.sync(); commit("world"); refreshInspector(); } }, n))),
    selField("Background", [["sky", "Sky"], ["color", "Plain colour"]], () => s.background, v => { s.background = v; S.stage.sync(); commit("world"); refreshInspector(); }),
    s.background === "color" ? colorField("Colour", () => s.skyColor, v => { s.skyColor = v; S.stage.sync(); commit("world"); }) : null,
    s.background === "sky" && !hasSun ? rangeField("Sun height", () => s.sunElevation, v => { s.sunElevation = v; ch(); }, 1, 89, 1) : null,
    s.background === "sky" && !hasSun ? rangeField("Sun direction", () => s.sunAzimuth, v => { s.sunAzimuth = v; ch(); }, 0, 360, 1) : null,
    s.background === "sky" && hasSun ? h("p", { class: "muted" }, "The sky follows the position of your Sun light.") : null));
  ins.append(sect("Camera film", rangeField("Exposure", () => s.exposure, v => { s.exposure = v; ch(); }, 0.2, 3, 0.05), rangeField("Light from the sky", () => s.environment, v => { s.environment = v; S.stage.sync(); commit("world"); }, 0, 2, 0.05),
    rangeField("Haze (fog)", () => s.fog, v => { s.fog = v; ch(); }, 0, 1, 0.01), rangeField("Glow (bloom)", () => s.bloom, v => { s.bloom = v; ch(); }, 0, 2, 0.01), checkField("Shadows", () => s.shadows, v => { s.shadows = v; S.stage.sync(); commit("world"); })));
  ins.append(postSection());
  ins.append(cinematicSection());
}
function levelsSection() {
  const P = S.project; P.levels = P.levels || []; const names = P.levels, nm = h("input", { type: "text", placeholder: "New level name", maxlength: 30 });
  const add = () => { const n = nm.value.trim(); if (!n || names.some(x => x.toLowerCase() === n.toLowerCase())) { toast("Pick a name that is not used yet."); return; } if (!names.length) { names.push("Main"); P.objects.forEach(o => { if (!o.level && o.type !== "light" && o.type !== "camera" && !(o.behaviour && o.behaviour.kind === "player")) o.level = "Main"; }); } names.push(n); commit("lv"); refreshInspector(); };
  return sect("Levels", h("p", { class: "muted" }, names.length ? "Each level is a set of objects. Use “go to level” in Script or Flow to move the player between them." : "Your game is one level. Add a level to split it into places the player can travel between (the first level you add takes everything you have built so far, as “Main”)."),
    ...names.map(n => h("div", {}, h("div", { class: "row2" }, h("input", { type: "text", value: n, maxlength: 30, onchange: e => { const v = e.target.value.trim(); if (!v || names.includes(v)) { e.target.value = n; return; } P.objects.forEach(o => { if (o.level === n) o.level = v; }); if (P.settings.startLevel === n) P.settings.startLevel = v; names[names.indexOf(n)] = v; commit("lv"); refreshInspector(); } }), h("button", { class: "btn", title: "Delete this level (its objects become part of every level)", onclick: () => { if (!confirm("Delete the level " + n + "?")) return; P.objects.forEach(o => { if (o.level === n) o.level = ""; }); names.splice(names.indexOf(n), 1); if (!names.length) P.settings.startLevel = ""; S.stage.setViewLevel(""); commit("lv"); refreshInspector(); } }, "Delete")), h("input", { type: "text", placeholder: "Also loaded with (level names, commas)", value: (P.levelWith || {})[n] || "", title: "Neighbouring levels that are in the world at the same time as this one", onchange: e => { P.levelWith = P.levelWith || {}; P.levelWith[n] = e.target.value; commit("lv"); } }))),
    h("div", { class: "row2" }, nm, h("button", { class: "btn", onclick: add }, "Add level")),
    ...(names.length ? [selField("The game starts on", names.map(x => [x, x]), () => P.settings.startLevel || names[0], v => { P.settings.startLevel = v; commit("lv"); }), selField("Show in the editor", [["", "All levels"]].concat(names.map(x => [x, x])), () => S.stage.viewLevel || "", v => { S.stage.setViewLevel(v); })] : []));
}
function streamingSection() {
  const P = S.project, names = P.levels || []; if (!names.length) return null; P.streaming = P.streaming || [];
  const row = n => { let v = P.streaming.find(x => x.level === n); const num = (k, ph, w) => h("input", { type: "number", placeholder: ph, title: ph, style: "width:" + w + "px", value: v ? v[k] : "", disabled: !v, onchange: e => { v[k] = +e.target.value || 0; commit("stream"); } });
    return h("div", { class: "row2" }, h("label", { class: "chk" }, h("input", { type: "checkbox", checked: !!v, onchange: e => { if (e.target.checked) { const o = P.objects.filter(q => q.level === n && q.type !== "light"); let x = 0, z = 0; if (o.length) { x = o.reduce((s, q) => s + q.position[0], 0) / o.length; z = o.reduce((s, q) => s + q.position[2], 0) / o.length; } P.streaming.push({ level: n, x: Math.round(x), z: Math.round(z), r: 40 }); } else P.streaming = P.streaming.filter(q => q.level !== n); commit("stream"); refreshInspector(); } }), " " + n), v ? num("x", "Centre X", 56) : "", v ? num("z", "Centre Z", 56) : "", v ? num("r", "Radius", 56) : ""); };
  return sect("Streaming levels", h("p", { class: "muted" }, "A streamed level sleeps (hidden, no collision, no physics) until the player comes within its radius, and sleeps again when they leave. This is activation by distance, not memory streaming: everything is still loaded."), ...names.map(row));
}
function panelProject(ins) {
  if (S.project.kind === "game") { ins.append(levelsSection()); const st = streamingSection(); if (st) ins.append(st); }
  panelProjectBase(ins); ins.append(projectSoundSection());
}
function projectSoundSection() {
  const a = S.project.settings.audio, movie = S.project.kind === "movie", ev = a.events, ch = () => commit("audio");
  const rows = movie ? [] : [["jump", "When jumping"], ["pickup", "When collecting"], ["hurt", "When hurt"], ["win", "When winning"]].map(([k, l]) => selField(l, soundOptions(true), () => ev[k] || "", v => { ev[k] = v; ch(); }));
  return sect("Sound", selField("Background music", soundOptions(true), () => a.music, v => { a.music = v; ch(); }), rangeField("Music volume", () => a.musicVolume, v => { a.musicVolume = v; ch(); }, 0, 1, 0.05), rangeField("Master volume", () => a.master, v => { a.master = v; ch(); }, 0, 1, 0.05), ...rows,
    h("div", { class: "row" }, h("button", { class: "btn", onclick: () => { if (a.music) previewSound(a.music, a.musicVolume); else toast("Choose some music first."); } }, "▶ Listen to the music"), h("button", { class: "btn", onclick: () => importSound() }, "Add a sound file…")),
    h("p", { class: "muted" }, movie ? "Music and sounds are mixed into the video's soundtrack. Add sounds at the playhead with the Sound button on the timeline." : "Sounds play from the world in 3D. The built-in ones are made by the computer, no files needed."));
}
function panelProjectBase(ins) {
  const s = S.project.settings, movie = S.project.kind === "movie";
  if (!movie) ins.append(sect("Game", h("label", { class: "f" }, h("span", {}, "Title"), h("input", { type: "text", maxlength: 40, value: s.title, onchange: e => { s.title = e.target.value; commit("proj"); } })),
    selField("Camera", [["third", "Behind the player"], ["first", "Through the player's eyes"], ["top", "From above (top-down)"], ["side", "From the side (platformer)"]], () => s.cameraMode, v => { s.cameraMode = v; commit("proj"); }),
    checkField("Player has a gun (click to shoot)", () => !!s.weapon, v => { s.weapon = v; commit("proj"); }), numField("Gun damage", () => s.weaponDamage || 34, v => { s.weaponDamage = v; commit("proj"); }, { step: 5, min: 1, max: 1000 }), numField("Player health (0 = off)", () => s.playerHealth || 0, v => { s.playerHealth = Math.max(0, v); commit("proj"); }, { step: 10, min: 0, max: 10000 }),
    rangeField("Walk speed", () => s.speed, v => { s.speed = v; commit("proj"); }, 1, 20, 0.5), rangeField("Jump power", () => s.jump, v => { s.jump = v; commit("proj"); }, 3, 20, 0.5), rangeField("Gravity", () => s.gravity, v => { s.gravity = v; commit("proj"); }, 5, 60, 1)));
  else {
    const res = [["1280x720", "HD 720p"], ["1920x1080", "Full HD 1080p"], ["2560x1440", "2K 1440p"], ["3840x2160", "4K 2160p"], ["1080x1920", "Vertical 1080x1920"], ["1080x1080", "Square 1080x1080"]];
    ins.append(sect("Movie", selField("Picture size", res, () => s.width + "x" + s.height, v => { const [w, hh] = v.split("x").map(Number); s.width = w; s.height = hh; commit("proj"); resize(); }),
      selField("Frames a second", [["24", "24 (film)"], ["30", "30"], ["60", "60 (smooth)"]], () => String(s.fps), v => { s.fps = +v; commit("proj"); refreshTimeline(); }),
      numField("Length (seconds)", () => s.duration, v => { s.duration = clamp(v, 1, 600); if (S.time > s.duration) setTime(s.duration); commit("proj"); refreshTimeline(); }, { step: 1, min: 1, max: 600 })));
  }
}

// ---------------------------------------------------------------- files: pick, read, import
function pickFile(accept, cb) { const f = h("input", { type: "file", accept, hidden: true }); f.onchange = () => { if (f.files[0]) cb(f.files[0]); f.remove(); }; document.body.append(f); f.click(); }
function readDataURL(file) { return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file); }); }
function pickFiles(accept, cb) { const f = h("input", { type: "file", accept, multiple: true, hidden: true }); f.onchange = () => { if (f.files.length) cb([...f.files]); f.remove(); }; document.body.append(f); f.click(); }
/** bring in model files (see importers.js): picks one or many, converts, adds the model to the scene */
async function importModelFiles(files) {
  try {
    if (files.reduce((a, f) => a + f.size, 0) > 120 * 1024 * 1024) { toast("Those files are over 120 MB together. Try smaller ones.", 5000); return null; }
    toast("Reading the model…", 4000);
    const ex = await expandPicked(files);
    if (ex.models.length > 1) return importLibrary(ex);
    if (!ex.models.length) throw new Error("There is no model in these files. Play reads .glb .gltf .obj .fbx .dae .stl .ply (or a .zip with one of them).");
    const r = await readModel(ex.models[0], ex.files);
    if (r.buf.byteLength > 60 * 1024 * 1024) { toast("The model is over 60 MB after reading. Try a smaller one.", 5000); return null; }
    const key = "mdl" + C.uid(), blob = new Blob([r.buf], { type: r.kind === "obj" ? "text/plain" : "model/gltf-binary" });
    S.project.assets[key] = { name: r.name + (r.kind === "obj" ? ".obj" : ".glb"), kind: r.kind, data: await readDataURL(blob) };
    const m = await S.stage.measureModel(key); const big = Math.max(...m.size) || 1, k = r3(3 / big);
    const o = addObject("model", { name: r.name, asset: key, scale: [k, k, k], position: [r3(S.orbit.target.x), r3(-m.min[1] * k), r3(S.orbit.target.z)] });
    S.stage.sync(); changed("add");
    toast("Model added. " + r.note + "If it looks dark, check the Light from the sky in World.", r.note ? 8000 : 4000); return o;
  } catch (e) { toast("This model could not be read: " + (e && e.message || e), 7000); return null; }
}
/** a kit or a zip with many models: they all go into Content > Models (true size), ready to drag in */
async function importLibrary(ex) {
  const P = S.project; let n = 0, bad = 0, total = 0;
  for (const f of ex.models) {
    try {
      toast("Reading models… " + (n + bad + 1) + " of " + ex.models.length, 3000);
      const r = await readModel(f, ex.files); total += r.buf.byteLength; if (r.buf.byteLength > 30 * 1024 * 1024 || total > 150 * 1024 * 1024) { bad++; continue; }
      const key = "mdl" + C.uid(), blob = new Blob([r.buf], { type: r.kind === "obj" ? "text/plain" : "model/gltf-binary" });
      P.assets[key] = { name: r.name + (r.kind === "obj" ? ".obj" : ".glb"), kind: r.kind, data: await readDataURL(blob), lib: true }; n++;
    } catch (e) { bad++; }
  }
  commit("lib"); toast(n + " models are in Content > Models" + (bad ? " (" + bad + " could not be read)" : "") + ". Drag them into the 3D view. They keep their true size.", 7000);
  const cb = document.querySelector(".cb-open"); if (cb && n) { S.cbGoto = "Models"; cb.click(); }
  return null;
}
// ---------------------------------------------------------------- built-in asset library (library/index.json, made by tools/build_play_library.py; Kenney, CC0)
const LIBRARY = { packs: [] };
const libraryUrl = f => new URL("./library/" + f, import.meta.url).href;
fetch(libraryUrl("index.json")).then(r => r.ok ? r.json() : { packs: [] }).then(j => { LIBRARY.packs = j.packs || []; S.refreshContent && S.refreshContent(); }).catch(() => { });
/** the project keeps one copy of each library file it uses (found again by its file name) */
async function libraryAsset(it, kind) {
  const A = S.project.assets; let key = Object.keys(A).find(k => A[k].from === it.file);
  if (key) return key;
  const r = await fetch(libraryUrl(it.file)); if (!r.ok) throw new Error("not found");
  key = (kind === "image" ? "tex" : "mdl") + C.uid();
  A[key] = { name: it.file.split("/").pop(), kind, data: await readDataURL(await r.blob()), from: it.file }; return key;
}
async function placeLibraryModel(it, at) {
  try { toast("Adding " + it.name + "…", 2500); const key = await libraryAsset(it, "glb"); const o = await placeModel(key, at); if (o) { o.name = it.name; S.stage.sync(); } return o; }
  catch (e) { toast("Could not load " + it.name + " from the library.", 5000); return null; }
}
async function applyLibraryTexture(it, o) {
  try {
    const key = await libraryAsset(it, "image"), m = o.material; if (!m) return; m.texture = key; if (o.type === "model") m.mapsOn = true;
    changed("mat"); refreshInspector(); toast(it.name + " put on " + o.name + ".");
  } catch (e) { toast("Could not load that texture from the library.", 5000); }
}
async function placeModel(key, at) {
  const a = S.project.assets[key]; if (!a) return null; const m = await S.stage.measureModel(key);
  const o = addObject("model", { name: a.name.replace(/\.(glb|obj)$/, ""), asset: key, position: [r3(at ? at.x : S.orbit.target.x), r3(-m.min[1]), r3(at ? at.z : S.orbit.target.z)] });
  S.stage.sync(); changed("add"); return o;
}
function importModel() { pickFiles(MODEL_ACCEPT, importModelFiles); }
function download(name, data, type) {
  const blob = data instanceof Blob ? data : new Blob([data], { type: type || "application/octet-stream" });
  const a = h("a", { href: URL.createObjectURL(blob), download: name }); document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
}
const safeName = () => (S.project.name || "project").replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "-") || "project";
function saveFile() { download(safeName() + ".hlstudio", JSON.stringify(S.project), "application/json"); toast("Project file saved. Keep it safe: File > Open project file brings it back."); }
function exportHL() { download(safeName() + ".hum", C.exportHL(S.project), "text/plain"); toast("Saved a HumanLang script. Run it with the HumanLang desktop engine: hl run " + safeName() + ".hum", 6000); }
function savePicture() {
  const st = S.stage; st.render(); st.renderer.domElement.toBlob(b => download(safeName() + ".png", b), "image/png");
}

// ---------------------------------------------------------------- viewport size
function resize() {
  const st = S.stage; if (!st) return; const v = $("#view"), W = Math.max(200, v.clientWidth), H = Math.max(150, v.clientHeight), pr = Math.min(window.devicePixelRatio || 1, 2);
  let w = W, hh = H;
  if (S.camView || S.playing && false) { const a = S.project.settings.width / S.project.settings.height; if (W / H > a) { hh = H; w = Math.round(H * a); } else { w = W; hh = Math.round(W / a); } }
  const sd = $("#stage"); sd.style.width = w + "px"; sd.style.height = hh + "px";
  st.setSize(w, hh, pr); placeHandles();
  if (S.camView) applyTime(true);
}
new ResizeObserver(() => resize()).observe($("#view"));
window.addEventListener("resize", () => resize());

// ---------------------------------------------------------------- Ultra and Cinematic (desktop app)
function applyQuality() {
  const st = S.stage; if (!st) return;
  try { const u = CINE && S.project.settings.quality === "ultra"; st.setUltra(u); st.setGI(u && S.project.settings.gi !== false, S.project.settings.giGain || 1, S.project.settings.giQuality === "epic"); } catch (e) { toast("Ultra look is not available on this graphics card.", 5000); }
}
async function togglePT() {
  const st = S.stage; if (!CINE) return;
  if (st.ptActive) { st.ptStop(); $("#b-pt").classList.remove("on"); $("#ptinfo").hidden = true; S.tc.visible = true; st.setHelpers(!S.camView); resize(); return; }
  if (S.playing) { toast("Stop the game first."); return; }
  $("#ptinfo").hidden = false; $("#ptinfo").textContent = "Starting the path tracer…"; $("#b-pt").classList.add("on");
  try { S.tc.visible = false; st.setHelpers(false); await st.ptStart(); }
  catch (e) { st.ptStop(); $("#b-pt").classList.remove("on"); $("#ptinfo").hidden = true; S.tc.visible = true; st.setHelpers(true); toast("Path tracing did not start: " + (e && e.message || e) + ". It needs a graphics card with WebGL 2 and float textures.", 8000); return; }
  const tick = () => { if (!st.ptActive) return; $("#ptinfo").textContent = "Path tracing: " + st.ptSamples + " / " + st.ptTarget + " samples" + (st.ptDone ? "  ·  done" : ""); setTimeout(tick, 250); }; tick();
}
function cinematicSection() {
  const s = S.project.settings; s.cinematic = Object.assign({ samples: 256, bounces: 6, dof: false, fstop: 2.8, focus: 10 }, s.cinematic || {}); const c = s.cinematic;
  const ch = () => { commit("cine"); if (S.stage.ptActive) { S.stage.ptBuild(); } };
  if (!CINE) return sect("Quality", h("p", { class: "muted" }, "Ultra look and Cinematic path tracing (real bouncing light, true reflections, depth of field) are in the Play desktop app."), h("a", { class: "btn", href: "play.html#dl", onclick: e => { e.preventDefault(); showGate(); setTimeout(() => { const d = $("#dl"); d && d.scrollIntoView(); }, 50); } }, "Get the desktop app"));
  return sect("Quality", selField("Real-time look", [["standard", "Standard"], ["ultra", "Ultra (ambient occlusion, film look)"]], () => s.quality || "standard", v => { s.quality = v; applyQuality(); commit("cine"); }),
    checkField("Live bounce light (global illumination)", () => S.project.settings.gi !== false, v => { S.project.settings.gi = v; applyQuality(); commit("cine"); }),
    selField("Bounce light quality", [["high", "High (coarse grid, soft diffuse bounce)"], ["epic", "Epic (fine grid, glossy bounce, smoothing; needs a strong graphics card)"]], () => S.project.settings.giQuality || "high", v => { S.project.settings.giQuality = v; applyQuality(); commit("cine"); }),
    rangeField("Bounce light strength", () => S.project.settings.giGain || 1, v => { S.project.settings.giGain = v; if (S.stage.gi) S.stage.gi.gain = v; S.stage.dirty = true; commit("cine"); }, 0, 3, 0.1),
    h("p", { class: "muted" }, "Cinematic path tracing: press the Path trace button on the left to preview it, or choose it when you render."),
    selField("Samples (more = cleaner)", [["64", "64 (quick)"], ["128", "128"], ["256", "256"], ["512", "512"], ["1024", "1024 (best)"], ["2048", "2048"]], () => String(c.samples), v => { c.samples = +v; if (S.stage.ptActive) S.stage.ptTarget = c.samples; commit("cine"); }),
    rangeField("Light bounces", () => c.bounces, v => { c.bounces = v; ch(); }, 2, 12, 1),
    checkField("Depth of field (blurry far and near)", () => c.dof, v => { c.dof = v; ch(); refreshInspector(); }),
    c.dof ? rangeField("Lens opening (f-stop)", () => c.fstop, v => { c.fstop = v; ch(); }, 0.8, 16, 0.1) : null,
    c.dof ? rangeField("Focus distance", () => c.focus, v => { c.focus = v; ch(); }, 0.5, 80, 0.5) : null,
    checkField("Clean up noise", () => c.denoise !== false, v => { c.denoise = v; commit("cine"); if (S.stage.ptActive) S.stage.dirty = true; }));
}

// ---------------------------------------------------------------- game: play
function updPlayBtn() { const b = $("#b-play"); if (b) { b.innerHTML = S.playing ? '<svg viewBox="0 0 24 24"><rect x="6" y="6" width="12" height="12" rx="1"/></svg>Stop' : '<svg viewBox="0 0 24 24"><path d="M7 4l13 8-13 8z"/></svg>Play'; b.classList.toggle("stop", S.playing); } }
function togglePlay() {
  if (S.project.kind !== "game") return;
  const st = S.stage;
  if (S.playing) { S.playing = false; st.stopPlay(); document.body.classList.remove("playing"); S.orbit.enabled = true; select(S.sel); resize(); return; }
  if ((S.project.plugins || []).length && !S.pluginsOk) { if (!confirm("This game has plugins: JavaScript code (" + S.project.plugins.map(x => x.name + ".js").join(", ") + ") that can do anything JavaScript can. Only run it if you wrote it or trust where this project came from.\n\nRun the plugins?")) return; S.pluginsOk = true; }
  st.pluginsAllowed = !!S.pluginsOk;
  const lr = prepareLogic(); if (lr.errors && lr.errors.length) toast("Your " + (S.project.logic.mode === "flow" ? "Flow" : "Script") + " has " + lr.errors.length + " problem(s). The game still runs; fix them in the " + (S.project.logic.mode === "flow" ? "Flow" : "Script") + " panel.", 6000);
  S.playing = true; document.body.classList.add("playing"); S.tc.detach(); S.orbit.enabled = false; st.useEditCamera();
  if (!S.project.objects.some(o => o.behaviour && o.behaviour.kind === "player")) toast("No Player yet. Select an object, open Behaviour and choose Player.", 5000);
  st.startPlay({ onExit: () => { if (S.playing) togglePlay(); }, onWin: () => { } });
  resize(); st.renderer.domElement.focus && st.renderer.domElement.focus();
  updPlayBtn();
}

// ---------------------------------------------------------------- movie: time, keys, timeline
function animEditor() { if (S.project.kind !== "movie") return toast("The animation editor is for movies. Make a Movie project."); openAnimEditor(S, { select, applyTime, commit, setTime }, C); }
function applyTime(keepCam) {
  const st = S.stage; st.applyPose(S.time);
  if (S.camView) { const id = S.camId || C.cameraAt(S.project, S.time); const ok = st.useMovieCamera(S.camForce ? S.camId : C.cameraAt(S.project, S.time), S.project.settings.width / S.project.settings.height); if (!ok) { S.camView = false; st.useEditCamera(); toast("There is no camera in the scene. Add one from the Add menu."); } }
  refreshValuesSoon();
}
let rvT; function refreshValuesSoon() { clearTimeout(rvT); rvT = setTimeout(() => { S.stage.nodes.forEach(() => { }); const o = obj(); if (o) { const g = S.stage.nodes.get(o.id); if (g) { setField("position", g.position.toArray()); setField("rotation", [g.rotation.x / DEG, g.rotation.y / DEG, g.rotation.z / DEG]); setField("scale", g.scale.toArray()); } } }, 30); }
function setTime(t) { S.time = clamp(t, 0, S.project.settings.duration); applyTime(); updPlayhead(); }
function toggleCamView(on, id) {
  S.camForce = !!id; S.camId = id || null;
  S.camView = typeof on === "boolean" ? on : !S.camView;
  const b = $("#b-camview"); if (b) b.classList.toggle("on", S.camView);
  if (S.camView) { if (!S.project.objects.some(o => o.type === "camera")) { S.camView = false; toast("There is no camera yet. Add one from the Add menu."); return; } S.tc.visible = false; S.stage.setHelpers(false); } else { S.stage.useEditCamera(); S.tc.visible = true; S.stage.setHelpers(true); }
  $("#view").classList.toggle("camview", S.camView); resize();
}
function insertKey() {
  const o = obj(); if (!o) { toast("Select an object first."); return; }
  const A = S.project.anim, g = S.stage.nodes.get(o.id);
  const pose = { position: g.position.toArray().map(r3), rotation: [g.rotation.x / DEG, g.rotation.y / DEG, g.rotation.z / DEG].map(r3), scale: g.scale.toArray().map(r3) };
  ["position", "rotation", "scale"].forEach(prop => { if ((o.type === "light" || o.type === "camera") && prop === "scale") return; if (!A.tracks[o.id] || !A.tracks[o.id][prop]) { if (S.time > 0.001) C.setKey(A, o.id, prop, 0, o[prop]); } C.setKey(A, o.id, prop, S.time, pose[prop]); });
  commit("key"); refreshTimeline(); if (S.tab === "keys") refreshInspector(); toast("Key saved at " + S.time.toFixed(2) + " s", 1200);
}
function addCut(id) { const A = S.project.anim; A.cuts = A.cuts.filter(c => Math.abs(c.t - S.time) > 1e-3); A.cuts.push({ t: r3(S.time), id }); commit("cut"); applyTime(true); refreshTimeline(); toast("Camera cut added at " + S.time.toFixed(2) + " s", 1600); }
function fmtT(t) { const m = Math.floor(t / 60), s = t - m * 60; return m + ":" + (s < 10 ? "0" : "") + s.toFixed(2); }
function buildBottom() {
  const b = $("#bottom"); b.innerHTML = "";
  if (S.project.kind === "movie") {
    b.append(h("div", { class: "tl-bar" },
      h("button", { class: "ib", id: "tl-play", title: "Play / pause (Space)", "aria-label": "Play or pause", onclick: toggleTl }, "▶"),
      h("button", { class: "ib", title: "Back to the start", "aria-label": "Back to start", onclick: () => setTime(0) }, "⏮"),
      h("span", { id: "tl-time", class: "mono" }, "0:00.00"),
      h("button", { class: "btn sm", onclick: () => insertKey() }, "◆ Insert key (I)"),
      h("button", { class: "btn pri", title: "Dope sheet and graph editor: retime keys, drag curves", onclick: () => animEditor() }, "Animation editor"),
      h("label", { class: "f c" }, h("input", { type: "checkbox", id: "tl-auto", checked: S.autokey, onchange: e => { S.autokey = e.target.checked; } }), h("span", {}, "Auto-key")),
      h("label", { class: "f c" }, h("input", { type: "checkbox", checked: S.loop, onchange: e => { S.loop = e.target.checked; } }), h("span", {}, "Loop")),
      h("button", { class: "btn sm", onclick: addSoundDialog }, "♪ Sound"),
      h("button", { class: "btn sm", title: "Simulate the objects whose Physics is Dynamic and turn the result into keyframes", onclick: bakePhysics }, "⚙ Physics"),
      h("button", { class: "btn sm", onclick: () => { const c = S.project.objects.find(o => o.type === "camera" && o.id === S.sel) || S.project.objects.find(o => o.type === "camera"); if (!c) toast("Add a camera first."); else addCut(c.id); } }, "🎬 Cut to selected camera"),
      h("span", { class: "grow" }), h("span", { class: "muted" }, "Drag along the ruler to move through time")),
      h("div", { class: "tl" }, h("div", { class: "tl-names", id: "tl-names" }), h("div", { class: "tl-area", id: "tl-area" }, h("div", { class: "tl-inner", id: "tl-inner" }))));
    $("#tl-area").addEventListener("pointerdown", tlDown);
    refreshTimeline();
  } else buildLogicPanel(b);
}
// ---------------------------------------------------------------- game rules: Script and Flow
const SNIPS = [
  ["Debug", [["Write to the Console", 'log "hello"'], ["Check something (assert)", 'assert score is at least 0 with message "score went negative"'], ["Breakpoint", 'breakpoint'], ["A test", 'test "my test"\n    set score to 5\n    assert score is 5']]],
  ["When…", [["The game starts", 'when the game starts\n    show message "Go!" for 3 seconds'], ["The player touches…", 'when the player touches {obj}\n    show message "Touched!" for 2 seconds'], ["The player uses… (F)", 'when the player uses {obj}\n    show message "You used it." for 2 seconds'], ["A character is eliminated", 'when {obj} is eliminated\n    show message "Down!" for 2 seconds'], ["A guard sees the player", 'when a guard sees the player\n    show message "Spotted!" for 2 seconds'], ["The player enters an area", 'when the player enters {obj}\n    show message "You are in the area." for 2 seconds'], ["Every few seconds", 'every 5 seconds\n    show message "Tick" for 1 seconds'], ["A key is pressed", 'when the key G is pressed\n    show message "You pressed G." for 1 seconds'], ["A timer ends", 'when timer "alarm" ends\n    show message "Time is up!" for 2 seconds'], ["The player reaches the exit", 'when the player reaches the exit\n    win the mission'], ["Something is destroyed", 'when {obj} is destroyed\n    add 1 to score'], ["The player is hurt", 'when the player is hurt\n    play sound hurt'], ["The player dies", 'when the player dies\n    fail the mission with "You died"']]],
  ["Do…", [["Show a message", 'show message "Hello!" for 3 seconds'], ["Add an objective", 'add objective "Do something"'], ["Complete an objective", 'complete objective "Do something"'], ["Give an item", 'give the player "keycard"'], ["Open a door", 'open {obj}'], ["Move something", 'move {obj} by 0, 2, 0 over 1 seconds'], ["Hide / remove something", 'remove {obj}'], ["Teleport the player", 'teleport the player to {obj}'], ["Change the outfit", 'change the player\'s outfit to guard'], ["Alert the guards", 'alert the guards'], ["Send a guard", 'send {obj} to {obj}'], ["Start a timer", 'start timer "alarm" for 10 seconds'], ["Set a variable", 'set score to 0'], ["Add to a variable", 'add 1 to score'], ["If … otherwise", 'if the player has "keycard"\n    show message "You have it."\notherwise\n    show message "You need the keycard."'], ["Repeat", 'repeat 3 times\n    wait 1 seconds'], ["Wait", 'wait 2 seconds'], ["Damage something", 'damage {obj} by 25'], ["Heal the player", 'heal the player by 30'], ["Spawn a copy", 'spawn {obj} at {obj}'], ["Show a variable", 'show score on the screen'], ["Win the mission", 'win the mission with "Well done!"'], ["Fail the mission", 'fail the mission with "Mission failed"']]]
];
const SCRIPT_HELP = `PLAY SCRIPT: write what should happen, in plain English.

BLOCKS. A line that starts with "when" (or "every N seconds") begins a block. The lines under it, pushed in by 4 spaces, happen when it does.
  when the player touches Keycard
      give the player "keycard"

WHEN:  the game starts | the player touches X | the player uses X (press F) | the player enters X | the player leaves X
       X is eliminated | a guard sees the player | a body is found | the player is caught | the guards calm down
       X is destroyed | the player is hurt | the player dies | the key G is pressed | timer "name" ends | message "name" arrives | the player reaches the exit | every 5 seconds | all objectives are done

DO:    damage X by 25 / heal the player by 30 / set health of X to 100 / spawn X at Y (a copy) / show score on the screen / respawn the player
       show message "text" for 3 seconds          add objective "text" / complete objective "text" / fail objective "text"
       give the player "item" / take "item" from the player     open X / close X / show X / hide X / remove X
       move X by 0, 2, 0 over 1 seconds / move X to Y over 2 seconds / turn X by 90 degrees over 1 seconds
       teleport the player to X       paint X red       play sound coin (coin, jump, hurt, win, click, boom)
       change the player's outfit to guard      alert the guards / calm the guards     send X to Y (walk a character to a place)     let X patrol     eliminate X
       set score to 0     add 1 to score     subtract 1 from score     wait 2 seconds     repeat 3 times     start timer "alarm" for 10 seconds
       send message "go"      win the mission with "text"     fail the mission with "text"
       if ... / otherwise if ... / otherwise (indent the lines under each)

VALUES: numbers, "text", true / false, variables, + - * /, is / is not / is more than / is less than / is at least / is at most, and, or, not
       the player has "item"    the player is wearing "outfit"    the player is in X    distance from the player to X    X is eliminated
       objective "text" is done    all objectives are done    health of X    health of the player    the number of "Zombie" (how many objects have a name starting like that)    the guards are alerted    suspicion    time    random from 1 to 6    the player x

DEBUG:  log "text" (or warn / error)     assert score is more than 0 with message "why"     breakpoint (pauses the game; open the Console with the backtick key)
        Click a line number in the editor to put a breakpoint there. test "name" followed by steps and assert lines makes a test; run them from Console > Tests.
        send message "hit" with 5, 7      when the message "hit" arrives with damage and who (messages can carry values)
        Extra files: "+ New file" above the editor. Every file runs together with the main Script, and errors name the file and line.

Names of objects must match the Outliner. Put "note: ..." at the start of a line for a comment.

IN THE GAME: F uses or picks up things, X takes down a nearby character, V takes a disguise from a body, C throws a coin, hold I for instinct.
Set up characters, items, doors, areas and waypoint markers with the Behaviour tab.`;
function roadmapDialog() {
  const rows = [["Blueprints-style visual scripting (Flow)", "Both", "In Play"], ["Script (HumanLang text)", "Both", "In Play"], ["Physics, sound, animation, terrain, scatter worlds", "Both", "In Play"], ["Path tracing, live bounce light, Ultra look", "App only", "In the app"], ["Particles: fire, smoke, sparks, snow, rain, magic", "Both", "In Play"], ["Menus and buttons: title, pause, game over, health bars, pictures", "Both", "In Play"], ["Save games, many levels, remembered settings", "Both", "In Play"], ["Reusable Flow functions, arrays", "Both", "In Play"], ["Vehicles (drivable cars) and path finding", "Both", "In Play"], ["3D modelling: edit meshes, sculpt, booleans", "Both", "In Play"], ["Behaviour trees (visual AI)", "Both", "In Play"], ["Landscape sculpting and painting, foliage, water", "Both", "In Play"], ["Animation graphs, IK, ragdolls", "Both", "In Play"], ["Node-based materials, post-process volumes", "Both", "In Play"], ["Sequencer extras: curves, rigs, sub-sequences", "Both", "In Play"], ["Multiplayer", "App", "Planned"]];
  const t = h("table", { class: "road" }, h("tr", {}, h("th", {}, "Feature"), h("th", {}, "Where"), h("th", {}, "State")), ...rows.map(r => h("tr", {}, h("td", {}, r[0]), h("td", {}, r[1]), h("td", { class: "st-" + r[2].replace(/\s/g, "") }, r[2]))));
  modal("What is in Play, and what is coming", h("div", {}, h("p", { class: "muted" }, "The desktop app is the full version. The web page is a demo with the features that work well in a browser."), t), [["Close", closeModal]]);
}
function logicNames() { return S.project.objects.map(o => o.name).concat((S.project.prefabs || []).map(a => a.name)).filter((n, i, a) => n && a.indexOf(n) === i); }
function ensureGraph(p) {
  const L = p.logic; if (!L || !HS()) return; L.graph = L.graph || { nodes: [], wires: [], vars: [] };
  if (L.mode === "flow" && !L.graph.nodes.length && L.script && L.script.trim()) { const r = HS().compileScript(L.script, p.objects.map(o => o.name).concat((p.prefabs || []).map(a => a.name))); L.graph = HS().irToGraph(r.ir); }
}
/** make the program the game engine runs (called before Play and before exporting) */
function prepareLogic() {
  const p = S.project; if (p.kind !== "game" || !p.logic || !HS()) return { errors: [] };
  const r = HS().compileLogic(p); p.logic.ir = r.ir; return r;
}
function convertToFlow() {
  const L = S.project.logic, r = HS().compileScript(L.script || "", logicNames());
  if (r.errors.length && !confirm("Your Script has " + r.errors.length + " problem(s). Lines with problems are left out of the Flow. Convert anyway?")) return;
  L.graph = HS().irToGraph(r.ir); L.mode = "flow"; commit("logic"); buildBottom(); toast("Converted. Your Script text is kept, so you can go back to it.", 4000);
}
function useScript() { S.project.logic.mode = "script"; commit("logic"); buildBottom(); }
function useFlow() { const L = S.project.logic; ensureGraph(S.project); if (!L.graph.nodes.length && !confirm("Start a new empty Flow?")) return; L.mode = "flow"; commit("logic"); buildBottom(); }
function buildLogicPanel(b) {
  const p = S.project, L = p.logic = p.logic || { mode: "script", script: "", graph: { nodes: [], wires: [], vars: [] }, ir: null }; const flow = L.mode === "flow"; S.lgTab = S.lgTab || "logic";
  const tabs = h("div", { class: "lg-tabs" },
    h("button", { class: "lgt" + (S.lgTab === "logic" ? " on" : ""), type: "button", onclick: () => { S.lgTab = "logic"; buildBottom(); } }, flow ? "◇ Flow" : "✎ Script", h("i", {}, flow ? "blocks and wires" : "write HumanLang")),
    h("button", { class: "lgt" + (S.lgTab === "code" ? " on" : ""), type: "button", onclick: () => { S.lgTab = "code"; buildBottom(); } }, "Code view", h("i", {}, "see it as a .hum file")),
    h("button", { class: "lgt" + (S.lgTab === "console" ? " on" : ""), type: "button", onclick: () => { S.lgTab = "console"; buildBottom(); } }, "Console", h("i", {}, "errors, tests, profiler")),
    h("button", { class: "lgt" + (S.lgTab === "plugins" ? " on" : ""), type: "button", onclick: () => { S.lgTab = "plugins"; buildBottom(); } }, "Plugins", h("i", {}, "your own JavaScript")), h("span", { class: "grow" }),
    flow ? h("button", { class: "btn sm", type: "button", title: "Go back to writing Script", onclick: useScript }, "Use Script instead") : h("button", { class: "btn sm", type: "button", title: "Turn your Script into blocks and wires", onclick: convertToFlow }, "Convert to Flow"),
    h("button", { class: "btn sm", type: "button", onclick: () => modal("Play Script guide", h("pre", { class: "help-pre" }, SCRIPT_HELP), [["Close", closeModal]]) }, "Guide"));
  b.append(tabs); const body = h("div", { class: "lg-body" }); b.append(body);
  if (S.lgTab === "code") { codePanel(body); return; }
  if (S.lgTab === "plugins") { pluginPanel(body); return; }
  if (S.lgTab === "console") { body.style.padding = "0"; DBG.view(body, { tab: S.dbgTab || "log" }); return; }
  if (flow) { ensureGraph(p); const host = h("div", { class: "flow-host" }); body.append(host); S.flow = mountFlow(host, { graph: () => p.logic.graph, names: logicNames, onChange: () => { commit("flow"); } }); }
  else scriptPanel(body);
}
function codePanel(body) {
  const code = h("textarea", { id: "hl-code", readonly: true, spellcheck: false, "aria-label": "HumanLang script of this game" });
  body.append(h("div", { class: "gp" }, h("div", { class: "gp-l" }, h("h3", {}, "Your game, as a HumanLang file"), h("p", { class: "muted" }, "Play writes this file for you (the world and its shapes). Your Script or Flow rules run when you press Play, or in the exported web page."),
    h("div", { class: "row" }, h("button", { class: "btn sm", onclick: exportHL }, "Download .hum"), h("button", { class: "btn sm", onclick: () => { navigator.clipboard && navigator.clipboard.writeText(code.value).then(() => toast("Copied.", 1500)); } }, "Copy"), h("button", { class: "btn sm", onclick: exportGame }, "Export game page (.html)"))), code));
  S.codeBox = code; refreshTimeline();
}
function jumpToScript(file, line) {
  if (S.playing) togglePlay(); S.lgTab = "logic"; S.scFile = file || ""; if (S.project.logic && S.project.logic.mode === "flow") { toast("This is a Flow. Switch to Script to see the line.", 3000); return; }
  if (document.body.classList.contains("nobottom")) toggleBottom(); else buildBottom();
  const ta = $("#sc-edit"); if (!ta || !line) return; const ls = ta.value.split("\n"); let a = 0; for (let i = 0; i < line - 1; i++) a += (ls[i] || "").length + 1; ta.focus(); ta.setSelectionRange(a, a + (ls[line - 1] || "").length);
}
async function runTests() {
  if (S.project.kind !== "game") return null;
  if (!S.playing) { togglePlay(); await new Promise(r => setTimeout(r, 500)); }
  const L = S.stage && S.stage.logic; if (!L) { toast("Tests need a game with a Player. Add one in the Behaviour tab.", 5000); return null; }
  DBG.open(true, "tests"); const T = L.startTests(); if (!T) return null;
  while (T.running && S.playing) await new Promise(r => setTimeout(r, 100));
  return T.results;
}
const PLUGIN_STARTER = `// A plugin adds your own actions and values to the Script. It is plain JavaScript.
// Use it in your Script like:   shake the camera by 0.5
Play.action("shake the camera by {amount}", function* (ctx, a) {
  const cam = ctx.stage.camera, home = cam.position.clone();
  for (let t = 0; t < 0.4; t += 0.03) { cam.position.set(home.x + (Math.random() - 0.5) * a.amount, home.y + (Math.random() - 0.5) * a.amount, home.z); yield 0.03; }
  cam.position.copy(home);
});
// A value:   set far to the height of Crate
Play.value("the height of {name}", function (ctx, a) {
  const o = ctx.object(a.name); return o ? o.g.position.y : 0;
});
// Run every frame (dt is seconds):  Play.onFrame(function (dt, ctx) { ... });
// ctx has: say(text, secs)  log(x)  warn(x)  error(x)  get(var)  set(var, value)  object(name)  objects(name)
//          player.position  player.teleport(x,y,z)  send(message, ...values)  time  sound(name)  stage  THREE
`;
function pluginPanel(body) {
  const p = S.project, list = p.plugins || []; if (S.plugin && !list.some(x => x.name === S.plugin)) S.plugin = "";
  const cur = list.find(x => x.name === S.plugin) || list[0]; if (cur) S.plugin = cur.name;
  const fix = n => (n || "").trim().replace(/\.js$/i, "").replace(/[^\w-]+/g, "-");
  const bar = h("div", { class: "sc-files" }, ...list.map(x => h("button", { type: "button", class: x === cur ? "on" : "", onclick: () => { S.plugin = x.name; buildBottom(); } }, x.name + ".js")),
    h("button", { type: "button", onclick: () => { const n = fix(prompt("Name of the plugin:", "effects")); if (!n) return; if (list.some(x => x.name.toLowerCase() === n.toLowerCase())) { toast("There is already a plugin with that name.", 3000); return; } (p.plugins = p.plugins || []).push({ name: n, code: PLUGIN_STARTER }); S.plugin = n; commit("plugin"); buildBottom(); } }, "+ New plugin"),
    cur ? h("button", { type: "button", onclick: () => { const n = fix(prompt("New name:", cur.name)); if (!n || n === cur.name) return; cur.name = n; S.plugin = n; commit("plugin"); buildBottom(); } }, "Rename") : null,
    cur ? h("button", { type: "button", onclick: () => { if (!confirm("Delete the plugin " + cur.name + ".js?")) return; p.plugins = list.filter(x => x !== cur); if (!p.plugins.length) delete p.plugins; S.plugin = ""; commit("plugin"); buildBottom(); } }, "Delete") : null);
  if (!cur) { body.append(h("div", { class: "gp" }, h("div", { class: "gp-l" }, h("h3", {}, "Plugins: your own actions, written in JavaScript"), h("p", { class: "muted" }, "When the Script has no word for what you want, write it yourself. A plugin adds new lines you can use in the Script, for example “shake the camera by 0.5”, and new values. Plugins can do anything JavaScript can do, and they are saved in the project folder as plugins/<name>.js."), h("div", { class: "row" }, h("button", { class: "btn pri", onclick: () => { (p.plugins = p.plugins || []).push({ name: "effects", code: PLUGIN_STARTER }); S.plugin = "effects"; commit("plugin"); buildBottom(); } }, "Start a plugin with an example"))))); return; }
  const ta = h("textarea", { id: "pl-edit", spellcheck: false, "aria-label": "Plugin code", style: "flex:1;min-height:0;width:100%;resize:none;font:12.5px/1.5 ui-monospace,Menlo,Consolas,monospace;background:var(--field);color:inherit;border:0;padding:8px" }), msg = h("div", { class: "sc-probs", style: "padding:4px 8px" });
  ta.value = cur.code || "";
  const check = () => { msg.innerHTML = ""; try { new Function("Play", "THREE", ta.value); const pt = HS().pluginPatterns(p); msg.append(h("div", { class: "ok" }, "✔ No syntax problems. Actions: " + (pt.actions.join(" | ") || "none") + (pt.values.length ? "   Values: " + pt.values.join(" | ") : ""))); } catch (e) { msg.append(h("div", { class: "pr" }, "Problem: " + e.message)); } };
  let t = null; ta.addEventListener("input", () => { cur.code = ta.value; check(); clearTimeout(t); t = setTimeout(() => commit("plugin"), 500); });
  ta.addEventListener("keydown", e => { if (e.key === "Tab") { e.preventDefault(); const a = ta.selectionStart; ta.value = ta.value.slice(0, a) + "  " + ta.value.slice(ta.selectionEnd); ta.selectionStart = ta.selectionEnd = a + 2; ta.dispatchEvent(new Event("input")); } e.stopPropagation(); });
  body.append(h("div", { style: "display:flex;flex-direction:column;min-height:0;height:100%" }, bar, ta, msg)); check();
}
function scriptPanel(body) {
  const L = S.project.logic, curMod = () => S.scFile ? (L.modules || []).find(m => m.name === S.scFile) : null; if (S.scFile && !curMod()) S.scFile = "";
  const getText = () => curMod() ? curMod().text : (L.script || ""), setText = t => { if (curMod()) curMod().text = t; else L.script = t; };
  const bkey = n => (S.scFile || "main") + ":" + n, ta = h("textarea", { id: "sc-edit", spellcheck: false, "aria-label": "Play Script", placeholder: 'when the game starts\n    show message "Hello!" for 3 seconds' }), gut = h("div", { class: "sc-gut", "aria-hidden": "true" }), probs = h("div", { class: "sc-probs" });
  ta.value = getText();
  const names = h("div", { class: "sc-names" });
  const fileBar = h("div", { class: "sc-files" },
    h("button", { type: "button", class: S.scFile ? "" : "on", onclick: () => { S.scFile = ""; buildBottom(); } }, "Script"),
    ...(L.modules || []).map(m => h("button", { type: "button", class: S.scFile === m.name ? "on" : "", title: "Another file of your game rules. It runs together with the main Script.", onclick: () => { S.scFile = m.name; buildBottom(); } }, m.name + ".hum")),
    h("button", { type: "button", title: "Add another file for your rules (for example enemies, or ui)", onclick: () => { const n = (prompt("Name of the new file (letters and numbers):", "enemies") || "").trim().replace(/\.hum$/i, "").replace(/[^\w-]+/g, "-"); if (!n) return; if (n.toLowerCase() === "main" || (L.modules || []).some(m => m.name.toLowerCase() === n.toLowerCase())) { toast("There is already a file with that name.", 3000); return; } (L.modules = L.modules || []).push({ name: n, text: "" }); S.scFile = n; commit("script"); buildBottom(); } }, "+ New file"),
    curMod() ? h("button", { type: "button", onclick: () => { const n = (prompt("New name:", S.scFile) || "").trim().replace(/\.hum$/i, "").replace(/[^\w-]+/g, "-"); if (!n || n === S.scFile) return; if (n.toLowerCase() === "main" || L.modules.some(m => m.name.toLowerCase() === n.toLowerCase())) { toast("There is already a file with that name.", 3000); return; } curMod().name = n; S.scFile = n; commit("script"); buildBottom(); } }, "Rename") : null,
    curMod() ? h("button", { type: "button", onclick: () => { if (!confirm("Delete the file " + S.scFile + ".hum and everything in it?")) return; L.modules = L.modules.filter(m => m !== curMod()); if (!L.modules.length) delete L.modules; S.scFile = ""; commit("script"); buildBottom(); } }, "Delete") : null);
  const insert = text => {
    const v = ta.value, pos = ta.selectionStart, ls = v.lastIndexOf("\n", pos - 1) + 1, le = v.indexOf("\n", pos); const line = v.slice(ls, le < 0 ? v.length : le), top = /^(when|every)\b/i.test(text), ind = line.match(/^ */)[0], opens = /^\s*(when|every|if|otherwise|else|repeat)\b/i.test(line);
    const sel = logicNames()[Math.max(0, S.project.objects.findIndex(o => o.id === S.sel))] || "Object", objn = S.sel && obj() ? obj().name : "Object"; let t = text.replace(/\{obj\}/g, objn);
    let ins; if (top) { ins = (v.trim() ? "\n\n" : "") + t; ta.value = v.replace(/\s*$/, "") + ins + "\n"; ta.selectionStart = ta.selectionEnd = ta.value.length; }
    else { const pad = opens ? ind + "    " : ind; t = t.split("\n").map(l => pad + l).join("\n"); const at = le < 0 ? v.length : le; ta.value = v.slice(0, at) + "\n" + t + v.slice(at); ta.selectionStart = ta.selectionEnd = at + 1 + t.length; }
    ta.focus(); onEdit();
  };
  const insertName = n => { const a = ta.selectionStart; ta.value = ta.value.slice(0, a) + n + ta.value.slice(ta.selectionEnd); ta.selectionStart = ta.selectionEnd = a + n.length; ta.focus(); onEdit(); };
  function check() {
    setText(ta.value); const r = HS().compileLogic(S.project); probs.innerHTML = ""; const mine = e => (e.file || "") === (S.scFile || ""), bad = new Set(r.errors.filter(mine).map(e => e.line)), brk = new Set(L.breaks || []);
    if (!r.errors.length) probs.append(h("div", { class: "ok" }, (L.script || "").trim() || (L.modules || []).length ? "✔ No problems. " + r.ir.handlers.length + " block" + (r.ir.handlers.length === 1 ? "" : "s") + (r.ir.tests && r.ir.tests.length ? " and " + r.ir.tests.length + " test" + (r.ir.tests.length === 1 ? "" : "s") : "") + " ready." : "Write your first block, or click a piece on the left."));
    r.errors.slice(0, 8).forEach(e => probs.append(h("button", { type: "button", class: "pr", onclick: () => { if ((e.file || "") !== (S.scFile || "")) { S.scFile = e.file || ""; buildBottom(); } jumpToScript(e.file || "", e.line); } }, (e.file ? e.file + ".hum " : "") + "Line " + e.line + ": " + e.msg)));
    if (r.errors.length > 8) probs.append(h("div", { class: "muted" }, "…and " + (r.errors.length - 8) + " more."));
    gut.innerHTML = ""; ta.value.split("\n").forEach((_, i) => gut.append(h("div", { class: (bad.has(i + 1) ? "bad " : "") + (brk.has(bkey(i + 1)) ? "bp" : ""), title: "Click to " + (brk.has(bkey(i + 1)) ? "remove" : "add") + " a breakpoint on this line", onclick: () => { const k = bkey(i + 1), a = L.breaks = L.breaks || [], j = a.indexOf(k); if (j >= 0) a.splice(j, 1); else a.push(k); if (!a.length) delete L.breaks; commit("breaks"); check(); } }, String(i + 1)))); gut.scrollTop = ta.scrollTop;
  }
  let t = null; function onEdit() { setText(ta.value); check(); clearTimeout(t); t = setTimeout(() => commit("script"), 400); }
  ta.addEventListener("input", onEdit); ta.addEventListener("scroll", () => { gut.scrollTop = ta.scrollTop; });
  ta.addEventListener("keydown", e => { if (e.key === "Tab") { e.preventDefault(); const a = ta.selectionStart; ta.value = ta.value.slice(0, a) + "    " + ta.value.slice(ta.selectionEnd); ta.selectionStart = ta.selectionEnd = a + 4; onEdit(); } e.stopPropagation(); });
  const pal = h("div", { class: "sc-pal" }); SNIPS.forEach(g => { pal.append(h("div", { class: "sc-h" }, g[0])); g[1].forEach(sn => pal.append(h("button", { type: "button", onclick: () => insert(sn[1]) }, sn[0]))); });
  const chips = h("div", { class: "sc-chips" }); logicNames().slice(0, 60).forEach(n => chips.append(h("button", { type: "button", title: "Insert this name", onclick: () => insertName(n) }, n)));
  names.append(h("div", { class: "sc-h" }, "Objects (click to insert a name)"), chips);
  body.append(h("div", { class: "sc" }, pal, h("div", { class: "sc-edwrap" }, fileBar, h("div", { class: "sc-ed" }, gut, ta)), h("div", { class: "sc-side" }, h("div", { class: "sc-h" }, "Problems"), probs, names)));
  check();
}
function refreshLogicNames() { if (S.lgTab !== "code" && S.project.kind === "game" && S.project.logic && S.project.logic.mode === "script") { const ch = $(".sc-chips"); if (ch) { ch.innerHTML = ""; logicNames().slice(0, 60).forEach(n => ch.append(h("button", { type: "button", onclick: () => { const ta = $("#sc-edit"); if (ta) { const a = ta.selectionStart; ta.value = ta.value.slice(0, a) + n + ta.value.slice(ta.selectionEnd); ta.dispatchEvent(new Event("input")); ta.focus(); } } }, n))); } } }
function refreshTimeline() {
  if (!S.project) return;
  if (S.project.kind === "game") { if (S.codeBox && S.codeBox.isConnected) { try { S.codeBox.value = C.exportHL(S.project); } catch (e) { S.codeBox.value = "note: could not write the code: " + e.message; } } return; }
  const names = $("#tl-names"), inner = $("#tl-inner"); if (!names) return;
  const dur = S.project.settings.duration, A = S.project.anim, W = () => $("#tl-area").clientWidth - 20;
  names.innerHTML = ""; inner.innerHTML = "";
  const px = t => 10 + (t / dur) * W();
  const ruler = h("div", { class: "ruler" }); const step = dur > 60 ? 10 : dur > 20 ? 2 : 1;
  for (let t = 0; t <= dur + 1e-6; t += step) ruler.append(h("span", { class: "tick", style: "left:" + px(t) + "px" }, Math.round(t) + "s"));
  inner.append(ruler); names.append(h("div", { class: "nm head" }, "Time"));
  const rows = S.project.objects.filter(o => A.tracks[o.id] || o.id === S.sel);
  rows.forEach(o => {
    names.append(h("div", { class: "nm" + (o.id === S.sel ? " on" : ""), onclick: () => select(o.id) }, o.name));
    const row = h("div", { class: "trow" + (o.id === S.sel ? " on" : "") }); const times = new Map(); const tr = A.tracks[o.id] || {};
    Object.keys(tr).forEach(prop => tr[prop].forEach(k => { const key = r3(k.t); if (!times.has(key)) times.set(key, []); times.get(key).push(prop); }));
    times.forEach((props, t) => row.append(h("span", { class: "key" + (S.selKey && S.selKey.id === o.id && Math.abs(S.selKey.t - t) < 1e-3 ? " on" : ""), style: "left:" + px(t) + "px", title: props.join(", ") + " at " + t.toFixed(2) + " s", "data-id": o.id, "data-t": t })));
    inner.append(row);
  });
  names.append(h("div", { class: "nm cuts" }, "Camera cuts"), h("div", { class: "nm cuts" }, "Sound"));
  const cr = h("div", { class: "trow cuts" }); A.cuts.slice().sort((a, b) => a.t - b.t).forEach(c => { const co = S.project.objects.find(o => o.id === c.id); cr.append(h("span", { class: "cut", style: "left:" + px(c.t) + "px", "data-cut": c.t, title: "Cut at " + c.t.toFixed(2) + " s (click to delete)" }, co ? co.name : "?")); });
  inner.append(cr);
  const sr = h("div", { class: "trow cuts" }); (A.audio || []).forEach((ev, k) => { sr.append(h("span", { class: "cut snd", style: "left:" + px(ev.t) + "px", "data-snd": k, title: "Sound at " + ev.t.toFixed(2) + " s (click to delete)" }, "♪ " + (ev.clip.startsWith("builtin:") ? (C.SOUNDS[ev.clip.slice(8)] || "sound") : ((S.project.assets[ev.clip] || {}).name || "sound")))); });
  inner.append(sr);
  if ((A.shots || []).length) { names.append(h("div", { class: "nm cuts" }, "Sequences")); const qr = h("div", { class: "trow cuts" }); A.shots.forEach(sh => { const q = (A.seqs || []).find(x => x.id === sh.seq); if (!q) return; const w = Math.max(14, px(Math.min(dur, sh.t + (sh.loop ? dur : q.dur / (sh.speed || 1)))) - px(sh.t)); qr.append(h("span", { class: "cut", style: "left:" + px(sh.t) + "px;width:" + w + "px;background:rgba(106,140,255,.35);border:1px solid #6a8cff;border-radius:4px;overflow:hidden;white-space:nowrap;font-size:10px;padding:0 3px", title: q.name + " at " + sh.t.toFixed(2) + " s", onclick: () => setTime(sh.t) }, q.name)); }); inner.append(qr); }
  inner.append(h("div", { class: "playhead", id: "playhead" }));
  inner.style.minWidth = "100%"; updPlayhead();
}
function updPlayhead() {
  const ph = $("#playhead"), t = $("#tl-time"); if (t) t.textContent = fmtT(S.time) + " / " + fmtT(S.project.settings.duration) + "  ·  frame " + Math.round(S.time * S.project.settings.fps);
  if (ph) { const W = $("#tl-area").clientWidth - 20; ph.style.left = (10 + (S.time / S.project.settings.duration) * W) + "px"; }
}
function tlDown(e) {
  const area = $("#tl-area"), dur = S.project.settings.duration;
  const tAt = ev => { const r = area.getBoundingClientRect(), W = area.clientWidth - 20; return clamp(((ev.clientX - r.left + area.scrollLeft - 10) / W) * dur, 0, dur); };
  const key = e.target.closest(".key"), cut = e.target.closest(".cut:not(.snd)"), snd = e.target.closest(".snd");
  if (snd) { S.project.anim.audio.splice(+snd.dataset.snd, 1); commit("snd"); refreshTimeline(); return; }
  if (cut) { const t = parseFloat(cut.dataset.cut); S.project.anim.cuts = S.project.anim.cuts.filter(c => Math.abs(c.t - t) > 1e-3); commit("cut"); applyTime(true); refreshTimeline(); return; }
  if (key) {
    const id = key.dataset.id, t0 = parseFloat(key.dataset.t); select(id); S.selKey = { id, t: t0, prop: null }; setTime(t0);
    const tr = S.project.anim.tracks[id] || {}; let from = t0, moved = false;
    const mv = ev => { const nt = r3(tAt(ev)); if (Math.abs(nt - from) < 1e-3) return; moved = true; Object.keys(tr).forEach(prop => { tr[prop].forEach(k => { if (Math.abs(k.t - from) < 1e-3) k.t = nt; }); tr[prop].sort((a, b) => a.t - b.t); }); from = nt; S.selKey.t = nt; setTime(nt); refreshTimeline(); };
    const up = () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); if (moved) commit("keymove"); };
    window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up);
    // delete on a selected key removes the whole moment for the object
    S.selKey.prop = "*"; return;
  }
  setTime(tAt(e)); const mv = ev => setTime(tAt(ev)), up = () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); };
  window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up);
}
// deleting a key moment (all properties at that time)
const _removeKey = C.removeKey;
C.removeKey = function (anim, id, prop, t) { if (prop === "*") { const tr = anim.tracks[id] || {}; let any = false; Object.keys(tr).forEach(p => { any = _removeKey(anim, id, p, t) || any; }); return any; } return _removeKey(anim, id, prop, t); };
function toggleTl() {
  S.tlPlaying = !S.tlPlaying; $("#tl-play").textContent = S.tlPlaying ? "⏸" : "▶";
  if (S.tlPlaying) { if (S.time >= S.project.settings.duration - 1e-3) S.time = 0; let last = performance.now(); const loop = now => { if (!S.tlPlaying) return; let t = S.time + (now - last) / 1000; last = now; const d = S.project.settings.duration; if (t >= d) { if (S.loop) t = t % d; else { t = d; S.tlPlaying = false; $("#tl-play").textContent = "▶"; } } S.time = t; applyTime(); updPlayhead(); requestAnimationFrame(loop); }; requestAnimationFrame(loop); }
}


function stillDialog() {
  const spp = h("select", { "aria-label": "Samples" }, ["128", "256", "512", "1024", "2048"].map(v => h("option", { value: v }, v + " samples"))); spp.value = "512";
  const bar = h("progress", { max: 100, value: 0, hidden: true }), msg = h("p", { class: "muted" }, "Takes the picture you see now, with real bouncing light. Bigger sample numbers are cleaner and slower.");
  const res = h("select", { "aria-label": "Picture size" }, [["1920x1080", "Full HD 1080p"], ["2560x1440", "2K 1440p"], ["3840x2160", "4K 2160p"], ["7680x4320", "8K 4320p"]].map(o => h("option", { value: o[0] }, o[1])));
  let running = false;
  modal("Cinematic still", h("div", { class: "form" }, h("label", {}, "Picture size", res), h("label", {}, "Samples", spp), bar, msg), [{ label: "Close" }, { label: "Take the picture", primary: true, keep: true, run: async () => {
    if (running) return; running = true; bar.hidden = false; const st = S.stage, [w, hh] = res.value.split("x").map(Number);
    try { st.setHelpers(false); S.tc.visible = false; st.setSize(w, hh, 1); if (S.camView) applyTime(true);
      const ok = await st.ptRenderFrame(+spp.value, (a, b) => { bar.value = a / b * 100; msg.textContent = "Light samples " + a + " of " + b; });
      if (ok) { const blob = await new Promise(r => st.renderer.domElement.toBlob(r, "image/png")); download(safeName() + "-cinematic.png", blob); msg.textContent = "Done. Your download has started."; }
    } catch (e) { msg.textContent = "Could not render: " + (e && e.message || e); }
    st.ptStop(); st.setHelpers(!S.camView); S.tc.visible = !S.camView; resize(); running = false; } }]);
}

function addSoundDialog() {
  const sel = h("select", { "aria-label": "Sound" }, soundOptions(false).slice(1).map(o => h("option", { value: o[0] }, o[1]))), vol = h("input", { type: "range", min: 0, max: 2, step: 0.05, value: 1, "aria-label": "Volume" }), rep = h("input", { type: "checkbox" });
  modal("Add a sound at " + S.time.toFixed(2) + " s", h("div", { class: "form" }, h("label", {}, "Sound", sel), h("label", {}, "Volume", vol), h("label", { class: "f c" }, rep, h("span", {}, "Repeat until the end")),
    h("button", { class: "btn", type: "button", onclick: () => previewSound(sel.value, +vol.value) }, "▶ Listen"), h("button", { class: "btn", type: "button", onclick: () => importSound(k => { closeModal(); addSoundDialog(); }) }, "Add a sound file…")), [{ label: "Cancel" }, { label: "Add", primary: true, run: () => { S.project.anim.audio.push({ t: r3(S.time), clip: sel.value, volume: +vol.value, loop: rep.checked }); commit("snd"); refreshTimeline(); } }]);
}
async function bakePhysics() {
  const st = S.stage, s = S.project.settings; const dyn = S.project.objects.filter(o => o.physics && o.physics.body === "dynamic");
  if (!dyn.length) { toast("No object has Physics set to Dynamic. Select one and set its Body in the Object tab.", 5000); return; }
  toast("Simulating…", 4000);
  try {
    st.sync(); const m = await import("./physics.js"); const res = await m.bakeMovie(S.project, st.nodes, s.fps, s.duration), A = S.project.anim;
    Object.keys(res).forEach(id => { const tr = A.tracks[id] = A.tracks[id] || {}; ["position", "rotation"].forEach(prop => { tr[prop] = res[id][prop].map(([t, v]) => ({ t: r3(t), v: v.map(r3), e: "linear" })); }); });
    commit("bake"); applyTime(true); refreshTimeline(); toast("Done: " + Object.keys(res).length + " objects now have keyframes from the simulation.", 4500);
  } catch (e) { toast("Physics could not run here: " + (e && e.message || e), 6000); }
}
// ---------------------------------------------------------------- rendering a movie
function renderDialog(kind) {
  const s = S.project.settings, st = S.stage;
  if (!S.project.objects.some(o => o.type === "camera")) { toast("Add a camera first (Add > Camera), then render."); return; }
  const frames = Math.max(1, Math.round(s.duration * s.fps));
  const fmtSel = h("select", { "aria-label": "Format" }, h("option", { value: "video" }, "Video file (.webm)"), h("option", { value: "frames" }, "Picture frames (.zip of PNG files, for the best quality)"));
  fmtSel.value = kind;
  const res = h("select", { "aria-label": "Picture size" }, [["1280x720", "HD 720p"], ["1920x1080", "Full HD 1080p"], ["2560x1440", "2K 1440p"], ["3840x2160", "4K 2160p"]].map(o => h("option", { value: o[0] }, o[1])));
  res.value = [s.width, s.height].join("x"); if (!res.value) res.value = "1920x1080";
  const qual = h("select", { "aria-label": "Quality" }, h("option", { value: "rt" }, "Real-time (fast)"), CINE ? h("option", { value: "pt" }, "Cinematic: path traced (slow, film quality)") : null);
  const spp = h("select", { "aria-label": "Samples" }, ["64", "128", "256", "512", "1024"].map(v => h("option", { value: v }, v + " samples")));
  spp.value = String((s.cinematic && s.cinematic.samples) || 256); if (!spp.value) spp.value = "256";
  const info = h("p", { class: "muted" }); const upd = () => { info.textContent = frames + " pictures (" + s.duration + " s at " + s.fps + " a second). Everything is drawn with soft shadows, reflections and glow at the size you pick."; }; upd();
  const bar = h("progress", { max: 100, value: 0, hidden: true }), msg = h("p", { class: "muted" });
  let cancel = false, running = false;
  const box = modal("Render movie", h("div", { class: "form" }, h("label", {}, "Format", fmtSel), h("label", {}, "Picture size", res), CINE ? h("label", {}, "Quality", qual) : null, CINE ? h("label", {}, "Samples for path tracing", spp) : null, info, bar, msg), [
    { label: "Close", run: () => { cancel = true; } },
    { label: "Start render", primary: true, keep: true, run: async () => {
      if (running) return; running = true; cancel = false; bar.hidden = false;
      const [w, hh] = res.value.split("x").map(Number); s.width = w; s.height = hh; commit("proj");
      try { await renderMovie(fmtSel.value, () => cancel, (f, n, text) => { bar.value = (f / n) * 100; msg.textContent = text || ("Picture " + f + " of " + n); }, { pt: qual.value === "pt" && CINE, samples: +spp.value }); if (!cancel) { msg.textContent = "Done. Your download has started."; } else msg.textContent = "Stopped."; }
      catch (e) { msg.textContent = "Could not render: " + (e && e.message || e); }
      running = false; resize();
    } }]);
}
async function renderMovie(fmt, cancelled, progress, opt) {
  opt = opt || {};
  const st = S.stage, s = S.project.settings, fps = s.fps, n = Math.max(1, Math.round(s.duration * fps)), w = s.width - (s.width % 2), hh = s.height - (s.height % 2);
  const prevTime = S.time, prevView = S.camView; S.tlPlaying = false;
  st.setHelpers(false); S.tc.visible = false; st.select(null); const prevSel = st.selectedId;
  st.setSize(w, hh, 1);
  const canvas = st.renderer.domElement;
  let enc = null, chunks = [], files = [], codec = "vp8", err = null;
  if (fmt === "video") {
    if (typeof VideoEncoder === "undefined") throw new Error("This browser cannot write video files. Use the PNG frames option, or the Play desktop app.");
    const bitrate = Math.round(w * hh * fps * 0.22);
    for (const c of [w * hh > 2560 * 1440 ? "vp09.00.51.08" : "vp09.00.41.08", "vp8"]) {
      try { const sup = await VideoEncoder.isConfigSupported({ codec: c, width: w, height: hh, bitrate, framerate: fps }); if (sup.supported) { codec = c.startsWith("vp09") ? "vp9" : "vp8"; enc = new VideoEncoder({ output: (ch) => { const d = new Uint8Array(ch.byteLength); ch.copyTo(d); chunks.push({ ms: Math.round(ch.timestamp / 1000), key: ch.type === "key", data: d }); }, error: e => { err = e; } }); enc.configure({ codec: c, width: w, height: hh, bitrate, framerate: fps, latencyMode: "quality" }); break; } } catch (e) { }
    }
    if (!enc) throw new Error("This browser has no video encoder it can use here. Use the PNG frames option.");
  }
  for (let f = 0; f < n; f++) {
    if (cancelled()) break; if (err) throw err;
    const t = f / fps; st.applyPose(t); st.useMovieCamera(C.cameraAt(S.project, t), w / hh);
    if (opt.pt) { const ok = await st.ptRenderFrame(opt.samples, (a, b2) => progress(f, n, "Picture " + (f + 1) + " of " + n + ", light samples " + a + " of " + b2), cancelled); if (!ok) break; } else st.render();
    if (fmt === "video") {
      const vf = new VideoFrame(canvas, { timestamp: Math.round(f * 1e6 / fps), duration: Math.round(1e6 / fps) });
      enc.encode(vf, { keyFrame: f % Math.round(fps * 2) === 0 }); vf.close();
      while (enc.encodeQueueSize > 6) await new Promise(r => setTimeout(r, 4));
    } else {
      const blob = await new Promise(r => canvas.toBlob(r, "image/png")); files.push({ name: "frame" + String(f + 1).padStart(5, "0") + ".png", bytes: new Uint8Array(await blob.arrayBuffer()) });
    }
    progress(f + 1, n); if (f % 3 === 0) await new Promise(r => setTimeout(r, 0));
  }
  let out = null;
  if (!cancelled()) {
    let mix = null; try { const { mixMovieAudio } = await import("./audio.js"); progress(n, n, "Mixing the sound…"); mix = await mixMovieAudio(S.project, n / fps, 48000); } catch (e) { mix = null; }
    if (fmt === "video") {
      progress(n, n, "Finishing the video…"); await enc.flush(); enc.close();
      let audio = null;
      if (mix && typeof AudioEncoder !== "undefined" && typeof AudioData !== "undefined") {
        try {
          const ach = [], total = mix[0].length; let aerr = null;
          const ae = new AudioEncoder({ output: ch => { const d = new Uint8Array(ch.byteLength); ch.copyTo(d); ach.push({ ms: Math.round(ch.timestamp / 1000), data: d }); }, error: e => { aerr = e; } });
          ae.configure({ codec: "opus", sampleRate: 48000, numberOfChannels: 2, bitrate: 192000 });
          for (let i = 0; i < total; i += 960) { const m = Math.min(960, total - i), buf = new Float32Array(m * 2); buf.set(mix[0].subarray(i, i + m), 0); buf.set(mix[1].subarray(i, i + m), m); ae.encode(new AudioData({ format: "f32-planar", sampleRate: 48000, numberOfFrames: m, numberOfChannels: 2, timestamp: Math.round(i / 48000 * 1e6), data: buf })); if (ae.encodeQueueSize > 50) await new Promise(r => setTimeout(r, 2)); }
          await ae.flush(); ae.close(); if (!aerr && ach.length) audio = { sampleRate: 48000, channels: 2, description: C.opusHead(2, 48000), chunks: ach };
        } catch (e) { audio = null; }
      }
      const bytes = C.muxWebM(chunks, { width: w, height: hh, codec, durationMs: Math.round(n * 1000 / fps), audio }); out = { name: safeName() + ".webm", data: new Blob([bytes], { type: "video/webm" }) }; }
    else { if (mix) files.push({ name: "soundtrack.wav", bytes: C.makeWav(mix[0], mix[1], 48000) }); files.push({ name: "README.txt", bytes: new TextEncoder().encode("Join these pictures " + (mix ? "and the soundtrack " : "") + "into a video:\nffmpeg -framerate " + fps + " -i frame%05d.png " + (mix ? "-i soundtrack.wav " : "") + "-c:v libx264 -pix_fmt yuv420p -crf 14 " + (mix ? "-c:a aac -b:a 192k -shortest " : "") + "movie.mp4\n") }); out = { name: safeName() + "-frames.zip", data: new Blob([C.makeZip(files)], { type: "application/zip" }) }; }
    download(out.name, out.data);
  } else if (enc) { try { enc.close(); } catch (e) { } }
  S.renderedLast = out && { name: out.name, size: out.data.size, frames: n, w, h: hh };
  if (opt.pt) st.ptStop();
  S.time = prevTime; S.camView = prevView; if (!prevView) st.useEditCamera(); st.setHelpers(true); S.tc.visible = true; st.select(prevSel); resize(); applyTime(true);
}

// ---------------------------------------------------------------- exporting a game as one web page
const THREE_FILES = ["three.module.min.js", "addons/postprocessing/EffectComposer.js", "addons/postprocessing/RenderPass.js", "addons/postprocessing/UnrealBloomPass.js", "addons/postprocessing/OutputPass.js", "addons/postprocessing/Pass.js", "addons/postprocessing/MaskPass.js", "addons/postprocessing/ShaderPass.js",
  "addons/shaders/CopyShader.js", "addons/shaders/LuminosityHighPassShader.js", "addons/shaders/OutputShader.js", "addons/objects/Sky.js", "addons/environments/RoomEnvironment.js", "addons/loaders/GLTFLoader.js", "addons/loaders/OBJLoader.js", "addons/utils/BufferGeometryUtils.js", "addons/postprocessing/GTAOPass.js", "addons/shaders/GTAOShader.js", "addons/shaders/PoissonDenoiseShader.js", "addons/math/SimplexNoise.js", "addons/utils/SkeletonUtils.js", "addons/libs/meshopt_decoder.module.js"];
const PLAY_FILES = ["stage.js","logic.js","particles.js","gi.js", "audio.js", "anim.js", "physics.js", "world.js", "ui.js", "nav.js", "vehicle.js", "meshedit.js", "meshrig.js", "water.js", "rigik.js", "blendernav.js", "animgraph.js", "ragdoll.js", "btree.js", "matgraph.js", "pbr.js", "modelrig.js", "carrig.js"];
function resolveRel(from, rel) { const parts = from.split("/").slice(0, -1); rel.split("/").forEach(p => { if (p === "..") parts.pop(); else if (p !== ".") parts.push(p); }); return parts.join("/"); }
const specOf = f => f === "three.module.min.js" ? "three" : "three/" + f;
async function buildGameHTML() {
  prepareLogic();
  const base = new URL("../vendor/three/", import.meta.url).href;
  const mods = {};
  for (const f of THREE_FILES) {
    let src = await (await fetch(base + f)).text();
    src = src.replace(/(\bfrom\s*|\bimport\s*\(?\s*)(['"])(\.{1,2}\/[^'"]+)\2/g, (m, a, q, rel) => a + q + specOf(resolveRel(f, rel)) + q);
    mods[specOf(f)] = src;
  }
  for (const f of PLAY_FILES) {
    let src = await (await fetch(new URL("./" + f, import.meta.url).href)).text();
    src = src.replace(/(\bfrom\s*|\bimport\s*\(?\s*)(['"])\.\/([^'"]+)\2/g, (m, a, q, rel) => a + q + "hl/" + rel + q);
    mods["hl/" + f] = src;
  }
  mods["rapier"] = await (await fetch(new URL("../vendor/rapier/rapier.js", import.meta.url).href)).text();
  mods["meshopt-simplifier"] = await (await fetch(new URL("../vendor/meshopt/meshopt_simplifier.js", import.meta.url).href)).text();
  const core = await (await fetch(new URL("./play-core.js", import.meta.url).href)).text();
  const esc = s => s.replace(/<\/script/gi, "<\\/script").replace(/<!--/g, "<\\!--");
  const proj = JSON.stringify(S.project).replace(/</g, "\\u003c");
  const title = (S.project.settings.title || S.project.name).replace(/[<>&"]/g, "");
  const boot = `(function(){var mods={};document.querySelectorAll('script[data-mod]').forEach(function(s){mods[s.getAttribute('data-mod')]=URL.createObjectURL(new Blob([s.textContent.replace(/<\\\\\\/script/gi,'</script')],{type:'text/javascript'}))});
var im=document.createElement('script');im.type='importmap';im.textContent=JSON.stringify({imports:mods});document.head.appendChild(im);
var p=JSON.parse(document.getElementById('hl-project').textContent);
import('hl/stage.js').then(function(m){var host=document.getElementById('game');var st=new m.Stage(host,p);function fit(){st.setSize(host.clientWidth,host.clientHeight,Math.min(devicePixelRatio||1,2))}fit();addEventListener('resize',fit);if(p.settings.quality==='ultra'){try{st.setUltra(true)}catch(e){}}
st.startPlay({});document.getElementById('go').remove()}).catch(function(e){document.getElementById('go').textContent='This browser cannot run the game: '+e.message})})();`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>
<style>html,body{margin:0;height:100%;background:#000;overflow:hidden}#game{position:fixed;inset:0}#go{position:fixed;inset:0;display:grid;place-items:center;color:#fff;font:600 18px system-ui,sans-serif}</style></head>
<body><div id="game"></div><div id="go">Loading the game…</div>
<script id="hl-project" type="application/json">${proj}</script>
<script>${esc(core)}</script>
${Object.keys(mods).map(k => `<script type="text/plain" data-mod="${k}">${esc(mods[k])}</script>`).join("\n")}
<script>${boot}</script></body></html>`;
}
async function exportProgram() {
  if (!(window.hlDesktop && window.hlDesktop.exportGame)) { toast("Exporting a program works in the Play desktop app.", 4000); return; }
  toast("Building your game…", 8000);
  try {
    const html = await buildGameHTML(); toast("Copying the game program. This can take a minute…", 30000);
    const r = await window.hlDesktop.exportGame(safeName(), html);
    if (r) toast("Done: " + r.exe + ". Send the whole folder to your players (it works on the same kind of computer as this one).", 12000); else toast("Cancelled.", 1500);
  } catch (e) { toast("Could not export: " + (e && e.message || e), 9000); }
}
async function exportGame() {
  toast("Building your game page…", 8000);
  try { const html = await buildGameHTML(); download(safeName() + "-game.html", html, "text/html"); toast("Done. Open the file in any modern browser. You can put it on any website.", 7000); }
  catch (e) { toast("Could not export: " + e.message, 7000); }
}

// ---------------------------------------------------------------- resizable panels
const LAYOUT_DEFAULT = { side: 360, bottom: 210, ol: 130 };
function loadLayout() { try { return Object.assign({}, LAYOUT_DEFAULT, JSON.parse(localStorage.getItem("hl-play-layout") || "{}")); } catch (e) { return Object.assign({}, LAYOUT_DEFAULT); } }
function applyLayout() {
  const L = S.layout = S.layout || loadLayout(), app = $("#app"); if (!app) return;
  L.side = Math.max(240, Math.min(Math.round(window.innerWidth * 0.6), L.side)); L.bottom = Math.max(110, Math.min(Math.round(window.innerHeight * 0.7), L.bottom)); L.ol = Math.max(60, Math.min(500, L.ol));
  app.style.setProperty("--side-w", L.side + "px"); app.style.setProperty("--bottom-h", L.bottom + "px"); app.style.setProperty("--ol-h", L.ol + "px");
  placeHandles();
}
function saveLayout() { try { localStorage.setItem("hl-play-layout", JSON.stringify(S.layout)); } catch (e) {} }
function resetLayout() { S.layout = Object.assign({}, LAYOUT_DEFAULT); saveLayout(); applyLayout(); resize(); toast("Panels are back to their default sizes."); }
function placeHandles() {
  const app = $("#app"); if (!app || app.hidden) return; const ar = app.getBoundingClientRect();
  const mk = (id, cls) => $("#" + id) || app.appendChild(h("div", { id, class: "rz " + cls, onpointerdown: e => startResize(e, id) }));
  const a = mk("rz-side", "v s"), b = mk("rz-bottom", "hz b"), c = mk("rz-ol", "hz o");
  const sr = $("#side").getBoundingClientRect(), br = $("#bottom").getBoundingClientRect(), op = $("#outliner") && $("#outliner").getBoundingClientRect();
  Object.assign(a.style, { left: (sr.left - ar.left) + "px", top: (sr.top - ar.top) + "px", height: sr.height + "px" });
  Object.assign(b.style, { left: "0px", top: (br.top - ar.top) + "px", width: br.width + "px" });
  if (op) Object.assign(c.style, { left: (sr.left - ar.left) + "px", top: (op.bottom - ar.top) + "px", width: sr.width + "px" });
}
function startResize(e, id) {
  e.preventDefault(); const L = S.layout, el = e.currentTarget, x0 = e.clientX, y0 = e.clientY, v0 = { side: L.side, bottom: L.bottom, ol: L.ol }; el.classList.add("on"); el.setPointerCapture(e.pointerId);
  const mv = ev => { if (id === "rz-side") L.side = v0.side - (ev.clientX - x0); else if (id === "rz-bottom") L.bottom = v0.bottom - (ev.clientY - y0); else L.ol = v0.ol + (ev.clientY - y0); applyLayout(); resize(); };
  const up = () => { el.classList.remove("on"); el.removeEventListener("pointermove", mv); el.removeEventListener("pointerup", up); saveLayout(); };
  el.addEventListener("pointermove", mv); el.addEventListener("pointerup", up);
}
window.addEventListener("resize", () => { if (S.layout) applyLayout(); });

// ---------------------------------------------------------------- clicking in the viewport and keys
function setupViewportInput() {
  const el = $("#stage");
  // grab an object and drag it: it sticks to the mouse pointer, drawn on every move (hold Shift to lift it up and down)
  el.addEventListener("pointerdown", e => {
    const st = S.stage; if (e.button !== 0 || S.playing || !st || S.camView || busyEdit() || S.tool !== "translate" || (S.tc && (S.tc.axis || S.tc.dragging))) return;
    const r = st.renderer.domElement.getBoundingClientRect(), nx = ((e.clientX - r.left) / r.width) * 2 - 1, ny = -(((e.clientY - r.top) / r.height) * 2 - 1);
    const id = st.pick(nx, ny); if (!id) return; const g = st.nodes.get(id); if (!g) return;
    const cam = st.editCam, ray = new THREE.Raycaster(); ray.setFromCamera({ x: nx, y: ny }, cam);
    const dirv = new THREE.Vector3(); cam.getWorldDirection(dirv);
    const mkPlane = vertical => vertical ? new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(dirv.x, 0, dirv.z).normalize(), g.position) : new THREE.Plane(new THREE.Vector3(0, 1, 0), -g.position.y);
    let plane = mkPlane(e.shiftKey), hit = new THREE.Vector3(); if (!ray.ray.intersectPlane(plane, hit)) return;
    const grab = hit.clone().sub(g.position); let started = false, lastShift = e.shiftKey;
    if (!(S.multi && S.multi.has(id))) select(id);
    const mv = ev => {
      if (!started && Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) < 4) return;
      if (!started) { started = true; S.dragStart = snapshotSel(); S.orbit.enabled = false; }
      if (ev.shiftKey !== lastShift) { lastShift = ev.shiftKey; plane = mkPlane(lastShift); ray.setFromCamera({ x: nx, y: ny }, cam); }
      const q = ((ev.clientX - r.left) / r.width) * 2 - 1, w = -(((ev.clientY - r.top) / r.height) * 2 - 1);
      ray.setFromCamera({ x: q, y: w }, cam); const p = new THREE.Vector3(); if (!ray.ray.intersectPlane(plane, p)) return;
      p.sub(grab); if (S.snap) { p.x = Math.round(p.x * 2) / 2; p.y = Math.round(p.y * 2) / 2; p.z = Math.round(p.z * 2) / 2; }
      g.position.copy(p); writeBack(); st.invalidate(); st.render();
    };
    const up = () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); if (started) { S.orbit.enabled = true; endDrag(); S.justDragged = true; setTimeout(() => S.justDragged = false, 50); } };
    window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up);
    if (S.orbit) { /* stop the orbit camera from also turning */ e.stopPropagation(); }
  }, true);
  let down = null;
  el.addEventListener("pointerdown", e => { if (e.button === 0) down = { x: e.clientX, y: e.clientY, t: Date.now() }; });
  el.addEventListener("pointerup", e => {
    if (!down || S.playing || !S.stage || S.tc.dragging || S.justDragged || busyEdit()) { down = null; return; }
    const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y), dt = Date.now() - down.t; down = null;
    if (moved > 4 || dt > 500 || S.camView) return;
    const r = S.stage.renderer.domElement.getBoundingClientRect();
    const id = S.stage.pick(((e.clientX - r.left) / r.width) * 2 - 1, -(((e.clientY - r.top) / r.height) * 2 - 1));
    select(id, e.shiftKey || e.ctrlKey || e.metaKey);
  });
}
document.addEventListener("keydown", e => {
  if (document.body.dataset.screen !== "editor") return;
  const t = e.target; if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) && !(t.type === "range")) return;
  if (!$("#modal").hidden) { if (e.key === "Escape") closeModal(); return; }
  if (S.playing) return;
  const ctrl = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
  if (ctrl && k === "z") { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
  if (ctrl && k === "y") { e.preventDefault(); redo(); return; }
  if (ctrl && k === "s") { e.preventDefault(); saveFile(); return; }
  if (ctrl && k === "p") { e.preventDefault(); parentSelected(); return; }
  if (ctrl) return;
  if (e.altKey && k === "p") { e.preventDefault(); clearParentSel(); return; }
  if (k === "tab" && S.sel) { e.preventDefault(); editShape(); return; }
  if (k === "g") setTool("translate"); else if (k === "r") setTool("rotate"); else if (k === "s") setTool("scale");
  else if (k === "x" || k === "delete" || k === "backspace") { e.preventDefault(); deleteSel(); }
  else if (k === "d" && e.shiftKey) { e.preventDefault(); duplicateSel(); }
  else if (k === "f") focusSel(); else if (k === "home") fitView();
  else if (k === "i" && S.project.kind === "movie") insertKey();
  else if (k === " " && S.project.kind === "movie") { e.preventDefault(); toggleTl(); }
  else if (k === "escape") select(null);
});
window.addEventListener("beforeunload", e => { if (S.project && !S.saved) { e.preventDefault(); e.returnValue = ""; } });

// ---------------------------------------------------------------- main loop and start
function loop() {
  const st = S.stage;
  if (st && !st.playing && document.body.dataset.screen === "editor") { if (S.orbit) S.orbit.update(); const now = performance.now(); st.tickAnim(Math.min(0.1, (now - (S._lt || now)) / 1000)); S._lt = now; if (st.dirty) st.render(); } else S._lt = 0;
  requestAnimationFrame(loop);
}
let FP = null, DBG = null;
function folderHooks() {
  return { toast, strip, confirmLeave, validate: C.validate, uid: C.uid, setState: t => { const e = $("#savestate"); if (e) e.textContent = t; },
    open: (p, keep) => { S._keepFolder = !!keep; try { openProject(p, !keep); if (keep) { const st = S.stage; if (keep.cam) { st.editCam.position.fromArray(keep.cam); S.orbit.target.fromArray(keep.target); S.orbit.update(); } if (keep.sel && S.project.objects.some(o => o.id === keep.sel)) select(keep.sel); if (keep.tab) { S.tab = keep.tab; refreshInspector(); } st.invalidate(); } } finally { S._keepFolder = false; } },
    viewState: () => S.stage && S.orbit ? { cam: S.stage.editCam.position.toArray(), target: S.orbit.target.toArray(), sel: S.sel, tab: S.tab } : null,
    scriptChanged: () => { try { if (S.project.kind === "game") buildBottom(); S.stage.sync(); const r = prepareLogic(); if (r && r.errors && r.errors.length) toast("Script problem on line " + r.errors[0].line + ": " + r.errors[0].message, 6000); } catch (e) { } } };
}
function boot() {
  FP = installFolderProjects(S, folderHooks());
  DBG = installDebugger(S, { names: logicNames, jump: jumpToScript, runTests });
  if (FP) { const b = $("#b-open"); if (b && !$("#b-openfolder")) { const c = b.cloneNode(true); c.id = "b-openfolder"; c.lastChild.textContent = " Open project folder"; c.onclick = () => FP.openFolder(); b.after(c); } }
  $("#b-new").onclick = () => gatePane("new"); $("#b-new2").onclick = () => gatePane("new"); $("#b-open").onclick = openFileDialog;
  $$(".g-nav[data-pane]").forEach(b => b.onclick = () => gatePane(b.dataset.pane));
  $$(".np-cats .kind").forEach(b => b.onclick = () => { NP.kind = b.classList.contains("movie") ? "movie" : "game"; $("#np-name").value = ""; buildNewPane(); });
  $("#np-create").onclick = createFromGate; $("#np-cancel").onclick = () => gatePane("recent");
  $("#np-name").onkeydown = e => { if (e.key === "Enter") createFromGate(); };
  setupViewportInput(); setupCurveDrag(); requestAnimationFrame(loop);
  DB.open().then(() => { renderRecent(); });
  // the desktop download buttons
  const ua = (navigator.userAgent || "") + " " + (navigator.platform || "");
  const os = /Win/i.test(ua) ? "windows" : /Mac/i.test(ua) && !/iPhone|iPad/i.test(ua) ? "mac" : /Linux|X11/i.test(ua) && !/Android/i.test(ua) ? "linux" : "";
  $$(".dl [data-os]").forEach(a => { if (a.dataset.os === os) a.classList.add("you"); });
  if (desktop) { document.body.classList.add("desktop"); $$(".dl").forEach(x => x.remove()); $("#g-app-nav").remove(); const gb = $("#g-brand"); gb.href = "#"; gb.onclick = e => e.preventDefault(); }
  const q = new URLSearchParams(location.search); if (q.get("new")) { /* used by tests */ }
  window.__studioReady = true;
}
boot();
window.__studioApi = { get rigui() { return RIGUI; }, loadMapSet, importLibrary, placeModel, addProcedural, makeVariant, updateAsset, makeAsset, placeAsset,  landscape, addMesh, booleanOp, exportOBJ, editShape, addEffect, togglePT, applyQuality, CINE, openProject, newProjectDialog, addObject, select, togglePlay, setTime, insertKey, renderMovie, buildGameHTML, applyTime, commit, undo, redo, toggleCamView, setShow, viewAt: (pos, target) => { S.stage.editCam.position.set(...pos); S.orbit.target.set(...target); S.orbit.update(); S.stage.invalidate(); } };
window.__studioApi.folder = FP; window.__studioApi.selectTools = () => document.getElementById('stage')._selt; window.__studioApi.versions = { list: () => DB.history(S.project.id), snap: why => DB.snap(S.project, why), dialog: versionsDialog }; window.__studioApi.report = reportText; window.__studioApi.noteErr = noteErr; window.__studioApi.importModelFiles = importModelFiles; window.__studioApi.buildGameHTML = () => buildGameHTML(); window.__studioApi.debug = { open: (on, tab) => DBG.open(on, tab), runTests, jump: jumpToScript, logic: () => S.stage && S.stage.logic, last: () => S.lastDbg };
