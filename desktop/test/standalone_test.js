// Checks the standalone export on a fake runtime folder for each platform. Run: node test/standalone_test.js
const fs = require("fs"), os = require("os"), path = require("path"), assert = require("assert");
const { exportStandalone } = require("../standalone.js");
(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "hlstand-"));
  const mk = (p, t) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, t || "x"); };
  for (const [plat, exeRel, resRel] of [["win32", "HumanLang Play.exe", "resources"], ["linux", "humanlang-play", "resources"], ["darwin", "Play.app/Contents/MacOS/Play", "Play.app/Contents/Resources"]]) {
    const rt = path.join(tmp, "rt-" + plat); mk(path.join(rt, exeRel)); mk(path.join(rt, resRel, "app.asar"), "editor"); mk(path.join(rt, resRel, "app.asar.unpacked", "n.node")); mk(path.join(rt, plat === "darwin" ? "Play.app/Contents/Info.plist" : "locales/en.pak"), "data");
    const dest = path.join(tmp, "out-" + plat); fs.mkdirSync(dest);
    const execPath = path.join(rt, exeRel), r = await exportStandalone({ execPath, platform: plat, destParent: dest, name: "Coin: Run!", html: "<html>game</html>" });
    const res = plat === "darwin" ? path.join(dest, "Coin Run.app", "Contents", "Resources") : path.join(dest, "Coin Run", "resources");
    assert(fs.existsSync(path.join(res, "app", "game.html")) && fs.readFileSync(path.join(res, "app", "game.html"), "utf8") === "<html>game</html>", plat + " game page");
    assert(JSON.parse(fs.readFileSync(path.join(res, "app", "package.json"), "utf8")).main === "main.js");
    assert(!fs.existsSync(path.join(res, "app.asar")) && !fs.existsSync(path.join(res, "app.asar.unpacked")), plat + " editor removed");
    assert(fs.existsSync(r.exe) || plat === "darwin", plat + " program renamed: " + r.exe);
    if (plat === "win32") assert(path.basename(r.exe) === "Coin Run.exe"); if (plat === "linux") assert(path.basename(r.exe) === "Coin-Run");
    assert(fs.existsSync(path.join(rt, resRel, "app.asar")), "the original is untouched");
    await assert.rejects(() => exportStandalone({ execPath, platform: plat, destParent: dest, name: "Coin: Run!", html: "" }), /already something/);
  }
  console.log("standalone export ok");
})().catch(e => { console.error(e); process.exit(1); });
