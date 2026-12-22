// Exports a tiny game with the real Electron runtime and starts it. Run: xvfb-run -a node test/standalone_e2e.js
const { _electron } = require("playwright");
const path = require("path"), fs = require("fs"), os = require("os");
const { exportStandalone } = require("../standalone.js");
(async () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "hlgame-"));
  const html = "<!doctype html><title>t</title><body><canvas id=c></canvas><script>document.title='game-ok';window.__ok=1</script>" + " ".repeat(200);
  const r = await exportStandalone({ execPath: require("electron"), platform: process.platform, destParent: out, name: "Test Game", html });
  const app = await _electron.launch({ executablePath: r.exe, args: ["--no-sandbox"] });
  const win = await app.firstWindow(); await win.waitForFunction(() => window.__ok === 1, null, { timeout: 30000 });
  await app.close(); fs.rmSync(out, { recursive: true, force: true }); console.log("standalone game program OK");
})().catch(e => { console.error("FAIL", e.message); process.exit(1); });
