/* The menus-and-buttons designer (editor only). Drag things on the picture; the game draws them with the same code. */
import { W, H, ANCHORS, ACTIONS, ANIMS, FONTS, TEMPLATES, widget, screen, emptyUI, drawWidget, mountWidgets, fillText, sizeHost } from "./ui.js";

const KEYS = [["", "None"], ["KeyP", "P"], ["Tab", "Tab"], ["KeyM", "M"], ["KeyI", "I"], ["KeyJ", "J"], ["KeyH", "H"]];

export function openUIDesigner(ctx) {
  const { S, h, commit, pickFile, readDataURL, uid } = ctx;
  const p = S.project; p.ui = p.ui || emptyUI(); const ui = p.ui;
  let selS = ui.screens[0] ? ui.screens[0].id : null, selW = null;
  const root = h("div", { class: "ud", role: "dialog", "aria-label": "Menus and buttons" });
  const sc = () => ui.screens.find(s => s.id === selS), wd = () => { const s = sc(); return s && s.widgets.find(w => w.id === selW); };
  const done = () => commit("ui");
  const close = () => { root.remove(); document.removeEventListener("keydown", esc, true); if (ctx.after) ctx.after(); };
  const esc = e => { if (e.key === "Escape" && !/INPUT|TEXTAREA|SELECT/.test((e.target || {}).tagName || "")) { e.stopPropagation(); close(); } };
  document.addEventListener("keydown", esc, true);

  const left = h("div", { class: "ud-left" }), mid = h("div", { class: "ud-mid" }), right = h("div", { class: "ud-right" });
  const stage = h("div", { class: "ud-stage" }), host = h("div", { class: "ud-host" }); stage.append(host); mid.append(stage, h("p", { class: "muted ud-note" }, "Drag things on the picture to move them. Text like {score} shows the value of a variable. Buttons can close this screen, open another, restart or leave the game without any code; to do more, use the event “the button Play is clicked” in Script or Flow."));
  root.append(h("div", { class: "ud-top" }, h("b", {}, "Menus and buttons"), h("span", { class: "muted" }, "Title screens, pause menus, health bars and more"), h("span", { class: "grow" }), h("button", { class: "btn primary", onclick: close }, "Done")), h("div", { class: "ud-body" }, left, mid, right));
  document.body.append(root);
  const fit = sizeHost(host);

  const imageUrl = id => (p.assets[id] && p.assets[id].data) || null;
  const sampleVal = k => k === "health" ? 100 : k === "score" ? 0 : k === "time" ? 0 : null;
  function drawStage() {
    host.innerHTML = ""; const s = sc(); if (!s) { host.append(h("div", { class: "ud-empty" }, "Add a screen on the left to begin.")); return; }
    mountWidgets(host, s.widgets, { image: imageUrl, asset: id => p.assets[id] }).forEach(({ w, d }) => {
      fillText(d, w, sampleVal); d.style.pointerEvents = "auto"; d.style.cursor = w.parent ? "pointer" : "move";
      if (w.type === "bar") { const f = d.querySelector(".ui-fill"); f.style.width = "70%"; d.querySelector(".ui-bt").textContent = (w.text ? w.text + " " : "") + "70"; }
      if (w.type === "slider") d._val.textContent = w.value; if (w.type === "toggle") { d._box.style.background = w.value ? w.fill : "#ffffff30"; d._knob.style.left = w.value ? "56%" : "6%"; } if (w.type === "list" && d._items[0]) d._items[0].classList.add("on"); if (w.type === "stack" && !d.children.length) { d.style.minWidth = "calc(120 * var(--u))"; d.style.minHeight = "calc(60 * var(--u))"; d.style.outline = "calc(1 * var(--u)) dashed #8d98aa"; }
      if (w.id === selW) d.style.outline = "calc(2 * var(--u)) solid #ffb02e";
      d.addEventListener("pointerdown", e => { e.preventDefault(); e.stopPropagation(); selW = w.id; drawStage(); buildRight(); buildLeft(); if (w.parent) return; const u = parseFloat(host.style.getPropertyValue("--u")) || 1, sx = e.clientX, sy = e.clientY, ox = w.x, oy = w.y; const mv = ev => { w.x = Math.round(ox + (ev.clientX - sx) / u); w.y = Math.round(oy + (ev.clientY - sy) / u); const el = host.querySelector('[data-wid="' + w.id + '"]'); if (el) { el.style.left = "calc(" + w.ax * 100 + "% + calc(" + w.x + " * var(--u)))"; el.style.top = "calc(" + w.ay * 100 + "% + calc(" + w.y + " * var(--u)))"; } }; const up = () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); done(); buildRight(); }; window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up); });
    });
    host.addEventListener("pointerdown", e => { if (e.target === host) { selW = null; drawStage(); buildRight(); buildLeft(); } }, { once: true });
  }
  function buildLeft() {
    left.innerHTML = ""; const s = sc();
    left.append(h("h4", {}, "Screens"));
    ui.screens.forEach(x => left.append(h("div", { class: "ud-row" + (x.id === selS ? " on" : ""), onclick: () => { selS = x.id; selW = null; refresh(); } }, h("span", {}, x.name), h("span", { class: "tag" }, x.mode === "hud" ? "always" : x.mode === "title" ? "start" : "hidden"), h("button", { class: "x", title: "Delete this screen", onclick: e => { e.stopPropagation(); if (!confirm("Delete the screen " + x.name + "?")) return; ui.screens = ui.screens.filter(y => y !== x); if (selS === x.id) selS = ui.screens[0] ? ui.screens[0].id : null; selW = null; done(); refresh(); } }, "✕"))));
    const add = h("select", { onchange: () => { const k = add.value; if (!k) return; const n = k === "blank" ? screen("Screen " + (ui.screens.length + 1), "manual") : TEMPLATES[k](); ui.screens.push(n); selS = n.id; selW = null; done(); refresh(); } }, h("option", { value: "" }, "+ Add a screen…"), h("option", { value: "title" }, "Title screen"), h("option", { value: "pause" }, "Pause menu"), h("option", { value: "over" }, "Game over"), h("option", { value: "hud" }, "In-game display (health, score)"), h("option", { value: "blank" }, "Empty screen"));
    left.append(add);
    if (s) {
      left.append(h("h4", {}, "On “" + s.name + "”"));
      s.widgets.forEach((w, i) => left.append(h("div", { class: "ud-row" + (w.id === selW ? " on" : ""), onclick: () => { selW = w.id; refresh(); } }, h("span", {}, w.name), h("span", { class: "tag" }, w.type), h("button", { class: "x", title: "Move up (drawn later, on top)", onclick: e => { e.stopPropagation(); if (i < s.widgets.length - 1) { s.widgets.splice(i + 1, 0, s.widgets.splice(i, 1)[0]); done(); refresh(); } } }, "↑"), h("button", { class: "x", title: "Delete", onclick: e => { e.stopPropagation(); s.widgets = s.widgets.filter(y => y !== w); if (selW === w.id) selW = null; done(); refresh(); } }, "✕"))));
      left.append(h("div", { class: "ud-add" }, ...[["text", "Text"], ["button", "Button"], ["panel", "Box"], ["bar", "Bar"], ["image", "Picture"], ["slider", "Slider"], ["toggle", "Switch"], ["input", "Text entry"], ["list", "List"], ["dropdown", "Dropdown"], ["stack", "Auto layout"]].map(([t, n]) => h("button", { class: "btn sm", onclick: () => { const w = widget(t); w.name = n + (s.widgets.filter(x => x.type === t).length || ""); s.widgets.push(w); selW = w.id; done(); refresh(); } }, "+ " + n))));
    }
  }
  const F = {
    text: (label, o, k, after) => { const i = h("input", { type: "text", value: o[k] == null ? "" : o[k] }); i.oninput = () => { o[k] = i.value; drawStage(); }; i.onchange = () => { done(); after && after(); }; return h("label", { class: "udf" }, h("span", {}, label), i); },
    area: (label, o, k) => { const i = h("textarea", { rows: 2 }); i.value = o[k] || ""; i.oninput = () => { o[k] = i.value; drawStage(); }; i.onchange = done; return h("label", { class: "udf" }, h("span", {}, label), i); },
    num: (label, o, k, min, max, step) => { const i = h("input", { type: "number", value: o[k], step: step || 1 }); if (min != null) i.min = min; if (max != null) i.max = max; i.oninput = () => { const v = parseFloat(i.value); if (!isNaN(v)) { o[k] = v; drawStage(); } }; i.onchange = done; return h("label", { class: "udf" }, h("span", {}, label), i); },
    color: (label, o, k, alpha) => { const v = (o[k] || "").slice(0, 7); const i = h("input", { type: "color", value: /^#[0-9a-f]{6}$/i.test(v) ? v : "#000000" }); const a = o[k] && o[k].length === 9 ? o[k].slice(7) : ""; i.oninput = () => { o[k] = i.value + (alpha ? (o[k] && o[k].length === 9 ? o[k].slice(7) : "") : ""); drawStage(); }; i.onchange = done; const clr = h("button", { class: "x", title: "No colour", onclick: () => { o[k] = ""; done(); drawStage(); buildRight(); } }, "∅"); return h("label", { class: "udf c2" }, h("span", {}, label), i, o[k] === "" ? h("em", {}, "none") : "", clr); },
    sel: (label, o, k, opts, after) => { const s = h("select", {}, opts.map(x => h("option", { value: x[0] }, x[1]))); s.value = o[k]; s.onchange = () => { o[k] = s.value; done(); drawStage(); after && after(); }; return h("label", { class: "udf" }, h("span", {}, label), s); },
    check: (label, o, k) => { const i = h("input", { type: "checkbox" }); i.checked = !!o[k]; i.onchange = () => { o[k] = i.checked; done(); drawStage(); }; return h("label", { class: "udf c" }, i, h("span", {}, label)); }
  };
  function buildRight() {
    right.innerHTML = ""; const s = sc(); if (!s) return; const w = wd();
    if (!w) {
      right.append(h("h4", {}, "Screen"), F.text("Name", s, "name", buildLeft),
        F.sel("When is it shown?", s, "mode", [["manual", "Hidden until opened (menus)"], ["title", "At the start; the game waits (title screen)"], ["hud", "Always, while playing (health, score)"]], buildLeft),
        F.check("The game waits while it is open", s, "pause"), F.sel("Open and close with the key", s, "key", KEYS), F.sel("How it appears", s, "anim", ANIMS), F.num("Speed (milliseconds)", s, "ms", 0, 2000, 10), h("p", { class: "muted" }, "Click something on the picture or in the list to change it."));
      return;
    }
    right.append(h("h4", {}, w.type[0].toUpperCase() + w.type.slice(1)), F.text("Name (scripts use it)", w, "name", buildLeft));
    if (w.type === "text") right.append(F.area("Words", w, "text"), F.num("Size", w, "size", 8, 300), F.color("Colour", w, "color"), F.check("Bold", w, "bold"), F.sel("Align", w, "align", [["left", "Left"], ["center", "Centre"], ["right", "Right"]]));
    if (w.type === "button") right.append(F.text("Words on it", w, "text"), F.num("Text size", w, "size", 8, 200), F.color("Text colour", w, "color"), F.color("Button colour", w, "bg", true), F.num("Round corners", w, "radius", 0, 200), F.sel("When clicked", w, "action", ACTIONS, buildRight), ...(w.action === "open" ? [F.sel("Screen to open", w, "target", [["", "(choose)"]].concat(ui.screens.filter(x => x !== s).map(x => [x.name, x.name])))] : []));
    if (w.type === "panel") right.append(F.color("Colour", w, "bg", true), F.color("Edge", w, "border", true), F.num("Round corners", w, "radius", 0, 400), F.num("See-through (1 = solid)", w, "opacity", 0, 1, 0.05));
    if (w.type === "bar") right.append((() => { const sl = h("select", {}, [["health", "The player's health"], ["score", "Score"], ["time", "Seconds played"], ["__v", "A variable of mine…"]].map(x => h("option", { value: x[0] }, x[1]))); sl.value = ["health", "score", "time"].includes(w.bind) ? w.bind : "__v"; sl.onchange = () => { w.bind = sl.value === "__v" ? "myVariable" : sl.value; done(); drawStage(); buildRight(); }; return h("label", { class: "udf" }, h("span", {}, "Shows"), sl); })(), ...(!["health", "score", "time"].includes(w.bind) ? [F.text("Variable name", w, "bind")] : []), F.num("Full at", w, "max", 1, 100000), F.text("Label", w, "text"), F.color("Fill", w, "fill"), F.color("Back", w, "bg", true), F.num("Round corners", w, "radius", 0, 100), F.num("Label size", w, "size", 8, 80));
    if (w.type === "image") right.append(h("button", { class: "btn", onclick: () => pickFile(".png,.jpg,.jpeg,.webp,.gif,.svg", async f => { const key = "ui" + uid(); p.assets[key] = { name: f.name, kind: "image", data: await readDataURL(f) }; w.image = key; done(); drawStage(); buildRight(); }) }, w.image ? "Change picture…" : "Choose a picture…"), F.sel("Fit", w, "fit", [["contain", "Whole picture"], ["cover", "Fill the box"], ["fill", "Stretch"]]), F.num("Round corners", w, "radius", 0, 400), F.num("See-through (1 = solid)", w, "opacity", 0, 1, 0.05));
    if (w.type === "slider") right.append(F.text("Words", w, "text"), F.text("Variable it sets", w, "bind"), F.num("Smallest", w, "min"), F.num("Biggest", w, "max"), F.num("Step", w, "step", 0.01), F.num("Starts at", w, "value"), F.color("Colour", w, "fill"), F.num("Text size", w, "size", 8, 200), F.color("Text colour", w, "color"));
    if (w.type === "toggle") right.append(F.text("Words", w, "text"), F.text("Variable it sets (true / false)", w, "bind"), F.check("Starts on", w, "value"), F.color("Colour when on", w, "fill"), F.num("Text size", w, "size", 8, 200), F.color("Text colour", w, "color"));
    if (w.type === "input") right.append(F.text("Hint inside", w, "text"), F.text("Variable it sets", w, "bind"), F.text("Starts with", w, "value"), F.color("Box colour", w, "bg", true), F.color("Edge", w, "border", true), F.num("Round corners", w, "radius", 0, 200), F.num("Text size", w, "size", 8, 200), F.color("Text colour", w, "color"));
    if (w.type === "list" || w.type === "dropdown") right.append(F.area("Choices (one per line)", w, "items"), F.text("Variable it sets", w, "bind"), ...(w.type === "dropdown" ? [F.text("Starts with", w, "value")] : [F.color("Chosen colour", w, "fill")]), F.color("Box colour", w, "bg", true), F.color("Edge", w, "border", true), F.num("Round corners", w, "radius", 0, 200), F.num("Text size", w, "size", 8, 200), F.color("Text colour", w, "color"));
    if (["text", "button", "slider", "toggle", "input", "list", "dropdown"].includes(w.type)) right.append(h("h4", {}, "Style"), F.sel("Font", w, "font", FONTS.concat(Object.keys(p.assets).filter(k => p.assets[k].kind === "font").map(k => ["asset:" + k, "File: " + p.assets[k].name]))), h("button", { class: "btn sm", onclick: () => pickFile(".ttf,.otf,.woff,.woff2", async f => { const key = "fnt" + uid(); p.assets[key] = { name: f.name, kind: "font", data: await readDataURL(f) }; w.font = "asset:" + key; done(); drawStage(); buildRight(); }) }, "Add a font file…"), F.color("Outline", w, "outline"), F.check("Soft shadow", w, "shadow"));
    if (w.type === "button") right.append(F.color("Colour under the mouse", w, "hover", true), F.sel("Click sound", w, "sound", [["none", "None"], ["click", "Click"], ["coin", "Coin"], ["jump", "Jump"], ["laser", "Laser"]]));
    if (w.type === "stack") right.append(F.sel("Lays out its items", w, "dir", [["column", "In a column (top to bottom)"], ["row", "In a row (left to right)"], ["grid", "In a grid"]], buildRight), ...(w.dir === "grid" ? [F.num("Columns", w, "cols", 1, 12)] : []), F.num("Space between", w, "gap", 0, 200), F.num("Space inside the edge", w, "pad", 0, 200), F.color("Colour", w, "bg", true), F.color("Edge", w, "border", true), F.num("Round corners", w, "radius", 0, 200), h("p", { class: "muted" }, "To put things in it, pick each item and choose this layout under “Put inside”."));
    { const stacks = s.widgets.filter(x => x.type === "stack" && x !== w); if (w.type !== "stack" || stacks.length) if (stacks.length) right.append(F.sel("Put inside", w, "parent", [["", "(nothing: place freely)"]].concat(stacks.map(x => [x.id, x.name])), () => { drawStage(); buildRight(); })); }
    right.append(h("h4", {}, "Place and size"), F.sel("Stuck to", { v: w.ax + "," + w.ay }, "v", ANCHORS, null), F.num("Across (px)", w, "x"), F.num("Down (px)", w, "y"));
    if (w.type !== "text") right.append(F.num("Width", w, "w", 0, 4000), F.num("Height", w, "h", 0, 4000)); else right.append(F.num("Width (0 = fits the words)", w, "w", 0, 4000));
    const anch = right.querySelectorAll("select"); const sel = Array.from(anch).find(x => Array.from(x.options).some(o => o.value === ".5,.5")); if (sel) { sel.value = w.ax + "," + w.ay; sel.value = sel.value || ".5,.5"; sel.onchange = () => { const [ax, ay] = sel.value.split(",").map(Number); w.ax = ax; w.ay = ay; done(); drawStage(); }; }
  }
  function refresh() { buildLeft(); drawStage(); buildRight(); fit(); }
  refresh();
}
