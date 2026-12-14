/* Play menus and buttons (the "UI"): screens made of text, buttons, pictures, boxes and bars.
   One drawing code is used by the designer in the editor and by the game, so what you design is what players see. */
export const W = 1280, H = 720;
export const uid = () => "w" + Math.random().toString(36).slice(2, 8);
export const ANCHORS = [["0,0", "Top left"], [".5,0", "Top"], ["1,0", "Top right"], ["0,.5", "Left"], [".5,.5", "Centre"], ["1,.5", "Right"], ["0,1", "Bottom left"], [".5,1", "Bottom"], ["1,1", "Bottom right"]];
export const ACTIONS = [["none", "Nothing (a script reacts)"], ["close", "Close this screen and play on"], ["open", "Open another screen"], ["save", "Save the game"], ["load", "Continue (load the saved game)"], ["restart", "Start the game again"], ["quit", "Leave the game"]];

export function widget(type, over) {
  const base = { id: uid(), type, name: type[0].toUpperCase() + type.slice(1), ax: 0.5, ay: 0.5, x: 0, y: 0, w: 0, h: 0, text: "", size: 28, color: "#ffffff", bg: "", border: "", radius: 10, align: "center", bold: false, bind: "", max: 100, fill: "#4ddc78", image: "", fit: "contain", action: "none", target: "", opacity: 1, parent: "", dir: "column", gap: 14, cols: 2, pad: 0, font: "system", outline: "", shadow: false, hover: "", sound: "click", min: 0, step: 1, value: "", items: "" };
  if (type === "text") Object.assign(base, { name: "Text", text: "Hello", size: 32 });
  if (type === "button") Object.assign(base, { name: "Button", text: "Play", w: 260, h: 64, bg: "#2f7bff", radius: 12, size: 26, bold: true, action: "close" });
  if (type === "panel") Object.assign(base, { name: "Box", w: 400, h: 300, bg: "#10151cd9", radius: 16, border: "#ffffff22" });
  if (type === "bar") Object.assign(base, { name: "Bar", w: 280, h: 18, bg: "#0009", radius: 9, bind: "health", max: 100, fill: "#4ddc78", size: 14, text: "" });
  if (type === "image") Object.assign(base, { name: "Picture", w: 200, h: 200, radius: 0 });
  if (type === "stack") Object.assign(base, { name: "Stack", dir: "column", gap: 14, cols: 2, pad: 0, w: 0, h: 0, radius: 0, items: "" });
  if (type === "slider") Object.assign(base, { name: "Slider", text: "Volume", w: 360, h: 40, bind: "volume", min: 0, max: 100, step: 1, value: 50, fill: "#2f7bff", size: 22 });
  if (type === "toggle") Object.assign(base, { name: "Toggle", text: "Music", w: 280, h: 44, bind: "music", value: true, fill: "#2f7bff", size: 24, align: "left" });
  if (type === "input") Object.assign(base, { name: "Input", text: "Type here…", w: 360, h: 52, bind: "playerName", bg: "#10151cd9", radius: 10, border: "#ffffff33", size: 24, value: "" });
  if (type === "list") Object.assign(base, { name: "List", items: "First choice\nSecond choice\nThird choice", w: 360, h: 220, bind: "choice", bg: "#10151cd9", radius: 12, border: "#ffffff22", size: 24, fill: "#2f7bff", align: "left" });
  if (type === "dropdown") Object.assign(base, { name: "Dropdown", items: "Low\nMedium\nHigh", w: 280, h: 48, bind: "quality", bg: "#10151cd9", radius: 10, border: "#ffffff33", size: 24, value: "Medium" });
  return Object.assign(base, over || {});
}
export function emptyUI() { return { screens: [] }; }
export function screen(name, mode, over) { return Object.assign({ id: uid(), name: name || "Screen", mode: mode || "manual", pause: false, key: "", anim: "fade", ms: 220, widgets: [] }, over || {}); }
export const ANIMS = [["none", "None"], ["fade", "Fade"], ["up", "Slide up"], ["down", "Slide down"], ["zoom", "Zoom in"]];
export const FONTS = [["system", "Clean (system)"], ["serif", "Serif"], ["mono", "Typewriter"], ["round", "Rounded"], ["display", "Heavy display"], ["hand", "Handwriting"]];
const FAM = { system: "system-ui,Segoe UI,Roboto,sans-serif", serif: "Georgia,Cambria,serif", mono: "ui-monospace,Menlo,Consolas,monospace", round: "ui-rounded,'Hiragino Maru Gothic ProN',Quicksand,system-ui,sans-serif", display: "Impact,'Arial Black',system-ui,sans-serif", hand: "'Segoe Print','Comic Sans MS',cursive" };
const loadedFonts = new Set();
export function fontCss(w, ctx) { const f = w.font || "system"; if (f.startsWith("asset:")) { const id = f.slice(6), a = ctx && ctx.asset && ctx.asset(id); if (a && !loadedFonts.has(id) && typeof FontFace !== "undefined") { loadedFonts.add(id); const ff = new FontFace("hlui" + id, "url(" + a.data + ")"); ff.load().then(x => { document.fonts.add(x); }).catch(() => {}); } return "hlui" + id + ",system-ui,sans-serif"; } return FAM[f] || FAM.system; }

