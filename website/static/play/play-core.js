/* HumanLang Play: the project model. No page, no 3D library in here, so it can be tested on its own (node). */
(function (root) {
  "use strict";
  var VERSION = 1;
  var SHAPES = ["cube", "sphere", "plane", "cylinder", "cone", "torus"];

  function uid() { return "o" + Math.random().toString(36).slice(2, 9); }
  function clone(x) { return JSON.parse(JSON.stringify(x)); }
  function round(n, d) { var k = Math.pow(10, d == null ? 4 : d); return Math.round(n * k) / k; }

  function material(over) {
    return Object.assign({ color: "#cfd3dc", metalness: 0.1, roughness: 0.55, emissive: "#000000", emissiveIntensity: 1, opacity: 1, texture: null }, over || {});
  }

  function makeObject(type, over) {
    var o = {
      id: uid(), name: cap(type), type: type, visible: true,
      position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1],
      material: material(), castShadow: true, receiveShadow: true,
      behaviour: { kind: "none", speed: 90, distance: 3, axis: "x", value: 1 }
    };
    if (type === "light") {
      o.name = "Light"; o.light = { kind: "point", color: "#ffffff", intensity: 40, distance: 0, angle: 45 };
      o.position = [4, 6, 4]; o.castShadow = true; o.material = null;
    }
    if (type === "camera") { o.name = "Camera"; o.camera = { fov: 45 }; o.position = [8, 5, 10]; o.material = null; o.castShadow = false; }
    if (type === "model") { o.name = "Model"; o.asset = null; }
    if (over) Object.keys(over).forEach(function (k) {
      if (k === "material") o.material = material(over.material);
      else o[k] = over[k];
    });
    return o;
  }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

  function defaultSettings(kind) {
    return {
      background: "sky", skyColor: "#9fc5e8", sunElevation: 38, sunAzimuth: 135, exposure: 1.0, environment: 0.6,
      fog: 0.0, bloom: 0.25, shadows: true, ground: true,
      // game
      gravity: 24, jump: 9, speed: 6, cameraMode: "third", title: "My game",
      // movie
      fps: 30, duration: 8, width: 1280, height: 720
    };
  }

  function emptyAnim(settings) { return { tracks: {}, cuts: [] }; }

  function newProject(name, kind, template) {
    var p = {
      format: "hl-studio", version: VERSION, name: name || "Untitled", kind: kind === "movie" ? "movie" : "game",
      created: new Date().toISOString(), settings: defaultSettings(kind), objects: [], assets: {}, anim: emptyAnim()
    };
    var tpl = TEMPLATES[(kind === "movie" ? "movie:" : "game:") + (template || "empty")];
    if (tpl) tpl(p);
    return p;
  }

  var TEMPLATES = {
    "game:empty": function (p) {
      p.objects.push(makeObject("plane", { name: "Ground", scale: [30, 1, 30], material: { color: "#7a8c6a", roughness: 0.9, metalness: 0 }, behaviour: { kind: "solid" } }));
      p.objects.push(makeObject("light", { name: "Sun", light: { kind: "sun", color: "#fff4e0", intensity: 3, distance: 0, angle: 45 }, position: [8, 14, 6] }));
      p.objects.push(makeObject("cube", { name: "Player", position: [0, 0.5, 0], material: { color: "#e63946", roughness: 0.4 }, behaviour: { kind: "player" } }));
    },
    "game:coins": function (p) {
      TEMPLATES["game:empty"](p);
      var plat = [[5, 1, -4, 4, 1], [-6, 2, -8, 4, 1], [3, 3.2, -13, 5, 1], [-3, 4.4, -18, 4, 1]];
      plat.forEach(function (q, i) {
        p.objects.push(makeObject("cube", { name: "Platform " + (i + 1), position: [q[0], q[1] - 0.5, q[2]], scale: [q[3], 1, q[3]], material: { color: "#264653", roughness: 0.6 }, behaviour: { kind: "solid" } }));
        p.objects.push(makeObject("sphere", { name: "Coin " + (i + 1), position: [q[0], q[1] + 1, q[2]], scale: [0.7, 0.7, 0.7], material: { color: "#ffd60a", metalness: 0.9, roughness: 0.25, emissive: "#6b5300", emissiveIntensity: 0.6 }, behaviour: { kind: "pickup" } }));
      });
      p.objects.push(makeObject("cube", { name: "Spinner", position: [-5, 0.6, 3], scale: [4, 0.6, 0.6], material: { color: "#e76f51" }, behaviour: { kind: "spinner", speed: 120, distance: 3, axis: "y", value: 1 } }));
      p.objects.push(makeObject("sphere", { name: "Coin 5", position: [-5, 1.2, 8], scale: [0.7, 0.7, 0.7], material: { color: "#ffd60a", metalness: 0.9, roughness: 0.25, emissive: "#6b5300", emissiveIntensity: 0.6 }, behaviour: { kind: "pickup" } }));
      p.settings.title = "Coin run";
    },
    "movie:empty": function (p) {
      p.objects.push(makeObject("plane", { name: "Floor", scale: [40, 1, 40], material: { color: "#d9d9de", roughness: 0.35, metalness: 0.05 } }));
      p.objects.push(makeObject("light", { name: "Sun", light: { kind: "sun", color: "#fff4e0", intensity: 3, distance: 0, angle: 45 }, position: [8, 14, 6] }));
      p.objects.push(makeObject("camera", { name: "Camera", position: [7, 4, 9], rotation: [-14, 38, 0] }));
    },
    "movie:showcase": function (p) {
      TEMPLATES["movie:empty"](p);
      p.settings.background = "color"; p.settings.skyColor = "#0f1320"; p.settings.bloom = 0.5; p.settings.duration = 6;
      var cube = makeObject("cube", { name: "Hero cube", position: [0, 1, 0], scale: [1.6, 1.6, 1.6], material: { color: "#e63946", metalness: 0.6, roughness: 0.2 } });
      var ball = makeObject("sphere", { name: "Chrome ball", position: [3, 1, 0], scale: [1.8, 1.8, 1.8], material: { color: "#ffffff", metalness: 1, roughness: 0.05 } });
      var ring = makeObject("torus", { name: "Gold ring", position: [-3, 1.2, 0], rotation: [70, 0, 0], scale: [1.6, 1.6, 1.6], material: { color: "#ffd60a", metalness: 1, roughness: 0.2, emissive: "#3a2d00" } });
      p.objects.push(cube, ball, ring);
      var cam = p.objects.filter(function (o) { return o.type === "camera"; })[0];
      setKey(p.anim, cube.id, "rotation", 0, [0, 0, 0]); setKey(p.anim, cube.id, "rotation", 6, [0, 360, 0]);
      setKey(p.anim, ball.id, "position", 0, [3, 1, 0]); setKey(p.anim, ball.id, "position", 3, [3, 2.6, 0]); setKey(p.anim, ball.id, "position", 6, [3, 1, 0]);
      setKey(p.anim, ring.id, "rotation", 0, [70, 0, 0]); setKey(p.anim, ring.id, "rotation", 6, [70, 0, 360]);
      setKey(p.anim, cam.id, "position", 0, [7, 4, 9]); setKey(p.anim, cam.id, "position", 6, [-7, 3, 9]);
      setKey(p.anim, cam.id, "rotation", 0, [-14, 38, 0]); setKey(p.anim, cam.id, "rotation", 6, [-10, -38, 0]);
      p.anim.cuts.push({ t: 0, id: cam.id });
    }
  };

  // ---- animation ------------------------------------------------------------------------------
  function ease(kind, u) {
    if (kind === "step") return u < 1 ? 0 : 1;
    if (kind === "linear") return u;
    return u * u * (3 - 2 * u); // smooth
  }
  function sampleTrack(track, t) {
    if (!track || !track.length) return null;
    if (t <= track[0].t) return track[0].v.slice();
    var last = track[track.length - 1];
    if (t >= last.t) return last.v.slice();
    for (var i = 0; i < track.length - 1; i++) {
      var a = track[i], b = track[i + 1];
      if (t >= a.t && t <= b.t) {
        var u = (t - a.t) / Math.max(1e-9, b.t - a.t), k = ease(a.e || "smooth", u);
        return a.v.map(function (x, j) { return x + (b.v[j] - x) * k; });
      }
    }
    return last.v.slice();
  }
  function setKey(anim, id, prop, t, v, e) {
    var tr = anim.tracks[id] || (anim.tracks[id] = {});
    var list = tr[prop] || (tr[prop] = []);
    t = round(t, 3);
    for (var i = 0; i < list.length; i++) if (Math.abs(list[i].t - t) < 1e-3) { list[i].v = v.slice(); if (e) list[i].e = e; return; }
    list.push({ t: t, v: v.slice(), e: e || "smooth" });
    list.sort(function (a, b) { return a.t - b.t; });
  }
  function removeKey(anim, id, prop, t) {
    var tr = anim.tracks[id]; if (!tr || !tr[prop]) return false;
    var n = tr[prop].length;
    tr[prop] = tr[prop].filter(function (k) { return Math.abs(k.t - t) > 1e-3; });
    if (!tr[prop].length) delete tr[prop];
    if (!Object.keys(tr).length) delete anim.tracks[id];
    return n !== (tr[prop] ? tr[prop].length : 0);
  }
  /** position / rotation / scale of an object at time t (its own values where it has no keys) */
  function poseAt(anim, obj, t) {
    var tr = anim.tracks[obj.id] || {};
    return {
      position: sampleTrack(tr.position, t) || obj.position.slice(),
      rotation: sampleTrack(tr.rotation, t) || obj.rotation.slice(),
      scale: sampleTrack(tr.scale, t) || obj.scale.slice()
    };
  }
  function cameraAt(project, t) {
    var cuts = project.anim.cuts.slice().sort(function (a, b) { return a.t - b.t; });
    var id = null;
    cuts.forEach(function (c) { if (c.t <= t + 1e-6) id = c.id; });
    if (!id || !project.objects.some(function (o) { return o.id === id; })) {
      var cam = project.objects.filter(function (o) { return o.type === "camera"; })[0];
      return cam ? cam.id : null;
    }
    return id;
  }

  // ---- maths for export ------------------------------------------------------------------------
  function rotateXYZ(v, deg) {   // three.js "XYZ" euler, degrees
    var x = deg[0] * Math.PI / 180, y = deg[1] * Math.PI / 180, z = deg[2] * Math.PI / 180;
    var a = v;
    var cx = Math.cos(x), sx = Math.sin(x); a = [a[0], a[1] * cx - a[2] * sx, a[1] * sx + a[2] * cx];
    var cy = Math.cos(y), sy = Math.sin(y); a = [a[0] * cy + a[2] * sy, a[1], -a[0] * sy + a[2] * cy];
    var cz = Math.cos(z), sz = Math.sin(z); a = [a[0] * cz - a[1] * sz, a[0] * sz + a[1] * cz, a[2]];
    return a;
  }

  // ---- export to HumanLang ----------------------------------------------------------------------
  function hlName(o, i) { return "t" + (i + 1) + "_" + o.name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 14); }
  function fmt(n) { return String(round(n, 3)); }
  function avg(a) { return (a[0] + a[1] + a[2]) / 3; }
  function hexOf(c) { return /^#[0-9a-f]{6}$/i.test(c) ? c.toLowerCase() : "#cccccc"; }

  function sceneLines(p, names, opts) {
    var s = p.settings, L = [], skipped = [];
    var bg = s.background === "color" ? s.skyColor : "#8ecae6";
    L.push("make a scene called world with size " + (opts.w || 640) + " by " + (opts.h || 360) + ", background \"" + hexOf(bg) + "\"");
    p.objects.forEach(function (o, i) {
      var nm = names[o.id];
      if (!o.visible) return;
      if (o.type === "camera" || o.type === "light") return;
      var m = o.material || material();
      var kind = { cube: "cube", sphere: "sphere", plane: "plane", cylinder: "cylinder" }[o.type];
      if (!kind) { skipped.push(o.name + " (" + o.type + ")"); return; }
      var sz = o.type === "plane" ? Math.max(o.scale[0], o.scale[2]) : avg(o.scale);
      var line = "put a " + kind + " called " + nm + " in world at " + fmt(o.position[0]) + ", " + fmt(o.position[1]) + ", " + fmt(o.position[2]) +
        " with colour \"" + hexOf(m.color) + "\", size " + fmt(sz) + ", turned " + fmt(o.rotation[1]) + ", tipped " + fmt(o.rotation[0]);
      L.push(line);
    });
    p.objects.forEach(function (o) {
      if (o.type !== "light" || !o.visible) return;
      var pos = o.position;
      L.push("put a light in world at " + fmt(pos[0]) + ", " + fmt(pos[1]) + ", " + fmt(pos[2]));
    });
    return { lines: L, skipped: skipped };
  }

  function exportHL(p) {
    var names = {}; p.objects.forEach(function (o, i) { names[o.id] = hlName(o, i); });
    return p.kind === "movie" ? exportMovieHL(p, names) : exportGameHL(p, names);
  }

  function exportMovieHL(p, names) {
    var s = p.settings, fps = s.fps, frames = Math.max(1, Math.round(s.duration * fps));
    var out = [], o = [];
    out.push("note: " + p.name + ": a movie made in HumanLang Play. Needs the HumanLang native engine (`hl run FILE`).");
    out.push("note: This renders with HumanLang's own software engine. It looks different from the Play preview.");
    out.push("note: Then join the pictures:  ffmpeg -framerate " + fps + " -i frame%d.png -pix_fmt yuv420p movie.mp4");
    out.push("use files"); out.push("use math");
    var sc = sceneLines(p, names, { w: s.width > 960 ? 960 : s.width, h: s.width > 960 ? Math.round(960 * s.height / s.width) : s.height });
    sc.skipped.forEach(function (x) { out.push("note: skipped (the HumanLang engine has no such shape yet): " + x); });
    var animated = p.objects.filter(function (ob) { return p.anim.tracks[ob.id] && ob.type !== "camera" && ob.type !== "light" && names[ob.id] && sc.lines.join("\n").indexOf(" called " + names[ob.id] + " ") >= 0; });
    var cams = p.objects.filter(function (ob) { return ob.type === "camera"; });
    // baked values per frame
    var tables = [];
    animated.forEach(function (ob) {
      var xs = [], ys = [], zs = [], ty = [], tx = [];
      for (var f = 0; f < frames; f++) {
        var pose = poseAt(p.anim, ob, f / fps);
        xs.push(fmt(pose.position[0])); ys.push(fmt(pose.position[1])); zs.push(fmt(pose.position[2]));
        ty.push(fmt(pose.rotation[1])); tx.push(fmt(pose.rotation[0]));
      }
      tables.push({ n: names[ob.id], xs: xs, ys: ys, zs: zs, ty: ty, tx: tx });
    });
    var ex = [], ey = [], ez = [], lx = [], ly = [], lz = [];
    for (var f = 0; f < frames; f++) {
      var cid = cameraAt(p, f / fps), cam = p.objects.filter(function (ob) { return ob.id === cid; })[0];
      var pose = cam ? poseAt(p.anim, cam, f / fps) : { position: [7, 4, 9], rotation: [-14, 38, 0] };
      var fw = rotateXYZ([0, 0, -1], pose.rotation);
      ex.push(fmt(pose.position[0])); ey.push(fmt(pose.position[1])); ez.push(fmt(pose.position[2]));
      lx.push(fmt(pose.position[0] + fw[0] * 10)); ly.push(fmt(pose.position[1] + fw[1] * 10)); lz.push(fmt(pose.position[2] + fw[2] * 10));
    }
    function list(name, a) { return "set " + name + " to list of " + a.join(", "); }
    tables.forEach(function (t) {
      ["xs", "ys", "zs", "ty", "tx"].forEach(function (k) { out.push(list(t.n + "_" + k, t[k])); });
    });
    [["cam_x", ex], ["cam_y", ey], ["cam_z", ez], ["look_x", lx], ["look_y", ly], ["look_z", lz]].forEach(function (q) { out.push(list(q[0], q[1])); });
    out.push("");
    out.push("for each frame from 1 to " + frames);
    sc.lines.forEach(function (l, i) { out.push("    " + (i === 0 ? l : l)); });
    var camIdx = "frame";
    tables.forEach(function (t) {
      out.push("    move " + t.n + " in world to item " + camIdx + " of " + t.n + "_xs, item " + camIdx + " of " + t.n + "_ys, item " + camIdx + " of " + t.n + "_zs");
      out.push("    turn " + t.n + " in world to item " + camIdx + " of " + t.n + "_ty");
    });
    p.objects.forEach(function (ob) {
      if (ob.type !== "light" || !ob.visible) return;
      out.push("    put a light in world at " + fmt(ob.position[0]) + ", " + fmt(ob.position[1]) + ", " + fmt(ob.position[2]));
    });
    out.push("    put a camera in world at item frame of cam_x, item frame of cam_y, item frame of cam_z looking at item frame of look_x, item frame of look_y, item frame of look_z");
    out.push("    save world as picture \"frame{frame}.png\"");
    // the scene is rebuilt each frame: drop the light lines that sceneLines already emitted twice
    var text = out.join("\n").replace(/\n    put a light in world at [^\n]*(?=\n    put a light|\n    put a camera)/g, function (m) { return m; });
    return dedupLights(text) + "\n";
  }
  function dedupLights(text) {
    var seen = {}; return text.split("\n").filter(function (l) {
      if (/^\s+put a light in world/.test(l)) { if (seen[l]) return false; seen[l] = true; }
      return true;
    }).join("\n");
  }

  function exportGameHL(p, names) {
    var s = p.settings, out = [];
    out.push("note: " + p.name + ": a game made in HumanLang Play. Run it with the HumanLang native engine: `hl run FILE`.");
    out.push("note: The arrow keys move the player. Pickups disappear when touched. (Gravity, jumping and platforms are in the Play preview only.)");
    out.push("use math"); out.push("use text");
    var sc = sceneLines(p, names, { w: 640, h: 360 });
    sc.skipped.forEach(function (x) { out.push("note: skipped (the HumanLang engine has no such shape yet): " + x); });
    sc.lines.forEach(function (l) { out.push(l); });
    var player = p.objects.filter(function (o) { return o.behaviour && o.behaviour.kind === "player"; })[0];
    var pickups = p.objects.filter(function (o) { return o.behaviour && o.behaviour.kind === "pickup" && o.visible && ["cube", "sphere", "plane", "cylinder"].indexOf(o.type) >= 0; });
    var cam = p.objects.filter(function (o) { return o.type === "camera"; })[0];
    out.push("put a camera in world at " + (cam ? cam.position.map(fmt).join(", ") : "0, 9, 12") + " looking at 0, 0, 0");
    if (!player) { out.push("note: This project has no Player. Give one object the behaviour \"Player\" to move it."); out.push("open a window for world titled \"" + p.name + "\"\n    stop"); return out.join("\n") + "\n"; }
    out.push("set px to " + fmt(player.position[0])); out.push("set py to " + fmt(player.position[1])); out.push("set pz to " + fmt(player.position[2]));
    out.push("set score to 0"); out.push("set taken to empty list");
    out.push("open a window for world titled \"" + p.name.replace(/"/g, "'") + "\"");
    var sp = fmt(s.speed / 60);
    out.push("    if key pressed \"left\"\n        change px to px - " + sp);
    out.push("    if key pressed \"right\"\n        change px to px + " + sp);
    out.push("    if key pressed \"up\"\n        change pz to pz - " + sp);
    out.push("    if key pressed \"down\"\n        change pz to pz + " + sp);
    out.push("    move " + names[player.id] + " in world to px, py, pz");
    pickups.forEach(function (c) {
      var n = names[c.id];
      out.push("    if find \"" + n + "\" in taken is 0");
      out.push("        if (the distance from \"" + names[player.id] + "\" to \"" + n + "\" in \"world\") is less than " + fmt(Math.max(1, avg(player.scale) / 2 + avg(c.scale) / 2 + 0.3)));
      out.push("            add \"" + n + "\" to taken\n            delete " + n + " from world\n            add 1 to score\n            say \"Score: {score}\"");
      out.push("            if score is " + pickups.length + "\n                say \"You got them all!\"\n                stop");
    });
    return out.join("\n") + "\n";
  }

  // ---- a tiny zip (no compression) for PNG frames ------------------------------------------------
  var CRC = null;
  function crc32(bytes) {
    if (!CRC) { CRC = new Uint32Array(256); for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; CRC[n] = c >>> 0; } }
    var c2 = 0xFFFFFFFF; for (var i = 0; i < bytes.length; i++) c2 = CRC[(c2 ^ bytes[i]) & 255] ^ (c2 >>> 8);
    return (c2 ^ 0xFFFFFFFF) >>> 0;
  }
  function makeZip(files) {
    var enc = new TextEncoder(), parts = [], central = [], offset = 0;
    function u16(n) { return [n & 255, (n >> 8) & 255]; }
    function u32(n) { return [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255]; }
    files.forEach(function (f) {
      var name = enc.encode(f.name), crc = crc32(f.bytes), size = f.bytes.length;
      var head = new Uint8Array([0x50, 0x4b, 3, 4, 20, 0, 0, 8, 0, 0, 0, 0, 0x21, 0].concat(u32(crc), u32(size), u32(size), u16(name.length), u16(0)));
      parts.push(head, name, f.bytes);
      central.push(new Uint8Array([0x50, 0x4b, 1, 2, 20, 0, 20, 0, 0, 8, 0, 0, 0, 0, 0x21, 0].concat(u32(crc), u32(size), u32(size), u16(name.length), u16(0), u16(0), u16(0), u16(0), u32(0), u32(offset))), name);
      offset += head.length + name.length + size;
    });
    var cdSize = 0; central.forEach(function (c) { cdSize += c.length; });
    var end = new Uint8Array([0x50, 0x4b, 5, 6, 0, 0, 0, 0].concat(u16(files.length), u16(files.length), u32(cdSize), u32(offset), u16(0)));
    var all = parts.concat(central, [end]), total = 0; all.forEach(function (a) { total += a.length; });
    var out = new Uint8Array(total), pos = 0; all.forEach(function (a) { out.set(a, pos); pos += a.length; });
    return out;
  }


  // ---- a small WebM writer (video from the browser's VP8/VP9 encoder, exact frame times) -------------------------
  function ebmlSize(n) {
    var len = 1; while (n >= Math.pow(2, 7 * len) - 1 && len < 8) len++;
    var out = new Uint8Array(len), v = n;
    for (var i = len - 1; i >= 0; i--) { out[i] = v % 256; v = Math.floor(v / 256); }
    out[0] |= 1 << (8 - len); return out;
  }
  function idBytes(id) { var b = []; while (id > 0) { b.unshift(id & 255); id = Math.floor(id / 256); } return new Uint8Array(b); }
  function cat(list) { var n = 0; list.forEach(function (a) { n += a.length; }); var o = new Uint8Array(n), p = 0; list.forEach(function (a) { o.set(a, p); p += a.length; }); return o; }
  function el(id, payload) { return cat([idBytes(id), ebmlSize(payload.length), payload]); }
  function uintEl(id, n) { var b = []; if (n === 0) b = [0]; while (n > 0) { b.unshift(n % 256); n = Math.floor(n / 256); } return el(id, new Uint8Array(b)); }
  function strEl(id, s) { return el(id, new TextEncoder().encode(s)); }
  function f64El(id, x) { var b = new Uint8Array(8); new DataView(b.buffer).setFloat64(0, x); return el(id, b); }
  /** chunks: [{ms, key, data}]; returns the bytes of a .webm file */
  function muxWebM(chunks, o) {
    var header = el(0x1A45DFA3, cat([uintEl(0x4286, 1), uintEl(0x42F7, 1), uintEl(0x42F2, 4), uintEl(0x42F3, 8), strEl(0x4282, "webm"), uintEl(0x4287, 2), uintEl(0x4285, 2)]));
    var info = el(0x1549A966, cat([uintEl(0x2AD7B1, 1000000), strEl(0x4D80, "HumanLang Play"), strEl(0x5741, "HumanLang Play"), f64El(0x4489, o.durationMs)]));
    var tracks = el(0x1654AE6B, el(0xAE, cat([uintEl(0xD7, 1), uintEl(0x73C5, 1), uintEl(0x83, 1), strEl(0x86, o.codec === "vp8" ? "V_VP8" : "V_VP9"),
      el(0xE0, cat([uintEl(0xB0, o.width), uintEl(0xBA, o.height)]))])));
    var clusters = [], cues = [], cur = null, curStart = 0, pos = 0;
    var head = cat([info, tracks]);
    pos = head.length;
    function flush() { if (!cur) return; var c = el(0x1F43B675, cat(cur)); cues.push({ ms: curStart, pos: pos }); clusters.push(c); pos += c.length; cur = null; }
    chunks.forEach(function (ch) {
      if (!cur || ch.ms - curStart > 5000 || (ch.key && ch.ms - curStart > 1500)) { flush(); curStart = ch.ms; cur = [uintEl(0xE7, ch.ms)]; }
      var rel = ch.ms - curStart;
      var blk = cat([new Uint8Array([0x81, (rel >> 8) & 255, rel & 255, ch.key ? 0x80 : 0]), ch.data]);
      cur.push(el(0xA3, blk));
    });
    flush();
    var cueEl = el(0x1C53BB6B, cat(cues.map(function (c) { return el(0xBB, cat([uintEl(0xB3, c.ms), el(0xB7, cat([uintEl(0xF7, 1), uintEl(0xF1, c.pos)]))])); })));
    var seg = el(0x18538067, cat([head].concat(clusters, [cueEl])));
    return cat([header, seg]);
  }

  // ---- open / check a project file ---------------------------------------------------------------
  function validate(data) {
    if (!data || data.format !== "hl-studio") throw new Error("This file is not a HumanLang Play project.");
    if (data.version > VERSION) throw new Error("This project was made with a newer Play. Update Play and try again.");
    var p = clone(data);
    p.kind = p.kind === "movie" ? "movie" : "game";
    p.settings = Object.assign(defaultSettings(p.kind), p.settings || {});
    p.objects = (p.objects || []).map(function (o) {
      var base = makeObject(o.type || "cube");
      var m = Object.assign({}, base, o);
      m.material = o.material === null ? null : material(o.material);
      m.behaviour = Object.assign(base.behaviour, o.behaviour || {});
      if (o.light) m.light = Object.assign({ kind: "point", color: "#ffffff", intensity: 40, distance: 0, angle: 45 }, o.light);
      if (o.camera) m.camera = Object.assign({ fov: 45 }, o.camera);
      return m;
    });
    p.assets = p.assets || {};
    p.anim = Object.assign(emptyAnim(), p.anim || {});
    p.anim.tracks = p.anim.tracks || {}; p.anim.cuts = p.anim.cuts || [];
    return p;
  }

  var api = {
    VERSION: VERSION, SHAPES: SHAPES, uid: uid, clone: clone, material: material, makeObject: makeObject, newProject: newProject,
    defaultSettings: defaultSettings, sampleTrack: sampleTrack, setKey: setKey, removeKey: removeKey, poseAt: poseAt, cameraAt: cameraAt,
    rotateXYZ: rotateXYZ, exportHL: exportHL, makeZip: makeZip, muxWebM: muxWebM, crc32: crc32, validate: validate, TEMPLATES: Object.keys(TEMPLATES)
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.HLStudioCore = api;
})(typeof self !== "undefined" ? self : this);
