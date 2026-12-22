/* HumanLang Play: the Console and debugger.
   One view, two homes: a drawer over the game while it plays (press the backtick key, ` ), and a tab in the Logic panel that shows the last run.
   It reads everything from logic.dbg (see logic.js): messages and errors, variables, profiler, breakpoints, tests. No game code in here. */

const el = (tag, a, ...kids) => {
  const e = document.createElement(tag);
  if (a) for (const k of Object.keys(a)) { const v = a[k]; if (k === "class") e.className = v; else if (k === "html") e.innerHTML = v; else if (k.startsWith("on")) e.addEventListener(k.slice(2), v); else if (v !== false && v != null) e.setAttribute(k, v === true ? "" : v); }
  kids.flat().forEach(c => { if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(String(c))); });
  return e;
};
const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

const CSS = `
.dbg{display:flex;flex-direction:column;min-height:0;height:100%;background:#12141a;color:#d9dde6;font:12.5px/1.45 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
.dbg-over{position:fixed;left:0;right:0;bottom:0;height:42vh;z-index:60;border-top:2px solid #3a4560;box-shadow:0 -8px 30px #0008;display:none}
body.playing .dbg-over.open{display:block}
.dbg .dh{display:flex;gap:6px;align-items:center;padding:5px 8px;background:#1a1d26;border-bottom:1px solid #2a2f3c;flex-wrap:wrap}
.dbg .dh button,.dbg .dt button{background:#262b38;color:#d9dde6;border:1px solid #384056;border-radius:5px;padding:3px 9px;font:inherit;cursor:pointer}
.dbg .dh button:hover{background:#313850}.dbg .dh button.on{background:#3b4a78;border-color:#6a8cff}
.dbg .dh .st{margin-left:auto;opacity:.85}.dbg .dh .st.brk{color:#ffd166;font-weight:700}
.dbg .dt{display:flex;gap:2px;padding:0 8px;background:#161922;border-bottom:1px solid #2a2f3c}
.dbg .dt button{border:0;border-bottom:2px solid transparent;border-radius:0;background:none;padding:5px 10px}.dbg .dt button.on{border-bottom-color:#6a8cff;color:#fff}
.dbg .db{flex:1;min-height:0;overflow:auto;padding:4px 8px}
.dbg .dl{display:flex;gap:8px;padding:1px 0;border-bottom:1px solid #1d2029;align-items:baseline}
.dbg .dl .t{opacity:.45;min-width:46px}.dbg .dl.warn{color:#ffd166}.dbg .dl.error{color:#ff7a7a}.dbg .dl.cmd{color:#8fb4ff}.dbg .dl.info{color:#d9dde6}
.dbg .dl .x{flex:1;white-space:pre-wrap;word-break:break-word}.dbg .dl .n{background:#38405a;border-radius:9px;padding:0 6px;font-size:11px}
.dbg .dl a{color:#8fb4ff;cursor:pointer;text-decoration:underline;white-space:nowrap}
.dbg table{border-collapse:collapse;width:100%}.dbg th,.dbg td{text-align:left;padding:2px 8px;border-bottom:1px solid #1d2029}.dbg th{opacity:.6;font-weight:600}
.dbg .cmdl{display:flex;border-top:1px solid #2a2f3c;background:#161922}.dbg .cmdl span{padding:6px 4px 6px 10px;color:#6a8cff}
.dbg .cmdl input{flex:1;background:none;border:0;color:#fff;font:inherit;padding:6px 8px;outline:0}
.dbg .pass{color:#7be08f}.dbg .fail{color:#ff7a7a}.dbg .muted{opacity:.6}.dbg pre.src{margin:6px 0;padding:6px;background:#0d0f14;border-radius:5px}
.dbg pre.src b{display:block;background:#4a3d12;color:#ffe08a;font-weight:400}
.sc-gut div{cursor:pointer}.sc-gut div.bp{background:radial-gradient(circle at 5px 50%,#e5484d 4px,transparent 5px);color:#fff}.sc-gut div.bad{color:#ff7a7a}
.sc-edwrap{display:flex;flex-direction:column;min-width:0;min-height:0}.sc-edwrap .sc-ed{flex:1;min-height:0}.sc-files{display:flex;gap:4px;padding:4px 6px;background:#0003;flex-wrap:wrap}.sc-files button{background:#262b38;color:#d9dde6;border:1px solid #384056;border-radius:5px;padding:2px 9px;cursor:pointer;font-size:12px}.sc-files button.on{background:#3b4a78;border-color:#6a8cff}
.dbg .bar{height:8px;background:#6a8cff;border-radius:4px;min-width:1px}
`;
const HELP = "Type a step and press Enter to run it right now, for example:  set score to 5  or  show message \"Hi\" for 2 seconds.\nType a value to see it:  score  or  length of enemies.\nOther commands:  clear   tests   pause   continue   step   help\nPress ` (the key under Esc) to open or close this window while the game plays.";

