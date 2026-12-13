// Renders a picture of every Play sample project (needs: python3 website/build.py --out /tmp/dist, a server on :8765, playwright).
// Run: NODE_PATH=$(npm root -g) node tools/make_play_thumbs.js
const { chromium } = require("playwright"); const fs = require("fs");
const OUT = __dirname + "/../website/static/play/thumbs";
const SHOTS = {
  "game-empty": { view: [[7, 3.4, 14], [0, 1.4, -2]] }, "game-coins": { view: [[-13, 11, 15], [10, 2.5, -6]] }, "game-world": { view: [[9, 3.2, 17], [-5, 2.2, -5]] }, "game-arena": { view: [[0, 24, 36], [0, 0, 4]] }, "game-heist": { view: [[24, 19, 30], [0, 0, -1]] }, "game-physics": { view: [[13, 7, 18], [-2, 1, -7]] },
  "movie-empty": { cam: 0 }, "movie-showcase": { cam: 1.2 }, "movie-world": { cam: 2.5 }, "movie-physics": { cam: 2.6, bake: true },
};
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const b = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
  for (const key of Object.keys(SHOTS).filter(k => !process.env.KEYS || process.env.KEYS.split(",").includes(k))) {
    const [kind, tpl] = key.split("-"), sh = SHOTS[key];
    const pg = await (await b.newContext({ viewport: { width: 1700, height: 1000 }, deviceScaleFactor: 1 })).newPage();
    pg.on("pageerror", e => console.log(key, "ERR", e.message));
    await pg.goto("http://localhost:8765/play.html?cinematic=1"); await pg.waitForFunction(() => window.__studioReady);
    await pg.evaluate(([k, t]) => { const p = HLStudioCore.newProject("T", k, t); p.id = "x"; if (p.settings) p.settings.quality = "ultra"; __studioApi.openProject(p, true); }, [kind, tpl]);
    await pg.waitForTimeout(sh.bake ? 9000 : 4500);
    await pg.evaluate(([s]) => { if (s.cam != null) { __studioApi.toggleCamView(true); __studioApi.setTime(s.cam); } else __studioApi.viewAt(...s.view); __studioApi.setShow("grid", false); __studio.stage.setHelpers(false); document.querySelector("#vo").hidden = true; document.querySelector("#hint").hidden = true; const t = document.getElementById("toast"); if (t) t.remove(); }, [sh]);
    await pg.waitForTimeout(5000);
    const el = await pg.$("#stage"); const bb = await el.boundingBox(), w = Math.min(Math.round(bb.width), Math.round(bb.height * 16 / 9)), hh = Math.round(w * 9 / 16); await pg.screenshot({ path: OUT + "/" + key + ".png", clip: { x: bb.x + (bb.width - w) / 2, y: bb.y + (bb.height - hh) / 2, width: w, height: hh } });
    await pg.close();
  }
  await b.close();
})();
