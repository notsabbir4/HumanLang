// Turns a finished game into a program of its own: a copy of the Play app's runtime (Electron) with the game inside instead of the editor.
// Used by the desktop app's main process (File > Export game as a program) and tested on its own with a fake runtime folder.
const fs = require("fs");
const path = require("path");

const GAME_MAIN = `const { app, BrowserWindow, Menu } = require("electron");
const path = require("path");
if (process.platform === "linux") app.commandLine.appendSwitch("no-sandbox");
app.whenReady().then(() => {
  if (process.platform !== "darwin") Menu.setApplicationMenu(null);
  const w = new BrowserWindow({ width: 1280, height: 720, backgroundColor: "#000000", autoHideMenuBar: true, title: require("./package.json").productName, webPreferences: { contextIsolation: true, sandbox: true } });
  w.loadFile(path.join(__dirname, "game.html"));
  w.webContents.on("before-input-event", (e, i) => { if (i.type === "keyDown" && i.key === "F11") { w.setFullScreen(!w.isFullScreen()); e.preventDefault(); } });
});
app.on("window-all-closed", () => app.quit());
`;

const clean = s => String(s || "").replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, " ") || "My game";

async function exportStandalone({ execPath, platform, destParent, name, html }) {
  const title = clean(name), plat = platform || process.platform;
  let srcRoot, destRoot, resDir, exeDir, exeName = path.basename(execPath);
  if (plat === "darwin") {
    const i = execPath.replace(/\\/g, "/").indexOf(".app/"); if (i < 0) throw new Error("Could not find the Play app to copy.");
    srcRoot = execPath.slice(0, i + 4); destRoot = path.join(destParent, title + ".app"); resDir = path.join(destRoot, "Contents", "Resources"); exeDir = path.join(destRoot, "Contents", "MacOS");
  } else { srcRoot = path.dirname(execPath); destRoot = path.join(destParent, title); resDir = path.join(destRoot, "resources"); exeDir = destRoot; }
  if (fs.existsSync(destRoot)) throw new Error("There is already something called \"" + path.basename(destRoot) + "\" in that folder. Pick another folder, or rename the game.");
  if (!fs.existsSync(srcRoot)) throw new Error("Could not find the Play program to copy.");
  await fs.promises.cp(srcRoot, destRoot, { recursive: true, verbatimSymlinks: true });
  for (const n of ["app.asar", "app.asar.unpacked", "app", "default_app.asar"]) fs.rmSync(path.join(resDir, n), { recursive: true, force: true });
  const app = path.join(resDir, "app"); fs.mkdirSync(app, { recursive: true });
  fs.writeFileSync(path.join(app, "package.json"), JSON.stringify({ name: title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "game", productName: title, version: "1.0.0", main: "main.js" }, null, 2));
  fs.writeFileSync(path.join(app, "main.js"), GAME_MAIN); fs.writeFileSync(path.join(app, "game.html"), html);
  let exe = path.join(exeDir, exeName);
  if (plat === "win32") { const to = path.join(exeDir, title + ".exe"); if (fs.existsSync(exe)) fs.renameSync(exe, to); exe = to; }
  else if (plat === "linux") { const to = path.join(exeDir, title.replace(/ /g, "-")); if (fs.existsSync(exe)) fs.renameSync(exe, to); exe = to; }
  return { dir: destRoot, exe, bytes: 0 };
}
module.exports = { exportStandalone, clean };
