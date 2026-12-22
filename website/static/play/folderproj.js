// Project folders in the desktop app: open a folder, save into it as you work, and reload when you edit its files in another program.
import * as PD from "./projdir.js";

export function installFolderProjects(S, H) {
  const FS = window.hlDesktop && window.hlDesktop.folder; if (!FS) return null;
  let saveTimer = null, reloadTimer = null;
  const toast = (m, ms) => H.toast(m, ms);
  const bind = (dir, files) => { unbind(); S.folder = { dir, files, mutedUntil: 0, broken: null, off: FS.onChange((d, list) => onChange(d, list)) }; FS.watch(dir); S.project.folderDir = undefined; label(); };
  function unbind() { if (S.folder) { S.folder.off && S.folder.off(); FS.unwatch(S.folder.dir); S.folder = null; } label(); }
  function label() { const e = document.getElementById("savestate"); if (e && S.folder) e.title = "Project folder: " + S.folder.dir; }
  const nameOf = d => String(d).split(/[\\/]/).filter(Boolean).pop();

  /** write what changed since the last save into the folder */
  async function save(now) {
    if (!S.folder || !S.project) return; if (S.folder.broken) return;
    clearTimeout(saveTimer);
    const go = async () => {
      const f = S.folder; if (!f) return; const files = PD.toFiles(H.strip(S.project)), d = PD.diff(f.files, files);
      if (!d.changed.length && !d.removed.length) return; const part = {}; d.changed.forEach(k => { part[k] = files[k]; });
      f.writing = true;
      try { await FS.write(f.dir, part, Object.keys(files)); f.files = files; H.setState("Saved in " + nameOf(f.dir)); } catch (e) { toast("Could not save to the project folder: " + e.message, 6000); } finally { f.writing = false; f.mutedUntil = Date.now() + 400; }
    };
    if (now) return go(); saveTimer = setTimeout(go, 500);
  }
  async function readProject(dir) { const files = await FS.read(dir); const p = PD.fromFiles(files); return { p: H.validate(p), files }; }

  async function openFolder() {
    if (!H.confirmLeave()) return;
    const dir = await FS.choose({ title: "Open a Play project folder" }); if (!dir) return;
    try { const { p, files } = await readProject(dir); if (!p.id) p.id = H.uid(); H.open(p); bind(dir, files); toast("Opened " + nameOf(dir) + ". Edit its files in any editor; Play reloads them.", 4500); }
    catch (e) { toast(e.message || "That folder could not be opened.", 7000); }
  }
  async function saveAsFolder() {
    if (!S.project) return; const dir = await FS.choose({ title: "Choose where to save the project folder (an empty folder is best)" }); if (!dir) return;
    const files = PD.toFiles(H.strip(S.project)); try { await FS.write(dir, files, Object.keys(files)); bind(dir, files); H.setState("Saved in " + nameOf(dir)); toast("Saved as a folder. Play keeps it up to date as you work.", 4500); } catch (e) { toast("Could not save: " + e.message, 6000); }
  }

  // ---- changes made outside Play
  function onChange(dir, list) {
    const f = S.folder; if (!f || dir !== f.dir) return;
    clearTimeout(reloadTimer); reloadTimer = setTimeout(reload, 250);
  }
  async function reload() {
    const f = S.folder; if (!f) return; if (f.writing) { reloadTimer = setTimeout(reload, 300); return; }
    let files; try { files = await FS.read(f.dir); } catch (e) { return; }
    const d = PD.diff(f.files, files); if (!d.changed.length && !d.removed.length) return;
    // only the script changed: the quick path, nothing else is rebuilt
    if (d.changed.concat(d.removed).every(k => /^logic\/[^/]+\.hum$/.test(k)) && S.project.logic) {
      f.files = files; const L = S.project.logic; L.script = String(files["logic/main.hum"] || ""); const mods = PD.scriptModules(files); if (mods.length) L.modules = mods; else delete L.modules; H.scriptChanged(); toast("Script files reloaded", 1800); return;
    }
    try {
      const p = PD.fromFiles(files); H.validate(p); p.id = p.id || S.project.id;
      const keep = H.viewState(); f.files = files; f.broken = null; H.open(p, keep); toast("Reloaded from the project folder (" + (d.changed.length + d.removed.length) + " files changed).", 2600);
    } catch (e) { f.broken = e.message; f.files = files; toast("The project folder has a problem: " + e.message + " Saving to the folder is paused until it is fixed.", 9000); }
  }
  S.folderSave = save; S.folderUnbind = unbind;
  return { openFolder, saveAsFolder, save, unbind, reveal: () => S.folder && FS.reveal(S.folder.dir), isBound: () => !!S.folder };
}
