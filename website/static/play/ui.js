/* Play menus and buttons (the "UI"): screens made of text, buttons, pictures, boxes and bars.
   One drawing code is used by the designer in the editor and by the game, so what you design is what players see. */
export const W = 1280, H = 720;
export const uid = () => "w" + Math.random().toString(36).slice(2, 8);
export const ANCHORS = [["0,0", "Top left"], [".5,0", "Top"], ["1,0", "Top right"], ["0,.5", "Left"], [".5,.5", "Centre"], ["1,.5", "Right"], ["0,1", "Bottom left"], [".5,1", "Bottom"], ["1,1", "Bottom right"]];
export const ACTIONS = [["none", "Nothing (a script reacts)"], ["close", "Close this screen and play on"], ["open", "Open another screen"], ["restart", "Start the game again"], ["quit", "Leave the game"]];

export function widget(type, over) {
  const base = { id: uid(), type, name: type[0].toUpperCase() + type.slice(1), ax: 0.5, ay: 0.5, x: 0, y: 0, w: 0, h: 0, text: "", size: 28, color: "#ffffff", bg: "", border: "", radius: 10, align: "center", bold: false, bind: "", max: 100, fill: "#4ddc78", image: "", fit: "contain", action: "none", target: "", opacity: 1 };
  if (type === "text") Object.assign(base, { name: "Text", text: "Hello", size: 32 });
  if (type === "button") Object.assign(base, { name: "Button", text: "Play", w: 260, h: 64, bg: "#2f7bff", radius: 12, size: 26, bold: true, action: "close" });
  if (type === "panel") Object.assign(base, { name: "Box", w: 400, h: 300, bg: "#10151cd9", radius: 16, border: "#ffffff22" });
  if (type === "bar") Object.assign(base, { name: "Bar", w: 280, h: 18, bg: "#0009", radius: 9, bind: "health", max: 100, fill: "#4ddc78", size: 14, text: "" });
  if (type === "image") Object.assign(base, { name: "Picture", w: 200, h: 200, radius: 0 });
  return Object.assign(base, over || {});
}
export function emptyUI() { return { screens: [] }; }
export function screen(name, mode, over) { return Object.assign({ id: uid(), name: name || "Screen", mode: mode || "manual", pause: false, key: "", widgets: [] }, over || {}); }

/** ready-made screens */
export const TEMPLATES = {
  title: () => screen("Title", "title", { pause: true, widgets: [
    widget("panel", { name: "Backdrop", ax: 0.5, ay: 0.5, w: 1280, h: 720, bg: "#0b0f16e6", radius: 0, border: "" }),
    widget("text", { name: "GameTitle", text: "My Game", size: 84, bold: true, y: -130 }),
    widget("text", { name: "Subtitle", text: "A game made with Play", size: 26, y: -60, color: "#aab4c4" }),
    widget("button", { name: "PlayButton", text: "Play", y: 50, action: "close" }),
    widget("button", { name: "QuitButton", text: "Quit", y: 130, bg: "#2a303a", action: "quit" })] }),
  pause: () => screen("Pause", "manual", { pause: true, key: "KeyP", widgets: [
    widget("panel", { name: "Backdrop", w: 1280, h: 720, bg: "#000000a0", radius: 0, border: "" }),
    widget("text", { name: "PauseTitle", text: "Paused", size: 64, bold: true, y: -120 }),
    widget("button", { name: "ResumeButton", text: "Resume", y: -10, action: "close" }),
    widget("button", { name: "RestartButton", text: "Restart", y: 70, bg: "#2a303a", action: "restart" }),
    widget("button", { name: "QuitButton", text: "Quit", y: 150, bg: "#2a303a", action: "quit" }),
    widget("text", { name: "Hint", text: "Press P to resume", size: 18, ax: 0.5, ay: 1, y: -30, color: "#8d98aa" })] }),
  over: () => screen("Game over", "manual", { pause: true, widgets: [
    widget("panel", { name: "Backdrop", w: 1280, h: 720, bg: "#2a0000b0", radius: 0, border: "" }),
    widget("text", { name: "OverTitle", text: "Game over", size: 84, bold: true, y: -80, color: "#ff6b6b" }),
    widget("button", { name: "TryAgain", text: "Try again", y: 60, action: "restart" }),
    widget("button", { name: "QuitButton", text: "Quit", y: 140, bg: "#2a303a", action: "quit" })] }),
  hud: () => screen("HUD", "hud", { widgets: [
    widget("bar", { name: "HealthBar", ax: 0, ay: 1, x: 28, y: -28, w: 300, h: 20, bind: "health", text: "Health", fill: "#4ddc78" }),
    widget("text", { name: "ScoreText", ax: 1, ay: 0, x: -28, y: 22, text: "Score: {score}", size: 32, align: "right", bold: true })] })
};

