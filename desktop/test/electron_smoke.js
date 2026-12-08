// Opens the real desktop app and checks Play loads and a project opens. Run: xvfb-run -a node test/electron_smoke.js
const { _electron } = require("playwright");
(async () => {
  const app = await _electron.launch({ executablePath: require("electron"), args: [require("path").join(__dirname, ".."), "--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
  const win = await app.firstWindow(); const errs = [];
  win.on("pageerror", e => errs.push(e.message));
  await win.waitForFunction(() => window.__studioReady, null, { timeout: 30000 });
  const desktop = await win.evaluate(() => !!window.hlDesktop && !document.querySelector(".dl"));
  await win.evaluate(() => { const p = HLStudioCore.newProject("T", "game", "coins"); p.id = "e1"; __studioApi.openProject(p, true); });
  await win.waitForTimeout(2000);
  const n = await win.evaluate(() => __studio.stage.nodes.size);
  if (process.argv[2]) await win.screenshot({ path: process.argv[2] });
  await app.close();
  if (!desktop || n < 5 || errs.length) { console.error("FAIL", { desktop, n, errs }); process.exit(1); }
  console.log("desktop app OK: objects", n);
})();
