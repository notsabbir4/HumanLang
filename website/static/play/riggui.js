/* HumanLang Play: the panels for rigging a model (your own skeleton) and a car (easy: pick wheels; independent: your own bones).
   installRigUI(S, H) gives { skeletonSection(o), carSection(o) } for the Rig tab. See modelrig.js and carrig.js for what they make. */
import * as SkeletonUtils from "three/addons/utils/SkeletonUtils.js";
import { partInfo, applySplit, uniqueName, removeBone, renameBone, mirrorBone, bindNearest } from "./modelrig.js";
import { humanoid, chain, presetClip } from "./rigtools.js";
import { WHEELS, WHEEL_NAMES, guessRoles, guessFront, autoCar, ownCar, carRigReady } from "./carrig.js";

const FRONTS = [["+Z", [0, 1]], ["-Z", [0, -1]], ["+X", [1, 0]], ["-X", [-1, 0]]];
const D = Math.PI / 180;

export function installRigUI(S, H) {
  const { h, sect, numField, selField, checkField, toast, commit, refreshInspector } = H;
  const infoCache = new Map();
  /** the parts of the model with their sizes (in the model's own space), after the cuts the skeleton asks for */
  async function infosOf(o) {
    const key = o.asset + "|" + JSON.stringify((o.skel && o.skel.split) || []) + "|" + JSON.stringify((o.carDraft && o.carDraft.split) || []); if (infoCache.has(key)) return infoCache.get(key);
    const m = await S.stage.loadModel(o.asset), sc = SkeletonUtils.clone(m.scene); applySplit(sc, ((o.carDraft && o.carDraft.split) || []).concat((o.skel && o.skel.split) || []));
    const out = partInfo(sc); infoCache.set(key, out); return out;
  }
  const rebuild = (o, tag) => { S.stage.sync(); commit(tag || "skel"); };
  const mark = (o, name) => { S.selBone = name; S.stage.markBone(o.id, name); };

  // ---- "click in the 3D view" for picking a part, or a spot for a bone's head or tail
  let pickTimer = null, pickState = null;
  function pickInView(o, kind, done) {
    stopPick(); pickState = { kind, done, o };
    const dom = S.stage.renderer.domElement; dom.style.cursor = "crosshair";
    toast(kind === "part" ? "Click the part you mean in the 3D view. (Esc cancels)" : "Click on the model where the " + kind + " goes. (Esc cancels)", 6000);
    const down = ev => { if (ev.button !== 0) return; ev.stopImmediatePropagation(); ev.preventDefault(); const r = S.stage.pickModelPart(o.id, ev.clientX, ev.clientY); stopPick(); if (!r) { toast("Nothing there. Click on the model."); return; } done(r); };
    const key = ev => { if (ev.key === "Escape") stopPick(); };
    dom.addEventListener("pointerdown", down, true); window.addEventListener("keydown", key, true); pickState.off = () => { dom.removeEventListener("pointerdown", down, true); window.removeEventListener("keydown", key, true); dom.style.cursor = ""; };
  }
  function stopPick() { if (pickState) { pickState.off(); pickState = null; } }
  const unturn = (o, p) => { const y = -((o.skel && o.skel.yaw) || 0) * D, c = Math.cos(y), s = Math.sin(y); return [p[0] * c + p[2] * s, p[1], -p[0] * s + p[2] * c]; };

  const r3 = v => Math.round(v * 1000) / 1000;
  const btn = (label, fn, cls, title) => h("button", { class: "btn" + (cls ? " " + cls : ""), title: title || "", onclick: fn }, label);
  const skelOf = o => { if (!o.skel) o.skel = { bones: [], bind: {}, split: [], yaw: 0, clips: [], rev: 1 }; return o.skel; };

  // ======================================================================== your own skeleton
  function skeletonSection(o) {
    const sk = o.skel, has = sk && sk.bones && sk.bones.length, box = h("div", {});
    const body = sect("Skeleton (your own rig)", h("p", { class: "muted" }, "Give any model bones: a character, a creature, a machine. Make bones, say which part follows which bone, then pose and animate them in this tab. Nothing here changes the model's own file."), box);
    const fill = async () => {
      box.innerHTML = ""; const infos = await infosOf(o); if (!box.isConnected) return;
      // ---- quick starts
      const lo = [1e30, 1e30, 1e30], hi = [-1e30, -1e30, -1e30]; infos.forEach(p => { for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], p.min[i]); hi[i] = Math.max(hi[i], p.max[i]); } });
      const fake = { v: lo.concat(hi) }, start = bones => { const s = skelOf(o); s.bones = bones; s.bind = {}; s.rev++; bindAutoAll(o, s); rebuild(o); refreshInspector(); };
      if (!has) {
        box.append(h("div", { class: "row" }, btn("Person skeleton", () => start(humanoid(fake, "T")), "primary", "A standing person facing +Z, fitted to the model's size"), btn("Person (arms down)", () => start(humanoid(fake, "down"))),
          btn("Chain (tail, rope, spine)", () => { const n = parseInt(prompt("How many bones?", "5"), 10) || 5; start(chain([(lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2], [(lo[0] + hi[0]) / 2, hi[1], (lo[2] + hi[2]) / 2], Math.max(1, Math.min(40, n)), "Bone")); }),
          btn("One bone", () => start([{ name: "Bone", parent: -1, head: [(lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2], tail: [(lo[0] + hi[0]) / 2, lo[1] + (hi[1] - lo[1]) * 0.3, (lo[2] + hi[2]) / 2] }]))));
        box.append(h("p", { class: "muted" }, "Start with a ready skeleton fitted to the model, or one bone, then move, add and rename bones. Click on the model to place a bone's ends."));
        return;
      }
      // ---- the bones
      const sel = sk.bones.find(b => b.name === S.selBone) || sk.bones[0]; if (sel && S.selBone !== sel.name) mark(o, sel.name);
      const list = h("div", { class: "bone-list", style: "max-height:180px;overflow:auto;border:1px solid #8883;border-radius:6px;padding:2px" });
      const depth = b => { let d = 0, p = b; while (p && p.parent >= 0) { d++; p = sk.bones[p.parent]; } return d; };
      sk.bones.forEach(b => list.append(h("div", { class: "row2", style: "padding:2px 4px;border-radius:4px;cursor:pointer;" + (b === sel ? "background:#ffb02e33;" : ""), onclick: () => { mark(o, b.name); refreshInspector(); } }, h("span", { style: "padding-left:" + depth(b) * 12 + "px;flex:1" }, "\u25CF " + b.name))));
      box.append(h("b", {}, sk.bones.length + " bones"), list);
      if (sel) {
        const nameIn = h("input", { type: "text", value: sel.name, maxlength: 30, "aria-label": "Bone name" }); nameIn.onchange = () => { const v = nameIn.value.trim(); if (!v || sk.bones.some(b => b !== sel && b.name === v)) { nameIn.value = sel.name; toast("Pick a name that no other bone has."); return; } renameBone(sk, sel.name, v); mark(o, v); rebuild(o); refreshInspector(); };
        const par = h("select", { "aria-label": "Parent bone" }, [h("option", { value: -1 }, "(no parent)")].concat(sk.bones.map((b, i) => b === sel || isUnder(sk, i, sk.bones.indexOf(sel)) ? null : h("option", { value: i }, b.name)).filter(Boolean))); par.value = sel.parent; par.onchange = () => { sel.parent = +par.value; sk.rev++; rebuild(o); };
        const xyz = (label, arr) => h("div", { class: "row2" }, h("span", { style: "width:44px" }, label), ...[0, 1, 2].map(i => { const inp = h("input", { type: "number", step: 0.01, value: r3(arr[i]), style: "width:64px", "aria-label": label + " " + "xyz"[i] }); inp.onchange = () => { arr[i] = parseFloat(inp.value) || 0; sk.rev++; rebuild(o); }; return inp; }));
        box.append(h("div", { class: "row2" }, h("span", {}, "Name"), nameIn), h("div", { class: "row2" }, h("span", {}, "Parent"), par), xyz("Head", sel.head), xyz("Tail", sel.tail),
          h("div", { class: "row" }, btn("Pick head in the view", () => pickInView(o, "head", r => { sel.head = unturn(o, r.point).map(r3); sk.rev++; rebuild(o); refreshInspector(); })), btn("Pick tail in the view", () => pickInView(o, "tail", r => { sel.tail = unturn(o, r.point).map(r3); sk.rev++; rebuild(o); refreshInspector(); }))),
          h("div", { class: "row" }, btn("Add a bone after this one", () => { const len = Math.hypot(sel.tail[0] - sel.head[0], sel.tail[1] - sel.head[1], sel.tail[2] - sel.head[2]) || 0.2, d = [(sel.tail[0] - sel.head[0]) / len, (sel.tail[1] - sel.head[1]) / len, (sel.tail[2] - sel.head[2]) / len]; const nb = { name: uniqueName(sk.bones, "Bone"), parent: sk.bones.indexOf(sel), head: sel.tail.slice(), tail: sel.tail.map((v, i) => r3(v + d[i] * len * 0.8)) }; sk.bones.push(nb); sk.rev++; mark(o, nb.name); rebuild(o); refreshInspector(); }, "primary"),
            btn("Mirror (left/right)", () => { const nb = mirrorBone(sk, sel.name); if (nb) { mark(o, nb.name); rebuild(o); refreshInspector(); } }, "", "A copy on the other side of the model (x flipped). Names ending _L or _R swap."),
            btn("Delete bone", () => { removeBone(sk, sel.name); S.selBone = null; rebuild(o); refreshInspector(); }, "", "Deletes this bone and the bones under it")));
      }
      // ---- which part follows which bone
      const names = sk.bones.map(b => b.name), partsBox = h("div", {});
      infos.forEach(p => {
        const cur = sk.bind[p.name] == null ? "auto" : sk.bind[p.name], isSel = S.rigPartSel === p.name;
        const s = h("select", { "aria-label": "Binding of " + p.name }, [h("option", { value: "auto" }, "Smooth between bones"), h("option", { value: "none" }, "Not bound (stays)")].concat(names.map(n => h("option", { value: n }, "Follows " + n)))); s.value = names.includes(cur) || cur === "auto" || cur === "none" ? cur : "auto"; s.onchange = () => { sk.bind[p.name] = s.value; sk.rev++; rebuild(o); };
        const row = h("div", { class: "row2", style: "padding:2px 0;" + (isSel ? "background:#ffb02e33;border-radius:4px;" : ""), onpointerenter: () => S.stage.tintPart(o.id, p.name, true), onpointerleave: () => S.stage.tintPart(o.id, p.name, false) },
          h("span", { style: "flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis", title: p.name + " (" + p.verts + " points)" }, p.name), s);
        partsBox.append(row);
      });
      box.append(sect("Parts and bones", h("p", { class: "muted" }, "Point at a part to see it lit in the view. Hard parts (a wheel, an arm plate) should follow one bone. Soft parts (a body, a sleeve) can be smoothed between bones."),
        h("div", { class: "row" }, btn("Pick a part in the view", () => pickInView(o, "part", r => { S.rigPartSel = r.part; refreshInspector(); toast("Part: " + r.part); })), btn("Each part follows its nearest bone", () => { bindNearest(sk, infos); rebuild(o); refreshInspector(); }), btn("Smooth everything", () => { sk.bind = {}; sk.rev++; rebuild(o); refreshInspector(); })),
        partsBox));
      if (S.rigPartSel) { const p = infos.find(x => x.name === S.rigPartSel); if (p) { const cut = (sk.split || []).includes(p.name); box.append(h("div", { class: "row" }, h("span", { class: "muted" }, "Picked: " + p.name), btn(cut ? "Glue the pieces back" : "Cut into loose pieces", () => { sk.split = sk.split || []; if (cut) sk.split = sk.split.filter(x => x !== p.name); else sk.split.push(p.name); sk.rev++; S.rigPartSel = null; rebuild(o); refreshInspector(); }, "", "For a part that is really several things in one mesh (four wheels in one object)"))); } }
      // ---- animation clips for this skeleton
      box.append(clipsSection(o, sk));
      box.append(h("div", { class: "row" }, btn("Remove the skeleton", () => { if (!confirm("Remove the skeleton from this model? The model stays as it was.")) return; delete o.skel; delete o.carRig; S.selBone = null; rebuild(o); refreshInspector(); })));
    };
    fill(); return body;
  }
  const isUnder = (sk, i, anc) => { let p = sk.bones[i]; for (let k = 0; k < 100 && p; k++) { if (p.parent === anc) return true; p = p.parent >= 0 ? sk.bones[p.parent] : null; } return false; };
  function bindAutoAll(o, sk) { sk.bind = {}; }

  function clipsSection(o, sk) {
    sk.clips = sk.clips || []; const isPerson = sk.bones.some(b => b.name === "UpperLeg_L");
    const rows = sk.clips.map((c, ci) => {
      const keys = (c.keys || []).slice().sort((a, b) => a.t - b.t);
      return h("div", { class: "pbr-row", style: "border:1px solid #8883;border-radius:6px;padding:4px;margin:4px 0" },
        h("div", { class: "row2" }, h("input", { type: "text", value: c.name, maxlength: 24, onchange: e => { c.name = e.target.value.trim() || c.name; sk.rev++; rebuild(o); refreshInspector(); } }), numField("Seconds", () => c.duration || 1, v => { c.duration = Math.max(0.1, v); sk.rev++; rebuild(o); }, { step: 0.1, min: 0.1, max: 60 }), checkField("Repeat", () => c.loop !== false, v => { c.loop = v; sk.rev++; rebuild(o); }), btn("\u00D7", () => { sk.clips.splice(ci, 1); sk.rev++; rebuild(o); refreshInspector(); }, "", "Delete clip")),
        h("div", { class: "muted" }, keys.length ? "Keys at: " + keys.map(k => r3(k.t) + "s").join(", ") : "No keys yet."),
        h("div", { class: "row" }, (() => { const t = h("input", { type: "number", step: 0.1, min: 0, value: S.clipT == null ? 0 : S.clipT, style: "width:70px", "aria-label": "Time in seconds" }); t.onchange = () => { S.clipT = parseFloat(t.value) || 0; }; return t; })(),
          btn("Key the pose now", () => { const t = S.clipT || 0; c.keys = (c.keys || []).filter(k => Math.abs(k.t - t) > 1e-6); c.keys.push({ t, pose: JSON.parse(JSON.stringify(o.pose || {})) }); c.duration = Math.max(c.duration || 0, t); sk.rev++; rebuild(o); refreshInspector(); toast("Keyed at " + t + "s. Pose the bones below, change the time, key again."); }, "primary", "Saves the pose you made with the bone sliders below at this time"),
          btn("Clear keys", () => { c.keys = []; sk.rev++; rebuild(o); refreshInspector(); })));
    });
    return sect("Animation clips of this skeleton", h("p", { class: "muted" }, "Pose the bones with the sliders below, set a time, press Key the pose now. Then play the clip from the list at the top of this tab."),
      ...rows,
      h("div", { class: "row" }, btn("New clip", () => { sk.clips.push({ name: uniqueClip(sk, "clip"), duration: 1, loop: true, keys: [] }); sk.rev++; rebuild(o); refreshInspector(); }, "primary"),
        ...(isPerson ? ["idle", "walk", "run", "wave", "jump"].map(k => btn("+ " + k, () => { const c = presetClip(k, sk.bones); c.name = uniqueClip(sk, c.name); sk.clips.push(c); sk.rev++; rebuild(o); refreshInspector(); }, "", "A ready-made " + k + " for the person skeleton")) : [])));
  }
  const uniqueClip = (sk, base) => { let n = base, i = 2; while ((sk.clips || []).some(c => c.name === n)) n = base + i++; return n; };

  // ======================================================================== car rig
  function setVehicle(o) { if (!o.behaviour || o.behaviour.kind !== "vehicle") o.behaviour = Object.assign({}, o.behaviour || {}, { kind: "vehicle", style: "car", speed: (o.behaviour && o.behaviour.speed) || 90, distance: 3, axis: "x", value: 1 }); }
  function testBones(o) {
    const cr = o.carRig; if (!cr) return null; const root = S.stage.modelRoot(o.id); if (!root) return null; const get = n => n && root.getObjectByName(n);
    return { cr, root, get };
  }
  function testSliders(o) {
    const t = testBones(o); if (!t) return null; const { cr, get } = t; const spin = Object.assign({ v: 0 }, S.carTest || {}), set = () => { S.carTest = spin; WHEELS.forEach(k => { const m = cr.wheels[k]; if (!m) return; const st = get(m.steer), sp = get(m.spin); if (!st && !sp) return; const same = !sp || sp === st; (st || sp).rotation.order = "YXZ"; if (same) (st || sp).rotation.x = (spin.spin || 0) * D; else sp.rotation.x = (spin.spin || 0) * D; if (k[0] === "F" && st) st.rotation.y = (spin.steer || 0) * 30 * D; }); const bg = get(cr.body); if (bg) { bg.rotation.x = (spin.pitch || 0) * D; bg.rotation.z = (spin.roll || 0) * D; } S.stage.dirty = true; };
    const mk = (label, key, min, max) => { const inp = h("input", { type: "range", min, max, step: 0.5, value: spin[key] || 0, "aria-label": label }); inp.oninput = () => { spin[key] = +inp.value; set(); }; return h("label", { class: "f" }, h("span", {}, label), inp); };
    return h("div", {}, h("p", { class: "muted" }, "Try the rig here. Nothing is saved from these sliders."), mk("Steer", "steer", -1, 1), mk("Wheels turn (degrees)", "spin", 0, 360), mk("Body nose up/down", "pitch", -6, 6), mk("Body lean", "roll", -6, 6),
      btn("Reset", () => { S.carTest = {}; set(); refreshInspector(); }));
  }

  function carSection(o) {
    const box = h("div", {}), tab = S.carTab || (o.carRig && !o.carRig.auto ? "own" : "easy");
    const body = sect("Car rig", h("p", { class: "muted" }, "Make a model of a car drive like the cars in Play: wheels turn and steer, the body leans and dips. Easy: say which parts are the wheels and Play builds the rig. Independent: build the bones yourself and say which is which."),
      h("div", { class: "row" }, btn("Easy (auto rig)", () => { S.carTab = "easy"; refreshInspector(); }, tab === "easy" ? "primary" : ""), btn("Independent (my own bones)", () => { S.carTab = "own"; refreshInspector(); }, tab === "own" ? "primary" : "")), box);
    (tab === "easy" ? easy : own)(o, box); return body;
  }

  async function easy(o, box) {
    box.append(h("p", { class: "muted" }, "Loading the parts…")); const infos = await infosOf(o); if (!box.isConnected) return; box.innerHTML = "";
    const d = o.carDraft = o.carDraft || {}; d.roles = d.roles || {}; const guess = guessRoles(infos); infos.forEach(p => { if (d.roles[p.name] == null) d.roles[p.name] = guess[p.name]; });
    if (!d.front) d.front = guessFront(infos, d.roles);
    const frontKey = FRONTS.find(f => f[1][0] === d.front[0] && f[1][1] === d.front[1]); const frontSel = h("select", { "aria-label": "Front of the car" }, FRONTS.map(f => h("option", { value: f[0] }, "The front is " + f[0] + " in the model"))); frontSel.value = frontKey ? frontKey[0] : "+Z"; frontSel.onchange = () => { d.front = FRONTS.find(f => f[0] === frontSel.value)[1]; commit("carrig"); };
    box.append(h("p", {}, h("b", {}, "1. Which parts are the wheels?"), " Point at a part to see it in the view. A tyre and its rim can both be wheels. Everything else is the body."));
    const list = h("div", { style: "max-height:220px;overflow:auto;border:1px solid #8883;border-radius:6px;padding:2px" });
    infos.forEach(p => {
      const sel = h("select", { "aria-label": "Role of " + p.name }, [h("option", { value: "body" }, "Body"), h("option", { value: "wheel" }, "Wheel")]); sel.value = d.roles[p.name] || "body"; sel.onchange = () => { d.roles[p.name] = sel.value; commit("carrig"); };
      const cut = (d.split || []).includes(p.name);
      list.append(h("div", { class: "row2", style: "padding:2px 0", onpointerenter: () => S.stage.tintPart(o.id, p.name, true), onpointerleave: () => S.stage.tintPart(o.id, p.name, false) }, h("span", { style: "flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis", title: p.name }, p.name),
        sel, h("button", { class: "btn", title: cut ? "Glue the pieces back" : "If the wheels are inside one big part, cut it into its loose pieces", onclick: () => { d.split = d.split || []; if (cut) d.split = d.split.filter(x => x !== p.name); else d.split.push(p.name); Object.keys(d.roles).forEach(k => { if (k.startsWith(p.name + "#")) delete d.roles[k]; }); d.front = null; infoCache.clear(); commit("carrig"); refreshInspector(); } }, cut ? "Glue" : "Cut")));
    });
    box.append(list, h("div", { class: "row" }, btn("Pick a wheel in the view", () => pickInView(o, "part", r => { d.roles[r.part] = d.roles[r.part] === "wheel" ? "body" : "wheel"; commit("carrig"); refreshInspector(); toast(r.part + " is now a " + d.roles[r.part]); }), "", "Click a part to switch it between wheel and body")));
    box.append(h("p", {}, h("b", {}, "2. Which end is the front?")), h("div", { class: "row" }, frontSel, btn("Flip", () => { d.front = [-d.front[0], -d.front[1]]; commit("carrig"); refreshInspector(); })), h("p", { class: "muted" }, "Guess: " + (frontKey ? frontKey[0] : "+Z") + ". Play turns the model so the front points the way the car drives."));
    box.append(h("p", {}, h("b", {}, "3. Build it")), h("div", { class: "row" }, btn("Build the car rig", () => {
      const r = autoCar(infos, d.roles, d.front); if (r.error) { toast(r.error, 8000); return; }
      r.skel.split = (d.split || []).slice(); o.skel = r.skel; o.carRig = r.carRig; setVehicle(o); S.stage.sync(); commit("carrig"); refreshInspector();
      toast("Car rig built: " + r.skel.bones.length + " bones. Try the sliders below, then press Play and drive it (F gets in).", 8000);
    }, "primary"), o.carRig ? btn("Remove the car rig", () => { delete o.carRig; delete o.skel; S.stage.sync(); commit("carrig"); refreshInspector(); }) : null));
    if (o.carRig) { box.append(h("p", { class: "muted" }, "Rig: Root > BodyGroup (body) and Root > Wheel_FL, FR, RL, RR (steer) > Spin_xx (turn). Wheel radius " + o.carRig.radius + ". This model is now a Vehicle: see the Behaviour tab for speed and grip."), testSliders(o)); }
  }

  function own(o, box) {
    const bones = S.stage.bonesOf(o.id).map(b => b.name), cr = o.carRig && !o.carRig.auto ? o.carRig : { body: "", wheels: {}, radius: 0.38 }, draft = o.carOwn = o.carOwn || JSON.parse(JSON.stringify(cr));
    draft.wheels = draft.wheels || {};
    if (!bones.length) { box.append(h("p", { class: "muted" }, "This model has no bones yet. Build your own with Skeleton (your own rig) above: a Root bone, a body bone, and a bone at the middle of each wheel (a second one inside it turns). Bind each wheel part to its bone. Then come back here and say which bone is which.")); return; }
    const sel = (label, get, set, allowNone) => { const s = h("select", { "aria-label": label }, [h("option", { value: "" }, allowNone ? "(none)" : "choose…")].concat(bones.map(n => h("option", { value: n }, n)))); s.value = bones.includes(get()) ? get() : ""; s.onchange = () => { set(s.value); commit("carrig"); }; return h("label", { class: "f" }, h("span", {}, label), s); };
    box.append(h("p", { class: "muted" }, "Your bones: " + bones.join(", ") + ". Each wheel needs the bone that turns it. A front wheel can also have a steering bone (it may be the same bone). Axes: the model must face +Z and wheels must turn around the bone's X axis."));
    box.append(sel("Body bone (leans, dips)", () => draft.body, v => { draft.body = v; }, true));
    WHEELS.forEach(k => { draft.wheels[k] = draft.wheels[k] || {}; box.append(sel("Wheel " + WHEEL_NAMES[k] + ": turning bone", () => draft.wheels[k].spin, v => { draft.wheels[k].spin = v; }, false)); if (k[0] === "F") box.append(sel("Wheel " + WHEEL_NAMES[k] + ": steering bone", () => draft.wheels[k].steer, v => { draft.wheels[k].steer = v; }, true)); });
    box.append(numField("Wheel radius (model units)", () => draft.radius || 0.38, v => { draft.radius = v; commit("carrig"); }, { step: 0.01, min: 0.02, max: 5 }));
    box.append(h("div", { class: "row" }, btn("Use this rig", () => { const r = ownCar(draft, draft.radius); if (!carRigReady(r)) { toast("Every wheel needs a turning bone.", 5000); return; } o.carRig = r; setVehicle(o); S.stage.sync(); commit("carrig"); refreshInspector(); toast("Done. This model is now a Vehicle. Press Play and drive it (F gets in).", 6000); }, "primary"),
      o.carRig && !o.carRig.auto ? btn("Remove the car rig", () => { delete o.carRig; commit("carrig"); refreshInspector(); }) : null));
    if (o.carRig && !o.carRig.auto) box.append(testSliders(o));
  }

  return { skeletonSection, carSection, infosOf, stopPick };
}
