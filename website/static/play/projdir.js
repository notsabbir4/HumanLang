// A Play project as a folder of plain text files, so it works with Git, VS Code, diff and code review.
//
//   my-game/
//     hlplay.json            name, kind, settings (everything that is not listed below)
//     scene/<name>-<id>.json one file per object; scene/_order.json is the outliner order
//     logic/main.hum         the script, as text you can edit anywhere
//     logic/logic.json       the logic mode and the Flow graph
//     anim.json              the timeline (movies) and shared animation data
//     prefabs/<name>.json    your saved assets      materials/<name>.json   your material library
//     assets/index.json      pictures, sounds, models: name, kind, file
//     assets/files/<file>    the real files (png, wav, glb ...), not text blobs
//
// Pure functions, no browser or Node needed, so it is tested in node.
export const FORMAT = "hlplay-folder/1";
const HANDLED = new Set(["objects", "assets", "anim", "logic", "prefabs", "matlib", "ui", "plugins"]);

/** JSON that diffs well: one key per line, short number lists on one line */
export function pretty(v, ind = "") {
  if (v === null || typeof v !== "object") return JSON.stringify(v);
  const next = ind + "  ";
  if (Array.isArray(v)) {
    if (!v.length) return "[]";
    const flat = JSON.stringify(v); if (flat.length <= 110 && v.every(x => x === null || typeof x !== "object" || (Array.isArray(x) && x.every(y => y === null || typeof y !== "object")))) return flat;
    return "[\n" + v.map(x => next + pretty(x, next)).join(",\n") + "\n" + ind + "]";
  }
  const keys = Object.keys(v).filter(k => v[k] !== undefined); if (!keys.length) return "{}";
  return "{\n" + keys.map(k => next + JSON.stringify(k) + ": " + pretty(v[k], next)).join(",\n") + "\n" + ind + "}";
}
const slug = (s, d) => (String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 32)) || d;
const MIME = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif", wav: "audio/wav", mp3: "audio/mpeg", ogg: "audio/ogg", glb: "model/gltf-binary", gltf: "model/gltf+json", obj: "text/plain", fbx: "application/octet-stream" };
const EXT = Object.fromEntries(Object.entries(MIME).map(([k, v]) => [v, k]).reverse());
function b64ToBytes(b64) { if (typeof Buffer !== "undefined") return new Uint8Array(Buffer.from(b64, "base64")); const s = atob(b64), o = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) o[i] = s.charCodeAt(i); return o; }
function bytesToB64(b) { if (typeof Buffer !== "undefined") return Buffer.from(b).toString("base64"); let s = ""; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return btoa(s); }

/** project -> { "path": "text" | Uint8Array } */
export function toFiles(p) {
  const out = {}, rest = {};
  Object.keys(p).forEach(k => { if (!HANDLED.has(k)) rest[k] = p[k]; });
  out["hlplay.json"] = pretty({ folder: FORMAT, project: rest }) + "\n";
  if (p.ui) out["ui.json"] = pretty(p.ui) + "\n";
  const order = [], used = new Set();
  (p.objects || []).forEach(o => { let f = "scene/" + slug(o.name, "object") + "-" + slug(o.id, "x") + ".json"; while (used.has(f)) f = f.replace(/\.json$/, "x.json"); used.add(f); order.push(f.slice(6, -5)); out[f] = pretty(o) + "\n"; });
  out["scene/_order.json"] = pretty(order) + "\n";
  const L = p.logic; if (L) {
    out["logic/main.hum"] = (L.script || "") + ((L.script || "").endsWith("\n") || !L.script ? "" : "\n");
    out["logic/logic.json"] = pretty(Object.assign({ mode: L.mode, graph: L.graph || { nodes: [], wires: [], vars: [] } }, L.breaks && L.breaks.length ? { breaks: L.breaks } : {})) + "\n";
    const used = new Set(["main"]); (L.modules || []).forEach(m => { let n = String(m.name || "file").replace(/[^\w-]+/g, "-") || "file"; while (used.has(n.toLowerCase())) n += "x"; used.add(n.toLowerCase()); out["logic/" + n + ".hum"] = (m.text || "") + ((m.text || "").endsWith("\n") || !m.text ? "" : "\n"); });
  }
  const pn = new Set(); (p.plugins || []).forEach(x => { let n = String(x.name || "plugin").replace(/[^\w-]+/g, "-") || "plugin"; while (pn.has(n.toLowerCase())) n += "x"; pn.add(n.toLowerCase()); out["plugins/" + n + ".js"] = String(x.code || "") + (String(x.code || "").endsWith("\n") || !x.code ? "" : "\n"); });
  if (p.anim) out["anim.json"] = pretty(p.anim) + "\n";
  const names = new Set(); (p.prefabs || []).forEach(a => { let n = slug(a.name, "asset"); while (names.has(n)) n += "x"; names.add(n); out["prefabs/" + n + ".json"] = pretty(a) + "\n"; });
  const mn = new Set(); (p.matlib || []).forEach(m => { let n = slug(m.name, "material"); while (mn.has(n)) n += "x"; mn.add(n); out["materials/" + n + ".json"] = pretty(m) + "\n"; });
  const idx = {}, A = p.assets || {};
  Object.keys(A).forEach(k => {
    const a = A[k], m = typeof a.data === "string" && /^data:([^;,]+);base64,(.*)$/s.exec(a.data);
    if (!m) { idx[k] = Object.assign({}, a); return; }
    const ext = (EXT[m[1]] || (String(a.name || "").split(".").pop() || "bin").toLowerCase().replace(/[^a-z0-9]/g, "") || "bin"), file = slug(String(a.name || k).replace(/\.[^.]+$/, ""), "file") + "-" + slug(k, "k") + "." + ext;
    out["assets/files/" + file] = b64ToBytes(m[2]); const e = Object.assign({}, a); delete e.data; e.file = file; e.mime = m[1]; idx[k] = e;
  });
  if (Object.keys(idx).length) out["assets/index.json"] = pretty(idx) + "\n";
  out["README.md"] = "# " + (p.name || "Play project") + "\n\nThis is a HumanLang Play project folder (" + FORMAT + "). Open it in the Play desktop app (File > Open project folder).\n\n- `logic/main.hum` is the script: edit it in any editor; Play reloads it when you save.\n- `scene/` has one file per object. Everything is plain text, so Git diffs and merges work.\n- `assets/files/` holds your pictures, sounds and models as real files.\n";
  return out;
}