export function installDebugger(S, H) {
  if (!document.getElementById("dbg-css")) document.head.append(el("style", { id: "dbg-css" }, CSS));
  const live = () => S.stage && S.stage.logic || null;
  const dbgOf = () => { const L = live(); if (L) { S.lastDbg = L.dbg; S.lastLogic = L; } return S.lastDbg || null; };
  const views = [];

  function view(host, o) {
    o = o || {}; let tab = o.tab || "log", stick = true, hist = [], hi = 0, lastN = -1;
    const logBox = el("div", { class: "db" }), body = el("div", { class: "db" }), st = el("span", { class: "st" });
    const bPause = el("button", { type: "button", title: "Freeze the game (Pause)", onclick: () => { const L = live(); if (!L) return; L.dbg.state === "run" ? L.dbgPause() : L.dbgResume(false); draw(true); } });
    const bStep = el("button", { type: "button", title: "At a breakpoint: run to the next step. When paused: one frame.", onclick: () => { const L = live(); if (L) { L.dbgStepFrame(); draw(true); } } }, "Step");
    const bClear = el("button", { type: "button", onclick: () => { const d = dbgOf(); if (d) { d.log.length = 0; draw(true); } } }, "Clear");
    const head = el("div", { class: "dh" }, bPause, bStep, bClear, st);
    const tabsBar = el("div", { class: "dt" });
    const names = [["log", "Console"], ["vars", "Variables"], ["prof", "Profiler"], ["tests", "Tests"]];
    const tabBtns = names.map(([k, t]) => el("button", { type: "button", onclick: () => { tab = k; draw(true); } }, t));
    tabsBar.append(...tabBtns);
    const inp = el("input", { type: "text", placeholder: "Type a step or a value and press Enter (help for more)", "aria-label": "Console command", spellcheck: "false" });
    const cmd = el("div", { class: "cmdl" }, el("span", {}, "›"), inp);
    inp.addEventListener("keydown", e => {
      e.stopPropagation();
      if (e.key === "Enter") { const t = inp.value.trim(); if (t) { hist.push(t); hi = hist.length; inp.value = ""; run(t); } }
      else if (e.key === "ArrowUp") { if (hi > 0) inp.value = hist[--hi]; e.preventDefault(); }
      else if (e.key === "ArrowDown") { inp.value = hi < hist.length - 1 ? hist[++hi] : (hi = hist.length, ""); e.preventDefault(); }
      else if (e.key === "Escape" || e.key === "`") { if (o.onClose) o.onClose(); e.preventDefault(); }
    });
    logBox.addEventListener("scroll", () => { stick = logBox.scrollTop + logBox.clientHeight > logBox.scrollHeight - 24; });
    const root = el("div", { class: "dbg" }, head, tabsBar, logBox, body, cmd);

    function note(lvl, text) { const L = live(); if (L) L.note(lvl, text, { line: 0 }); else { const d = dbgOf(); if (d) d.log.push({ id: ++d.seq, key: "", lvl, text, line: 0, file: "", where: "", t: 0, count: 1 }); } }
    function run(t) {
      const L = live(), low = t.toLowerCase();
      if (low === "help") return note("info", HELP);
      if (low === "clear") { const d = dbgOf(); if (d) d.log.length = 0; return draw(true); }
      if (low === "tests") return H.runTests && H.runTests();
      if (low === "pause" && L) { L.dbgPause(); return draw(true); }
      if (low === "continue" && L) { L.dbgResume(false); return draw(true); }
      if (low === "step" && L) { L.dbgStepFrame(); return draw(true); }
      if (!L) { note("warn", "The game is not running. Press Play, then type here again."); return draw(true); }
      note("cmd", "› " + t);
      const HS = window.HLScript, names = H.names ? H.names() : [];
      let r = HS.compileScript("when the game starts\n    " + t, names);
      if (r.errors.length) { const r2 = HS.compileScript("when the game starts\n    log " + t, names); if (!r2.errors.length) r = r2; }
      if (r.errors.length || !r.ir.handlers.length) { note("error", r.errors.length ? r.errors[0].msg : "I did not understand that."); return draw(true); }
      const strip = list => (list || []).forEach(s => { delete s.line; strip(s.body); strip(s.then); strip(s.else); });
      strip(r.ir.handlers[0].body); L.runBody(r.ir.handlers[0].body, "console"); draw(true);
    }
    function srcAround(at) {
      const lg = S.project.logic || {}; const text = at.file ? ((lg.modules || []).find(m => m.name === at.file) || {}).text : lg.script;
      if (!text || !at.line) return null; const ls = text.split("\n"), a = Math.max(0, at.line - 4), b = Math.min(ls.length, at.line + 3);
      const pre = el("pre", { class: "src" }); for (let i = a; i < b; i++) { const row = String(i + 1).padStart(3) + "  " + ls[i]; pre.append(i + 1 === at.line ? el("b", {}, "▶" + row.slice(1)) : document.createTextNode(row + "\n")); } return pre;
    }
    function draw(force) {
      const d = dbgOf(), L = live();
      tabBtns.forEach((b, i) => b.classList.toggle("on", names[i][0] === tab));
      const state = d ? d.state : "run";
      bPause.textContent = state === "run" ? "Pause" : "Continue"; bPause.classList.toggle("on", state !== "run"); bPause.disabled = !L;
      bStep.disabled = !L || state === "run"; st.className = "st" + (state === "break" ? " brk" : "");
      st.textContent = !d ? "No game has run yet." : !L ? "Game stopped. This is the last run." : state === "break" ? "⏸ Paused at " + (L.where(d.at) || "a step") + (d.at && d.at.why ? " (" + d.at.why + ")" : "") : state === "frozen" ? "⏸ Paused" : "Running — logic " + d.frameMs.toFixed(2) + " ms per frame";
      logBox.style.display = tab === "log" ? "" : "none"; body.style.display = tab === "log" ? "none" : ""; cmd.style.display = tab === "log" ? "" : "none";
      if (!d) { if (tab === "log") { logBox.innerHTML = ""; logBox.append(el("div", { class: "muted" }, "Press Play. Messages, errors (with the line that caused them), log and assert lines from your Script show up here.")); } return; }
      const n = d.log.length + ":" + (d.log.length ? d.log[d.log.length - 1].id + "/" + d.log[d.log.length - 1].count : "") + ":" + (state === "break" ? d.at.line : "");
      if (tab === "log") {
        if (!force && n === lastN) return; lastN = n; logBox.innerHTML = "";
        if (state === "break" && d.at && d.at.line) { const pre = srcAround(d.at); if (pre) logBox.append(pre); }
        if (!d.log.length) logBox.append(el("div", { class: "muted" }, "Nothing yet. Use  log \"text\"  or  assert …  in your Script, or type a command below."));
        d.log.forEach(m => logBox.append(el("div", { class: "dl " + m.lvl }, el("span", { class: "t" }, Math.max(0, m.t).toFixed(1) + "s"), el("span", { class: "x" }, m.lvl === "error" ? "✖ " + m.text : m.lvl === "warn" ? "⚠ " + m.text : m.text), m.count > 1 ? el("span", { class: "n" }, "×" + m.count) : null,
          m.line ? el("a", { onclick: () => H.jump && H.jump(m.file, m.line) }, m.where) : null)));
        if (stick) logBox.scrollTop = logBox.scrollHeight;
        return;
      }
      body.innerHTML = "";
      if (tab === "vars") {
        const rows = L ? L.watch() : (S.lastLogic ? S.lastLogic.watch() : []);
        if (!rows.length) body.append(el("div", { class: "muted" }, "No variables yet. Use  set score to 0  in your Script."));
        else { const t = el("table", {}, el("tr", {}, el("th", {}, "Name"), el("th", {}, "Value"), el("th", {}, "Where"))); rows.forEach(r => t.append(el("tr", {}, el("td", {}, r.name), el("td", {}, r.value), el("td", { class: "muted" }, r.scope)))); body.append(t); }
        if (L) body.append(el("p", { class: "muted" }, "Change one from the Console:  set score to 10"));
      } else if (tab === "prof") {
        const rows = [...d.prof.values()].sort((a, b) => b.ms - a.ms).slice(0, 40), tot = rows.reduce((a, r) => a + r.ms, 0) || 1;
        const r0 = S.stage && S.stage.renderer && S.stage.renderer.info && S.stage.renderer.info.render;
        body.append(el("p", {}, "Logic per frame: ", el("b", {}, d.frameMs.toFixed(2) + " ms"), " (worst " + d.frameMax.toFixed(1) + " ms)" + (r0 ? " · draw calls " + r0.calls + " · triangles " + r0.triangles : "") + (L ? " · running blocks " + L.procs.length + " · moving things " + L.tweens.length : "")));
        if (!rows.length) body.append(el("div", { class: "muted" }, "Nothing has run yet."));
        else { const t = el("table", {}, el("tr", {}, el("th", {}, "Block"), el("th", {}, "Times run"), el("th", {}, "Total ms"), el("th", {}, "Average ms"), el("th", {}, "Worst ms"), el("th", {}, ""))); rows.forEach(r => t.append(el("tr", {}, el("td", {}, r.label), el("td", {}, r.calls), el("td", {}, r.ms.toFixed(2)), el("td", {}, (r.ms / r.calls).toFixed(3)), el("td", {}, r.max.toFixed(2)), el("td", { style: "width:25%" }, el("div", { class: "bar", style: "width:" + Math.round(100 * r.ms / tot) + "%" }))))); body.append(t); }
        body.append(el("button", { type: "button", onclick: () => { d.prof.clear(); d.frameMax = 0; draw(true); } }, "Reset numbers"));
      } else if (tab === "tests") {
        const T = d.tests, list = (S.project.logic && window.HLScript ? window.HLScript.compileLogic(S.project).ir.tests : []) || [];
        body.append(el("div", { class: "dh", style: "margin:-4px -8px 6px" }, el("button", { type: "button", onclick: () => H.runTests && H.runTests() }, "Run all tests"), el("span", { class: "muted" }, list.length ? list.length + " test" + (list.length === 1 ? "" : "s") + " in your Script. They run inside the running game, a bit faster than normal." : "Write one in your Script:   test \"name\"   then steps, then  assert …")));
        const rs = T ? T.results : list.map(t => ({ name: t.name, state: "", msg: "", line: t.line, file: t.file || "" }));
        rs.forEach(r => body.append(el("div", { class: "dl" }, el("span", { class: r.state === "pass" ? "pass" : r.state === "fail" ? "fail" : "muted" }, r.state === "pass" ? "✔" : r.state === "fail" ? "✘" : r.state === "running" ? "…" : "·"), el("span", { class: "x" }, r.name + (r.msg ? " — " + r.msg : "")), r.line ? el("a", { onclick: () => H.jump && H.jump(r.file, r.line) }, (r.file ? r.file + ".hum" : "Script") + " line " + r.line) : null)));
      }
    }
    host.append(root); const v = { draw, root, setTab: t => { tab = t; draw(true); }, focus: () => inp.focus() }; views.push(v); draw(true); return v;
  }

  // the drawer over the game
  const over = el("div", { class: "dbg-over", id: "dbg-over" }); document.body.append(over);
  let ov = null;
  const open = (on, tab) => {
    const want = on == null ? !over.classList.contains("open") : on;
    over.classList.toggle("open", want); if (want) { if (!ov) ov = view(over, { onClose: () => open(false) }); if (document.exitPointerLock) try { document.exitPointerLock(); } catch (e) { } if (tab) ov.setTab(tab); ov.draw(true); setTimeout(() => ov.focus(), 0); }
  };
  addEventListener("keydown", e => { if (e.code === "Backquote" && S.playing && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); e.stopPropagation(); open(); } }, true);
  setInterval(() => { dbgOf(); views.forEach(v => { if (v.root.isConnected && (v.root.offsetParent || v.root.getClientRects().length)) v.draw(false); }); }, 250);
  return { view, open, isOpen: () => over.classList.contains("open") };
}