/** ready-made screens */
export const TEMPLATES = {
  title: () => screen("Title", "title", { pause: true, widgets: [
    widget("panel", { name: "Backdrop", ax: 0.5, ay: 0.5, w: 1280, h: 720, bg: "#0b0f16e6", radius: 0, border: "" }),
    widget("text", { name: "GameTitle", text: "My Game", size: 84, bold: true, y: -130 }),
    widget("text", { name: "Subtitle", text: "A game made with Play", size: 26, y: -60, color: "#aab4c4" }),
    widget("button", { name: "PlayButton", text: "New game", y: 30, action: "close" }),
    widget("button", { name: "ContinueButton", text: "Continue", y: 105, bg: "#2a303a", action: "load" }),
    widget("button", { name: "QuitButton", text: "Quit", y: 180, bg: "#2a303a", action: "quit" })] }),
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

/** draw one widget; ctx: { image(id), asset(id) } */
export function drawWidget(w, ctx) {
  const e = document.createElement("div"); e.dataset.wid = w.id; e.dataset.type = w.type;
  const st = { position: "absolute", left: "calc(" + w.ax * 100 + "% + " + px(w.x) + ")", top: "calc(" + w.ay * 100 + "% + " + px(w.y) + ")", transform: "translate(" + -w.ax * 100 + "%," + -w.ay * 100 + "%)", boxSizing: "border-box", color: w.color, fontSize: px(w.size), fontWeight: w.bold ? "800" : "600", opacity: String(w.opacity == null ? 1 : w.opacity), lineHeight: "1.15", fontFamily: fontCss(w, ctx), textAlign: w.align || "center", whiteSpace: "pre-wrap", userSelect: "none" };
  st.width = w.w ? px(w.w) : "max-content"; if (w.h) st.height = px(w.h);
  if (w.bg && w.type !== "bar" && w.type !== "slider" && w.type !== "toggle") st.background = w.bg; if (w.radius) st.borderRadius = px(w.radius); if (w.border) st.border = "calc(2 * var(--u)) solid " + w.border;
  if (w.outline) st.webkitTextStroke = "calc(2 * var(--u)) " + w.outline; if (w.shadow) st.textShadow = "0 calc(2 * var(--u)) calc(8 * var(--u)) #000c";
  const base = "translate(" + -w.ax * 100 + "%," + -w.ay * 100 + "%)";
  if (w.type === "button") {
    Object.assign(st, { display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", pointerEvents: "auto", boxShadow: "0 calc(3 * var(--u)) calc(10 * var(--u)) #0006", transition: "filter .12s, transform .12s, background .12s" });
    e.className = "ui-btn ui-focus"; e.tabIndex = -1; const hov = w.hover;
    e.addEventListener("pointerenter", () => { e.style.filter = "brightness(1.2)"; if (hov) e.style.background = hov; }); e.addEventListener("pointerleave", () => { e.style.filter = ""; e.style.background = w.bg || ""; e.style.transform = base; });
    e.addEventListener("pointerdown", () => { e.style.transform = base + " scale(.96)"; }); e.addEventListener("pointerup", () => { e.style.transform = base; });
  }
  if (w.type === "bar") Object.assign(st, { background: w.bg || "#0009", overflow: "hidden" });
  if (w.type === "stack") Object.assign(st, w.dir === "grid" ? { display: "grid", gridTemplateColumns: "repeat(" + Math.max(1, w.cols | 0) + ", max-content)", gap: px(w.gap), padding: px(w.pad), pointerEvents: "none", justifyItems: "center", alignItems: "center" } : { display: "flex", flexDirection: w.dir === "row" ? "row" : "column", gap: px(w.gap), padding: px(w.pad), alignItems: "center", justifyContent: "center", pointerEvents: "none" });
  if (w.type === "slider" || w.type === "toggle" || w.type === "input" || w.type === "list" || w.type === "dropdown") Object.assign(st, { pointerEvents: "auto", display: "flex", alignItems: "center" });
  css(e, st);
  if (w.type === "bar") { const f = document.createElement("div"); f.className = "ui-fill"; css(f, { height: "100%", width: "100%", background: w.fill, transition: "width .15s" }); e.appendChild(f); const t = document.createElement("div"); t.className = "ui-bt"; css(t, { position: "absolute", left: "0", right: "0", top: "0", bottom: "0", display: "flex", alignItems: "center", justifyContent: "center", fontSize: px(Math.max(10, w.size)), textShadow: "0 1px 3px #000a" }); e.appendChild(t); }
  if (w.type === "image") { const url = ctx && ctx.image && ctx.image(w.image); if (url) { const im = document.createElement("img"); im.src = url; im.draggable = false; css(im, { width: "100%", height: "100%", objectFit: w.fit || "contain", borderRadius: "inherit", pointerEvents: "none" }); e.appendChild(im); } else { e.textContent = "picture"; css(e, { display: "flex", alignItems: "center", justifyContent: "center", background: "#ffffff18", color: "#aab" }); } }
  if (w.type === "text" || w.type === "button") { const t = document.createElement("span"); t.className = "ui-t"; t.style.pointerEvents = "none"; e.appendChild(t); e._text = t; }
  if (w.type === "slider") {
    const lab = document.createElement("span"); lab.className = "ui-t"; css(lab, { flex: "0 0 auto", marginRight: px(14), pointerEvents: "none" }); e._text = lab; const rng = document.createElement("input"); rng.type = "range"; rng.className = "ui-focus"; rng.min = w.min; rng.max = w.max; rng.step = w.step || 1; rng.value = w.value; css(rng, { flex: "1", minWidth: "0", accentColor: w.fill, height: px(24), cursor: "pointer" }); const val = document.createElement("span"); val.className = "ui-v"; css(val, { flex: "0 0 auto", marginLeft: px(12), minWidth: px(46), textAlign: "right", pointerEvents: "none" }); e.append(lab, rng, val); e._in = rng; e._val = val;
  }
  if (w.type === "toggle") {
    const box = document.createElement("div"); box.className = "ui-box"; css(box, { flex: "0 0 auto", width: px(w.h ? w.h * 1.7 : 76), height: px(w.h ? w.h * 0.8 : 36), borderRadius: px(40), background: "#ffffff30", position: "relative", transition: "background .15s", marginRight: px(16) }); const kn = document.createElement("div"); css(kn, { position: "absolute", top: "10%", left: "6%", width: "38%", aspectRatio: "1", height: "80%", borderRadius: "50%", background: "#fff", transition: "left .15s" }); box.appendChild(kn); const lab = document.createElement("span"); lab.className = "ui-t"; e._text = lab; e.append(box, lab); e._box = box; e._knob = kn; e.className = "ui-focus"; e.tabIndex = -1; e.style.cursor = "pointer";
  }
  if (w.type === "input") { const i = document.createElement("input"); i.type = "text"; i.placeholder = w.text || ""; i.className = "ui-focus"; css(i, { width: "100%", height: "100%", boxSizing: "border-box", background: "transparent", border: "0", outline: "0", color: "inherit", font: "inherit", padding: "0 " + px(14), borderRadius: "inherit", pointerEvents: "auto" }); e.appendChild(i); e._in = i; }
  if (w.type === "list") { e.style.flexDirection = "column"; e.style.alignItems = "stretch"; e.style.overflowY = "auto"; e.style.display = "flex"; e.className = "ui-focus"; e.tabIndex = -1; e._items = []; String(w.items || "").split("\n").filter(x => x.length).forEach((t, i) => { const r = document.createElement("div"); r.className = "ui-item"; r.textContent = t; css(r, { padding: px(10) + " " + px(16), cursor: "pointer", borderRadius: px(8), margin: px(3), flex: "0 0 auto" }); r.dataset.v = t; e.appendChild(r); e._items.push(r); }); }
  if (w.type === "dropdown") { const sel = document.createElement("select"); sel.className = "ui-focus"; css(sel, { width: "100%", height: "100%", background: "transparent", border: "0", outline: "0", color: "inherit", font: "inherit", padding: "0 " + px(12), borderRadius: "inherit", cursor: "pointer" }); String(w.items || "").split("\n").filter(x => x.length).forEach(t => { const o = document.createElement("option"); o.value = t; o.textContent = t; o.style.color = "#111"; sel.appendChild(o); }); e.appendChild(sel); e._in = sel; }
  return e;
}
/** put widgets on a screen element; widgets that name a stack as their parent sit inside it and are laid out by it */
export function mountWidgets(el, widgets, ctx) {
  const out = widgets.map(w => ({ w, d: drawWidget(w, ctx) })), byId = new Map(out.map(x => [x.w.id, x]));
  out.forEach(x => {
    const par = x.w.parent && byId.get(x.w.parent);
    if (par && par.w.type === "stack" && par !== x) { Object.assign(x.d.style, { position: "relative", left: "auto", top: "auto", transform: x.d.dataset.type === "button" ? "none" : "none" }); x.d.dataset.child = "1"; par.d.appendChild(x.d); }
    else el.appendChild(x.d);
  });
  return out;
}
export function fillText(e, w, get) { const t = e._text; if (t) { const s = String(w.text || "").replace(/\{(\w+)\}/g, (m, k) => { const v = get ? get(k) : null; return v == null ? m : v; }); if (t.textContent !== s) t.textContent = s; } }

export function sizeHost(host) {
  const fit = () => { const r = host.getBoundingClientRect(); host.style.setProperty("--u", Math.max(0.1, Math.min(r.width / W, r.height / H)) + "px"); };
  fit(); if (typeof ResizeObserver !== "undefined") { const ro = new ResizeObserver(fit); ro.observe(host); host._ro = ro; } return fit;
}

let styled = false;
function injectStyle() {
  if (styled || typeof document === "undefined") return; styled = true; const s = document.createElement("style");
  s.textContent = "@keyframes hlu-fade{from{opacity:0}to{opacity:1}}@keyframes hlu-up{from{opacity:0;transform:translateY(5%)}to{opacity:1;transform:none}}@keyframes hlu-down{from{opacity:0;transform:translateY(-5%)}to{opacity:1;transform:none}}@keyframes hlu-zoom{from{opacity:0;transform:scale(.9)}to{opacity:1;transform:none}}" +
    "@keyframes hlu-fade-o{to{opacity:0}}@keyframes hlu-up-o{to{opacity:0;transform:translateY(5%)}}@keyframes hlu-down-o{to{opacity:0;transform:translateY(-5%)}}@keyframes hlu-zoom-o{to{opacity:0;transform:scale(.9)}}" +
    ".ui-nav{outline:calc(3*var(--u)) solid #ffb02e !important;outline-offset:calc(2*var(--u))}.ui-item.on{background:var(--ui-fill,#2f7bff)}.ui-item:hover{background:#ffffff22}.ui-item.on:hover{background:var(--ui-fill,#2f7bff)}";
  document.head.appendChild(s);
}

/** the screens inside a running game */
export class GameUI {
  constructor(ui, host, hooks) {
    injectStyle(); this.ui = ui; this.hooks = hooks || {}; this.local = new Map(); this.root = document.createElement("div"); css(this.root, { position: "absolute", inset: "0", pointerEvents: "none", overflow: "hidden", zIndex: "5" });
    host.appendChild(this.root); sizeHost(this.root); this.items = new Map(); this.vis = new Map(); this.byName = new Map(); this.focus = null; this.padPrev = {};
    const ctx = { image: id => hooks.image && hooks.image(id), asset: id => hooks.asset && hooks.asset(id) };
    (ui.screens || []).forEach(sc => {
      const el = document.createElement("div"); css(el, { position: "absolute", inset: "0", display: "none", pointerEvents: "none" }); el.dataset.screen = sc.name;
      const ws = mountWidgets(el, sc.widgets, ctx); ws.forEach(({ w, d }) => { this.wire(sc, w, d); this.byName.set(String(w.name).toLowerCase(), { w, d }); });
      this.root.appendChild(el); this.items.set(sc.id, { sc, el, ws }); this.vis.set(sc.id, false);
      if (sc.mode === "title" || sc.mode === "hud") this.setVis(sc, true);
    });
    this.keys = (ui.screens || []).filter(s => s.key);
    this._kd = e => {
      if (e.repeat && !/Arrow/.test(e.code)) return; const tag = (e.target && e.target.tagName) || ""; if (/INPUT|TEXTAREA/.test(tag) && e.target.type === "text") return;
      const sc = this.keys.find(s => s.key === e.code); if (sc) { this.setVis(sc, !this.vis.get(sc.id)); return; }
      if (this.paused) { if (this.navKey(e.code)) { e.preventDefault(); e.stopPropagation(); } }
    };
    window.addEventListener("keydown", this._kd, true); this.refresh();
  }
  get(k) { if (this.local.has(k)) return this.local.get(k); return this.hooks.get ? this.hooks.get(k) : null; }
  set(k, v) { if (this.hooks.set && this.hooks.set(k, v)) return; this.local.set(k, v); }
  play(w) { const n = w.sound; if (n && n !== "none" && this.hooks.sound) this.hooks.sound(n); }
  wire(sc, w, d) {
    const h = this.hooks;
    if (w.type === "button") d.addEventListener("click", ev => { ev.stopPropagation(); this.play(w); this.press(sc, w); });
    if (w.type === "slider") { d._in.addEventListener("input", () => { const v = Number(d._in.value); this.set(w.bind, v); this.refresh(); }); d._in.addEventListener("change", () => { if (h.change) h.change(w.name); }); }
    if (w.type === "toggle") d.addEventListener("click", () => { this.play(w); { const g = this.get(w.bind); this.set(w.bind, !(g == null ? this.truthy(w.value) : this.truthy(g))); } this.refresh(); if (h.change) h.change(w.name); });
    if (w.type === "input") { d._in.addEventListener("input", () => { this.set(w.bind, d._in.value); }); d._in.addEventListener("change", () => { if (h.change) h.change(w.name); }); d._in.addEventListener("keydown", e => { e.stopPropagation(); if (e.key === "Enter") d._in.blur(); }); }
    if (w.type === "list") d._items.forEach((r, i) => r.addEventListener("click", () => { this.play(w); this.set(w.bind, r.dataset.v); this.set(w.bind + "Index", i + 1); this.refresh(); if (h.change) h.change(w.name); if (h.click) h.click(w.name); }));
    if (w.type === "dropdown") d._in.addEventListener("change", () => { this.play(w); this.set(w.bind, d._in.value); if (h.change) h.change(w.name); });
  }
  truthy(v) { return v === true || v === 1 || v === "true" || v === "yes" || v === "on"; }
  find(name) { const n = String(name || "").toLowerCase(); return (this.ui.screens || []).find(s => String(s.name).toLowerCase() === n); }
  setVis(sc, on) {
    if (!sc) return; const was = !!this.vis.get(sc.id); this.vis.set(sc.id, !!on); const it = this.items.get(sc.id), el = it.el;
    clearTimeout(it.t); const an = sc.anim && sc.anim !== "none" ? sc.anim : "", ms = Math.max(0, Math.min(2000, sc.ms == null ? 220 : sc.ms));
    if (on) { el.style.display = "block"; el.style.animation = an && !was ? "hlu-" + an + " " + ms + "ms ease-out both" : "none"; }
    else if (was) { if (an) { el.style.animation = "hlu-" + an + "-o " + ms + "ms ease-in both"; it.t = setTimeout(() => { if (!this.vis.get(sc.id)) el.style.display = "none"; }, ms); } else el.style.display = "none"; }
    if (on && sc.pause && document.pointerLockElement) document.exitPointerLock();
    if (this.hooks.changed) this.hooks.changed(); this.refresh(); if (on && sc.pause) this.autoFocus(sc);
  }
  show(name) { this.setVis(this.find(name), true); }
  hide(name) { this.setVis(this.find(name), false); }
  get paused() { for (const [id, v] of this.vis) { if (v && this.items.get(id).sc.pause) return true; } return false; }
  get blocking() { return this.paused; }
  press(sc, w) {
    const h = this.hooks; if (h.click) h.click(w.name);
    switch (w.action) { case "close": this.setVis(sc, false); break; case "open": this.setVis(sc, false); this.show(w.target); break; case "save": h.save && h.save(); break; case "load": h.load && h.load(); break; case "restart": h.restart && h.restart(); break; case "quit": h.quit && h.quit(); break; }
  }
  setText(name, text) { const r = this.byName.get(String(name).toLowerCase()); if (r) { r.w.text = String(text); this.refresh(); } }
  // ---- keyboard and gamepad navigation (when a menu that stops the game is open) ----
  navList() { const out = []; for (const [id, v] of this.vis) { if (!v) continue; const it = this.items.get(id); if (!it.sc.pause) continue; it.ws.forEach(x => { if (["button", "slider", "toggle", "input", "list", "dropdown"].includes(x.w.type)) out.push(x); }); } return out.sort((a, b) => (a.d.getBoundingClientRect().top - b.d.getBoundingClientRect().top) || (a.d.getBoundingClientRect().left - b.d.getBoundingClientRect().left)); }
  autoFocus() { const l = this.navList(); this.setFocus(l[0] || null); }
  setFocus(x) { if (this.focus) this.focus.d.classList.remove("ui-nav"); this.focus = x; if (x) x.d.classList.add("ui-nav"); }
  navKey(code) {
    const l = this.navList(); if (!l.length) return false; let i = l.indexOf(this.focus); if (i < 0) { this.setFocus(l[0]); return true; }
    if (code === "ArrowDown" || code === "Tab") { this.setFocus(l[(i + 1) % l.length]); return true; }
    if (code === "ArrowUp") { this.setFocus(l[(i - 1 + l.length) % l.length]); return true; }
    const f = this.focus, w = f.w;
    if (code === "ArrowLeft" || code === "ArrowRight") { const dir = code === "ArrowRight" ? 1 : -1;
      if (w.type === "slider") { const r = f.d._in; r.value = Math.max(Number(w.min), Math.min(Number(w.max), Number(r.value) + dir * (Number(w.step) || 1) * Math.max(1, (w.max - w.min) / 20))); r.dispatchEvent(new Event("input")); r.dispatchEvent(new Event("change")); return true; }
      if (w.type === "toggle") { f.d.click(); return true; }
      if (w.type === "dropdown") { const s = f.d._in; s.selectedIndex = (s.selectedIndex + dir + s.options.length) % s.options.length; s.dispatchEvent(new Event("change")); return true; }
      if (w.type === "list") { const it = f.d._items, cur = it.findIndex(x => x.classList.contains("on")), n = Math.max(0, Math.min(it.length - 1, (cur < 0 ? 0 : cur) + dir)); it[n] && it[n].click(); return true; } return false; }
    if (code === "Enter" || code === "Space" || code === "NumpadEnter") { if (w.type === "button" || w.type === "toggle") { f.d.click(); return true; } if (w.type === "input") { f.d._in.focus(); return true; } if (w.type === "dropdown") { f.d._in.focus(); return true; } return false; }
    return false;
  }
  pad() {
    if (!this.paused || typeof navigator === "undefined" || !navigator.getGamepads) return; const gp = Array.from(navigator.getGamepads() || []).find(g => g && g.connected); if (!gp) return;
    const down = (i, ax) => !!(gp.buttons[i] && gp.buttons[i].pressed) || (ax != null && Math.abs(gp.axes[ax[0]] || 0) > 0.6 && Math.sign(gp.axes[ax[0]]) === ax[1]);
    const map = { ArrowUp: down(12, [1, -1]), ArrowDown: down(13, [1, 1]), ArrowLeft: down(14, [0, -1]), ArrowRight: down(15, [0, 1]), Enter: down(0) };
    for (const k in map) { if (map[k] && !this.padPrev[k]) this.navKey(k); this.padPrev[k] = map[k]; }
  }
  refresh() {
    const get = k => this.get(k);
    this.items.forEach(it => { if (!this.vis.get(it.sc.id)) return; it.ws.forEach(({ w, d }) => {
      fillText(d, w, get);
      if (w.type === "button" && w.action === "load") { const has = this.hooks.hasSave ? this.hooks.hasSave() : false; d.style.opacity = has ? String(w.opacity == null ? 1 : w.opacity) : "0.35"; d.style.pointerEvents = has ? "auto" : "none"; }
      if (w.type === "bar") { let v = 0, m = Number(w.max) || 100; if (w.bind === "health") { const hp = this.hooks.health ? this.hooks.health() : null; if (hp) { v = hp[0]; m = hp[1] || m; } d.style.display = hp ? "" : "none"; } else { const g = get(w.bind); v = Number(g) || 0; } const f = Math.max(0, Math.min(1, v / m)); d.querySelector(".ui-fill").style.width = f * 100 + "%"; if (w.bind === "health") d.querySelector(".ui-fill").style.background = f < 0.3 ? "#ff4d4d" : w.fill; d.querySelector(".ui-bt").textContent = (w.text ? w.text + " " : "") + Math.round(v); }
      if (w.type === "slider" && document.activeElement !== d._in) { const g = get(w.bind); const v = g == null ? w.value : Number(g); if (Number(d._in.value) !== v) d._in.value = v; d._val.textContent = Math.round(Number(d._in.value) * 100) / 100; } else if (w.type === "slider") d._val.textContent = Math.round(Number(d._in.value) * 100) / 100;
      if (w.type === "toggle") { const g = get(w.bind), on = g == null ? this.truthy(w.value) : this.truthy(g); d._box.style.background = on ? w.fill : "#ffffff30"; d._knob.style.left = on ? "56%" : "6%"; }
      if (w.type === "input" && document.activeElement !== d._in) { const g = get(w.bind); const v = g == null ? (w.value || "") : String(g); if (d._in.value !== v) d._in.value = v; }
      if (w.type === "list") { const g = get(w.bind); d.style.setProperty("--ui-fill", w.fill); d._items.forEach(r => r.classList.toggle("on", g != null && String(g) === r.dataset.v)); }
      if (w.type === "dropdown" && document.activeElement !== d._in) { const g = get(w.bind); const v = g == null ? (w.value || "") : String(g); if (v && d._in.value !== v) d._in.value = v; }
    }); });
  }
  update() { this.pad(); this.refresh(); }
  dispose() { window.removeEventListener("keydown", this._kd, true); if (this.root._ro) this.root._ro.disconnect(); this.root.remove(); }
}
