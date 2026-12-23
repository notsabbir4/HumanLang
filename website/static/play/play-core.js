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
      behaviour: { kind: "none", speed: 90, distance: 3, axis: "x", value: 1 },
      physics: { body: "none", shape: "auto", mass: 0, friction: 0.7, bounce: 0.2 }, sound: { clip: "", loop: true, volume: 1, range: 20 }, anim: { clip: "", speed: 1, loop: true, idle: "", walk: "", jump: "", fall: "" }
    };
    if (type === "light") {
      o.name = "Light"; o.light = { kind: "point", color: "#ffffff", intensity: 40, distance: 0, angle: 45 };
      o.position = [4, 6, 4]; o.castShadow = true; o.material = null;
    }
    if (type === "camera") { o.name = "Camera"; o.camera = { fov: 45 }; o.position = [8, 5, 10]; o.material = null; o.castShadow = false; }
    if (type === "particles") { o.name = "Particles"; o.particles = { preset: "fire" }; o.material = null; o.castShadow = false; o.receiveShadow = false; o.position = [0, 0, 0]; }
    if (type === "group") { o.name = "Group"; o.material = null; o.castShadow = false; o.receiveShadow = false; o.position = [0, 0, 0]; }
    if (type === "model") { o.name = "Model"; o.asset = null; }
    if (type === "mesh") { o.name = "Mesh"; }
    if (type === "terrain") { o.name = "Terrain"; o.terrain = { size: 240, height: 16, scale: 0.012, octaves: 5, seed: 1, flat: 14 }; o.material = material({ color: "#ffffff", roughness: 0.95, metalness: 0 }); o.castShadow = true; }
    if (type === "water") { o.name = "Water"; o.water = { size: 400, color: "#3f9fc0", deep: "#0a3a55", opacity: 0.82, waves: 0.35, scale: 0.12, speed: 1, ripple: 0.6, shine: 0.9 }; o.material = null; o.castShadow = false; o.receiveShadow = false; o.physics.body = "none"; }
    if (type === "scatter") { o.name = "Forest"; o.scatter = { shape: "pine", count: 2500, radius: 90, seed: 3, scaleMin: 0.8, scaleMax: 1.6, terrain: "", maxSlope: 0.6, cell: 24, distance: 160, avoid: 6, tint: "#ffffff" }; o.material = null; o.castShadow = false; }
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
      audio: { music: "", musicVolume: 0.5, master: 1, events: { jump: "builtin:jump", pickup: "builtin:coin", hurt: "builtin:hurt", win: "builtin:win" } },
      gravity: 24, jump: 9, speed: 6, cameraMode: "third", weapon: false, playerHealth: 0, weaponDamage: 34, title: "My game",
      // movie
      fps: 30, duration: 8, width: 1280, height: 720
    };
  }

  function emptyAnim(settings) { return { tracks: {}, cuts: [], audio: [], clips: [], seqs: [], shots: [] }; }

  var ARENA_SCRIPT = [
    'note: Arena survival. A shooter made with Play Script. Click to shoot, WASD to move.',
    'note: "Zombie" is a hidden template. "spawn Zombie at Spawn 1" makes a copy at that marker.',
    'set kills to 0', '',
    'when the game starts',
    '    add objective "Defeat 10 zombies"',
    '    show kills on the screen',
    '    show message "Survive! Click to shoot. Grab the red health packs." for 5 seconds', '',
    'every 3 seconds',
    '    if the number of "Zombie" is less than 6',
    '        spawn Zombie at Spawn 1',
    '        spawn Zombie at Spawn 2',
    '        spawn Zombie at Spawn 3',
    '        spawn Zombie at Spawn 4', '',
    'when Zombie is destroyed',
    '    add 1 to kills',
    '    if kills is at least 10',
    '        complete objective "Defeat 10 zombies"',
    '        win the mission with "You survived the arena!"', '',
    'when the player touches Health Pack 1',
    '    heal the player by 40',
    '    remove Health Pack 1', '',
    'when the player touches Health Pack 2',
    '    heal the player by 40',
    '    remove Health Pack 2', '',
    'when the player touches Health Pack 3',
    '    heal the player by 40',
    '    remove Health Pack 3', '',
    'when the player is hurt',
    '    play sound hurt', '',
    'when the player dies',
    '    fail the mission with "You were overrun"', ''
  ].join("\n");
  var HEIST_SCRIPT = [
    'note: Villa job. A Hitman-style sample made with Play Script.',
    'note: Everything here is plain English. Change it, or use "Convert to Flow" to see it as nodes.',
    'set intel to 0', '',
    'when the game starts',
    '    change the player\'s outfit to suit',
    '    add objective "Eliminate Mr Black"',
    '    add objective "Find the intel folder (optional)"',
    '    add objective "Reach the extraction point"',
    '    show message "Eliminate Mr Black, then leave without being seen." for 5 seconds',
    '    wait 5 seconds',
    '    show message "F use  |  X take down  |  V take a disguise  |  C throw a coin  |  hold I for instinct" for 8 seconds', '',
    'when the player touches Intel Folder',
    '    add 1 to intel',
    '    complete objective "Find the intel folder (optional)"',
    '    show message "You found the intel." for 3 seconds', '',
    'when Mr Black is eliminated',
    '    complete objective "Eliminate Mr Black"',
    '    show message "The target is down. Get to the extraction point." for 4 seconds', '',
    'when the player enters Office Zone',
    '    if not the player is wearing "guard"',
    '        show message "Restricted area. Guards will notice you here." for 3 seconds', '',
    'when a guard sees the player',
    '    show message "You were spotted! Break the line of sight." for 3 seconds',
    '    send Guard 3 to Lobby Path 1',
    '    start timer "backup" for 10 seconds', '',
    'when timer "backup" ends',
    '    if the guards are alerted',
    '        show message "More guards are coming!" for 3 seconds', '',
    'when the player reaches the exit',
    '    if objective "Eliminate Mr Black" is done',
    '        complete objective "Reach the extraction point"',
    '        win the mission with "Target eliminated. Mission complete"',
    '    otherwise',
    '        show message "Mr Black is still alive." for 3 seconds', ''
  ].join("\n");
  var TUTORIAL = 'note: This is Play Script. Write what should happen, in plain English.\nnote: Each "when ..." block runs when that thing happens. Indent the lines inside it.\nwhen the game starts\n    show message "Welcome! Open the Script tab to change what happens." for 4 seconds\nnote: Try this (use the name of an object in your game):\nnote: when the player touches Sign\nnote:     show message "Hello!" for 2 seconds\n';
  function newProject(name, kind, template, logicMode) {
    var p = {
      format: "hl-studio", version: VERSION, name: name || "Untitled", kind: kind === "movie" ? "movie" : "game",
      created: new Date().toISOString(), ui: kind === "movie" ? undefined : { screens: [] }, template: template || "empty", settings: defaultSettings(kind), objects: [], assets: {}, anim: emptyAnim()
    };
    var tpl = TEMPLATES[(kind === "movie" ? "movie:" : "game:") + (template || "empty")];
    if (tpl) tpl(p);
    if (p.kind === "game") { p.logic = p.logic || {}; p.logic = Object.assign({ mode: logicMode === "flow" ? "flow" : "script", script: TUTORIAL, graph: { nodes: [], wires: [], vars: [] }, ir: null }, p.logic, { mode: logicMode === "flow" ? "flow" : "script" }); }
    return p;
  }

  // ---- sample projects --------------------------------------------------------------------------
  var HERO_ANIM = { clip: "", speed: 1, loop: true, idle: "Idle", walk: "Walk", run: "Run", jump: "Jump", fall: "Fall" };
  function beh(kind, extra) { return Object.assign({ kind: kind, speed: 90, distance: 3, axis: "x", value: 1 }, extra || {}); }
  /** a quick builder: shape, name, position, size, colour, options (rot, mat, beh, phys, shadow) */
  function put(p, type, name, pos, size, color, o) {
    o = o || {};
    var ob = makeObject(type, { name: name, position: pos, scale: size || [1, 1, 1], rotation: o.rot || [0, 0, 0], material: Object.assign({ color: color, roughness: 0.75, metalness: 0 }, o.mat || {}) });
    if (o.beh) ob.behaviour = typeof o.beh === "string" ? beh(o.beh) : o.beh;
    if (o.phys) ob.physics = Object.assign({ body: "dynamic", shape: "auto", mass: 1, friction: 0.7, bounce: 0.1 }, o.phys);
    if (o.shadow === false) { ob.castShadow = false; }
    p.objects.push(ob); return ob;
  }
  function sun(p, color, intensity, pos) { return p.objects.push(makeObject("light", { name: "Sun", light: { kind: "sun", color: color, intensity: intensity, distance: 0, angle: 45 }, position: pos })); }
  function lamp(p, name, kind, color, intensity, dist, pos) { var l = makeObject("light", { name: name, light: { kind: kind, color: color, intensity: intensity, distance: dist, angle: 50 }, position: pos }); l.castShadow = false; p.objects.push(l); return l; }
  function hero(p, pos, rot) { return p.objects.push(makeObject("model", { name: "Hero", asset: "builtin:mannequin", position: pos, rotation: rot || [0, 0, 0], behaviour: beh("player"), anim: Object.assign({}, HERO_ANIM) })); }
  function gem(p, name, pos, color) { return put(p, "cone", name, pos, [0.5, 0.9, 0.5], color || "#38e1ff", { mat: { metalness: 0.2, roughness: 0.15, emissive: color || "#38e1ff", emissiveIntensity: 1.4 }, beh: "pickup", shadow: false }); }
  function coin(p, name, pos) { return put(p, "sphere", name, pos, [0.7, 0.7, 0.7], "#ffd60a", { mat: { metalness: 0.9, roughness: 0.25, emissive: "#8a6200", emissiveIntensity: 0.8 }, beh: "pickup" }); }
  function pine(p, x, y, z, k) { put(p, "cylinder", "Trunk", [x, y + 0.6 * k, z], [0.35 * k, 1.2 * k, 0.35 * k], "#5a3b22"); put(p, "cone", "Pine", [x, y + 2.2 * k, z], [1.9 * k, 2.6 * k, 1.9 * k], "#2d7a46"); put(p, "cone", "Pine top", [x, y + 3.4 * k, z], [1.35 * k, 2.0 * k, 1.35 * k], "#35905a"); }
  /** a small wooden cabin with a roof, chimney, door and glowing windows, front facing +z */
  function cabin(p, x, z, solid) {
    var sol = solid ? "solid" : undefined;
    put(p, "cube", "Cabin walls", [x, 1.25, z], [4.4, 2.5, 3.6], "#9b6a3c", { beh: sol, mat: { roughness: 0.9 } });
    [[4.4, 2.75], [3.4, 3.25], [2.4, 3.75], [1.4, 4.25]].forEach(function (g, i) { put(p, "cube", "Gable " + (i + 1), [x, g[1], z], [g[0], 0.5, 3.5], "#8a5c33", { mat: { roughness: 0.9 } }); });
    put(p, "cube", "Roof left", [x - 1.32, 3.45, z], [3.0, 0.2, 4.3], "#7a2e2a", { rot: [0, 0, 32], mat: { roughness: 0.8 } });
    put(p, "cube", "Roof right", [x + 1.32, 3.45, z], [3.0, 0.2, 4.3], "#7a2e2a", { rot: [0, 0, -32], mat: { roughness: 0.8 } });
    put(p, "cube", "Chimney", [x + 1.4, 4.2, z - 0.8], [0.7, 2.2, 0.7], "#6e6a66", { mat: { roughness: 1 } });
    put(p, "cube", "Door", [x, 0.95, z + 1.82], [0.95, 1.9, 0.12], "#4a2c17");
    put(p, "cube", "Window", [x - 1.4, 1.5, z + 1.82], [0.9, 0.8, 0.1], "#ffcf7a", { mat: { emissive: "#ff9d2e", emissiveIntensity: 1.6 }, shadow: false });
    put(p, "cube", "Window", [x + 1.4, 1.5, z + 1.82], [0.9, 0.8, 0.1], "#ffcf7a", { mat: { emissive: "#ff9d2e", emissiveIntensity: 1.6 }, shadow: false });
    put(p, "cube", "Step", [x, 0.12, z + 2.3], [1.6, 0.24, 0.8], "#7d7870");
    lamp(p, "Cabin light", "point", "#ffb85c", 14, 10, [x, 1.6, z + 2.6]);
  }
  function campfire(p, x, z) {
    for (var i = 0; i < 6; i++) { var a = i / 6 * Math.PI * 2; put(p, "sphere", "Fire stone", [x + Math.cos(a) * 0.75, 0.18, z + Math.sin(a) * 0.75], [0.4, 0.3, 0.4], "#6f6f74"); }
    put(p, "cylinder", "Log", [x, 0.25, z], [0.22, 1.3, 0.22], "#4b2f1a", { rot: [0, 0, 80] }); put(p, "cylinder", "Log", [x, 0.25, z], [0.22, 1.3, 0.22], "#4b2f1a", { rot: [80, 0, 0] });
    put(p, "cone", "Flame", [x, 0.75, z], [0.55, 1.1, 0.55], "#ffb02e", { mat: { emissive: "#ff6a00", emissiveIntensity: 2.4, roughness: 0.4 }, shadow: false });
    lamp(p, "Fire light", "point", "#ff8a2e", 38, 16, [x, 1.1, z]);
  }
  function mountains(p, z, tint) {
    [[-90, 56, 46, "#6f7f9f"], [-40, 74, 62, "#667797"], [30, 96, 70, "#5f7090"], [95, 62, 50, "#6f7f9f"], [150, 50, 40, "#7a89a6"]].forEach(function (m) {
      put(p, "cone", "Mountain", [m[0], m[2] / 2 - 8, z], [m[1], m[2], m[1] * 0.7], m[3], { mat: { roughness: 1 }, shadow: false });
      put(p, "cone", "Snow cap", [m[0], m[2] * 0.82 - 8, z], [m[1] * 0.34, m[2] * 0.36, m[1] * 0.24], "#f2f6ff", { mat: { roughness: 1 }, shadow: false });
    });
  }
  function clouds(p, seed) {
    [[-40, 46, -60, 1], [20, 52, -90, 1.4], [70, 44, -40, 1.1], [-80, 50, -20, 1.3], [0, 58, -130, 1.8]].forEach(function (c, i) {
      for (var k = 0; k < 4; k++) put(p, "sphere", "Cloud", [c[0] + k * 7 * c[3] - 10, c[1] + (k % 2) * 2, c[2] + (k % 3) * 3], [14 * c[3], 5 * c[3], 9 * c[3]], "#ffffff", { mat: { roughness: 1, emissive: "#c9d6ea", emissiveIntensity: 0.35 }, shadow: false });
    });
  }

  var TEMPLATES = {
    "game:blank": function (p) { p.settings.title = "My game"; p.settings.fog = 0; p.settings.ground = false; },   // nothing at all: build everything yourself
    "movie:blank": function (p) { p.settings.fog = 0; },
    "game:empty": function (p) {   // Starter: a sunny meadow, a path, a few trees and a character to walk with
      p.settings.title = "Starter meadow"; p.settings.fog = 0.1; p.settings.bloom = 0.25; p.settings.sunElevation = 34; p.settings.audio.music = "builtin:music_calm"; p.settings.audio.musicVolume = 0.3;
      put(p, "plane", "Ground", [0, 0, 0], [80, 1, 80], "#6f9b52", { beh: "solid", mat: { roughness: 1 } });
      put(p, "plane", "Path", [0, 0.015, -6], [3.2, 1, 40], "#c9b88f", { mat: { roughness: 1 }, shadow: false });
      for (var i = 0; i < 12; i++) put(p, "cube", "Path stone", [(i % 2 ? 0.5 : -0.5), 0.03, 8 - i * 3], [1.2, 0.06, 1.2], "#b4a57e", { mat: { roughness: 1 }, shadow: false });
      sun(p, "#fff1d6", 3.2, [30, 36, 20]);
      hero(p, [0, 0, 6]);
      [[-8, -6, 1.3], [-12, 2, 1.0], [9, -10, 1.5], [12, -2, 1.1], [-6, -18, 1.4], [7, -22, 1.2], [-14, -12, 1.0], [15, 8, 1.2]].forEach(function (t) { pine(p, t[0], 0, t[1], t[2]); });
      [[4, 2], [-5, -3], [6, -14], [-9, -9]].forEach(function (r, i) { put(p, "sphere", "Rock", [r[0], 0.25, r[1]], [1.2 + i * 0.2, 0.7, 1 + i * 0.2], "#8a8d93", { mat: { roughness: 1 }, beh: "solid" }); });
      [[3, 0, -2], [-3, 0, -9], [2, 0, -15], [-2, 0, -21]].forEach(function (c, i) { gem(p, "Gem " + (i + 1), [c[0], 0.9, c[2]]); });
      put(p, "cube", "Signpost", [2.4, 0.9, 3], [0.14, 1.8, 0.14], "#5a3b22"); put(p, "cube", "Sign", [2.4, 1.7, 3], [1.2, 0.5, 0.08], "#c9a46a");
      mountains(p, -150);
    },
    "game:coins": function (p) {   // Sky islands: jump across floating islands, dodge spinners, avoid the lava, reach the ring
      p.settings.title = "Sky islands"; p.settings.ground = false; p.settings.fog = 0.16; p.settings.bloom = 0.4; p.settings.sunElevation = 24; p.settings.skyColor = "#8fc7ff"; p.settings.speed = 7; p.settings.jump = 10; p.settings.gravity = 24; p.settings.audio.music = "builtin:music_action"; p.settings.audio.musicVolume = 0.3;
      sun(p, "#ffe6c0", 3.3, [24, 30, 12]);
      put(p, "cube", "Lava sea", [0, -8, -30], [400, 2, 400], "#8a1c00", { mat: { emissive: "#ff4d00", emissiveIntensity: 1.5, roughness: 0.6 }, beh: "hazard", shadow: false });
      var isl = [[0, 0, 0, 9], [0, 0.7, -10, 5], [8, 1.6, -15, 4.5], [16, 2.7, -13, 4.5], [21, 3.9, -6, 4.5], [17, 5.1, 2, 6]];
      isl.forEach(function (q, i) {
        put(p, "cube", "Island " + (i + 1), [q[0], q[1] - 1.5, q[2]], [q[3], 3, q[3]], "#6b4a2f", { beh: "solid", mat: { roughness: 1 } });
        put(p, "cube", "Grass " + (i + 1), [q[0], q[1] + 0.09, q[2]], [q[3] + 0.2, 0.18, q[3] + 0.2], "#58a94a", { mat: { roughness: 1 }, shadow: false });
        put(p, "cone", "Rock under " + (i + 1), [q[0], q[1] - 4.6, q[2]], [q[3] * 0.8, 3.4, q[3] * 0.8], "#5a4030", { rot: [180, 0, 0], mat: { roughness: 1 } });
      });
      hero(p, [0, 0.2, 2.5]);
      pine(p, -3, 0, -2, 1.1); pine(p, 3.2, 0, -3, 0.9); pine(p, -3.4, 0, 3, 0.8);
      pine(p, 9.5, 1.6, -16, 0.7); pine(p, 22.2, 3.9, -7.4, 0.8);
      put(p, "cube", "Spinner A", [8, 2.4, -15], [4.6, 0.5, 0.5], "#e63946", { beh: beh("spinner", { speed: 110, axis: "y" }), mat: { emissive: "#6a0f17", emissiveIntensity: 0.6 } });
      put(p, "cube", "Spinner B", [21, 4.7, -6], [4.6, 0.5, 0.5], "#e63946", { beh: beh("spinner", { speed: 140, axis: "y" }), mat: { emissive: "#6a0f17", emissiveIntensity: 0.6 } });
      [[0, 1.1, -3], [-2, 1.1, 3], [2, 1.1, 3], [0, 1.8, -10], [8, 2.7, -17], [6.6, 2.7, -13.6], [16, 3.8, -13], [14.6, 3.8, -11], [21, 5.0, -4.4], [18, 6.2, 2], [15.5, 6.2, 3.5], [19.5, 6.2, 0.5]].forEach(function (c, i) { coin(p, "Coin " + (i + 1), c); });
      gem(p, "Big gem", [17, 6.2, 5], "#ff4fd8");
      put(p, "torus", "Goal ring", [17, 7.2, -0.5], [3, 3, 3], "#38e1ff", { rot: [0, 0, 0], beh: "goal", mat: { emissive: "#38e1ff", emissiveIntensity: 2, metalness: 0.4, roughness: 0.2 }, shadow: false });
      put(p, "cylinder", "Flag pole", [19.8, 6.9, -0.8], [0.12, 3.6, 0.12], "#e8e8ee", { mat: { metalness: 0.8, roughness: 0.3 } }); put(p, "cube", "Flag", [20.5, 8.2, -0.8], [1.3, 0.8, 0.06], "#ffd60a", { mat: { emissive: "#6b5300", emissiveIntensity: 0.6 } });
      mountains(p, -170); clouds(p);
    },
    "game:world": function (p) {   // Open world: hills, forest, a cabin with a campfire, a pond, standing stones and gems to find
      p.settings.title = "Open world"; p.settings.audio.music = "builtin:music_calm"; p.settings.audio.musicVolume = 0.3; p.settings.fog = 0.16; p.settings.bloom = 0.28; p.settings.sunElevation = 26; p.settings.exposure = 1.05;
      p.objects.push(makeObject("terrain", { name: "Land", terrain: { size: 480, height: 28, scale: 0.008, octaves: 6, seed: 4, flat: 20 } }));
      sun(p, "#ffd9a0", 3.4, [70, 60, 40]);
      hero(p, [2, 0, 9]);
      p.objects.push(makeObject("scatter", { name: "Pine forest", position: [0, 0, 0], scatter: { shape: "pine", count: 5500, radius: 230, seed: 5, scaleMin: 0.9, scaleMax: 2.0, terrain: "", maxSlope: 0.55, cell: 30, distance: 220, avoid: 20, tint: "#ffffff" } }));
      p.objects.push(makeObject("scatter", { name: "Rocks", position: [0, 0, 0], scatter: { shape: "rock", count: 900, radius: 230, seed: 9, scaleMin: 0.6, scaleMax: 2.6, terrain: "", maxSlope: 0.9, cell: 30, distance: 170, avoid: 12, tint: "#ffffff" } }));
      p.objects.push(makeObject("scatter", { name: "Bushes", position: [0, 0, 0], scatter: { shape: "bush", count: 1400, radius: 150, seed: 12, scaleMin: 0.7, scaleMax: 1.5, terrain: "", maxSlope: 0.5, cell: 24, distance: 110, avoid: 8, tint: "#ffffff" } }));
      p.objects.push(makeObject("scatter", { name: "Grass", position: [0, 0, 0], scatter: { shape: "grass", count: 7000, radius: 70, seed: 2, scaleMin: 0.35, scaleMax: 0.7, terrain: "", maxSlope: 0.4, cell: 20, distance: 70, avoid: 0, tint: "#ffffff" } }));
      cabin(p, -10, -8, true); campfire(p, -3.5, -2);
      put(p, "cylinder", "Pond", [8, 0.04, 5], [9, 0.05, 7], "#2b78b8", { mat: { metalness: 0.1, roughness: 0.05, opacity: 0.78, emissive: "#0b2a44", emissiveIntensity: 0.4 }, shadow: false });
      for (var i = 0; i < 7; i++) { var a = i / 7 * Math.PI * 2; put(p, "cube", "Standing stone", [9 + Math.cos(a) * 6.5, 1.5, -9 + Math.sin(a) * 6.5], [0.9, 3, 0.55], "#7d8087", { rot: [0, -a * 57.3, (i % 3 - 1) * 3], mat: { roughness: 1 }, beh: "solid" }); }
      put(p, "cube", "Altar", [9, 0.45, -9], [2, 0.9, 1.2], "#6c6f76", { mat: { roughness: 1 }, beh: "solid" });
      [[-2, 0.9, 10], [14, 0.9, 1], [-14, 0.9, 6], [9, 1.2, -9], [-6, 0.9, -15], [4, 0.9, -16], [16, 0.9, -4]].forEach(function (g, i) { gem(p, "Crystal " + (i + 1), g, i % 2 ? "#ff7af0" : "#38e1ff"); });
      [[3.4, 0.5, -4.2], [4.5, 0.5, -4.4], [3.9, 1.5, -4.3]].forEach(function (q, k) { put(p, "cube", "Crate " + (k + 1), q, [1, 1, 1], "#b5833c", { phys: { body: "dynamic", mass: 4, friction: 0.8 } }); });
    },
    "game:physics": function (p) {   // Physics toys: a bowling lane, a row of dominoes and a crate pyramid
      p.settings.title = "Physics toys"; p.settings.fog = 0.02; p.settings.skyColor = "#6fa6e8"; p.settings.bloom = 0.25; p.settings.sunElevation = 40; p.settings.audio.music = "builtin:music_action"; p.settings.audio.musicVolume = 0.2;
      sun(p, "#fff4e0", 3.1, [14, 24, 12]);
      put(p, "plane", "Floor", [0, 0, -2], [70, 1, 70], "#8e97aa", { beh: "solid", mat: { roughness: 0.6 } });
      put(p, "plane", "Lane", [0, 0.012, -9], [4.6, 1, 22], "#c8935a", { mat: { roughness: 0.35 }, shadow: false });
      put(p, "cube", "Gutter left", [-2.6, 0.2, -9], [0.5, 0.4, 22], "#3a3f4b", { beh: "solid" }); put(p, "cube", "Gutter right", [2.6, 0.2, -9], [0.5, 0.4, 22], "#3a3f4b", { beh: "solid" });
      put(p, "cube", "Back wall", [0, 1.2, -20.5], [6, 2.4, 0.6], "#2c303a", { beh: "solid" });
      put(p, "cube", "Ramp", [0, 1.5, 3.5], [3.2, 0.4, 10], "#2a9d8f", { rot: [-16, 0, 0], beh: "solid", mat: { roughness: 0.4 } });
      put(p, "cube", "Ramp rail L", [-1.7, 1.9, 3.5], [0.2, 0.5, 10], "#1f776c", { rot: [-16, 0, 0], beh: "solid" }); put(p, "cube", "Ramp rail R", [1.7, 1.9, 3.5], [0.2, 0.5, 10], "#1f776c", { rot: [-16, 0, 0], beh: "solid" });
      put(p, "sphere", "Bowling ball", [0, 3.95, 7.6], [1.2, 1.2, 1.2], "#1b2a6b", { mat: { metalness: 0.5, roughness: 0.12 }, phys: { body: "dynamic", mass: 6, friction: 0.35, bounce: 0.15 } });
      var rows = [4, 3, 2, 1];
      rows.forEach(function (n, r) { for (var k = 0; k < n; k++) put(p, "cylinder", "Pin", [(k - (n - 1) / 2) * 0.62, 0.55, -14 - r * 0.55], [0.34, 1.1, 0.34], "#f5f5f0", { mat: { roughness: 0.3 }, phys: { body: "dynamic", mass: 0.6, friction: 0.5, bounce: 0.2 } }); });
      for (var d = 0; d < 16; d++) put(p, "cube", "Domino", [-16 + d * 0.62, 0.6, -3 - Math.sin(d * 0.3) * 1.2], [0.16, 1.2, 0.7], ["#e63946", "#f4a261", "#e9c46a", "#2a9d8f", "#457b9d"][d % 5], { rot: [0, Math.cos(d * 0.3) * 17, 0], phys: { body: "dynamic", mass: 0.8, friction: 0.5, bounce: 0 } });
      put(p, "sphere", "Domino starter", [-16.3, 3.4, -3], [0.7, 0.7, 0.7], "#e63946", { mat: { metalness: 0.3, roughness: 0.2 }, phys: { body: "dynamic", mass: 2, friction: 0.5, bounce: 0.3 } });
      for (var r2 = 0; r2 < 5; r2++) for (var c = 0; c < 5 - r2; c++) put(p, "cube", "Crate", [9 - 2.1 + c * 1.04 + r2 * 0.52, 0.5 + r2, -6], [1, 1, 1], ["#e76f51", "#f4a261", "#e9c46a", "#2a9d8f", "#457b9d"][r2], { mat: { roughness: 0.55 }, phys: { body: "dynamic", mass: 2, friction: 0.7, bounce: 0.1 } });
      put(p, "sphere", "Crate smasher", [9, 6.5, -1], [1.3, 1.3, 1.3], "#e63946", { mat: { metalness: 0.4, roughness: 0.2 }, phys: { body: "dynamic", mass: 10, friction: 0.5, bounce: 0.3 } });
      hero(p, [0, 0, 13]);
    },

    "game:heist": function (p) {   // Villa job: a Hitman-style sneaking game. Guards with vision, a target, disguises, a locked door and a keycard.
      p.settings.title = "Villa job"; p.settings.fog = 0.06; p.settings.bloom = 0.2; p.settings.sunElevation = 32; p.settings.speed = 5.5; p.settings.jump = 8; p.settings.audio.music = "builtin:music_calm"; p.settings.audio.musicVolume = 0.2;
      put(p, "plane", "Ground", [0, 0, 0], [140, 1, 140], "#5b8f4e", { beh: "solid", mat: { roughness: 1 } });
      sun(p, "#fff0d8", 2.9, [20, 30, 24]);
      put(p, "plane", "Garden path", [0, 0.02, 15], [4, 1, 16], "#d3c6a6", { mat: { roughness: 1 }, shadow: false });
      put(p, "plane", "Villa floor", [0, 0.03, -2], [28, 1, 20], "#c9b79c", { mat: { roughness: 0.6 }, shadow: false });
      function wall(name, x, z, lx, lz) { put(p, "cube", name, [x, 2, z], [lx, 4, lz], "#ebe4d6", { beh: "solid", mat: { roughness: 0.9 } }); }
      wall("Front wall left", -8, 8, 12, 0.5); wall("Front wall right", 8, 8, 12, 0.5); wall("Back wall", 0, -12, 28, 0.5); wall("Left wall", -14, -2, 0.5, 20); wall("Right wall", 14, -2, 0.5, 20);
      wall("Inner wall left", -11.5, -3, 5, 0.5); wall("Inner wall middle", 0, -3, 12, 0.5); wall("Inner wall right", 11.5, -3, 5, 0.5); wall("Inner divider", 0, -7.5, 0.5, 9);
      put(p, "cube", "Office Door", [7.5, 1.7, -3], [3, 3.4, 0.5], "#6b4a2b", { beh: beh("door", { requires: "keycard" }), mat: { roughness: 0.7 } });
      put(p, "cube", "Office Zone", [7, 1.5, -7.5], [13.5, 3, 8.5], "#ff4040", { beh: beh("zone", { allow: "guard", restricted: true }), mat: { opacity: 0.14, roughness: 1 }, shadow: false });
      put(p, "cube", "Kitchen Zone", [-7, 1.5, -7.5], [13.5, 3, 8.5], "#ffb040", { beh: beh("zone", { allow: "chef,waiter,guard", restricted: true }), mat: { opacity: 0.12, roughness: 1 }, shadow: false });
      // the lobby
      put(p, "cube", "Sofa", [-10, 0.5, 5], [3, 1, 1.2], "#7a3b3b", { beh: "solid" }); put(p, "cube", "Coffee table", [-10, 0.35, 3.2], [1.6, 0.7, 0.9], "#5a3b22", { beh: "solid" });
      put(p, "cube", "Reception desk", [6, 0.6, 2], [4, 1.2, 1], "#4a3a2a", { beh: "solid" });
      put(p, "cylinder", "Plant pot", [-12.6, 0.4, 6.8], [0.8, 0.8, 0.8], "#8a5a34", { beh: "solid" }); put(p, "cone", "Plant", [-12.6, 1.4, 6.8], [1.0, 1.6, 1.0], "#2f8a4a");
      lamp(p, "Lobby light", "point", "#ffd9a0", 55, 20, [0, 3.5, 3]); lamp(p, "Lobby light 2", "point", "#ffd9a0", 40, 16, [-8, 3.4, 5]);
      // the office
      put(p, "cube", "Desk", [8, 0.5, -9], [4, 1, 1.4], "#5a3b22", { beh: "solid" }); put(p, "cube", "Bookshelf", [13.3, 1.5, -8], [0.8, 3, 5], "#3d2a1a", { beh: "solid" });
      put(p, "cube", "Intel Folder", [8, 1.08, -9], [0.55, 0.12, 0.75], "#d9b13b", { beh: beh("item", { item: "intel" }), mat: { emissive: "#8a6a10", emissiveIntensity: 0.7 } });
      lamp(p, "Office light", "point", "#ffe2b0", 50, 18, [7, 3.4, -7.5]);
      // the kitchen
      put(p, "cube", "Counter", [-12, 0.5, -9], [3, 1, 5], "#bfc5cc", { beh: "solid", mat: { metalness: 0.3, roughness: 0.4 } }); put(p, "cube", "Stove", [-8, 0.5, -11], [3, 1, 1.2], "#4b4f58", { beh: "solid" });
      put(p, "cube", "Keycard", [-12, 1.06, -8], [0.5, 0.06, 0.32], "#3ec1ff", { beh: beh("item", { item: "keycard" }), mat: { emissive: "#1b8fcf", emissiveIntensity: 1.2 } });
      put(p, "cube", "Wardrobe", [-2.5, 1.5, -4.5], [1.5, 3, 1.2], "#6b4a2b", { beh: beh("container", {}) });
      lamp(p, "Kitchen light", "point", "#fff0d0", 48, 18, [-7, 3.4, -7.5]);
      // the garden
      put(p, "cylinder", "Fountain", [0, 0.4, 17], [3, 0.8, 3], "#b9c0c9", { beh: "solid", mat: { metalness: 0.2, roughness: 0.4 } }); put(p, "cylinder", "Fountain water", [0, 0.85, 17], [2.5, 0.1, 2.5], "#5ab4e8", { mat: { emissive: "#2a7ab0", emissiveIntensity: 0.5, roughness: 0.1 }, shadow: false });
      [[-26, 8], [-26, 20], [-26, 30], [26, 8], [26, 30], [-14, 30], [14, 30], [0, 32], [-30, 14], [30, 14], [-20, -16], [20, -16], [-8, -18], [8, -18]].forEach(function (t, i) { pine(p, t[0], 0, t[1], 1.1 + (i % 3) * 0.15); });
      put(p, "cube", "Crate", [-17, 0.6, 16], [1.2, 1.2, 1.2], "#a9793e", { beh: "solid" });
      put(p, "sphere", "Coin", [-17, 1.5, 16], [0.4, 0.4, 0.4], "#ffd60a", { beh: beh("item", { item: "coin" }), mat: { metalness: 0.9, roughness: 0.2, emissive: "#8a6200", emissiveIntensity: 0.9 } });
      put(p, "cylinder", "Extraction point", [22, 0.12, 18], [3.2, 0.24, 3.2], "#37e07a", { beh: "goal", mat: { emissive: "#17c060", emissiveIntensity: 1.6, opacity: 0.85 }, shadow: false });
      put(p, "cone", "Extraction beacon", [22, 2.2, 18], [0.8, 4, 0.8], "#37e07a", { mat: { emissive: "#17c060", emissiveIntensity: 1.8, opacity: 0.5 }, shadow: false });
      // waypoints (invisible in the game)
      function path(name, pts) { pts.forEach(function (q, i) { put(p, "sphere", name + " " + (i + 1), [q[0], 0.3, q[1]], [0.35, 0.35, 0.35], "#9b6bff", { beh: "marker", shadow: false }); }); }
      path("Lobby Path", [[-5, 6], [3, 6], [3, 0.4], [-5, 0.4]]); path("Waiter Path", [[-6, 3.2], [1.5, 3.2]]); path("Chef Path", [[-9, -5], [-4, -5]]);
      path("Garden Path", [[-18, 12], [18, 12], [18, 22], [-18, 22]]); path("Office Path", [[4, -6], [4, -10]]); path("Black Path", [[11, -5.5], [11, -10.5]]);
      function npc(name, role, outfit, color, pos, rotY, patrol, extra) {
        p.objects.push(makeObject("model", { name: name, asset: "builtin:mannequin", position: pos, rotation: [0, rotY || 0, 0], behaviour: beh("npc", Object.assign({ role: role, outfit: outfit, color: color, patrol: patrol || "", vision: 12, fov: 110, pause: 2, speed: 1.8 }, extra || {})), anim: { clip: "", speed: 1, loop: true, idle: "Idle", walk: "Walk", run: "Run", jump: "", fall: "" } }));
      }
      npc("Guard 1", "guard", "guard", "#2f3a4f", [-5, 0, 6], 90, "Lobby Path"); npc("Guard 2", "guard", "guard", "#2f3a4f", [-18, 0, 12], 90, "Garden Path", { speed: 2.2 }); npc("Guard 3", "guard", "guard", "#2f3a4f", [4, 0, -6], 180, "Office Path", { pause: 3 });
      npc("Waiter", "civilian", "waiter", "#f1f1f1", [-6, 0, 3.2], 90, "Waiter Path"); npc("Chef", "civilian", "chef", "#f5f5f0", [-9, 0, -5], 90, "Chef Path");
      npc("Guest 1", "civilian", "guest", "#b76e9a", [4, 0, 17], 200, ""); npc("Guest 2", "civilian", "guest", "#4a7fb0", [-4, 0, 19], 20, "");
      npc("Mr Black", "target", "suit", "#6a1f2a", [11, 0, -5.5], 180, "Black Path", { pause: 4, speed: 1.4 });
      p.objects.push(makeObject("model", { name: "Agent", asset: "builtin:mannequin", position: [-22, 0, 18], rotation: [0, 90, 0], behaviour: beh("player"), anim: Object.assign({}, HERO_ANIM) }));
      p.logic = { mode: "script", script: HEIST_SCRIPT, graph: { nodes: [], wires: [], vars: [] }, ir: null };
    },

    "game:arena": function (p) {   // Arena survival: a shooter. Waves of zombies, a gun, health packs, destroyable crates. Rules are written in Script or Flow.
      p.settings.title = "Arena survival"; p.settings.weapon = true; p.settings.playerHealth = 100; p.settings.speed = 6.5; p.settings.jump = 9; p.settings.fog = 0.05; p.settings.bloom = 0.3; p.settings.sunElevation = 24; p.settings.skyColor = "#27324a"; p.settings.audio.music = "builtin:music_calm"; p.settings.audio.musicVolume = 0.15;
      put(p, "plane", "Arena floor", [0, 0, 0], [70, 1, 70], "#6f7684", { beh: "solid", mat: { roughness: 0.85 } });
      sun(p, "#ffd7a8", 2.4, [-20, 22, 14]);
      function wall(n, x, z, lx, lz) { put(p, "cube", n, [x, 1.6, z], [lx, 3.2, lz], "#454c5a", { beh: "solid" }); }
      wall("North wall", 0, -30, 60, 1); wall("South wall", 0, 30, 60, 1); wall("West wall", -30, 0, 1, 60); wall("East wall", 30, 0, 1, 60);
      [[-10, -6], [10, -6], [-10, 8], [10, 8], [0, 0], [-18, 16], [18, -16], [0, -16]].forEach(function (q, i) { put(p, "cube", "Cover " + (i + 1), [q[0], 0.9, q[1]], [2.6, 1.8, 2.6], "#8b6a42", { beh: "solid" }); });
      [[-20, -10], [20, 10], [-4, 18], [6, -22], [-24, 22]].forEach(function (q, i) { put(p, "cube", "Crate " + (i + 1), [q[0], 0.6, q[1]], [1.2, 1.2, 1.2], "#b0803c", { beh: beh("none", { health: 40 }) }); });
      [[-14, 20], [14, -22], [24, 0]].forEach(function (q, i) { put(p, "cube", "Health Pack " + (i + 1), [q[0], 0.5, q[1]], [0.9, 0.9, 0.9], "#e5484d", { mat: { emissive: "#c01c28", emissiveIntensity: 1 }, beh: "spin" }); });
      [[-26, -26], [26, -26], [-26, 26], [26, 26]].forEach(function (q, i) { put(p, "sphere", "Spawn " + (i + 1), [q[0], 0.4, q[1]], [0.5, 0.5, 0.5], "#9b6bff", { beh: "marker", shadow: false }); lamp(p, "Arena light " + (i + 1), "point", "#ffb070", 70, 26, [q[0] * 0.8, 4, q[1] * 0.8]); });
      p.objects.push(makeObject("model", { name: "Zombie", asset: "builtin:mannequin", position: [0, 0, -45], visible: false, behaviour: beh("npc", { role: "enemy", outfit: "zombie", color: "#6a9a4a", attack: "melee", damage: 10, health: 60, vision: 24, fov: 360, speed: 2.3 }), anim: { clip: "", speed: 1, loop: true, idle: "Idle", walk: "Walk", run: "Run", jump: "", fall: "" } }));
      p.objects.push(makeObject("model", { name: "Soldier", asset: "builtin:mannequin", position: [0, 0, 20], rotation: [0, 180, 0], behaviour: beh("player"), anim: Object.assign({}, HERO_ANIM) }));
      p.logic = { mode: "script", script: ARENA_SCRIPT, graph: { nodes: [], wires: [], vars: [] }, ir: null };
    },
    "movie:empty": function (p) {   // Studio: a soft backdrop, key and fill lights, and a camera
      p.settings.background = "color"; p.settings.skyColor = "#2a2d36"; p.settings.fog = 0; p.settings.bloom = 0.25; p.settings.environment = 0.5; p.settings.duration = 8;
      put(p, "plane", "Floor", [0, 0, 0], [60, 1, 60], "#6b7080", { mat: { roughness: 0.3, metalness: 0.05 } });
      put(p, "plane", "Backdrop", [0, 12, -14], [60, 1, 24], "#3d4352", { rot: [90, 0, 0], mat: { roughness: 0.9 }, shadow: false });
      p.objects.push(makeObject("light", { name: "Key light", light: { kind: "sun", color: "#fff1dc", intensity: 2.6, distance: 0, angle: 45 }, position: [8, 14, 8] }));
      lamp(p, "Fill light", "point", "#a9c7ff", 60, 40, [-9, 5, 8]); lamp(p, "Rim light", "point", "#ffd9a8", 70, 40, [0, 6, -9]);
      p.objects.push(makeObject("model", { name: "Actor", asset: "builtin:mannequin", position: [0, 0, 0], rotation: [0, 20, 0], anim: { clip: "Idle", speed: 1, loop: true, idle: "", walk: "", jump: "", fall: "" } }));
      var cam = makeObject("camera", { name: "Camera", position: [3.6, 1.7, 6], rotation: [-5, 31, 0] }); cam.camera.fov = 40; p.objects.push(cam);
    },
    "movie:showcase": function (p) {   // Product shot: three shiny objects on a mirror-like floor, rim lights, an orbit and a close-up cut
      p.settings.background = "color"; p.settings.skyColor = "#07090f"; p.settings.bloom = 0.4; p.settings.environment = 0.9; p.settings.duration = 8; p.settings.exposure = 1.1;
      p.settings.cinematic = { samples: 160, bounces: 6, tiles: 1, dof: true, fstop: 2.4, focus: 9 };
      put(p, "plane", "Floor", [0, 0, 0], [80, 1, 80], "#252b3a", { mat: { metalness: 0.4, roughness: 0.3 } });
      p.objects.push(makeObject("light", { name: "Key light", light: { kind: "sun", color: "#dfe8ff", intensity: 3.2, distance: 0, angle: 45 }, position: [6, 12, 8] }));
      lamp(p, "Magenta rim", "point", "#ff3d9a", 30, 40, [-9, 3, -4]); lamp(p, "Cyan rim", "point", "#2de2ff", 30, 40, [9, 3, -4]); lamp(p, "Top light", "spot", "#ffffff", 80, 30, [0, 9, 2]);
      put(p, "plane", "Back wall", [0, 8, -9], [40, 1, 16], "#16203a", { rot: [90, 0, 0], shadow: false });
      var cube = put(p, "cube", "Hero cube", [0, 1, 0], [1.7, 1.7, 1.7], "#e63946", { mat: { metalness: 0.35, roughness: 0.2 } });
      var ball = put(p, "sphere", "Chrome ball", [3.4, 1.1, 0.6], [2.1, 2.1, 2.1], "#ffffff", { mat: { metalness: 1, roughness: 0.03 } });
      var ring = put(p, "torus", "Gold ring", [-3.4, 1.4, 0.4], [1.9, 1.9, 1.9], "#ffd60a", { rot: [70, 0, 0], mat: { metalness: 1, roughness: 0.15, emissive: "#3a2d00", emissiveIntensity: 0.7 } });
      put(p, "cylinder", "Pedestal", [0, 0.1, 0], [3.4, 0.2, 3.4], "#1b1f2a", { mat: { metalness: 0.6, roughness: 0.25 } });
      var camA = makeObject("camera", { name: "Wide camera", position: [9, 3.6, 10], rotation: [-12, 41, 0] }); camA.camera.fov = 40;
      var camB = makeObject("camera", { name: "Hero shot camera", position: [-1.5, 1.8, 8.5], rotation: [-6, -9, 0] }); camB.camera.fov = 38;
      p.objects.push(camA, camB);
      setKey(p.anim, cube.id, "rotation", 0, [0, 0, 0]); setKey(p.anim, cube.id, "rotation", 8, [0, 360, 0]); setKey(p.anim, cube.id, "position", 0, [0, 1.1, 0]); setKey(p.anim, cube.id, "position", 4, [0, 1.6, 0]); setKey(p.anim, cube.id, "position", 8, [0, 1.1, 0]);
      setKey(p.anim, ball.id, "position", 0, [3.4, 1.1, 0.6]); setKey(p.anim, ball.id, "position", 4, [3.4, 2.4, 0.6]); setKey(p.anim, ball.id, "position", 8, [3.4, 1.1, 0.6]);
      setKey(p.anim, ring.id, "rotation", 0, [70, 0, 0]); setKey(p.anim, ring.id, "rotation", 8, [70, 0, 360]);
      setKey(p.anim, camA.id, "position", 0, [9, 3.6, 10]); setKey(p.anim, camA.id, "position", 5, [-9, 3.2, 10]);
      setKey(p.anim, camA.id, "rotation", 0, [-12, 41, 0]); setKey(p.anim, camA.id, "rotation", 5, [-10, -41, 0]);
      setKey(p.anim, camB.id, "position", 5, [-1.5, 1.8, 8.5]); setKey(p.anim, camB.id, "position", 8, [1.5, 1.9, 7.4]);
      setKey(p.anim, camB.id, "rotation", 5, [-6, -9, 0]); setKey(p.anim, camB.id, "rotation", 8, [-6, 10, 0]);
      p.anim.cuts.push({ t: 0, id: camA.id }, { t: 5, id: camB.id });
      p.anim.audio.push({ t: 0, clip: "builtin:music_calm", volume: 0.5, loop: true });
    },
    "movie:world": function (p) {   // Golden hour: a hero walks past a campfire to the cabin by the pond; an establishing shot, then a follow shot
      p.settings.background = "sky"; p.settings.fog = 0.24; p.settings.bloom = 0.4; p.settings.duration = 12; p.settings.sunElevation = 9; p.settings.exposure = 1.05; p.settings.audio.music = "builtin:music_calm"; p.settings.audio.musicVolume = 0.4;
      p.settings.cinematic = { samples: 160, bounces: 5, tiles: 1, dof: true, fstop: 2.8, focus: 9 };
      p.objects.push(makeObject("terrain", { name: "Land", terrain: { size: 480, height: 30, scale: 0.008, octaves: 6, seed: 11, flat: 22 } }));
      p.objects.push(makeObject("light", { name: "Sun", light: { kind: "sun", color: "#ffb870", intensity: 3.6, distance: 0, angle: 45 }, position: [90, 26, -40] }));
      p.objects.push(makeObject("scatter", { name: "Pine forest", position: [0, 0, 0], scatter: { shape: "pine", count: 6000, radius: 230, seed: 6, scaleMin: 1, scaleMax: 2.2, terrain: "", maxSlope: 0.55, cell: 30, distance: 260, avoid: 24, tint: "#ffffff" } }));
      p.objects.push(makeObject("scatter", { name: "Rocks", position: [0, 0, 0], scatter: { shape: "rock", count: 800, radius: 230, seed: 8, scaleMin: 0.7, scaleMax: 2.8, terrain: "", maxSlope: 0.9, cell: 30, distance: 200, avoid: 12, tint: "#ffffff" } }));
      p.objects.push(makeObject("scatter", { name: "Grass", position: [0, 0, 0], scatter: { shape: "grass", count: 6000, radius: 60, seed: 3, scaleMin: 0.4, scaleMax: 0.8, terrain: "", maxSlope: 0.4, cell: 20, distance: 60, avoid: 0, tint: "#ffd9a0" } }));
      cabin(p, -9, -10, false); campfire(p, -1.5, -3);
      put(p, "cylinder", "Pond", [10, 0.04, -2], [10, 0.05, 8], "#e0884a", { mat: { metalness: 0.1, roughness: 0.04, opacity: 0.8, emissive: "#6a2c10", emissiveIntensity: 0.5 }, shadow: false });
      var h = makeObject("model", { name: "Hero", asset: "builtin:mannequin", position: [7, 0, 8], rotation: [0, 200, 0], anim: { clip: "Idle", speed: 1, loop: true, idle: "", walk: "", jump: "", fall: "" } });
      var camA = makeObject("camera", { name: "Establishing camera", position: [16, 7, 18], rotation: [-14, 38, 0] }); camA.camera.fov = 36;
      var camB = makeObject("camera", { name: "Follow camera", position: [10, 1.5, 6], rotation: [-3, 40, 0] }); camB.camera.fov = 34;
      p.objects.push(h, camA, camB);
      p.anim.clips.push({ id: h.id, t: 0, clip: "Wave", speed: 1, loop: false }, { id: h.id, t: 2, clip: "Idle", speed: 1, loop: true }, { id: h.id, t: 3.5, clip: "Walk", speed: 1, loop: true });
      setKey(p.anim, h.id, "position", 3.5, [7, 0, 8]); setKey(p.anim, h.id, "position", 12, [-5.5, 0, -2]);
      setKey(p.anim, h.id, "rotation", 0, [0, 200, 0]); setKey(p.anim, h.id, "rotation", 3.4, [0, 200, 0]); setKey(p.anim, h.id, "rotation", 3.5, [0, 125, 0]);
      setKey(p.anim, camA.id, "position", 0, [16, 7, 18]); setKey(p.anim, camA.id, "position", 6, [11, 5, 15]);
      setKey(p.anim, camA.id, "rotation", 0, [-14, 38, 0]); setKey(p.anim, camA.id, "rotation", 6, [-12, 32, 0]);
      setKey(p.anim, camB.id, "position", 6, [9.5, 1.5, 3]); setKey(p.anim, camB.id, "position", 12, [-1, 1.6, 2]);
      setKey(p.anim, camB.id, "rotation", 6, [-2, 52, 0]); setKey(p.anim, camB.id, "rotation", 12, [-4, 62, 0]);
      p.anim.cuts.push({ t: 0, id: camA.id }, { t: 6, id: camB.id });
      p.anim.audio.push({ t: 0, clip: "builtin:wind", volume: 0.4, loop: true });
    },
    "movie:physics": function (p) {   // Demolition: a heavy ball rolls down a ramp into a brick wall. The physics is baked into keyframes when you start.
      p.settings.background = "color"; p.settings.skyColor = "#1b1f2b"; p.settings.bloom = 0.35; p.settings.duration = 7; p.settings.fog = 0; p.settings.environment = 0.6;
      put(p, "plane", "Floor", [0, 0, 0], [80, 1, 80], "#7a7f8c", { phys: { body: "fixed", friction: 0.8, bounce: 0.05 }, mat: { roughness: 0.6 } });
      p.objects.push(makeObject("light", { name: "Sun", light: { kind: "sun", color: "#fff1dc", intensity: 3, distance: 0, angle: 45 }, position: [-8, 16, 10] }));
      lamp(p, "Rim light", "point", "#ffb070", 90, 40, [9, 5, -8]);
      put(p, "cube", "Ramp", [10, 2.9, 0], [14, 0.5, 3.4], "#3b4252", { rot: [0, 0, 22], phys: { body: "fixed", friction: 0.5 } });
      put(p, "sphere", "Wrecking ball", [15, 6.6, 0], [2.4, 2.4, 2.4], "#1d2128", { mat: { metalness: 0.95, roughness: 0.18 }, phys: { body: "dynamic", mass: 60, friction: 0.3, bounce: 0.1 } });
      var cols = ["#d1495b", "#edae49", "#00798c", "#30638e", "#8d5a97"];
      for (var r = 0; r < 7; r++) for (var c = 0; c < 8; c++) put(p, "cube", "Brick", [-1, 0.31 + r * 0.61, -4.3 + c * 1.23 + (r % 2 ? 0.6 : 0)], [0.7, 0.6, 1.2], cols[(r + c) % 5], { mat: { roughness: 0.6 }, phys: { body: "dynamic", mass: 2, friction: 0.7, bounce: 0.05 } });
      var camA = makeObject("camera", { name: "Side camera", position: [12, 4.5, 14], rotation: [-9, 33, 0] }); camA.camera.fov = 40;
      var camB = makeObject("camera", { name: "Impact camera", position: [-9, 2.4, 3], rotation: [-5, -69, 0] }); camB.camera.fov = 34;
      p.objects.push(camA, camB); p.anim.cuts.push({ t: 0, id: camA.id }, { t: 3.2, id: camB.id });
      p.anim.autobake = true;
      p.anim.audio.push({ t: 1.8, clip: "builtin:boom", volume: 0.9 });
    }
  };

  // ---- animation ------------------------------------------------------------------------------
  /** every way to travel between two keys. "bezier" uses the key's own curve (bz = x1, y1, x2, y2, like CSS). "spline" bends through neighbouring keys. */
  var EASES = [["smooth", "Smooth"], ["linear", "Steady"], ["step", "Jump"], ["in", "Slow start"], ["out", "Slow end"], ["inout", "Slow both ends"], ["back", "Overshoot"], ["bounce", "Bounce"], ["elastic", "Springy"], ["spline", "Curve through keys"], ["bezier", "Custom curve"]];
  function bezier(bz, u) {
    var x1 = bz[0], y1 = bz[1], x2 = bz[2], y2 = bz[3];
    function X(t) { var m = 1 - t; return 3 * m * m * t * x1 + 3 * m * t * t * x2 + t * t * t; }
    function Y(t) { var m = 1 - t; return 3 * m * m * t * y1 + 3 * m * t * t * y2 + t * t * t; }
    var lo = 0, hi = 1, t = u;
    for (var i = 0; i < 28; i++) { t = (lo + hi) / 2; if (X(t) < u) lo = t; else hi = t; }
    return Y(t);
  }
  function ease(kind, u, key) {
    if (kind === "step") return u < 1 ? 0 : 1;
    if (kind === "linear" || kind === "spline") return u;
    if (kind === "in") return u * u * u;
    if (kind === "out") { var m = 1 - u; return 1 - m * m * m; }
    if (kind === "inout") return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
    if (kind === "back") { var c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(u - 1, 3) + c1 * Math.pow(u - 1, 2); }
    if (kind === "bounce") { var n1 = 7.5625, d1 = 2.75; if (u < 1 / d1) return n1 * u * u; if (u < 2 / d1) { u -= 1.5 / d1; return n1 * u * u + 0.75; } if (u < 2.5 / d1) { u -= 2.25 / d1; return n1 * u * u + 0.9375; } u -= 2.625 / d1; return n1 * u * u + 0.984375; }
    if (kind === "elastic") { if (u <= 0) return 0; if (u >= 1) return 1; return Math.pow(2, -10 * u) * Math.sin((u * 10 - 0.75) * (2 * Math.PI / 3)) + 1; }
    if (kind === "bezier") return bezier((key && key.bz) || [0.42, 0, 0.58, 1], u);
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
        var u = (t - a.t) / Math.max(1e-9, b.t - a.t);
        if (a.e === "spline") {   // Catmull-Rom through the neighbouring keys
          var p0 = (track[i - 1] || a).v, p3 = (track[i + 2] || b).v, u2 = u * u, u3 = u2 * u;
          return a.v.map(function (x, j) { return 0.5 * ((2 * x) + (-p0[j] + b.v[j]) * u + (2 * p0[j] - 5 * x + 4 * b.v[j] - p3[j]) * u2 + (-p0[j] + 3 * x - 3 * b.v[j] + p3[j]) * u3); });
        }
        var k = ease(a.e || "smooth", u, a);
        return a.v.map(function (x, j) { return x + (b.v[j] - x) * k; });
      }
    }
    return last.v.slice();
  }
  // ---- sub-sequences: a piece of animation saved by name, then placed on the timeline as many times as you like ---------
  /** the shot playing for an object at time t (the last one placed wins), or null: {shot, seq, local} */
  function shotAt(anim, id, t) {
    var best = null; (anim.shots || []).forEach(function (sh) {
      var seq = (anim.seqs || []).filter(function (q) { return q.id === sh.seq; })[0]; if (!seq || !seq.tracks[id]) return;
      var sp = sh.speed > 0 ? sh.speed : 1, len = seq.dur / sp, fade = sh.blend > 0 ? sh.blend : 0; if (t < sh.t - 1e-9) return; if (!sh.loop && t > sh.t + len + fade + 1e-9) return;
      var local = (t - sh.t) * sp; if (sh.loop) local = seq.dur > 0 ? local % seq.dur : 0; else local = Math.min(local, seq.dur);
      // k: how much of the shot to use (fades in at the start, and out after the end)
      var k = 1; if (fade > 0) { k = Math.min(1, (t - sh.t) / fade); if (!sh.loop && t > sh.t + len) k = Math.max(0, 1 - (t - sh.t - len) / fade); }
      if (!best || sh.t >= best.shot.t) best = { shot: sh, seq: seq, local: local, k: k };
    }); return best;
  }
  /** a property's value at time t, looking at placed sub-sequences first (position and turn are moved by the shot, and a shot can fade in and out over the object's own keys) */
  function trackAt(anim, id, prop, t) {
    var sh = shotAt(anim, id, t), own = sampleTrack((anim.tracks[id] || {})[prop], t);
    if (sh && sh.seq.tracks[id][prop]) {
      var v = sampleTrack(sh.seq.tracks[id][prop], sh.local);
      if (v && prop === "position" && sh.shot.offset) { var yaw = (sh.shot.turn || 0) * Math.PI / 180, c = Math.cos(yaw), s = Math.sin(yaw); v = [v[0] * c + v[2] * s + sh.shot.offset[0], v[1] + sh.shot.offset[1], -v[0] * s + v[2] * c + sh.shot.offset[2]]; }
      else if (v && prop === "rotation" && sh.shot.turn) v = [v[0], v[1] + sh.shot.turn, v[2]];
      if (v) { if (sh.k < 1 && own) return v.map(function (x, j) { return own[j] + (x - own[j]) * sh.k; }); return v; }
    }
    return own;
  }
  /** all the property names an object has keys for (its own and in sub-sequences) */
  function propsOf(anim, id) {
    var o = {}; Object.keys(anim.tracks[id] || {}).forEach(function (k) { o[k] = 1; });
    (anim.seqs || []).forEach(function (q) { if (q.tracks[id]) Object.keys(q.tracks[id]).forEach(function (k) { o[k] = 1; }); });
    return Object.keys(o);
  }
  /** copy the keys between t0 and t1 into a new named sub-sequence (ids: which objects; empty = all that have keys) */
  function makeSequence(anim, name, t0, t1, ids) {
    var dur = Math.max(0.1, round(t1 - t0, 3)), seq = { id: "q" + Math.random().toString(36).slice(2, 8), name: name || "Sequence", dur: dur, tracks: {} };
    Object.keys(anim.tracks).forEach(function (id) {
      if (ids && ids.length && ids.indexOf(id) < 0) return;
      Object.keys(anim.tracks[id]).forEach(function (prop) {
        var tr = anim.tracks[id][prop], list = []; var a = sampleTrack(tr, t0), b = sampleTrack(tr, t1);
        list.push({ t: 0, v: a, e: (tr.filter(function (k) { return k.t <= t0 + 1e-6; }).pop() || tr[0]).e || "smooth" });
        tr.forEach(function (k) { if (k.t > t0 + 1e-3 && k.t < t1 - 1e-3) list.push({ t: round(k.t - t0, 3), v: k.v.slice(), e: k.e || "smooth", bz: k.bz }); });
        list.push({ t: dur, v: b, e: "smooth" });
        (seq.tracks[id] = seq.tracks[id] || {})[prop] = list;
      });
    });
    (anim.seqs = anim.seqs || []).push(seq); return seq;
  }
  function addShot(anim, seqId, t, over) {
    var sh = Object.assign({ id: "s" + Math.random().toString(36).slice(2, 8), seq: seqId, t: round(t, 3), speed: 1, loop: false, offset: [0, 0, 0], turn: 0 }, over || {});
    (anim.shots = anim.shots || []).push(sh); return sh;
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
    return {
      position: trackAt(anim, obj.id, "position", t) || obj.position.slice(),
      rotation: trackAt(anim, obj.id, "rotation", t) || obj.rotation.slice(),
      scale: trackAt(anim, obj.id, "scale", t) || obj.scale.slice()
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



  // ---- sound: built-in sounds made from maths (so they need no files), and a mixer for movie soundtracks ------------------------
  var SOUNDS = { jump: "Jump", coin: "Coin", hurt: "Ouch", win: "Win jingle", click: "Click", boom: "Explosion", laser: "Laser", step: "Footstep", wind: "Wind (loops)", music_calm: "Music: calm (loops)", music_action: "Music: action (loops)" };
  function rng(seed) { var a = seed >>> 0; return function () { a = (a + 0x6D2B79F5) >>> 0; var t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function env(i, n, a, r) { var t = i / n; return Math.min(1, t / a) * Math.pow(Math.max(0, 1 - t), r); }
  function synthSound(name, sr) {
    sr = sr || 48000; var r = rng(7), out, n, i, ph, f, v;
    function mk(sec) { n = Math.floor(sr * sec); out = new Float32Array(n); return out; }
    if (name === "jump") { mk(0.2); ph = 0; for (i = 0; i < n; i++) { f = 260 + 520 * (i / n); ph += 2 * Math.PI * f / sr; out[i] = Math.sin(ph) * 0.45 * env(i, n, 0.02, 1.4); } }
    else if (name === "coin") { mk(0.32); for (i = 0; i < n; i++) { var t = i / sr, fq = t < 0.08 ? 988 : 1319; out[i] = (Math.sin(2 * Math.PI * fq * t) * 0.35 + Math.sin(4 * Math.PI * fq * t) * 0.1) * env(i, n, 0.01, 2.2); } }
    else if (name === "hurt") { mk(0.38); ph = 0; for (i = 0; i < n; i++) { f = 220 - 150 * (i / n); ph += 2 * Math.PI * f / sr; var saw = ((ph / (2 * Math.PI)) % 1) * 2 - 1; out[i] = (saw * 0.35 + (r() - 0.5) * 0.25) * env(i, n, 0.01, 1.2); } }
    else if (name === "win") { mk(1.1); [523, 659, 784, 1047].forEach(function (fq, k) { var st = Math.floor(sr * 0.12 * k); for (var j = st; j < n; j++) { var tt = (j - st) / sr; out[j] += (Math.sin(2 * Math.PI * fq * tt) * 0.25 + Math.sin(4 * Math.PI * fq * tt) * 0.06) * Math.exp(-tt * 3.2); } }); }
    else if (name === "click") { mk(0.05); for (i = 0; i < n; i++) out[i] = Math.sin(2 * Math.PI * 1800 * i / sr) * 0.3 * env(i, n, 0.02, 3); }
    else if (name === "boom") { mk(0.9); var lp = 0; for (i = 0; i < n; i++) { lp += (( r() * 2 - 1) - lp) * (0.02 + 0.2 * (1 - i / n)); out[i] = lp * 1.2 * env(i, n, 0.005, 2.2) + Math.sin(2 * Math.PI * (55 - 30 * i / n) * i / sr) * 0.3 * env(i, n, 0.01, 2); } }
    else if (name === "laser") { mk(0.25); ph = 0; for (i = 0; i < n; i++) { f = 1800 - 1500 * (i / n); ph += 2 * Math.PI * f / sr; out[i] = Math.sign(Math.sin(ph)) * 0.18 * env(i, n, 0.01, 1.5); } }
    else if (name === "step") { mk(0.09); var l2 = 0; for (i = 0; i < n; i++) { l2 += ((r() * 2 - 1) - l2) * 0.25; out[i] = l2 * 0.6 * env(i, n, 0.03, 2.5); } }
    else if (name === "wind") { mk(4); var a1 = 0, a2 = 0; for (i = 0; i < n; i++) { a1 += ((r() * 2 - 1) - a1) * 0.01; a2 += (a1 - a2) * 0.05; var sw = 0.6 + 0.4 * Math.sin(2 * Math.PI * i / n * 2); out[i] = a2 * 6 * sw * Math.min(1, Math.min(i, n - i) / (sr * 0.2)); } }
    else if (name === "music_calm" || name === "music_action") {
      var act = name === "music_action", bpm = act ? 138 : 84, beat = 60 / bpm, bars = 8, secs = bars * 4 * beat; mk(secs);
      var chords = act ? [[57, 60, 64], [53, 57, 60], [55, 59, 62], [52, 55, 59]] : [[48, 55, 60, 64], [45, 52, 57, 60], [41, 48, 53, 57], [43, 50, 55, 59]];
      var midi = function (m) { return 440 * Math.pow(2, (m - 69) / 12); };
      for (var bar = 0; bar < bars; bar++) {
        var ch = chords[bar % 4];
        for (var q = 0; q < 4; q++) {
          var t0 = (bar * 4 + q) * beat;
          // arpeggio notes, two a beat
          for (var e = 0; e < 2; e++) {
            var note = ch[(q * 2 + e) % ch.length] + (act ? 12 : 12 * ((q + e) % 2)), st2 = Math.floor((t0 + e * beat / 2) * sr), ln = Math.floor(sr * beat * (act ? 0.45 : 0.9));
            for (var j = 0; j < ln && st2 + j < n; j++) { var tt2 = j / sr; out[st2 + j] += (Math.sin(2 * Math.PI * midi(note) * tt2) * 0.5 + Math.sin(4 * Math.PI * midi(note) * tt2) * 0.1) * Math.exp(-tt2 * (act ? 7 : 3.5)) * 0.13; }
          }
          if (q === 0 || (act && q === 2)) { var bs = Math.floor(t0 * sr), bl = Math.floor(sr * beat * 1.8); for (var k = 0; k < bl && bs + k < n; k++) out[bs + k] += Math.sin(2 * Math.PI * midi(ch[0] - 12) * k / sr) * 0.22 * Math.exp(-k / sr * 2.2); }
          if (act) { var ks = Math.floor(t0 * sr); for (var kk = 0; kk < sr * 0.12 && ks + kk < n; kk++) out[ks + kk] += Math.sin(2 * Math.PI * (120 - 90 * kk / (sr * 0.12)) * kk / sr) * 0.3 * Math.exp(-kk / sr * 25); }
        }
      }
      var fade = Math.floor(sr * 0.02); for (i = 0; i < fade; i++) { out[i] *= i / fade; out[n - 1 - i] *= i / fade; }
    }
    else { mk(0.1); }
    return out;
  }
  /** Mix sounds into a stereo soundtrack. items: [{data: Float32Array mono, t (seconds), volume, loop, pan -1..1, until}] */
  function mixTracks(items, sr, seconds) {
    var n = Math.ceil(seconds * sr), L = new Float32Array(n), R = new Float32Array(n);
    items.forEach(function (it) {
      var d = it.data, start = Math.floor(it.t * sr), end = it.until != null ? Math.min(n, Math.floor(it.until * sr)) : n, vol = it.volume == null ? 1 : it.volume, pan = it.pan || 0;
      var gl = vol * Math.cos((pan + 1) * Math.PI / 4), gr = vol * Math.sin((pan + 1) * Math.PI / 4);
      for (var i = start, j = 0; i < end && i < n; i++, j++) { if (j >= d.length) { if (!it.loop) break; j = 0; } if (i < 0) continue; L[i] += d[j] * gl * 1.414; R[i] += d[j] * gr * 1.414; }
    });
    for (var i = 0; i < n; i++) { L[i] = Math.tanh(L[i]); R[i] = Math.tanh(R[i]); }   // soft limiter, so a busy mix never clips
    return [L, R];
  }

  /** a .wav file (16 bit, stereo) from two arrays of samples */
  function makeWav(L, R, sr) {
    var n = L.length, b = new Uint8Array(44 + n * 4), v = new DataView(b.buffer);
    function str(o, t) { for (var i = 0; i < t.length; i++) b[o + i] = t.charCodeAt(i); }
    str(0, "RIFF"); v.setUint32(4, 36 + n * 4, true); str(8, "WAVE"); str(12, "fmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 2, true); v.setUint32(24, sr, true); v.setUint32(28, sr * 4, true); v.setUint16(32, 4, true); v.setUint16(34, 16, true); str(36, "data"); v.setUint32(40, n * 4, true);
    for (var i = 0, o = 44; i < n; i++, o += 4) { v.setInt16(o, Math.max(-1, Math.min(1, L[i])) * 32767, true); v.setInt16(o + 2, Math.max(-1, Math.min(1, R[i])) * 32767, true); }
    return b;
  }
  /** the header Opus needs inside a WebM file */
  function opusHead(channels, sr) { var b = new Uint8Array(19), v = new DataView(b.buffer); "OpusHead".split("").forEach(function (c, i) { b[i] = c.charCodeAt(0); }); b[8] = 1; b[9] = channels; v.setUint16(10, 312, true); v.setUint32(12, sr, true); v.setInt16(16, 0, true); b[18] = 0; return b; }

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
    var tl = [el(0xAE, cat([uintEl(0xD7, 1), uintEl(0x73C5, 1), uintEl(0x83, 1), strEl(0x86, o.codec === "vp8" ? "V_VP8" : "V_VP9"),
      el(0xE0, cat([uintEl(0xB0, o.width), uintEl(0xBA, o.height)]))]))];
    var a = o.audio;
    if (a) tl.push(el(0xAE, cat([uintEl(0xD7, 2), uintEl(0x73C5, 2), uintEl(0x83, 2), strEl(0x86, "A_OPUS"), el(0x63A2, a.description), uintEl(0x56AA, 6500000), uintEl(0x56BB, 80000000),
      el(0xE1, cat([f64El(0xB5, a.sampleRate), uintEl(0x9F, a.channels)]))])));
    var tracks = el(0x1654AE6B, cat(tl));
    var all = chunks.map(function (c) { return { ms: c.ms, key: c.key, data: c.data, track: 1 }; });
    if (a) a.chunks.forEach(function (c) { all.push({ ms: c.ms, key: true, data: c.data, track: 2 }); });
    all.sort(function (x, y) { return x.ms - y.ms || x.track - y.track; });
    var clusters = [], cues = [], cur = null, curStart = 0, pos = 0;
    var head = cat([info, tracks]);
    pos = head.length;
    function flush() { if (!cur) return; var c = el(0x1F43B675, cat(cur)); cues.push({ ms: curStart, pos: pos }); clusters.push(c); pos += c.length; cur = null; }
    all.forEach(function (ch) {
      if (!cur || ch.ms - curStart > 5000 || (ch.track === 1 && ch.key && ch.ms - curStart > 1500)) { flush(); curStart = ch.ms; cur = [uintEl(0xE7, ch.ms)]; }
      var rel = ch.ms - curStart;
      var blk = cat([new Uint8Array([0x80 | ch.track, (rel >> 8) & 255, rel & 255, ch.key ? 0x80 : 0]), ch.data]);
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
    if (p.kind === "game") p.logic = Object.assign({ mode: "script", script: "", graph: { nodes: [], wires: [], vars: [] }, ir: null }, p.logic || {});
    if (p.kind === "game") p.levels = Array.isArray(p.levels) ? p.levels : [];
    if (p.kind === "game") p.ui = p.ui && p.ui.screens ? p.ui : { screens: [] };
    p.settings = Object.assign(defaultSettings(p.kind), p.settings || {});
    p.objects = (p.objects || []).map(function (o) {
      var base = makeObject(o.type || "cube");
      var m = Object.assign({}, base, o);
      m.material = o.material === null ? null : material(o.material);
      m.behaviour = Object.assign(base.behaviour, o.behaviour || {});
      m.physics = Object.assign(base.physics, o.physics || {}); m.sound = Object.assign(base.sound, o.sound || {}); m.anim = Object.assign(base.anim, o.anim || {});
      if (o.light) m.light = Object.assign({ kind: "point", color: "#ffffff", intensity: 40, distance: 0, angle: 45 }, o.light);
      if (o.camera) m.camera = Object.assign({ fov: 45 }, o.camera);
      return m;
    });
    p.assets = p.assets || {};
    if (p.prefabs && p.prefabs.length) resolveVariants(p);
    p.anim = Object.assign(emptyAnim(), p.anim || {});
    p.anim.tracks = p.anim.tracks || {}; p.anim.seqs = p.anim.seqs || []; p.anim.shots = p.anim.shots || []; p.anim.cuts = p.anim.cuts || []; p.anim.audio = p.anim.audio || []; p.anim.clips = p.anim.clips || [];
    p.settings.audio = Object.assign(defaultSettings().audio, p.settings.audio || {}); p.settings.audio.events = Object.assign(defaultSettings().audio.events, p.settings.audio.events || {});
    return p;
  }

  // ---- prefab variants: an asset that stays linked to another asset and only keeps what is different ----------------------------------------
  function flatten(o, pre, out) { Object.keys(o).forEach(function (k) { var v = o[k], p = pre ? pre + "." + k : k; if (v && typeof v === "object" && !Array.isArray(v)) flatten(v, p, out); else out[p] = v; }); return out; }
  function rootsOf(list) { var ids = {}; list.forEach(function (o) { ids[o.id] = 1; }); return function (o) { return !o.parent || !ids[o.parent]; }; }
  /** what is different between the objects of an asset (baseObjs, placed around baseOrigin [x, z]) and a changed copy (objs, around origin [x, z]) */
  function variantOver(baseObjs, baseOrigin, objs, origin) {
    if (baseObjs.length !== objs.length) throw new Error("The selection has " + objs.length + " object(s) but the asset has " + baseObjs.length + ". Select the same things you placed.");
    var over = {}, bRoot = rootsOf(baseObjs), oRoot = rootsOf(objs);
    objs.forEach(function (o, i) {
      var b = baseObjs[i], fa = flatten(JSON.parse(JSON.stringify(b)), "", {}), fb = flatten(JSON.parse(JSON.stringify(o)), "", {});
      if (bRoot(b)) fa.position = [fa.position[0] - baseOrigin[0], fa.position[1], fa.position[2] - baseOrigin[1]];
      if (oRoot(o)) fb.position = [fb.position[0] - origin[0], fb.position[1], fb.position[2] - origin[1]];
      var d = {}; Object.keys(fb).forEach(function (k) { if (k === "id" || k === "parent") return; if (JSON.stringify(fa[k]) !== JSON.stringify(fb[k])) d[k] = fb[k]; });
      Object.keys(fa).forEach(function (k) { if (k === "id" || k === "parent") return; if (!(k in fb)) d[k] = null; });
      if (Object.keys(d).length) over[i] = d;
    });
    return over;
  }
  function setPath(o, path, v) { var ks = path.split("."), t = o; for (var i = 0; i < ks.length - 1; i++) { if (!t[ks[i]] || typeof t[ks[i]] !== "object") t[ks[i]] = {}; t = t[ks[i]]; } if (v === null) delete t[ks[ks.length - 1]]; else t[ks[ks.length - 1]] = v; }
  /** the objects of a variant: the base asset's objects with the saved differences put on top */
  function variantApply(base, over) {
    var objs = JSON.parse(JSON.stringify(base.objs)), root = rootsOf(objs);
    Object.keys(over || {}).forEach(function (i) { var o = objs[+i]; if (!o) return; Object.keys(over[i]).forEach(function (k) { var v = over[i][k]; if (k === "position" && root(o) && v) v = [v[0] + base.origin[0], v[1], v[2] + base.origin[1]]; setPath(o, k, v === null ? null : JSON.parse(JSON.stringify(v))); }); });
    return objs;
  }
  /** keep every variant up to date with its base asset (a variant keeps its own object ids) */
  function resolveVariants(p) {
    var list = p.prefabs || []; list.forEach(function (a) {
      if (!a.base) return; var b = list.find(function (x) { return x.id === a.base && x !== a; }); if (!b) return;
      var made = variantApply(b, a.over); var oldIds = (a.objs || []).map(function (o) { return o.id; });
      made.forEach(function (o, i) { if (oldIds[i]) { var from = o.id; o.id = oldIds[i]; made.forEach(function (x) { if (x.parent === from) x.parent = oldIds[i]; }); } });
      a.objs = made; a.origin = b.origin.slice();
    });
    return p;
  }

  var api = {
    variantOver: variantOver, variantApply: variantApply, resolveVariants: resolveVariants,
    VERSION: VERSION, SHAPES: SHAPES, uid: uid, clone: clone, material: material, makeObject: makeObject, newProject: newProject,
    defaultSettings: defaultSettings, sampleTrack: sampleTrack, trackAt: trackAt, propsOf: propsOf, shotAt: shotAt, makeSequence: makeSequence, addShot: addShot, EASES: EASES, setKey: setKey, removeKey: removeKey, poseAt: poseAt, cameraAt: cameraAt,
    rotateXYZ: rotateXYZ, exportHL: exportHL, makeZip: makeZip, muxWebM: muxWebM, SOUNDS: SOUNDS, synthSound: synthSound, mixTracks: mixTracks, makeWav: makeWav, opusHead: opusHead, crc32: crc32, validate: validate, TEMPLATES: Object.keys(TEMPLATES)
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.HLStudioCore = api;
})(typeof self !== "undefined" ? self : this);
