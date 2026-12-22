/* HumanLang Play: game logic. Two ways to write it, one engine.
   - Script: plain HumanLang text   ("when the player touches Keycard" ...)
   - Flow:   nodes and wires, like Unreal Blueprints but simpler
   Both become the same small program ("IR") that the game engine (logic.js) runs. No page and no 3D in here, so it can be tested in node. */
(function (root) {
  "use strict";

  // ---------------------------------------------------------------- what exists: events, actions, values
  // field types: num (a number or a value), str (text or a value), any (anything), obj (an object by name), name (a plain word), sel (a choice)
  var EVENTS = {
    start: { title: "When the game starts", say: "the game starts", f: [] },
    every: { title: "Every few seconds", say: "every N seconds", f: [["secs", "Seconds", "lit", 1]] },
    touch: { title: "When the player touches", f: [["obj", "Object", "obj", ""]] },
    enter: { title: "When the player enters", f: [["obj", "Area", "obj", ""]] },
    leave: { title: "When the player leaves", f: [["obj", "Area", "obj", ""]] },
    use: { title: "When the player uses (E)", f: [["obj", "Object", "obj", ""]] },
    key: { title: "When a key is pressed", f: [["key", "Key", "lit", "F"]] },
    eliminated: { title: "When this is eliminated", f: [["obj", "Who", "obj", ""]] },
    spotted: { title: "When a guard sees the player", f: [] },
    bodyfound: { title: "When a body is found", f: [] },
    caught: { title: "When the player is caught", f: [] },
    calm: { title: "When the guards calm down", f: [] },
    objectives: { title: "When all objectives are done", f: [] },
    exit: { title: "When the player reaches the exit", f: [] },
    timer: { title: "When a timer ends", f: [["name", "Timer", "lit", "alarm"]] },
    hurt: { title: "When the player is hurt", f: [] },
    died: { title: "When the player dies", f: [] },
    destroyed: { title: "When this is destroyed", f: [["obj", "Who", "obj", ""]] },
    change: { title: "When a slider, switch or choice changes", f: [["name", "Item", "lit", "Volume"]] },
    define: { title: "Define a function (reusable steps)", f: [["name", "Name", "lit", "myFunction"], ["params", "Inputs (comma separated)", "lit", ""]] },
    getIn: { title: "When the player gets in a vehicle", f: [["name", "Vehicle (blank = any)", "lit", ""]] },
    getOut: { title: "When the player gets out of a vehicle", f: [["name", "Vehicle (blank = any)", "lit", ""]] },
    arrived: { title: "When a vehicle reaches where it was sent", f: [["name", "Vehicle (blank = any)", "lit", ""]] },
    level: { title: "When a level starts", f: [["name", "Level", "lit", "Main"]] },
    click: { title: "When a button is clicked", f: [["name", "Button", "lit", "Play"]] },
    message: { title: "When a message arrives", f: [["text", "Message", "lit", "go"], ["params", "Values it brings (comma separated)", "lit", ""]] }
  };
  var STMTS = {
    set: { title: "Set variable", cat: "Variables", f: [["name", "Variable", "name", "score"], ["value", "Value", "any", 0]] },
    add: { title: "Add to variable", cat: "Variables", f: [["name", "Variable", "name", "score"], ["value", "Amount", "num", 1]] },
    if: { title: "If", cat: "Flow", f: [["cond", "Condition", "bool", true]] },
    repeat: { title: "Repeat", cat: "Flow", f: [["n", "Times", "num", 3]] },
    wait: { title: "Wait", cat: "Flow", f: [["secs", "Seconds", "num", 1]] },
    msg: { title: "Show message", cat: "Screen", f: [["text", "Text", "str", "Hello!"], ["secs", "Seconds", "num", 3]] },
    objAdd: { title: "Add objective", cat: "Mission", f: [["text", "Objective", "str", "Do something"]] },
    objDone: { title: "Complete objective", cat: "Mission", f: [["text", "Objective", "str", "Do something"]] },
    objFail: { title: "Fail objective", cat: "Mission", f: [["text", "Objective", "str", "Do something"]] },
    win: { title: "Win the mission", cat: "Mission", f: [["text", "Text", "str", "Mission complete"]] },
    fail: { title: "Fail the mission", cat: "Mission", f: [["text", "Text", "str", "Mission failed"]] },
    sound: { title: "Play sound", cat: "Screen", f: [["name", "Sound", "name", "coin"]] },
    moveTo: { title: "Move to a place", cat: "Objects", f: [["obj", "Object", "obj", ""], ["x", "X", "num", 0], ["y", "Y", "num", 0], ["z", "Z", "num", 0], ["secs", "Seconds", "num", 1]] },
    moveBy: { title: "Move by", cat: "Objects", f: [["obj", "Object", "obj", ""], ["x", "X", "num", 0], ["y", "Y", "num", 2], ["z", "Z", "num", 0], ["secs", "Seconds", "num", 1]] },
    moveToObj: { title: "Move to another object", cat: "Objects", f: [["obj", "Object", "obj", ""], ["target", "To", "obj", ""], ["secs", "Seconds", "num", 1]] },
    turn: { title: "Turn", cat: "Objects", f: [["obj", "Object", "obj", ""], ["deg", "Degrees", "num", 90], ["secs", "Seconds", "num", 1]] },
    show: { title: "Show object", cat: "Objects", f: [["obj", "Object", "obj", ""]] },
    hide: { title: "Hide object", cat: "Objects", f: [["obj", "Object", "obj", ""]] },
    remove: { title: "Remove object", cat: "Objects", f: [["obj", "Object", "obj", ""]] },
    open: { title: "Open door", cat: "Objects", f: [["obj", "Door", "obj", ""]] },
    close: { title: "Close door", cat: "Objects", f: [["obj", "Door", "obj", ""]] },
    paint: { title: "Paint object", cat: "Objects", f: [["obj", "Object", "obj", ""], ["color", "Colour", "name", "red"]] },
    tpPlayer: { title: "Teleport the player", cat: "Player", f: [["x", "X", "num", 0], ["y", "Y", "num", 1], ["z", "Z", "num", 0]] },
    tpPlayerObj: { title: "Teleport the player to", cat: "Player", f: [["target", "To", "obj", ""]] },
    tpObj: { title: "Teleport object to", cat: "Objects", f: [["obj", "Object", "obj", ""], ["target", "To", "obj", ""]] },
    give: { title: "Give the player an item", cat: "Player", f: [["item", "Item", "str", "keycard"]] },
    take: { title: "Take an item away", cat: "Player", f: [["item", "Item", "str", "keycard"]] },
    outfit: { title: "Change the player's outfit", cat: "Player", f: [["name", "Outfit", "name", "guard"]] },
    alert: { title: "Alert the guards", cat: "Guards", f: [] },
    calmDown: { title: "Calm the guards", cat: "Guards", f: [] },
    goto: { title: "Send a character to", cat: "Guards", f: [["obj", "Who", "obj", ""], ["target", "To", "obj", ""]] },
    patrol: { title: "Let a character patrol", cat: "Guards", f: [["obj", "Who", "obj", ""]] },
    ragdoll: { title: "Make a character go limp (ragdoll)", cat: "Animation", f: [["obj", "Who", "obj", ""], ["force", "Shove", "num", 0]] },
    getUp: { title: "Stop the ragdoll", cat: "Animation", f: [["obj", "Who", "obj", ""]] },
    lookAt: { title: "Make a character look at", cat: "Animation", f: [["obj", "Who", "obj", ""], ["target", "Looks at", "obj", "player"]] },
    stopLooking: { title: "Stop looking", cat: "Animation", f: [["obj", "Who", "obj", ""]] },
    setParam: { title: "Set an animation value", cat: "Animation", f: [["obj", "Who", "obj", ""], ["name", "Value name", "name", "hurt"], ["value", "To", "num", 1]] },
    trigger: { title: "Fire an animation trigger", cat: "Animation", f: [["obj", "Who", "obj", ""], ["name", "Trigger", "name", "attack"]] },
    setFlag: { title: "Set a behaviour flag", cat: "Animation", f: [["obj", "Who", "obj", ""], ["name", "Flag", "name", "alarm"], ["on", "On (1) or off (0)", "num", 1]] },
    kill: { title: "Eliminate a character", cat: "Guards", f: [["obj", "Who", "obj", ""]] },
    damage: { title: "Damage", cat: "Health", f: [["obj", "Who", "obj", ""], ["amount", "Amount", "num", 25]] },
    heal: { title: "Heal", cat: "Health", f: [["obj", "Who", "obj", "player"], ["amount", "Amount", "num", 25]] },
    setHealth: { title: "Set health", cat: "Health", f: [["obj", "Who", "obj", "player"], ["amount", "Health", "num", 100]] },
    spawn: { title: "Spawn a copy", cat: "Objects", f: [["obj", "Copy of", "obj", ""], ["target", "At", "obj", ""]] },
    showVar: { title: "Show a variable on screen", cat: "Screen", f: [["name", "Variable", "name", "score"]] },
    fxOn: { title: "Start an effect", cat: "Effects", f: [["obj", "Effect", "obj", ""]] },
    fxOff: { title: "Stop an effect", cat: "Effects", f: [["obj", "Effect", "obj", ""]] },
    fxBurst: { title: "Fire an effect once (burst)", cat: "Effects", f: [["obj", "Effect", "obj", ""]] },
    uiShow: { title: "Show a screen", cat: "Menus", f: [["name", "Screen", "name", "Pause"]] },
    uiHide: { title: "Hide a screen", cat: "Menus", f: [["name", "Screen", "name", "Pause"]] },
    uiText: { title: "Change the text of a menu item", cat: "Menus", f: [["name", "Item", "name", "Label"], ["text", "Text", "str", "Hello"]] },
    restartGame: { title: "Restart the game", cat: "Menus", f: [] },
    quitGame: { title: "Leave the game", cat: "Menus", f: [] },
    call: { title: "Run a function", cat: "Functions", f: [["name", "Function", "name", "myFunction"],].concat((function(){var r=[];for(var i=1;i<=16;i++)r.push(["arg"+i,"Input "+i,"any",""]);return r;})()) },
    giveBack: { title: "Give back a value (and stop)", cat: "Functions", f: [["value", "Value", "any", 0]] },
    let: { title: "Make a variable just for this function", cat: "Functions", f: [["name", "Name", "name", "temp"], ["value", "Value", "any", 0]] },
    listAdd: { title: "Add to a list", cat: "Lists", f: [["value", "Value", "any", ""], ["list", "List", "name", "scores"]] },
    listRemove: { title: "Remove item N from a list", cat: "Lists", f: [["index", "Position", "num", 1], ["list", "List", "name", "scores"]] },
    listClear: { title: "Empty a list", cat: "Lists", f: [["list", "List", "name", "scores"]] },
    forEach: { title: "For each item in a list", cat: "Lists", f: [["name", "Call each one", "name", "item"], ["list", "List", "name", "scores"]] },
    enterCar: { title: "Put the player in a vehicle", cat: "Vehicles", f: [["obj", "Vehicle", "obj", "Car"]] },
    exitCar: { title: "Get the player out of the vehicle", cat: "Vehicles", f: [] },
    driveTo: { title: "Send a vehicle driving to", cat: "Vehicles", f: [["obj", "Vehicle", "obj", "Car"], ["target", "Place", "obj", "Marker"]] },
    stopCar: { title: "Stop a vehicle", cat: "Vehicles", f: [["obj", "Vehicle", "obj", "Car"]] },
    goLevel: { title: "Go to a level", cat: "Levels and saving", f: [["name", "Level", "name", "Level2"]] },
    saveGame: { title: "Save the game", cat: "Levels and saving", f: [["slot", "Slot", "name", "main"]] },
    loadGame: { title: "Load the saved game", cat: "Levels and saving", f: [["slot", "Slot", "name", "main"]] },
    remember: { title: "Remember a variable between plays", cat: "Levels and saving", f: [["name", "Variable", "name", "volume"]] },
    respawn: { title: "Respawn the player", cat: "Player", f: [] },
    send: { title: "Send a message", cat: "Flow", f: [["text", "Message", "name", "go"]].concat((function(){var r=[];for(var i=1;i<=16;i++)r.push(["arg"+i,"Value "+i,"any",""]);return r;})()) },
    log: { title: "Write to the Console", cat: "Debug", f: [["level", "Kind (log, warn or error)", "name", "log"], ["value", "Value", "any", ""]] },
    assert: { title: "Check that something is true (Console error if not)", cat: "Debug", f: [["cond", "Condition", "bool", true], ["text", "Message", "str", ""]] },
    breakpoint: { title: "Breakpoint (pause the game here)", cat: "Debug", f: [] },
    plugin: { title: "A plugin action", cat: "Plugins", f: [["name", "Action", "name", ""]].concat((function(){var r=[];for(var i=1;i<=16;i++)r.push(["arg"+i,"Value "+i,"any",""]);return r;})()) },
    timer: { title: "Start a timer", cat: "Flow", f: [["name", "Timer", "name", "alarm"], ["secs", "Seconds", "num", 10]] }
  };
  var FNS = {   // values
    plugin: { title: "A plugin value", f: [["name", "Value", "name", ""]].concat((function(){var r=[];for(var i=1;i<=16;i++)r.push(["arg"+i,"Value "+i,"any",""]);return r;})()), type: "any" },
    has: { title: "Player has item", f: [["item", "Item", "str", "keycard"]], type: "bool" },
    wearing: { title: "Player wears outfit", f: [["item", "Outfit", "str", "guard"]], type: "bool" },
    inzone: { title: "Player is in area", f: [["obj", "Area", "obj", ""]], type: "bool" },
    dist: { title: "Distance between", f: [["a", "From", "obj", "player"], ["b", "To", "obj", ""]], type: "num" },
    dead: { title: "Is eliminated", f: [["obj", "Who", "obj", ""]], type: "bool" },
    objdone: { title: "Objective is done", f: [["text", "Objective", "str", ""]], type: "bool" },
    health: { title: "Health of", f: [["obj", "Who", "obj", "player"]], type: "num" },
    callf: { title: "Value of a function", f: [["name", "Function", "name", "myFunction"],].concat((function(){var r=[];for(var i=1;i<=16;i++)r.push(["arg"+i,"Input "+i,"any",""]);return r;})()), type: "any" },
    listof: { title: "A list of values", f: (function(){var r=[];for(var i=1;i<=16;i++)r.push(["arg"+i,"Value "+i,"any",""]);return r;})() },
    item: { title: "Item N of a list", f: [["n", "Position", "num", 1], ["list", "List", "name", "scores"]], type: "any" },
    length: { title: "Length of a list", f: [["list", "List", "name", "scores"]], type: "num" },
    contains: { title: "List contains", f: [["list", "List", "name", "scores"], ["value", "Value", "any", ""]], type: "bool" },
    randitem: { title: "A random item of a list", f: [["list", "List", "name", "scores"]], type: "any" },
    savedgame: { title: "A saved game exists", f: [["slot", "Slot", "name", "main"]], type: "bool" },
    driving: { title: "The player is driving", f: [], type: "bool" },
    swimming: { title: "The player is swimming", f: [], type: "bool" },
    carspeed: { title: "Speed of a vehicle", f: [["obj", "Vehicle", "obj", "Car"]], type: "num" },
    inlevel: { title: "The current level is", f: [["name", "Level", "name", "Main"]], type: "bool" },
    count: { title: "Number of (name starts with)", f: [["name", "Name", "str", "Enemy"]], type: "num" },
    alldone: { title: "All objectives done", f: [], type: "bool" },
    rand: { title: "Random number", f: [["a", "From", "num", 1], ["b", "To", "num", 10]], type: "num" },
    pos: { title: "Player position", f: [["axis", "Axis", "name", "x"]], type: "num" },
    susp: { title: "Suspicion (0 to 100)", f: [], type: "num" },
    time: { title: "Seconds since start", f: [], type: "num" },
    alerted: { title: "Guards are alerted", f: [], type: "bool" },
    outfitName: { title: "Player's outfit", f: [], type: "str" }
  };
  var SOUNDS = ["coin", "jump", "hurt", "win", "click", "boom"];
  var COLORS = { red: "#e5484d", green: "#3fae5a", blue: "#3b82f6", yellow: "#ffd60a", orange: "#ff8a1f", purple: "#8b5cf6", pink: "#ff5fa2", white: "#ffffff", black: "#14161b", grey: "#8b909c", gray: "#8b909c", brown: "#8a5a34" };

  function esc(s) { return String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }
  var N = function (v) { return { t: "num", v: v }; }, T = function (v) { return { t: "str", v: v }; };

  // ---------------------------------------------------------------- Script text -> program
  function compileScript(text, names, opts) {
    var plugA = (opts && opts.actions) || [], plugV = (opts && opts.values) || [];
    var errors = [], vars = [], handlers = [], tests = [], objNames = (names || []).slice().sort(function (a, b) { return b.length - a.length; });
    var lines = String(text || "").split(/\r?\n/).map(function (raw, i) {
      var s = raw.replace(/\t/g, "    "), ind = s.match(/^ */)[0].length; s = s.trim();
      if (!s || /^(note:|#|\/\/)/i.test(s)) return null;
      return { n: i + 1, ind: ind, s: s.replace(/:\s*$/, "") };
    }).filter(Boolean);
    var funcNames = []; lines.forEach(function (l) { var d = l.s.match(/^define (?:a )?(?:function )?(\w+)/i); if (d && funcNames.indexOf(d[1]) < 0) funcNames.push(d[1]); });
    function err(n, msg) { errors.push({ line: n, msg: msg }); }
    function canon(nm) { var l = nm.toLowerCase(); for (var i = 0; i < objNames.length; i++) if (objNames[i].toLowerCase() === l) return objNames[i]; return nm; }

    // pull quoted strings out, so their words are never read as code
    function mask(s) {
      var strs = []; var out = s.replace(/"([^"]*)"|“([^”]*)”/g, function (m, a, b) { strs.push(a != null ? a : b); return " ¶" + (strs.length - 1) + "¶ "; });
      return { s: out.replace(/\s+/g, " ").trim(), strs: strs };
    }
    function objRe() { return "(?:@PLAYER|¶\\d+¶" + (objNames.length ? "|" + objNames.map(esc).join("|") : "|[A-Za-z_][\\w]*") + ")"; }
    function objVal(s, m, n) {
      s = (s || "").trim().replace(/^the\s+/i, function (x) { return objNames.some(function (o) { return /^the\s/i.test(o) && o.toLowerCase() === (x + "").toLowerCase(); }) ? x : ""; });
      var q = s.match(/^¶(\d+)¶$/); if (q) s = m.strs[+q[1]];
      if (/^player$/i.test(s) || /^@PLAYER$/.test(s)) return "player";
      var c = canon(s); if (objNames.length && objNames.indexOf(c) < 0 && c !== "player") err(n, "There is no object called \"" + s + "\". Check the name in the Outliner.");
      return c;
    }
    // ---- values
    function parseValue(src, m, n) {
      var atoms = [];
      var s = " " + src + " ", O = objRe();
      function take(re, mk) { s = s.replace(re, function () { var a = [].slice.call(arguments); atoms.push(mk(a)); return " §" + (atoms.length - 1) + "§ "; }); }
      plugV.forEach(function (pat) { take(new RegExp(esc(pat).replace(/\\\{\w+\\\}/g, "(¶\\d+¶|[\\w.]+)"), "gi"), function (a) { var pf = { name: pat }; var ng = (pat.match(/\{\w+\}/g) || []).length; for (var i = 1; i <= ng && i <= 16; i++) pf["arg" + i] = plugArg(a[i], m, n); return { t: "fn", k: "plugin", f: pf }; }); });
      if (/^\s*list of /i.test(s)) { var lo = s.replace(/^\s*list of /i, ""), lf = {}; lo.split(",").forEach(function (a, i) { if (i < 16) lf["arg" + (i + 1)] = parseValue(a.trim(), m, n); }); return { t: "fn", k: "listof", f: lf }; }
      if (funcNames.length) take(new RegExp("\\b(" + funcNames.join("|") + ")\\(([^()]*)\\)", "gi"), function (a) { var cf = { name: a[1] }; (a[2] || "").split(",").forEach(function (x, i) { if (x.trim() && i < 16) cf["arg" + (i + 1)] = parseValue(x.trim(), m, n); }); return { t: "fn", k: "callf", f: cf }; });
      take(/\brandom item of (?:the )?(?:list )?(\w+)/gi, function (a) { return { t: "fn", k: "randitem", f: { list: a[1] } }; });
      take(/\bitem (§\d+§|¶\d+¶|\d+(?:\.\d+)?|\w+) of (?:the )?(?:list )?(\w+)/gi, function (a) { return { t: "fn", k: "item", f: { n: parseValue(a[1], m, n), list: a[2] } }; });
      take(/\b(?:the )?(?:length|size) of (?:the )?(?:list )?(\w+)/gi, function (a) { return { t: "fn", k: "length", f: { list: a[1] } }; });
      take(/\b(\w+) contains (¶\d+¶|\d+(?:\.\d+)?|\w+)/gi, function (a) { return { t: "fn", k: "contains", f: { list: a[1], value: parseValue(a[2], m, n) } }; });
      s = s.replace(/\bthe player(?:'s)? (?=(?:x|y|z)\b)/gi, "the player ");
      take(new RegExp("\\bdistance (?:from|between) (the player|" + O + ") (?:to|and) (the player|" + O + ")", "gi"), function (a) { return { t: "fn", k: "dist", f: { a: objVal(a[1].replace(/^the player$/i, "player"), m, n), b: objVal(a[2].replace(/^the player$/i, "player"), m, n) } }; });
      take(/\bthe player has (¶\d+¶|\w+)/gi, function (a) { return { t: "fn", k: "has", f: { item: itemExpr(a[1], m) } }; });
      take(/\bthe player is wearing (¶\d+¶|\w+)/gi, function (a) { return { t: "fn", k: "wearing", f: { item: itemExpr(a[1], m) } }; });
      take(new RegExp("\\bthe player is (?:in|inside) (" + O + ")", "gi"), function (a) { return { t: "fn", k: "inzone", f: { obj: objVal(a[1], m, n) } }; });
      take(new RegExp("\\b(" + O + ") is (?:eliminated|dead|killed)", "gi"), function (a) { return { t: "fn", k: "dead", f: { obj: objVal(a[1], m, n) } }; });
      take(/\bobjective (¶\d+¶) is (?:done|complete|completed)/gi, function (a) { return { t: "fn", k: "objdone", f: { text: itemExpr(a[1], m) } }; });
      take(new RegExp("\\bhealth of (the player|" + O + ")", "gi"), function (a) { return { t: "fn", k: "health", f: { obj: objVal(a[1].replace(/^the player$/i, "player"), m, n) } }; });
      take(/\bthe number of (¶\d+¶)/gi, function (a) { return { t: "fn", k: "count", f: { name: itemExpr(a[1], m) } }; });
      take(/\ball objectives are (?:done|complete|completed)/gi, function () { return { t: "fn", k: "alldone", f: {} }; });
      take(/\bthe guards are alerted/gi, function () { return { t: "fn", k: "alerted", f: {} }; });
      take(/\brandom from (\S+) to (\S+)/gi, function (a) { return { t: "fn", k: "rand", f: { a: parseValue(a[1], m, n), b: parseValue(a[2], m, n) } }; });
      take(/\bthe player (x|y|z)\b/gi, function (a) { return { t: "fn", k: "pos", f: { axis: a[1].toLowerCase() } }; });
      take(/\bthe player's outfit\b|\bthe outfit\b/gi, function () { return { t: "fn", k: "outfitName", f: {} }; });
      take(/\bsuspicion\b/gi, function () { return { t: "fn", k: "susp", f: {} }; });
      take(/\ba saved game exists\b/gi, function () { return { t: "fn", k: "savedgame", f: { slot: "main" } }; });
      take(/\bthe player is driving\b/gi, function () { return { t: "fn", k: "driving", f: {} }; });
      take(/\bthe player is (?:swimming|in (?:the )?water)\b/gi, function () { return { t: "fn", k: "swimming", f: {} }; });
      take(new RegExp("\\bspeed of (" + O + ")", "gi"), function (a) { return { t: "fn", k: "carspeed", f: { obj: objVal(a[1], m, n) } }; });
      take(/\bthe current level is (¶\d+¶|\w+)/gi, function (a) { return { t: "fn", k: "inlevel", f: { name: plain(a[1], m) } }; });
      take(/\b(?:the )?time\b/gi, function () { return { t: "fn", k: "time", f: {} }; });
      // tokens
      var toks = [], re = /§(\d+)§|¶(\d+)¶|(\d+(?:\.\d+)?)|(>=|<=|!=|==|[-+*\/()=<>,])|([A-Za-z_]\w*)/g, mt;
      while ((mt = re.exec(s))) {
        if (mt[1] != null) toks.push({ a: atoms[+mt[1]] }); else if (mt[2] != null) toks.push({ a: T(m.strs[+mt[2]]) }); else if (mt[3] != null) toks.push({ a: N(parseFloat(mt[3])) });
        else if (mt[4]) toks.push({ op: mt[4] }); else toks.push({ w: mt[5].toLowerCase(), raw: mt[5] });
      }
      var i = 0;
      function peekWords(list) { for (var k = 0; k < list.length; k++) { var t = toks[i + k]; if (!t || t.w !== list[k]) return false; } return true; }
      function orE() { var a = andE(); while (toks[i] && toks[i].w === "or") { i++; a = { t: "bin", op: "or", a: a, b: andE() }; } return a; }
      function andE() { var a = notE(); while (toks[i] && toks[i].w === "and") { i++; a = { t: "bin", op: "and", a: a, b: notE() }; } return a; }
      function notE() { if (toks[i] && toks[i].w === "not") { i++; return { t: "not", a: notE() }; } return cmpE(); }
      function cmpE() {
        var a = addE(), op = null;
        if (peekWords(["is", "not"])) { op = "!="; i += 2; } else if (peekWords(["is", "more", "than"]) || peekWords(["is", "greater", "than"])) { op = ">"; i += 3; } else if (peekWords(["is", "less", "than"]) || peekWords(["is", "fewer", "than"])) { op = "<"; i += 3; }
        else if (peekWords(["is", "at", "least"])) { op = ">="; i += 3; } else if (peekWords(["is", "at", "most"])) { op = "<="; i += 3; } else if (peekWords(["is"]) || peekWords(["equals"])) { op = "=="; i++; }
        else if (toks[i] && toks[i].op && /^(>=|<=|!=|==|=|<|>)$/.test(toks[i].op)) { op = toks[i].op === "=" ? "==" : toks[i].op; i++; }
        if (!op) return a; return { t: "bin", op: op, a: a, b: addE() };
      }
      function addE() { var a = mulE(); while (toks[i] && toks[i].op && /^[-+]$/.test(toks[i].op)) { var o = toks[i++].op; a = { t: "bin", op: o, a: a, b: mulE() }; } return a; }
      function mulE() { var a = unE(); while (toks[i] && toks[i].op && /^[*\/]$/.test(toks[i].op)) { var o = toks[i++].op; a = { t: "bin", op: o, a: a, b: unE() }; } return a; }
      function unE() { if (toks[i] && toks[i].op === "-") { i++; return { t: "bin", op: "-", a: N(0), b: unE() }; } return prim(); }
      function prim() {
        var t = toks[i++]; if (!t) { err(n, "A value is missing here."); return N(0); }
        if (t.a) return t.a; if (t.op === "(") { var e = orE(); if (toks[i] && toks[i].op === ")") i++; return e; }
        if (t.w === "true" || t.w === "yes") return { t: "bool", v: true }; if (t.w === "false" || t.w === "no") return { t: "bool", v: false };
        if (t.w) return { t: "var", v: t.raw };
        err(n, "I did not understand \"" + (t.op || "") + "\" in this value."); return N(0);
      }
      var e = orE(); if (i < toks.length) err(n, "I did not understand the end of this value.");
      return e;
    }
    function itemExpr(tok, m) { var q = tok.match(/^¶(\d+)¶$/); return T(q ? m.strs[+q[1]] : tok.toLowerCase()); }

    // ---- statements
    function parseStmt(line) {
      var m = mask(line.s), s = m.s, n = line.n, O = objRe(), r;
      function V(x) { return parseValue(x, m, n); }
      function OB(x) { return objVal(x.replace(/^the player$/i, "player"), m, n); }
      function secs(x) { return x ? V(x) : N(1); }
      var OV = "(?: (?:over|in|for) (.+?) seconds?)?$";
      if ((r = s.match(/^set (\w+) to (.+)$/i))) return { k: "set", f: { name: r[1], value: V(r[2]) } };
      if ((r = s.match(new RegExp("^(?:damage|hurt) (the player|" + O + ") by (.+)$", "i")))) return { k: "damage", f: { obj: OB(r[1]), amount: V(r[2]) } };
      if ((r = s.match(new RegExp("^heal (the player|" + O + ") by (.+)$", "i")))) return { k: "heal", f: { obj: OB(r[1]), amount: V(r[2]) } };
      if ((r = s.match(new RegExp("^set health of (the player|" + O + ") to (.+)$", "i")))) return { k: "setHealth", f: { obj: OB(r[1]), amount: V(r[2]) } };
      if ((r = s.match(new RegExp("^(?:put the player in|the player gets in|get in) (?:the )?(" + O + ")$", "i")))) return { k: "enterCar", f: { obj: OB(r[1]) } };
      if (/^(?:get the player out(?: of the (?:car|vehicle))?|the player gets out)$/i.test(s)) return { k: "exitCar", f: {} };
      if ((r = s.match(new RegExp("^(?:send|drive) (" + O + ") (?:to|towards?) (" + O + ")$", "i")))) return { k: "driveTo", f: { obj: OB(r[1]), target: OB(r[2]) } };
      if ((r = s.match(new RegExp("^stop (?:the )?(" + O + ")$", "i")))) return { k: "stopCar", f: { obj: OB(r[1]) } };
      if ((r = s.match(/^(?:go to|load|enter) level (¶\d+¶|\w+)$/i))) return { k: "goLevel", f: { name: plain(r[1], m) } };
      if ((r = s.match(/^save the game(?: to slot (¶\d+¶|\w+))?$/i))) return { k: "saveGame", f: { slot: r[1] ? plain(r[1], m) : "main" } };
      if ((r = s.match(/^load the (?:saved )?game(?: from slot (¶\d+¶|\w+))?$/i))) return { k: "loadGame", f: { slot: r[1] ? plain(r[1], m) : "main" } };
      if ((r = s.match(/^remember (\w+)$/i))) return { k: "remember", f: { name: r[1] } };
      if ((r = s.match(/^show screen (¶\d+¶|\w+)$/i))) return { k: "uiShow", f: { name: plain(r[1], m) } };
      if ((r = s.match(/^hide screen (¶\d+¶|\w+)$/i))) return { k: "uiHide", f: { name: plain(r[1], m) } };
      if ((r = s.match(/^set text of (¶\d+¶|\w+) to (.+)$/i))) return { k: "uiText", f: { name: plain(r[1], m), text: V(r[2]) } };
      if (/^restart the game$/i.test(s)) return { k: "restartGame", f: {} };
      if (/^(?:quit|leave) the game$/i.test(s)) return { k: "quitGame", f: {} };
      if ((r = s.match(new RegExp("^spawn (?:a copy of )?(" + O + ") at (" + O + ")$", "i")))) return { k: "spawn", f: { obj: OB(r[1]), target: OB(r[2]) } };
      if ((r = s.match(/^show (\w+) on the screen$/i))) return { k: "showVar", f: { name: r[1] } };
      if ((r = s.match(new RegExp("^(start|stop|burst) (?:the )?effect (" + O + ")$", "i")))) return { k: { start: "fxOn", stop: "fxOff", burst: "fxBurst" }[r[1].toLowerCase()], f: { obj: OB(r[2]) } };
      if (/^respawn the player$/i.test(s)) return { k: "respawn", f: {} };
      function splitArgs(t) { var out = [], d = 0, cur = ""; for (var i = 0; i < t.length; i++) { var ch = t[i]; if (ch === "(") d++; if (ch === ")") d--; if (ch === "," && d === 0) { out.push(cur); cur = ""; } else cur += ch; } if (cur.trim()) out.push(cur); return out; }
      if ((r = s.match(/^(?:run|call|do) (\w+)(?: with (.+))?$/i)) && funcNames.some(function (q) { return q.toLowerCase() === r[1].toLowerCase(); })) { var cf = { name: r[1] }; splitArgs(r[2] || "").forEach(function (a, i) { if (i < 6) cf["arg" + (i + 1)] = V(a.trim()); }); return { k: "call", f: cf }; }
      if ((r = s.match(/^(?:give back|return)(?: (.+))?$/i))) return { k: "giveBack", f: { value: r[1] ? V(r[1]) : N(0) } };
      if ((r = s.match(/^let (\w+) (?:be|to|=) (.+)$/i))) return { k: "let", f: { name: r[1], value: V(r[2]) } };
      if ((r = s.match(/^make (?:a )?(?:new )?(?:empty )?list (\w+)$/i))) return { k: "listClear", f: { list: r[1] } };
      if ((r = s.match(/^(?:clear|empty) (?:the )?list (\w+)$/i))) return { k: "listClear", f: { list: r[1] } };
      if ((r = s.match(/^add (.+) to (?:the )?list (\w+)$/i))) return { k: "listAdd", f: { value: V(r[1]), list: r[2] } };
      if ((r = s.match(/^remove item (.+) from (?:the )?list (\w+)$/i))) return { k: "listRemove", f: { index: V(r[1]), list: r[2] } };
      if ((r = s.match(/^add objective (.+)$/i))) return { k: "objAdd", f: { text: V(r[1]) } };
      if ((r = s.match(/^(?:complete|finish) objective (.+)$/i))) return { k: "objDone", f: { text: V(r[1]) } };
      if ((r = s.match(/^fail objective (.+)$/i))) return { k: "objFail", f: { text: V(r[1]) } };
      if ((r = s.match(/^add (.+) to (\w+)$/i))) return { k: "add", f: { name: r[2], value: V(r[1]) } };
      if ((r = s.match(/^subtract (.+) from (\w+)$/i))) return { k: "add", f: { name: r[2], value: { t: "bin", op: "-", a: N(0), b: V(r[1]) } } };
      if ((r = s.match(/^wait (.+?) seconds?$/i))) return { k: "wait", f: { secs: V(r[1]) } };
      if ((r = s.match(/^(?:show|say|display) (?:a )?message (.+?)(?: for (.+?) seconds?)?$/i))) return { k: "msg", f: { text: V(r[1]), secs: r[2] ? V(r[2]) : N(3) } };
      if ((r = s.match(/^play (?:the )?sound (¶\d+¶|\w+)$/i))) return { k: "sound", f: { name: plain(r[1], m) } };
      if ((r = s.match(new RegExp("^move (" + O + ") to (" + O + ")" + OV, "i")))) return { k: "moveToObj", f: { obj: OB(r[1]), target: OB(r[2]), secs: secs(r[3]) } };
      if ((r = s.match(new RegExp("^move (" + O + ") (to|by) (.+?),? (.+?),? (.+?)" + OV, "i")))) return { k: r[2].toLowerCase() === "to" ? "moveTo" : "moveBy", f: { obj: OB(r[1]), x: V(r[3]), y: V(r[4]), z: V(r[5]), secs: secs(r[6]) } };
      if ((r = s.match(new RegExp("^(?:turn|rotate) (" + O + ") (?:by )?(.+?) degrees?" + OV, "i")))) return { k: "turn", f: { obj: OB(r[1]), deg: V(r[2]), secs: secs(r[3]) } };
      if ((r = s.match(new RegExp("^(show|hide|remove|open|close) (" + O + ")$", "i")))) return { k: r[1].toLowerCase(), f: { obj: OB(r[2]) } };
      if ((r = s.match(new RegExp("^teleport the player to (" + O + ")$", "i")))) return { k: "tpPlayerObj", f: { target: OB(r[1]) } };
      if ((r = s.match(/^teleport the player to (.+?),? (.+?),? (.+)$/i))) return { k: "tpPlayer", f: { x: V(r[1]), y: V(r[2]), z: V(r[3]) } };
      if ((r = s.match(new RegExp("^teleport (" + O + ") to (" + O + ")$", "i")))) return { k: "tpObj", f: { obj: OB(r[1]), target: OB(r[2]) } };
      if ((r = s.match(new RegExp("^(?:paint|colou?r) (" + O + ") (#?\\w+)$", "i")))) return { k: "paint", f: { obj: OB(r[1]), color: r[2].toLowerCase() } };
      if ((r = s.match(/^give the player (?:the |a |an )?(¶\d+¶|\w+)$/i))) return { k: "give", f: { item: itemExpr(r[1], m) } };
      if ((r = s.match(/^take (?:the |a |an )?(¶\d+¶|\w+) from the player$/i))) return { k: "take", f: { item: itemExpr(r[1], m) } };
      if ((r = s.match(/^(?:win the (?:mission|game))(?: with (.+))?$/i))) return { k: "win", f: { text: r[1] ? V(r[1]) : T("Mission complete") } };
      if ((r = s.match(/^(?:fail|lose) the (?:mission|game)(?: with (.+))?$/i))) return { k: "fail", f: { text: r[1] ? V(r[1]) : T("Mission failed") } };
      if (/^alert the guards$/i.test(s)) return { k: "alert", f: {} };
      if (/^calm the guards(?: down)?$/i.test(s)) return { k: "calmDown", f: {} };
      if ((r = s.match(/^send message (¶\d+¶|\w+)(?: with (.+))?$/i))) { var sf = { text: plain(r[1], m) }; if (r[2]) r[2].split(",").forEach(function (a, i) { if (i < 16 && a.trim()) sf["arg" + (i + 1)] = V(a.trim()); }); return { k: "send", f: sf }; }
      if ((r = s.match(/^(log|print|warn|error)\s+(.+)$/i))) { var lv = r[1].toLowerCase(); return { k: "log", f: { level: lv === "print" ? "log" : lv, value: V(r[2]) } }; }
      if ((r = s.match(/^assert (.+?)(?: (?:with message|otherwise say|message) (.+))?$/i))) return { k: "assert", f: { cond: V(r[1]), text: r[2] ? V(r[2]) : T("") } };
      if (/^(?:breakpoint|pause here|stop here)$/i.test(s)) return { k: "breakpoint", f: {} };
      for (var pi = 0; pi < plugA.length; pi++) {
        var pm = s.match(new RegExp("^" + esc(plugA[pi]).replace(/\\\{\w+\\\}/g, "(.+?)") + "$", "i"));
        if (pm) { var pf = { name: plugA[pi] }; for (var pj = 1; pj < pm.length && pj <= 16; pj++) pf["arg" + pj] = plugArg(pm[pj], m, n); return { k: "plugin", f: pf }; }
      }
      if ((r = s.match(/^start (?:a )?timer (¶\d+¶|\w+) for (.+?) seconds?$/i))) return { k: "timer", f: { name: plain(r[1], m), secs: V(r[2]) } };
      if ((r = s.match(/^(?:change the player's outfit to|dress the player as|dress the player in) (¶\d+¶|\w+)$/i))) return { k: "outfit", f: { name: plain(r[1], m) } };
      if ((r = s.match(new RegExp("^send (" + O + ") to (" + O + ")$", "i")))) return { k: "goto", f: { obj: OB(r[1]), target: OB(r[2]) } };
      if ((r = s.match(new RegExp("^let (" + O + ") patrol(?: again)?$", "i")))) return { k: "patrol", f: { obj: OB(r[1]) } };
      if ((r = s.match(new RegExp("^(?:make|let) (" + O + "|the player) (?:go limp|ragdoll)(?: with a shove of (.+))?$", "i")))) return { k: "ragdoll", f: { obj: OB(r[1]), force: r[2] ? V(r[2]) : 0 } };
      if ((r = s.match(new RegExp("^(?:stop the ragdoll of|get up) (" + O + "|the player)$", "i")))) return { k: "getUp", f: { obj: OB(r[1]) } };
      if ((r = s.match(new RegExp("^make (" + O + "|the player) look at (" + O + "|the player|the camera)$", "i")))) return { k: "lookAt", f: { obj: OB(r[1]), target: OB(r[2]) } };
      if ((r = s.match(new RegExp("^make (" + O + "|the player) stop looking$", "i")))) return { k: "stopLooking", f: { obj: OB(r[1]) } };
      if ((r = s.match(new RegExp("^set animation value ([a-z_]+) of (" + O + "|the player) to (.+)$", "i")))) return { k: "setParam", f: { obj: OB(r[2]), name: r[1], value: V(r[3]) } };
      if ((r = s.match(new RegExp("^fire animation trigger ([a-z_]+) of (" + O + "|the player)$", "i")))) return { k: "trigger", f: { obj: OB(r[2]), name: r[1] } };
      if ((r = s.match(new RegExp("^set flag ([a-z_]+) of (" + O + ") to (on|off)$", "i")))) return { k: "setFlag", f: { obj: OB(r[2]), name: r[1], on: { t: "num", v: /^on$/i.test(r[3]) ? 1 : 0 } } };
      if ((r = s.match(new RegExp("^eliminate (" + O + ")$", "i")))) return { k: "kill", f: { obj: OB(r[1]) } };
      err(n, "I did not understand: \"" + line.s + "\"");
      return null;
    }
    function plugArg(x, m, n) { x = String(x).trim(); var c = canon(x.replace(/^the\s+/i, "")); if (objNames.indexOf(c) >= 0) return T(c); if (/^player$/i.test(x)) return T("player"); return parseValue(x, m, n); }
    function plain(tok, m) { var q = tok.match(/^¶(\d+)¶$/); return q ? m.strs[+q[1]] : tok; }
    function condOf(rest, n) { var m = mask(rest); return parseValue(m.s, m, n); }

    // ---- blocks (indentation)
    var pos = 0;
    function block(ind) {
      var out = [];
      while (pos < lines.length && lines[pos].ind >= ind) {
        var ln = lines[pos];
        if (ln.ind > ind) { err(ln.n, "This line is indented too far."); pos++; continue; }
        var r, s = ln.s;
        if ((r = s.match(/^(?:otherwise|else) if (.+)$/i)) || /^(?:otherwise|else)$/i.test(s)) { err(ln.n, "\"otherwise\" must come right after an \"if\"."); pos++; if (pos < lines.length && lines[pos].ind > ind) block(lines[pos].ind); continue; }
        pos++;
        if ((r = s.match(/^if (.+)$/i))) { out.push(ifChain(ln, r[1], ind)); continue; }
        if ((r = s.match(/^for each (\w+) in (?:the )?(?:list )?(\w+)$/i))) { out.push({ k: "forEach", f: { name: r[1], list: r[2] }, body: sub(ind), line: ln.n }); continue; }
        if ((r = s.match(/^repeat (.+?) times?$/i))) { var mm = mask(r[1]); var st = { k: "repeat", f: { n: parseValue(mm.s, mm, ln.n) }, body: sub(ind), line: ln.n }; out.push(st); continue; }
        var stmt = parseStmt(ln); if (pos < lines.length && lines[pos].ind > ind) { err(lines[pos].n, "This line is indented but nothing above it needs a block."); block(lines[pos].ind); }
        if (stmt) { stmt.line = ln.n; out.push(stmt); }
      }
      return out;
    }
    function sub(ind) { if (pos < lines.length && lines[pos].ind > ind) return block(lines[pos].ind); return []; }
    function ifChain(ln, cond, ind) {
      var st = { k: "if", f: { cond: condOf(cond, ln.n) }, then: sub(ind), else: [], line: ln.n };
      if (pos < lines.length && lines[pos].ind === ind) {
        var nx = lines[pos], r;
        if ((r = nx.s.match(/^(?:otherwise|else) if (.+)$/i))) { pos++; st.else = [ifChain(nx, r[1], ind)]; }
        else if (/^(?:otherwise|else)$/i.test(nx.s)) { pos++; st.else = sub(ind); }
      }
      return st;
    }
    function parseEvent(ln) {
      var dm = ln.s.match(/^define (?:a )?(?:function )?(\w+)(?: with (.+))?$/i); if (dm) return { k: "define", f: { name: dm[1], params: dm[2] ? dm[2].replace(/\band\b/gi, ",").replace(/\s+/g, "").replace(/,+/g, ", ") : "" } };
      var m = mask(ln.s), s = m.s, O = objRe(), r, n = ln.n;
      function OB(x) { return objVal(x, m, n); }
      if ((r = s.match(/^every (.+?) seconds?$/i))) return { k: "every", f: { secs: parseFloat(r[1]) || 1 } };
      if (!/^when /i.test(s)) return null; s = s.replace(/^when /i, "");
      if (/^the game (?:starts|begins|is ready)$/i.test(s)) return { k: "start", f: {} };
      if ((r = s.match(new RegExp("^the player (?:touches|picks up|hits) (" + O + ")$", "i"))) || (r = s.match(new RegExp("^(" + O + ") is (?:touched|picked up)$", "i")))) return { k: "touch", f: { obj: OB(r[1]) } };
      if ((r = s.match(new RegExp("^the player (?:enters|walks into) (" + O + ")$", "i")))) return { k: "enter", f: { obj: OB(r[1]) } };
      if ((r = s.match(new RegExp("^the player (?:leaves|exits) (" + O + ")$", "i")))) return { k: "leave", f: { obj: OB(r[1]) } };
      if ((r = s.match(new RegExp("^the player uses (" + O + ")$", "i"))) || (r = s.match(new RegExp("^(" + O + ") is used$", "i")))) return { k: "use", f: { obj: OB(r[1]) } };
      if ((r = s.match(/^(?:the key |key |the player presses )?(\w+) is pressed$/i)) || (r = s.match(/^the player presses (?:the )?(\w+)(?: key)?$/i))) return { k: "key", f: { key: r[1].toUpperCase() } };
      if ((r = s.match(new RegExp("^(" + O + ") (?:is eliminated|dies|is killed)$", "i")))) return { k: "eliminated", f: { obj: OB(r[1]) } };
      if (/^(?:a guard sees the player|the player is spotted|a guard spots the player)$/i.test(s)) return { k: "spotted", f: {} };
      if (/^(?:a body is found|a guard finds a body)$/i.test(s)) return { k: "bodyfound", f: {} };
      if (/^the player is (?:hurt|hit)$/i.test(s)) return { k: "hurt", f: {} };
      if (/^the player (?:dies|is dead|is killed)$/i.test(s)) return { k: "died", f: {} };
      if ((r = s.match(new RegExp("^(" + O + ") is (?:destroyed|defeated)$", "i")))) return { k: "destroyed", f: { obj: OB(r[1]) } };
      if (/^the player is caught$/i.test(s)) return { k: "caught", f: {} };
      if (/^the guards calm down$/i.test(s)) return { k: "calm", f: {} };
      if (/^all objectives are (?:done|complete|completed)$/i.test(s)) return { k: "objectives", f: {} };
      if (/^the player reaches the exit$/i.test(s)) return { k: "exit", f: {} };
      if ((r = s.match(/^(?:the )?timer (¶\d+¶|\w+) ends$/i))) return { k: "timer", f: { name: plain(r[1], m) } };
      if ((r = s.match(/^the player gets in(?:to)? (?:a |the )?(?:(¶\d+¶|\w+) )?(?:car|vehicle)$/i)) || (r = s.match(/^the player gets in (¶\d+¶|\w+)$/i))) return { k: "getIn", f: { name: r[1] ? plain(r[1], m) : "" } };
      if ((r = s.match(/^the player gets out of (?:a |the )?(?:(¶\d+¶|\w+) )?(?:car|vehicle)$/i)) || (r = s.match(/^the player gets out of (¶\d+¶|\w+)$/i))) return { k: "getOut", f: { name: r[1] ? plain(r[1], m) : "" } };
      if ((r = s.match(/^(?:a |the )?(?:(¶\d+¶|\w+) )?(?:car|vehicle) (?:arrives|reaches its place|arrived)$/i)) && /arriv|reaches/i.test(s)) return { k: "arrived", f: { name: r[1] && !/^(a|the)$/i.test(r[1]) ? plain(r[1], m) : "" } };
      if ((r = s.match(/^(?:the )?level (¶\d+¶|\w+) starts$/i))) return { k: "level", f: { name: plain(r[1], m) } };
      if ((r = s.match(/^(?:the )?(?:slider|switch|choice|setting|menu item) (¶\d+¶|\w+) (?:changes|is changed)$/i))) return { k: "change", f: { name: plain(r[1], m) } };
      if ((r = s.match(/^(?:the )?button (¶\d+¶|\w+) is (?:clicked|pressed)$/i))) return { k: "click", f: { name: plain(r[1], m) } };
      if ((r = s.match(/^(?:the )?message (¶\d+¶|\w+) (?:arrives|is sent)(?: with (.+))?$/i))) return { k: "message", f: { text: plain(r[1], m), params: r[2] ? r[2].replace(/\band\b/gi, ",").replace(/\s+/g, "").replace(/,+/g, ", ") : "" } };
      return undefined;
    }
    while (pos < lines.length) {
      var ln = lines[pos];
      if (ln.ind !== 0) { err(ln.n, "This line should not be indented."); pos++; continue; }
      var mset = ln.s.match(/^set (\w+) to (.+)$/i);
      if (mset) { vars.push({ name: mset[1], e: condOf(mset[2], ln.n) }); pos++; continue; }
      var tm = ln.s.match(/^test (?:"([^"]*)"|\u201c([^\u201d]*)\u201d|(\w[\w ]*))$/i);
      if (tm) { pos++; tests.push({ name: (tm[1] != null ? tm[1] : tm[2] != null ? tm[2] : tm[3]).trim(), line: ln.n, body: sub(0) }); continue; }
      var ev = parseEvent(ln); pos++;
      if (ev) handlers.push({ ev: ev, body: sub(0), line: ln.n });
      else { err(ln.n, ev === null ? "Start a block with \"when …\" or \"every … seconds\". (Lines inside a block must be indented.)" : "I did not understand this \"when\" line: \"" + ln.s + "\""); if (pos < lines.length && lines[pos].ind > 0) block(lines[pos].ind); }
    }
    return { ir: { vars: vars, handlers: handlers, tests: tests }, errors: errors };
  }

  // ---------------------------------------------------------------- Flow (nodes and wires) <-> program
  // node: {id, cls:"ev"|"st"|"fn"|"var"|"math"|"cmp"|"logic"|"not", k, x, y, v:{field:value}}   wire: {a, ap, b, bp}   (a = from node, b = to node)
  function defOf(node) {
    if (node.cls === "ev") return EVENTS[node.k]; if (node.cls === "st") return STMTS[node.k]; if (node.cls === "fn") return FNS[node.k];
    return null;
  }
  function fieldsOf(node) {   // the input fields of a node: [name, label, type, default]
    if (node.cls === "ev" || node.cls === "st" || node.cls === "fn") return defOf(node).f;
    if (node.cls === "math" || node.cls === "cmp" || node.cls === "logic") return [["a", "A", "any", 0], ["b", "B", "any", 0]];
    if (node.cls === "not") return [["a", "Value", "bool", false]];
    return [];
  }
  function inlineExpr(type, val) {
    if (type === "num") { var x = Number(val); return N(isFinite(x) ? x : 0); }
    if (type === "str") return T(val == null ? "" : String(val));
    if (type === "bool") return { t: "bool", v: val === true || val === "true" };
    if (val === true || val === false) return { t: "bool", v: val }; if (typeof val === "number") return N(val);
    var s = String(val == null ? "" : val); if (/^-?\d+(\.\d+)?$/.test(s.trim())) return N(parseFloat(s)); if (s === "true") return { t: "bool", v: true }; if (s === "false") return { t: "bool", v: false };
    return T(s);
  }
  function graphToIr(graph) {
    var nodes = {}, errors = [], into = {}, outOf = {};
    (graph.nodes || []).forEach(function (n) { nodes[n.id] = n; });
    (graph.wires || []).forEach(function (w) { into[w.b + ":" + w.bp] = w; (outOf[w.a + ":" + w.ap] = outOf[w.a + ":" + w.ap] || []).push(w); });
    function title(n) { var d = defOf(n); return d ? d.title : n.k; }
    function exprOf(n, depth) {
      if (depth > 40) { errors.push({ node: n.id, msg: "A value loops back on itself." }); return N(0); }
      var f = {}, fields = fieldsOf(n);
      function arg(fl) { var w = into[n.id + ":" + fl[0]]; if (w && nodes[w.a]) return exprOf(nodes[w.a], depth + 1); return fl[2] === "obj" || fl[2] === "name" ? (n.v && n.v[fl[0]] != null ? n.v[fl[0]] : fl[3]) : inlineExpr(fl[2], n.v && n.v[fl[0]] != null ? n.v[fl[0]] : fl[3]); }
      if (n.cls === "var") return { t: "var", v: (n.v && n.v.name) || "score" };
      if (n.cls === "math" || n.cls === "cmp" || n.cls === "logic") return { t: "bin", op: (n.v && n.v.op) || (n.cls === "math" ? "+" : n.cls === "cmp" ? "==" : "and"), a: arg(fields[0]), b: arg(fields[1]) };
      if (n.cls === "not") return { t: "not", a: arg(fields[0]) };
      if (n.cls === "fn") { fields.forEach(function (fl) { f[fl[0]] = arg(fl); }); return { t: "fn", k: n.k, f: f }; }
      errors.push({ node: n.id, msg: title(n) + " does not give a value." }); return N(0);
    }
    function chain(id, pin, seen) {
      var out = [], ws = outOf[id + ":" + pin], cur = ws && ws[0] && nodes[ws[0].b];
      while (cur && cur.cls === "st") {
        if (seen[cur.id]) { errors.push({ node: cur.id, msg: "The wires loop back here. Use Repeat instead." }); break; } seen[cur.id] = 1;
        var def = STMTS[cur.k], st = { k: cur.k, f: {}, nid: cur.id };
        def.f.forEach(function (fl) { var w = into[cur.id + ":" + fl[0]]; if (w && nodes[w.a]) st.f[fl[0]] = exprOf(nodes[w.a], 0); else st.f[fl[0]] = (fl[2] === "obj" || fl[2] === "name") ? (cur.v && cur.v[fl[0]] != null ? cur.v[fl[0]] : fl[3]) : inlineExpr(fl[2], cur.v && cur.v[fl[0]] != null ? cur.v[fl[0]] : fl[3]); });
        if (cur.k === "if") { st.then = chain(cur.id, "true", seen); st.else = chain(cur.id, "false", seen); }
        if (cur.k === "repeat" || cur.k === "forEach") st.body = chain(cur.id, "body", seen);
        out.push(st);
        var nx = outOf[cur.id + ":then"]; cur = nx && nx[0] && nodes[nx[0].b];
      }
      return out;
    }
    var handlers = [], vars = [];
    (graph.nodes || []).forEach(function (n) {
      if (n.cls !== "ev") return;
      var f = {}; EVENTS[n.k].f.forEach(function (fl) { var v = n.v && n.v[fl[0]] != null ? n.v[fl[0]] : fl[3]; f[fl[0]] = fl[0] === "secs" ? (parseFloat(v) || 1) : (fl[0] === "key" ? String(v).toUpperCase() : v); });
      handlers.push({ ev: { k: n.k, f: f }, body: chain(n.id, "then", {}), nid: n.id });
    });
    (graph.vars || []).forEach(function (v) { vars.push({ name: v.name, e: inlineExpr("any", v.value) }); });
    return { ir: { vars: vars, handlers: handlers }, errors: errors };
  }
  var uidc = 0; function nid() { return "n" + (++uidc) + Math.random().toString(36).slice(2, 5); }
  function irToGraph(ir) {
    var nodes = [], wires = [], col = 250, rowH = 130, y = 0;
    function mk(cls, k, x, yy, v) { var n = { id: nid(), cls: cls, k: k, x: x, y: yy, v: v || {} }; nodes.push(n); return n; }
    function wire(a, ap, b, bp) { wires.push({ a: a.id, ap: ap, b: b.id, bp: bp }); }
    function exprNode(e, consumer, pin, x, yy, type) {   // returns an inline value, or makes a node and wires it
      if (e && e.t === "num") return e.v; if (e && e.t === "str") return e.v; if (e && e.t === "bool") return e.v;
      var n;
      if (e.t === "var") n = mk("var", "", x, yy, { name: e.v });
      else if (e.t === "bin") { var cls = /^[-+*\/]$/.test(e.op) ? "math" : (e.op === "and" || e.op === "or") ? "logic" : "cmp"; n = mk(cls, "", x, yy, { op: e.op }); sub(n, "a", e.a, x, yy); sub(n, "b", e.b, x, yy); }
      else if (e.t === "not") { n = mk("not", "", x, yy, {}); sub(n, "a", e.a, x, yy); }
      else if (e.t === "fn") { n = mk("fn", e.k, x, yy, {}); FNS[e.k].f.forEach(function (fl) { sub(n, fl[0], e.f[fl[0]], x, yy, fl); }); }
      else return 0;
      wire(n, "out", consumer, pin); return null;
    }
    var stack = 0;
    function sub(n, pin, e, x, yy, fl) {
      if (e === undefined) return;
      if (typeof e === "string") { n.v[pin] = e; return; }
      stack++; var r = exprNode(e, n, pin, x - 230 * 1, yy + 40 + stack * 70); if (r !== null) n.v[pin] = r;
    }
    function stmts(list, x, yy, from, pin) {   // lays out a chain; returns the next free row
      var prev = from, prevPin = pin, row = yy;
      list.forEach(function (s) {
        stack = 0; var n = mk("st", s.k, x, row * rowH, {});
        var dataRows = 0;
        STMTS[s.k].f.forEach(function (fl) { var v = s.f[fl[0]]; if (typeof v === "string" && (fl[2] === "obj" || fl[2] === "name")) n.v[fl[0]] = v; else if (v !== undefined) { var before = stack; stack++; var r = exprNode(v, n, fl[0], x, row * rowH + 60 + stack * 70); if (r !== null) n.v[fl[0]] = r; dataRows = Math.max(dataRows, stack - before); } });
        wire(prev, prevPin, n, "in"); prev = n; prevPin = "then"; x += col;
        var used = 1 + Math.floor((stack * 70) / rowH);
        if (s.k === "if") { var r1 = stmts(s.then || [], x, row, n, "true"); var r2 = stmts(s.else || [], x, Math.max(r1, row + 1), n, "false"); row = Math.max(row + used, r1, r2); }
        else if (s.k === "repeat" || s.k === "forEach") { var r3 = stmts(s.body || [], x, row, n, "body"); row = Math.max(row + used, r3); }
        else row += (list.length > 1 && false) ? 0 : 0;
        if (s.k === "if" || s.k === "repeat") { /* the next step goes after both branches */ x += 0; }
        if (s.k !== "if" && s.k !== "repeat") { /* a plain chain stays on this row */ }
      });
      return Math.max(row + 1, yy + 1);
    }
    var row = 0;
    (ir.handlers || []).forEach(function (h) {
      var e = mk("ev", h.ev.k, 0, row * rowH, {}); EVENTS[h.ev.k].f.forEach(function (fl) { e.v[fl[0]] = h.ev.f[fl[0]] != null ? h.ev.f[fl[0]] : fl[3]; });
      var end = stmts(h.body, col, row, e, "then"); row = Math.max(end, row + 1) + 0.4;
    });
    return { nodes: nodes, wires: wires, vars: (ir.vars || []).map(function (v) { return { name: v.name, value: v.e && v.e.v !== undefined ? v.e.v : 0 }; }) };
  }

  // ---- extra script files ("modules"): every file in logic/ runs together with the main Script
  function joinSources(L) {
    var parts = [{ file: "", text: L.script || "" }].concat((L.modules || []).map(function (m) { return { file: m.name, text: m.text || "" }; }));
    var text = [], map = [];
    parts.forEach(function (pt) { String(pt.text).split(/\r?\n/).forEach(function (ln, i) { text.push(ln); map.push({ file: pt.file, line: i + 1 }); }); });
    return { text: text.join("\n"), map: map };
  }
  function eachStmt(list, fn) { (list || []).forEach(function (s) { fn(s); eachStmt(s.body, fn); eachStmt(s.then, fn); eachStmt(s.else, fn); }); }
  function remapIr(ir, map) {
    function at(n) { return map[n - 1] || { file: "", line: n }; }
    function one(x) { if (x.line) { var a = at(x.line); x.line = a.line; if (a.file) x.file = a.file; } }
    (ir.handlers || []).forEach(function (h) { one(h); eachStmt(h.body, one); });
    (ir.tests || []).forEach(function (t) { one(t); eachStmt(t.body, one); });
  }
  // ---- plugins: JavaScript files that add your own actions and values. Only the quoted patterns are read here; the code itself runs in the game.
  function pluginPatterns(project) {
    var out = { actions: [], values: [] };
    (project.plugins || []).forEach(function (pl) {
      String(pl.code || "").replace(/Play\.(action|value)\(\s*(["'`])((?:\\.|(?!\2).)+?)\2/g, function (m, kind, q, pat) { (kind === "action" ? out.actions : out.values).push(pat); return m; });
    });
    return out;
  }
  /** Turn a project's logic (Script text or Flow graph) into the program the engine runs. */
  function compileLogic(project) {
    var L = project.logic; if (!L) return { ir: { vars: [], handlers: [], tests: [] }, errors: [] };
    var names = (project.objects || []).map(function (o) { return o.name; }); (project.prefabs || []).forEach(function (a) { if (names.indexOf(a.name) < 0) names.push(a.name); });
    if (L.mode === "flow") return graphToIr(L.graph || { nodes: [], wires: [] });
    var po = pluginPatterns(project);
    if (!(L.modules && L.modules.length)) return compileScript(L.script || "", names, po);
    var j = joinSources(L), r = compileScript(j.text, names, po); remapIr(r.ir, j.map);
    r.errors.forEach(function (e) { var a = j.map[e.line - 1]; if (a) { e.line = a.line; if (a.file) e.file = a.file; } });
    return r;
  }
  function emptyLogic(mode) { return { mode: mode === "flow" ? "flow" : "script", script: "", graph: { nodes: [], wires: [], vars: [] }, ir: null }; }

  var api = { EVENTS: EVENTS, STMTS: STMTS, FNS: FNS, SOUNDS: SOUNDS, COLORS: COLORS, compileScript: compileScript, graphToIr: graphToIr, irToGraph: irToGraph, compileLogic: compileLogic, pluginPatterns: pluginPatterns, emptyLogic: emptyLogic, fieldsOf: fieldsOf, defOf: defOf, inlineExpr: inlineExpr };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.HLScript = api;
})(typeof self !== "undefined" ? self : this);
