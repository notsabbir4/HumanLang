// Tells the page it is running inside the desktop app (so it hides the "download the app" box).
const { contextBridge } = require("electron");
contextBridge.exposeInMainWorld("hlDesktop", true);
