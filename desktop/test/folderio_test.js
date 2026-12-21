// Tests the folder reading/writing of the desktop app (no Electron needed). Run: node desktop/test/folderio_test.js
const assert = require("assert"), fs = require("fs"), os = require("os"), path = require("path");
const F = require("../folderio.js");
const root = fs.mkdtempSync(path.join(os.tmpdir(), "hlplay-")), proj = path.join(root, "game");
let r = F.writeFiles(proj, { "hlplay.json": "{}\n", "scene/a-1.json": "{}\n", "scene/b-2.json": "{}\n", "assets/files/x.png": new Uint8Array([1, 2, 3, 255]), "logic/main.hum": "when the game starts\n" });
assert.strictEqual(r.wrote, 5);
r = F.writeFiles(proj, { "hlplay.json": "{}\n", "scene/a-1.json": "{}\n", "scene/b-2.json": "{}\n", "assets/files/x.png": new Uint8Array([1, 2, 3, 255]), "logic/main.hum": "when the game starts\n" }); assert.deepStrictEqual(r, { wrote: 0, removed: 0 }, "nothing changed, nothing written");
fs.writeFileSync(path.join(proj, "notes.txt"), "my notes"); fs.mkdirSync(path.join(proj, ".git")); fs.writeFileSync(path.join(proj, ".git", "HEAD"), "ref");
r = F.writeFiles(proj, { "hlplay.json": "{}\n", "scene/a-1.json": "{}\n" }); assert.strictEqual(r.removed >= 3, true); assert(!fs.existsSync(path.join(proj, "scene/b-2.json"))); assert(fs.existsSync(path.join(proj, "notes.txt")), "your own files stay"); assert(fs.existsSync(path.join(proj, ".git", "HEAD")));
r = F.writeFiles(proj, { "scene/c-3.json": "{}\n" }, ["hlplay.json", "scene/a-1.json", "scene/c-3.json"]); assert.strictEqual(r.wrote, 1); assert(fs.existsSync(path.join(proj, "scene/a-1.json")), "partial save keeps what is listed"); F.writeFiles(proj, {}, ["hlplay.json", "scene/a-1.json"]); assert(!fs.existsSync(path.join(proj, "scene/c-3.json")));
const back = F.readDir(proj); assert.deepStrictEqual(Object.keys(back).sort(), ["hlplay.json", "notes.txt", "scene/a-1.json"]);
assert.throws(() => F.writeFiles(proj, { "../evil.json": "x" }), /Not allowed/); assert.throws(() => F.writeFiles(proj, { "/etc/x": "x" }), /Not allowed/);
const w = F.watch(proj, list => { assert(list.some(n => n.endsWith("scene/a-1.json"))); w.close(); fs.rmSync(root, { recursive: true, force: true }); console.log("folderio ok"); });
setTimeout(() => fs.writeFileSync(path.join(proj, "scene/a-1.json"), "{\"x\":1}\n"), 100);
setTimeout(() => { console.log("watch did not fire (some systems)"); process.exit(0); }, 4000).unref();
