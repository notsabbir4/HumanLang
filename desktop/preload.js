// Tells the page it is running inside the desktop app, and gives it (only) the project-folder functions.
const { contextBridge, ipcRenderer } = require("electron");
const listeners = new Set();
ipcRenderer.on("hl:folder:changed", (e, dir, list) => listeners.forEach(f => { try { f(dir, list); } catch (err) { } }));
contextBridge.exposeInMainWorld("hlDesktop", {
  app: true,
  exportGame: (name, html) => ipcRenderer.invoke("hl:export:standalone", name, html),
  folder: {
    choose: opts => ipcRenderer.invoke("hl:folder:choose", opts),
    read: dir => ipcRenderer.invoke("hl:folder:read", dir),
    write: (dir, files, allPaths) => ipcRenderer.invoke("hl:folder:write", dir, files, allPaths),
    reveal: dir => ipcRenderer.invoke("hl:folder:reveal", dir),
    watch: dir => ipcRenderer.invoke("hl:folder:watch", dir),
    unwatch: dir => ipcRenderer.invoke("hl:folder:unwatch", dir),
    onChange: f => { listeners.add(f); return () => listeners.delete(f); },
  },
});
