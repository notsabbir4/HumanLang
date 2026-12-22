// HumanLang Play, desktop app. It shows the same page as the website, from files stored inside the app,
// so it works without internet. The files are served from a private address (hlplay://app/) because
// 3D code modules do not load from plain file:// addresses.
const { app, BrowserWindow, protocol, net, shell, Menu, dialog, ipcMain } = require("electron");
const folderio = require("./folderio.js");
const standalone = require("./standalone.js");
const path = require("path");
const { pathToFileURL } = require("url");

const ROOT = path.join(__dirname, "app");
protocol.registerSchemesAsPrivileged([{ scheme: "hlplay", privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, codeCache: true } }]);

// ---- project folders: only folders the person picked in this session can be read or written
const allowed = new Set(), watchers = new Map();
const ok = d => { if (typeof d !== "string" || !allowed.has(path.resolve(d))) throw new Error("That folder was not chosen in Play."); return path.resolve(d); };
ipcMain.handle("hl:folder:choose", async (e, opts) => {
  const win = BrowserWindow.fromWebContents(e.sender), r = await dialog.showOpenDialog(win, { title: opts && opts.title || "Choose a project folder", properties: ["openDirectory", "createDirectory"] });
  if (r.canceled || !r.filePaths[0]) return null; const d = path.resolve(r.filePaths[0]); allowed.add(d); return d;
});
// ---- export a finished game as a program of its own (a copy of this runtime with the game inside)
ipcMain.handle("hl:export:standalone", async (e, name, html) => {
  if (typeof html !== "string" || html.length < 100) throw new Error("There is no game to export.");
  const win = BrowserWindow.fromWebContents(e.sender), r = await dialog.showOpenDialog(win, { title: "Choose where to put the game program", properties: ["openDirectory", "createDirectory"] });
  if (r.canceled || !r.filePaths[0]) return null;
  const out = await standalone.exportStandalone({ execPath: process.execPath, platform: process.platform, destParent: r.filePaths[0], name, html }); shell.showItemInFolder(out.exe); return { dir: out.dir, exe: out.exe };
});
ipcMain.handle("hl:folder:read", (e, d) => folderio.readDir(ok(d)));
ipcMain.handle("hl:folder:write", (e, d, files, allPaths) => folderio.writeFiles(ok(d), files, allPaths));
ipcMain.handle("hl:folder:reveal", (e, d) => { shell.openPath(ok(d)); });
ipcMain.handle("hl:folder:watch", (e, d) => {
  d = ok(d); if (watchers.has(d)) watchers.get(d).close(); const wc = e.sender;
  watchers.set(d, folderio.watch(d, list => { if (!wc.isDestroyed()) wc.send("hl:folder:changed", d, list); })); return true;
});
ipcMain.handle("hl:folder:unwatch", (e, d) => { d = path.resolve(d); if (watchers.has(d)) { watchers.get(d).close(); watchers.delete(d); } return true; });

function createWindow() {
  const win = new BrowserWindow({
    width: 1440, height: 900, minWidth: 900, minHeight: 600, backgroundColor: "#15171c", title: "HumanLang Play", icon: path.join(ROOT, "icon.png"), autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, "preload.js"), contextIsolation: true, nodeIntegration: false, sandbox: true }
  });
  win.loadURL("hlplay://app/play.html");
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: "deny" }; });
  win.webContents.on("will-navigate", (e, url) => { if (!url.startsWith("hlplay://")) { e.preventDefault(); if (/^https?:/.test(url)) shell.openExternal(url); } });
}

app.whenReady().then(() => {
  protocol.handle("hlplay", req => {
    const u = new URL(req.url);
    let p = decodeURIComponent(u.pathname); if (p === "/" || p === "") p = "/play.html";
    const file = path.normalize(path.join(ROOT, p));
    if (file !== ROOT && !file.startsWith(ROOT + path.sep)) return new Response("Not allowed", { status: 403 });
    return net.fetch(pathToFileURL(file).toString());
  });
  Menu.setApplicationMenu(process.platform === "darwin" ? Menu.buildFromTemplate([{ role: "appMenu" }, { role: "editMenu" }, { role: "viewMenu" }, { role: "windowMenu" }]) : null);
  createWindow();
  app.on("activate", () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