/** the extra script files (logic/<name>.hum, not main) as [{name, text}] */
export function scriptModules(files) {
  const F = files instanceof Map ? Object.fromEntries(files) : files, dec = v => v == null ? "" : typeof v === "string" ? v : new TextDecoder().decode(v);
  return Object.keys(F).filter(k => /^logic\/[^/]+\.hum$/.test(k) && k !== "logic/main.hum").sort().map(k => ({ name: k.slice(6, -4), text: dec(F[k]) }));
}
/** { path: text | Uint8Array } (or a Map) -> project */
export function fromFiles(files) {
  const F = files instanceof Map ? Object.fromEntries(files) : files, text = k => { const v = F[k]; return v == null ? null : typeof v === "string" ? v : new TextDecoder().decode(v); };
  const head = text("hlplay.json"); if (head == null) throw new Error("This folder has no hlplay.json, so it is not a Play project folder.");
  let h; try { h = JSON.parse(head); } catch (e) { throw new Error("hlplay.json is not valid JSON: " + e.message); }
  if (!h.project) throw new Error("hlplay.json has no project section.");
  const p = Object.assign({}, h.project);
  const parse = (k, what) => { try { return JSON.parse(text(k)); } catch (e) { throw new Error(k + " is not valid JSON (" + e.message + ")"); } };
  if (text("ui.json") != null) p.ui = parse("ui.json");
  const byName = {}, objs = Object.keys(F).filter(k => /^scene\/[^/]+\.json$/.test(k) && k !== "scene/_order.json");
  objs.forEach(k => { byName[k.slice(6, -5)] = parse(k); });
  let order = []; try { order = text("scene/_order.json") ? JSON.parse(text("scene/_order.json")) : []; } catch (e) { }
  const seen = new Set(); p.objects = []; order.forEach(n => { if (byName[n] && !seen.has(n)) { seen.add(n); p.objects.push(byName[n]); } }); Object.keys(byName).sort().forEach(n => { if (!seen.has(n)) p.objects.push(byName[n]); }); // files added by hand go to the end
  const lj = text("logic/logic.json") != null ? parse("logic/logic.json") : { mode: "script", graph: { nodes: [], wires: [], vars: [] } };
  const modules = scriptModules(F);
  if (text("logic/main.hum") != null || text("logic/logic.json") != null) p.logic = { mode: lj.mode || "script", script: text("logic/main.hum") || "", graph: lj.graph || { nodes: [], wires: [], vars: [] }, ir: null };
  if (p.logic) { if (modules.length) p.logic.modules = modules; if (Array.isArray(lj.breaks) && lj.breaks.length) p.logic.breaks = lj.breaks; }
  const plugins = Object.keys(F).filter(k => /^plugins\/[^/]+\.js$/.test(k)).sort().map(k => ({ name: k.slice(8, -3), code: text(k) || "" })); if (plugins.length) p.plugins = plugins;
  if (text("anim.json") != null) p.anim = parse("anim.json");
  p.prefabs = Object.keys(F).filter(k => /^prefabs\/[^/]+\.json$/.test(k)).sort().map(k => parse(k));
  p.matlib = Object.keys(F).filter(k => /^materials\/[^/]+\.json$/.test(k)).sort().map(k => parse(k));
  if (!p.prefabs.length) delete p.prefabs; if (!p.matlib.length) delete p.matlib;
  p.assets = {}; if (text("assets/index.json") != null) {
    const idx = parse("assets/index.json");
    Object.keys(idx).forEach(k => { const e = Object.assign({}, idx[k]); if (e.file) { const b = F["assets/files/" + e.file]; if (b == null) { return; } const bytes = typeof b === "string" ? new TextEncoder().encode(b) : b; e.data = "data:" + (e.mime || "application/octet-stream") + ";base64," + bytesToB64(bytes); delete e.file; delete e.mime; } p.assets[k] = e; });
  }
  return p;
}

/** which files differ between two file maps (for saving only what changed) */
export function diff(oldF, newF) {
  const same = (a, b) => typeof a === "string" || typeof b === "string" ? a === b : a && b && a.length === b.length && a.every((v, i) => v === b[i]);
  const changed = [], removed = []; Object.keys(newF).forEach(k => { if (!(k in oldF) || !same(oldF[k], newF[k])) changed.push(k); }); Object.keys(oldF).forEach(k => { if (!(k in newF)) removed.push(k); });
  return { changed, removed };
}