const css = (el, o) => { Object.assign(el.style, o); return el; };
const px = n => "calc(" + n + " * var(--u))";

/** draw one widget; ctx: { image(id) -> url } */
export function drawWidget(w, ctx) {
  const e = document.createElement("div"); e.dataset.wid = w.id; e.dataset.type = w.type;
  const st = { position: "absolute", left: "calc(" + w.ax * 100 + "% + " + px(w.x) + ")", top: "calc(" + w.ay * 100 + "% + " + px(w.y) + ")", transform: "translate(" + -w.ax * 100 + "%," + -w.ay * 100 + "%)", boxSizing: "border-box", color: w.color, fontSize: px(w.size), fontWeight: w.bold ? "800" : "600", opacity: String(w.opacity == null ? 1 : w.opacity), lineHeight: "1.15", fontFamily: "system-ui,Segoe UI,Roboto,sans-serif", textAlign: w.align || "center", whiteSpace: "pre-wrap", userSelect: "none" };
  st.width = w.w ? px(w.w) : "max-content"; if (w.h) st.height = px(w.h);
  if (w.bg && w.type !== "bar") st.background = w.bg; if (w.radius) st.borderRadius = px(w.radius); if (w.border) st.border = "calc(2 * var(--u)) solid " + w.border;
  if (w.type === "button") Object.assign(st, { display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", pointerEvents: "auto", boxShadow: "0 calc(3 * var(--u)) calc(10 * var(--u)) #0006", transition: "filter .12s, transform .12s" });
  if (w.type === "bar") Object.assign(st, { background: w.bg || "#0009", overflow: "hidden" });
  css(e, st);
  if (w.type === "button") { e.className = "ui-btn"; e.addEventListener("pointerenter", () => { e.style.filter = "brightness(1.2)"; }); e.addEventListener("pointerleave", () => { e.style.filter = ""; e.style.transform = "translate(" + -w.ax * 100 + "%," + -w.ay * 100 + "%)"; }); e.addEventListener("pointerdown", () => { e.style.transform = "translate(" + -w.ax * 100 + "%," + -w.ay * 100 + "%) scale(.96)"; }); e.addEventListener("pointerup", () => { e.style.transform = "translate(" + -w.ax * 100 + "%," + -w.ay * 100 + "%)"; }); }
  if (w.type === "bar") { const f = document.createElement("div"); f.className = "ui-fill"; css(f, { height: "100%", width: "100%", background: w.fill, transition: "width .15s" }); e.appendChild(f); const t = document.createElement("div"); t.className = "ui-bt"; css(t, { position: "absolute", left: "0", right: "0", top: "0", bottom: "0", display: "flex", alignItems: "center", justifyContent: "center", fontSize: px(Math.max(10, w.size)), textShadow: "0 1px 3px #000a" }); e.appendChild(t); }
  if (w.type === "image") { const url = ctx && ctx.image && ctx.image(w.image); if (url) { const im = document.createElement("img"); im.src = url; im.draggable = false; css(im, { width: "100%", height: "100%", objectFit: w.fit || "contain", borderRadius: "inherit", pointerEvents: "none" }); e.appendChild(im); } else { e.textContent = "picture"; css(e, { display: "flex", alignItems: "center", justifyContent: "center", background: "#ffffff18", color: "#aab" }); } }
  if (w.type === "text" || w.type === "button") { const t = document.createElement("span"); t.className = "ui-t"; t.style.pointerEvents = "none"; e.appendChild(t); e._text = t; }
  return e;
}
export function fillText(e, w, get) { const t = e._text; if (t) { const s = String(w.text || "").replace(/\{(\w+)\}/g, (m, k) => { const v = get ? get(k) : null; return v == null ? m : v; }); if (t.textContent !== s) t.textContent = s; } }

export function sizeHost(host) {
  const fit = () => { const r = host.getBoundingClientRect(); host.style.setProperty("--u", Math.max(0.1, Math.min(r.width / W, r.height / H)) + "px"); };
  fit(); if (typeof ResizeObserver !== "undefined") { const ro = new ResizeObserver(fit); ro.observe(host); host._ro = ro; } return fit;
}

/** the screens inside a running game */
export class GameUI {
  constructor(ui, host, hooks) {
    this.ui = ui; this.hooks = hooks || {}; this.root = document.createElement("div"); css(this.root, { position: "absolute", inset: "0", pointerEvents: "none", overflow: "hidden", zIndex: "5" });
    host.appendChild(this.root); sizeHost(this.root); this.items = new Map(); this.vis = new Map(); this.byName = new Map();
    const ctx = { image: id => hooks.image && hooks.image(id) };
    (ui.screens || []).forEach(sc => {
      const el = document.createElement("div"); css(el, { position: "absolute", inset: "0", display: "none", pointerEvents: "none" }); el.dataset.screen = sc.name;
      const ws = sc.widgets.map(w => { const d = drawWidget(w, ctx); el.appendChild(d); if (w.type === "button") d.addEventListener("click", ev => { ev.stopPropagation(); this.press(sc, w); }); this.byName.set(String(w.name).toLowerCase(), { w, d }); return { w, d }; });
      this.root.appendChild(el); this.items.set(sc.id, { sc, el, ws }); this.vis.set(sc.id, false);
      if (sc.mode === "title" || sc.mode === "hud") this.setVis(sc, true);
    });
    this.keys = (ui.screens || []).filter(s => s.key);
    this._kd = e => { if (e.repeat) return; const sc = this.keys.find(s => s.key === e.code); if (sc) { this.setVis(sc, !this.vis.get(sc.id)); } };
    window.addEventListener("keydown", this._kd); this.refresh();
  }
  find(name) { const n = String(name || "").toLowerCase(); return (this.ui.screens || []).find(s => String(s.name).toLowerCase() === n); }
  setVis(sc, on) { if (!sc) return; this.vis.set(sc.id, !!on); const it = this.items.get(sc.id); it.el.style.display = on ? "block" : "none"; if (on && sc.pause && document.pointerLockElement) document.exitPointerLock(); if (this.hooks.changed) this.hooks.changed(); this.refresh(); }
  show(name) { this.setVis(this.find(name), true); }
  hide(name) { this.setVis(this.find(name), false); }
  get paused() { for (const [id, v] of this.vis) { if (v && this.items.get(id).sc.pause) return true; } return false; }
  get blocking() { return this.paused; }
  press(sc, w) {
    const h = this.hooks; if (h.click) h.click(w.name);
    switch (w.action) { case "close": this.setVis(sc, false); break; case "open": this.setVis(sc, false); this.show(w.target); break; case "restart": h.restart && h.restart(); break; case "quit": h.quit && h.quit(); break; }
  }
  setText(name, text) { const r = this.byName.get(String(name).toLowerCase()); if (r) { r.w.text = String(text); this.refresh(); } }
  refresh() {
    const get = k => this.hooks.get ? this.hooks.get(k) : null;
    this.items.forEach(it => { if (!this.vis.get(it.sc.id)) return; it.ws.forEach(({ w, d }) => {
      fillText(d, w, get);
      if (w.type === "bar") { let v = 0, m = Number(w.max) || 100; if (w.bind === "health") { const hp = this.hooks.health ? this.hooks.health() : null; if (hp) { v = hp[0]; m = hp[1] || m; } d.style.display = hp ? "" : "none"; } else { const g = get(w.bind); v = Number(g) || 0; } const f = Math.max(0, Math.min(1, v / m)); d.querySelector(".ui-fill").style.width = f * 100 + "%"; if (w.bind === "health") d.querySelector(".ui-fill").style.background = f < 0.3 ? "#ff4d4d" : w.fill; d.querySelector(".ui-bt").textContent = (w.text ? w.text + " " : "") + Math.round(v); }
    }); });
  }
  update() { this.refresh(); }
  dispose() { window.removeEventListener("keydown", this._kd); if (this.root._ro) this.root._ro.disconnect(); this.root.remove(); }
}
