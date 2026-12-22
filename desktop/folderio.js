// File access for Play project folders (used by the desktop app's main process; also tested on its own).
const fs = require("fs");
const path = require("path");

const TEXT = /\.(json|hum|js|md|txt|obj|gltf)$/i;
const MANAGED_DIRS = ["scene", "prefabs", "materials", "assets/files", "plugins"], MANAGED_FILES = ["ui.json", "anim.json", "assets/index.json", "logic/main.hum", "logic/logic.json"];
const MAX_FILE = 200 * 1024 * 1024;

function safe(root, rel) {
  if (typeof rel !== "string" || !rel || path.isAbsolute(rel) || rel.split(/[\\/]/).includes("..") || rel.includes("\0")) throw new Error("Not allowed: " + rel);
  const full = path.join(root, rel); if (full !== root && !full.startsWith(root + path.sep)) throw new Error("Not allowed: " + rel); return full;
}
function readDir(root) {
  const files = {};
  const walk = dir => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.name.startsWith(".") || e.name === "node_modules") continue;
      const full = path.join(dir, e.name), rel = path.relative(root, full).split(path.sep).join("/");
      if (e.isDirectory()) walk(full);
      else if (e.isFile()) { const st = fs.statSync(full); if (st.size > MAX_FILE) continue; const buf = fs.readFileSync(full); files[rel] = TEXT.test(e.name) ? buf.toString("utf8") : new Uint8Array(buf); }
    }
  };
  walk(root); return files;
}
function writeFiles(root, files, allPaths) {
  fs.mkdirSync(root, { recursive: true }); let wrote = 0, removed = 0;
  for (const rel of Object.keys(files)) {
    const full = safe(root, rel), v = files[rel], buf = typeof v === "string" ? Buffer.from(v, "utf8") : Buffer.from(v);
    try { if (fs.existsSync(full) && fs.readFileSync(full).equals(buf)) continue; } catch (e) { }
    fs.mkdirSync(path.dirname(full), { recursive: true }); fs.writeFileSync(full, buf); wrote++;
  }
  // files Play owns that are no longer in the project are removed (anything else in the folder is left alone)
  const keep = new Set(allPaths || Object.keys(files));
  const sweep = rel => { const full = safe(root, rel); if (!fs.existsSync(full)) return; for (const e of fs.readdirSync(full, { withFileTypes: true })) { const r = rel + "/" + e.name; if (e.isDirectory()) sweep(r); else if (e.isFile() && !keep.has(r) && /\.(json|png|jpe?g|webp|gif|wav|mp3|ogg|glb|gltf|obj|fbx|bin)$/i.test(e.name)) { fs.unlinkSync(path.join(full, e.name)); removed++; } } };
  MANAGED_DIRS.forEach(sweep);
  try { const ld = safe(root, "logic"); if (fs.existsSync(ld)) for (const e of fs.readdirSync(ld, { withFileTypes: true })) { const r = "logic/" + e.name; if (e.isFile() && /\.hum$/i.test(e.name) && !keep.has(r)) { fs.unlinkSync(path.join(ld, e.name)); removed++; } } } catch (e) { }
  MANAGED_FILES.forEach(rel => { if (!keep.has(rel)) { const full = safe(root, rel); if (fs.existsSync(full)) { fs.unlinkSync(full); removed++; } } });
  return { wrote, removed };
}
/** watch a folder; calls onChange(paths) a moment after something changes (quiet while Play itself is writing) */
function watch(root, onChange) {
  let timer = null, pending = new Set(), w;
  try { w = fs.watch(root, { recursive: true }, (ev, name) => { if (name && /(^|[\\/])\./.test(name)) return; if (name) pending.add(String(name).split(path.sep).join("/")); clearTimeout(timer); timer = setTimeout(() => { const l = [...pending]; pending.clear(); onChange(l); }, 350); }); } catch (e) { return { close() { } }; }
  return { close() { clearTimeout(timer); w.close(); } };
}
module.exports = { readDir, writeFiles, watch, safe };
