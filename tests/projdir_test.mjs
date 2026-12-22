import { createRequire } from "node:module";
import assert from "node:assert";
import * as D from "../website/static/play/projdir.js";
const require = createRequire(import.meta.url); global.window = global; const C = require("../website/static/play/play-core.js");
const strip = p => { const q = JSON.parse(JSON.stringify(p)); if (q.logic) q.logic.ir = null; return q; };
let total = 0;
for (const [kind, tpls] of [["game", ["blank", "coins", "heist"]], ["movie", ["blank", "showcase"]]]) for (const t of tpls) {
  let p; try { p = C.newProject("My " + kind + " " + t, kind, t); } catch (e) { continue; }
  p.id = "abc123"; p.logic = p.logic || undefined;
  if (p.logic) { p.logic.mode = "script"; p.logic.script = "when the game starts\n    say \"hi\"\n"; }
  p.prefabs = [{ id: "a1", name: "Lamp post", origin: [0, 0], objs: p.objects.slice(0, 2) }]; p.matlib = [{ name: "Red", material: { color: "#f00" } }, { name: "Red", material: { color: "#e00" } }];
  p.assets = { snd1: { name: "boom.wav", kind: "audio", data: "data:audio/wav;base64," + Buffer.from([82, 73, 70, 70, 0, 1, 2, 255]).toString("base64") }, tex1: { name: "bricks.png", kind: "image", data: "data:image/png;base64," + Buffer.from("PNGDATA").toString("base64") } };
  const files = D.toFiles(p);
  assert(files["logic/main.hum"] !== undefined || !p.logic); assert(files["assets/files/boom-snd1.wav"] instanceof Uint8Array, "binary asset file");
  Object.keys(files).filter(k => k.endsWith(".json")).forEach(k => JSON.parse(files[k]));
  const q = D.fromFiles(files); assert.deepStrictEqual(strip(q), strip(p), kind + "/" + t + " round trip"); total += Object.keys(files).length;
  const again = D.toFiles(q); assert.deepStrictEqual(Object.keys(again).sort(), Object.keys(files).sort()); const d = D.diff(files, again); assert.strictEqual(d.changed.length + d.removed.length, 0, "saving twice changes nothing");
}
// editing one script file by hand only changes that file
const p = C.newProject("X", "game", "coins"); p.logic.script = "when the game starts\n    say \"a\"\n"; const f1 = D.toFiles(p); p.logic.script += "    say \"b\"\n"; const f2 = D.toFiles(p); assert.deepStrictEqual(D.diff(f1, f2), { changed: ["logic/main.hum"], removed: [] });
// moving one object changes one file
const f3 = JSON.parse(JSON.stringify(Object.fromEntries(Object.entries(D.toFiles(p)).filter(([, v]) => typeof v === "string")))); p.objects[3].position[0] += 1; const d3 = D.diff(f3, D.toFiles(p)); assert.strictEqual(d3.changed.length, 1); assert(d3.changed[0].startsWith("scene/"));
// a file added by hand joins the scene; a broken file gives a clear message
const files = D.toFiles(p); files["scene/extra-zzz.json"] = JSON.stringify({ id: "zzz", name: "Extra", type: "cube", position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] }); const r = D.fromFiles(files); assert.strictEqual(r.objects[r.objects.length - 1].name, "Extra");
files["scene/bad.json"] = "{ nope"; assert.throws(() => D.fromFiles(files), /scene\/bad.json is not valid JSON/); assert.throws(() => D.fromFiles({}), /not a Play project folder/);
console.log("project folder ok,", total, "files round-tripped");

// extra script files, plugins and breakpoints live in the folder too
{
  const p = C.newProject("M", "game", "coins"); p.id = "abc123"; p.logic = Object.assign(p.logic || { mode: "script", script: "", graph: { nodes: [], wires: [], vars: [] }, ir: null }, { script: "when the game starts\n    log 1\n", modules: [{ name: "enemies", text: "when the game starts\n    log 2\n" }], breaks: ["main:2"] });
  p.plugins = [{ name: "fx", code: 'Play.action("zap {x}", function(){});\n' }];
  const f = D.toFiles(p); assert(f["logic/enemies.hum"] === "when the game starts\n    log 2\n", "module file");
  assert(f["plugins/fx.js"].includes("zap"), "plugin file");
  const q = D.fromFiles(f); assert.deepStrictEqual(q.logic.modules, p.logic.modules); assert.deepStrictEqual(q.logic.breaks, ["main:2"]); assert.deepStrictEqual(q.plugins, p.plugins);
  assert(JSON.stringify(D.toFiles(q)) === JSON.stringify(f), "idempotent with modules and plugins");
}
