/* HumanLang Play: node materials and post-process graphs (like Unreal's Material Editor).
   A graph is a tree of nodes. Every node gives a colour or a number (as r, g, b), and takes other nodes as inputs.
   The graph is turned into shader code (GLSL), so it runs on the graphics card. */

const lin = c => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
const f = x => { x = Number(x); if (!isFinite(x)) x = 0; const s = x.toFixed(5).replace(/0+$/, ""); return s.endsWith(".") ? s + "0" : s; };
export function constGlsl(v) {
  if (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v)) { const n = parseInt(v.slice(1), 16); return "vec3(" + f(lin(n >> 16 & 255)) + "," + f(lin(n >> 8 & 255)) + "," + f(lin(n & 255)) + ")"; }
  return "vec3(" + f(v) + ")";
}

const CODE_DEFAULT = "// a, b and c are the three inputs. Return a vec3 (a colour, or a number repeated three times).\n// You can also use: hlP (position), hlUV (surface coordinates), hlNrm (normal), hlTime (seconds), hlNz(p) and hlFbm(p, 4.0) noise.\n// In a post-process use vUv (screen coordinates) and feed the picture in through a, b or c.\nreturn a * (0.5 + 0.5 * sin(hlTime * 2.0));";
let EXTRA = [];
/** every kind of node: group, words, inputs [name, label, default], settings [key, label, type, default] and the shader code */
export const KINDS = {
  color: { g: "Value", label: "Colour", p: [["value", "Colour", "color", "#c8d0e0"]], glsl: (a, p) => constGlsl(p.value || "#ffffff") },
  number: { g: "Value", label: "Number", p: [["value", "Number", "num", 0.5]], glsl: (a, p) => constGlsl(p.value) },
  uv: { only: "surface", g: "Where", label: "Surface coordinates (UV)", p: [["scale", "Scale", "num", 1]], glsl: (a, p) => "vec3(hlUV*" + f(p.scale == null ? 1 : p.scale) + ",0.0)" },
  position: { only: "surface", g: "Where", label: "Position", p: [["space", "In", "opt:object:Object space (sticks to the object);world:World space", "object"], ["scale", "Scale", "num", 1]], glsl: (a, p) => (p.space === "world" ? "hlW" : "hlP") + "*" + f(p.scale == null ? 1 : p.scale) },
  normal: { only: "surface", g: "Where", label: "Surface direction (normal)", glsl: () => "hlNrm" },
  axis: { g: "Where", label: "One direction (X, Y or Z)", i: [["a", "From", "position"]], p: [["axis", "Direction", "opt:x:X;y:Y (up);z:Z", "y"]], glsl: (a, p) => "vec3(" + a.a + "." + (p.axis || "y") + ")" },
  time: { g: "Where", label: "Time", p: [["speed", "Speed", "num", 1]], glsl: (a, p) => "vec3(hlTime*" + f(p.speed == null ? 1 : p.speed) + ")", time: true },
  fresnel: { only: "surface", g: "Where", label: "Edge glow (fresnel)", p: [["power", "Sharpness", "num", 3]], glsl: (a, p) => "vec3(hlFresnel(" + f(p.power == null ? 3 : p.power) + "))", needsView: true },
  noise: { g: "Pattern", label: "Noise (clouds)", i: [["p", "Where", "position"]], p: [["scale", "Scale", "num", 4], ["detail", "Detail (1 to 6)", "num", 4]], glsl: (a, p) => "vec3(hlFbm(" + a.p + "*" + f(p.scale == null ? 4 : p.scale) + "," + f(p.detail == null ? 4 : p.detail) + "))" },
  voronoi: { g: "Pattern", label: "Cells (voronoi)", i: [["p", "Where", "position"]], p: [["scale", "Scale", "num", 4]], glsl: (a, p) => "vec3(hlVor(" + a.p + "*" + f(p.scale == null ? 4 : p.scale) + "))" },
  checker: { g: "Pattern", label: "Checkerboard", i: [["p", "Where", "uv"]], p: [["scale", "Squares", "num", 8]], glsl: (a, p) => "vec3(mod(floor(" + a.p + ".x*" + f(p.scale || 8) + ")+floor(" + a.p + ".y*" + f(p.scale || 8) + ")+floor(" + a.p + ".z*" + f(p.scale || 8) + "),2.0))" },
  stripes: { g: "Pattern", label: "Stripes", i: [["p", "Where", "position"]], p: [["scale", "Stripes", "num", 6], ["axis", "Across", "opt:x:X;y:Y (up);z:Z", "y"], ["soft", "Softness", "num", 0.05]], glsl: (a, p) => "vec3(smoothstep(0.45-" + f(p.soft || 0) + ",0.55+" + f(p.soft || 0) + ",abs(fract(" + a.p + "." + (p.axis || "y") + "*" + f(p.scale || 6) + ")-0.5)*2.0))" },
  add: { g: "Maths", label: "Add", i: [["a", "A", 0], ["b", "B", 0.5]], glsl: a => "(" + a.a + "+" + a.b + ")" },
  subtract: { g: "Maths", label: "Subtract", i: [["a", "A", 1], ["b", "B", 0.5]], glsl: a => "(" + a.a + "-" + a.b + ")" },
  multiply: { g: "Maths", label: "Multiply", i: [["a", "A", 1], ["b", "B", 0.5]], glsl: a => "(" + a.a + "*" + a.b + ")" },
  mix: { g: "Maths", label: "Blend two (mix)", i: [["a", "A", "#303642"], ["b", "B", "#e8ecf4"], ["t", "Amount (0 to 1)", 0.5]], glsl: a => "mix(" + a.a + "," + a.b + ",clamp(" + a.t + ",0.0,1.0))" },
  power: { g: "Maths", label: "Power (contrast)", i: [["a", "Value", 0.5]], p: [["exp", "Power", "num", 2]], glsl: (a, p) => "pow(max(" + a.a + ",vec3(0.0001))," + constGlsl(p.exp == null ? 2 : p.exp) + ")" },
  invert: { g: "Maths", label: "Invert", i: [["a", "Value", 0.5]], glsl: a => "(vec3(1.0)-" + a.a + ")" },
  remap: { g: "Maths", label: "Stretch (remap)", i: [["a", "Value", 0.5]], p: [["lo", "From", "num", 0.3], ["hi", "To", "num", 0.7]], glsl: (a, p) => "smoothstep(" + f(p.lo == null ? 0.3 : p.lo) + "," + f(p.hi == null ? 0.7 : p.hi) + "," + a.a + ")" },
  threshold: { g: "Maths", label: "Sharp edge (threshold)", i: [["a", "Value", 0.5]], p: [["at", "At", "num", 0.5]], glsl: (a, p) => "step(vec3(" + f(p.at == null ? 0.5 : p.at) + ")," + a.a + ")" },
  sine: { g: "Maths", label: "Wave (sine)", i: [["a", "Value", 0.5]], p: [["freq", "Waves", "num", 3]], glsl: (a, p) => "(0.5+0.5*sin(" + a.a + "*" + f((p.freq == null ? 3 : p.freq) * 6.2831853) + "))" },
  abs: { g: "Maths", label: "Absolute", i: [["a", "Value", 0.5]], glsl: a => "abs(" + a.a + ")" },
  ramp: { g: "Colour", label: "Colour ramp", i: [["t", "Value (0 to 1)", 0.5]], p: [["c1", "Low", "color", "#1a1d24"], ["c2", "Middle", "color", "#8a5a3a"], ["c3", "High", "color", "#f0e6d6"]], glsl: (a, p) => "mix(mix(" + constGlsl(p.c1 || "#000000") + "," + constGlsl(p.c2 || "#808080") + ",smoothstep(0.0,0.5,clamp(" + a.t + ".x,0.0,1.0)))," + constGlsl(p.c3 || "#ffffff") + ",smoothstep(0.5,1.0,clamp(" + a.t + ".x,0.0,1.0)))" },
  hsv: { g: "Colour", label: "Hue, saturation, brightness", i: [["a", "Colour", "#808080"]], p: [["h", "Hue shift", "num", 0], ["s", "Saturation", "num", 1], ["v", "Brightness", "num", 1]], glsl: (a, p) => "hlHSV(" + a.a + "," + f(p.h || 0) + "," + f(p.s == null ? 1 : p.s) + "," + f(p.v == null ? 1 : p.v) + ")" },
  code: { g: "Code", label: "Shader code (GLSL)", i: [["a", "a", 0], ["b", "b", 0], ["c", "c", 0]], p: [["code", "Code (GLSL): the body of  vec3 f(vec3 a, vec3 b, vec3 c)", "glsl", CODE_DEFAULT]], glsl: (a, p) => { const name = "hlUser" + EXTRA.length; EXTRA.push("vec3 " + name + "(vec3 a, vec3 b, vec3 c){\n" + String(p.code == null ? CODE_DEFAULT : p.code) + "\n}"); return name + "(" + a.a + "," + a.b + "," + a.c + ")"; } },
  ref: { g: "Value", label: "Reuse a named node", p: [["to", "Reuse", "ref", ""]], glsl: () => "vec3(0.0)" },
  screen: { g: "Screen", label: "The picture so far", post: true, glsl: () => "hlScene" },
  screenAt: { g: "Screen", label: "The picture, moved", post: true, i: [["p", "Offset (x, y)", 0]], p: [["amount", "Amount", "num", 0.01]], glsl: (a, p) => "texture2D(tDiffuse, vUv + " + a.p + ".xy*" + f(p.amount == null ? 0.01 : p.amount) + ").rgb" },
  screenUv: { g: "Screen", label: "Screen coordinates", post: true, glsl: () => "vec3(vUv,0.0)" }
};
export const GROUPS = ["Value", "Where", "Pattern", "Maths", "Colour", "Code", "Screen"];
export const OUTPUTS = [["color", "Colour", "#cfd3dc"], ["roughness", "Roughness (0 shiny, 1 dull)", 0.6], ["metalness", "Metal (0 to 1)", 0], ["emissive", "Glow", "#000000"], ["opacity", "See-through (0 to 1)", 1], ["bump", "Bumps (height)", 0]];

export function node(type, over) {
  const k = KINDS[type] || KINDS.number, o = { type }; (k.p || []).forEach(p => { if (p[3] !== undefined) o[p[0]] = p[3]; });
  return Object.assign(o, over || {});
}
export function walk(n, fn) { if (!n) return; fn(n); Object.values(n.in || {}).forEach(c => walk(c, fn)); }
export function count(g) { let c = 0; Object.values((g && g.out) || {}).forEach(n => walk(n, () => c++)); return c; }
/** a short text that changes when the graph changes (used to know when to rebuild the shader) */
export function sig(g) { return JSON.stringify(g || {}); }

let CTX = "surface", REFS = {}, DEPTH = 0;
export function exprOf(n) {
  if (n.type === "ref") { const t = REFS[n.to]; if (!t || t === n || DEPTH > 24) return "vec3(0.0)"; DEPTH++; try { return exprOf(t); } finally { DEPTH--; } }
  const K = KINDS[n.type] || KINDS.number, a = {};
  (K.i || []).forEach(([name, , def]) => {
    const c = n.in && n.in[name];
    if (c) a[name] = exprOf(c);
    else if (n.d && n.d[name] != null) a[name] = constGlsl(n.d[name]);
    else a[name] = typeof def === "string" && /^[a-z]+$/.test(def) ? (CTX === "screen" ? "vec3(vUv,0.0)" : def === "position" ? "hlP" : def === "uv" ? "vec3(hlUV,0.0)" : "vec3(0.0)") : constGlsl(def);
  });
  Object.keys(a).forEach(k => { a[k] = "(" + a[k] + ")"; });
  return K.glsl(a, n);
}
export function features(g) {
  const o = { time: false, view: false }; Object.values((g && g.out) || {}).forEach(n => walk(n, x => { const K = KINDS[x.type]; if (K && K.time) o.time = true; if (K && K.needsView) o.view = true; })); return o;
}

const COMMON = `
float hlH(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float hlNz(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hlH(i), hlH(i + vec3(1,0,0)), f.x), mix(hlH(i + vec3(0,1,0)), hlH(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hlH(i + vec3(0,0,1)), hlH(i + vec3(1,0,1)), f.x), mix(hlH(i + vec3(0,1,1)), hlH(i + vec3(1,1,1)), f.x), f.y), f.z); }
float hlFbm(vec3 p, float d){ float a = 0.5, s = 0.0, n = 0.0; for (int i = 0; i < 6; i++) { if (float(i) >= d) break; s += a * hlNz(p); n += a; p = p * 2.03 + vec3(1.7, 9.2, 3.1); a *= 0.5; } return s / max(n, 0.0001); }
vec3 hlH3(vec3 p){ p = vec3(dot(p, vec3(127.1,311.7,74.7)), dot(p, vec3(269.5,183.3,246.1)), dot(p, vec3(113.5,271.9,124.6))); return fract(sin(p) * 43758.5453); }
float hlVor(vec3 p){ vec3 i = floor(p), f = fract(p); float m = 8.0; for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec3 g = vec3(float(x), float(y), float(z)); vec3 r = g + hlH3(i + g) - f; m = min(m, dot(r, r)); } return clamp(sqrt(m), 0.0, 1.0); }
vec3 hlHSV(vec3 c, float h, float s, float v){ float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); c = mix(vec3(l), c, s); float a = h * 6.2831853, co = cos(a), si = sin(a);
  mat3 m = mat3(0.299 + 0.701*co + 0.168*si, 0.587 - 0.587*co + 0.330*si, 0.114 - 0.114*co - 0.497*si, 0.299 - 0.299*co - 0.328*si, 0.587 + 0.413*co + 0.035*si, 0.114 - 0.114*co + 0.292*si, 0.299 - 0.300*co + 1.250*si, 0.587 - 0.588*co - 1.050*si, 0.114 + 0.886*co - 0.203*si); return max(m * c * v, 0.0); }
`;

/** Make the shader pieces for a surface material. Returns {vertexPars, vertex, fragPars, frag...} ready for onBeforeCompile. */
export function collect(g) { REFS = {}; Object.values((g && g.out) || {}).forEach(n => walk(n, x => { if (x.name) REFS[x.name] = x; })); return REFS; }
export function surface(g) {
  collect(g); EXTRA = [];
  const out = (g && g.out) || {}, e = {}; OUTPUTS.forEach(([k]) => { if (out[k]) e[k] = exprOf(out[k]); });
  const feat = features(g);
  const pars = COMMON + "uniform float hlTime;\nvarying vec3 hlP; varying vec3 hlW; varying vec3 hlNrm; varying vec2 hlUV;\n" +
    "float hlFresnel(float pw){ return pow(1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition))), pw); }\n" +
    EXTRA.join("\n") + "\n" +
    "struct HLOut { vec3 color; float rough; float metal; vec3 glow; float alpha; float height; };\n" +
    "HLOut hlEval(){ HLOut o; o.color = vec3(-1.0); o.rough = -1.0; o.metal = -1.0; o.glow = vec3(-1.0); o.alpha = -1.0; o.height = 0.0;\n" +
    (e.color ? "  o.color = " + e.color + ";\n" : "") + (e.roughness ? "  o.rough = (" + e.roughness + ").x;\n" : "") + (e.metalness ? "  o.metal = (" + e.metalness + ").x;\n" : "") +
    (e.emissive ? "  o.glow = " + e.emissive + ";\n" : "") + (e.opacity ? "  o.alpha = (" + e.opacity + ").x;\n" : "") + (e.bump ? "  o.height = (" + e.bump + ").x;\n" : "") + "  return o; }\n";
  return { pars, has: Object.keys(e), time: feat.time, bump: !!e.bump, alpha: !!e.opacity };
}
/** the shader for a full-screen post-process: tDiffuse in, a new colour out */
export function screen(g) {
  collect(g);
  const n = g && g.out && g.out.color; if (!n) return null;
  CTX = "screen"; EXTRA = []; try { const expr = exprOf(n); return { pars: COMMON + "uniform float hlTime;\n" + EXTRA.join("\n") + "\n", expr }; } finally { CTX = "surface"; }
}

/** ready-made graphs */
const N = node;
export const MATERIALS = {
  marble: { name: "Marble", make: () => ({ out: { color: N("ramp", { c1: "#e9e6e1", c2: "#bdb8b0", c3: "#3a3a40", in: { t: N("sine", { freq: 3, in: { a: N("add", { in: { a: N("axis", { axis: "x" }), b: N("noise", { scale: 3, detail: 5 }) } }) } }) } }), roughness: N("number", { value: 0.18 }) } }) },
  lava: { name: "Lava (glows)", make: () => ({ out: { color: N("ramp", { c1: "#1b0b08", c2: "#c4310b", c3: "#ffcf4a", in: { t: N("noise", { scale: 3, detail: 5 }) } }), emissive: N("multiply", { in: { a: N("ramp", { c1: "#000000", c2: "#d83a0a", c3: "#ffb030", in: { t: N("noise", { scale: 3, detail: 5 }) } }), b: N("number", { value: 1.4 }) } }), roughness: N("number", { value: 0.8 }) } }) },
  rust: { name: "Rusty metal", make: () => ({ out: { color: N("ramp", { c1: "#4a4f58", c2: "#7a4a2a", c3: "#b5622c", in: { t: N("noise", { scale: 6, detail: 6 }) } }), metalness: N("invert", { in: { a: N("remap", { lo: 0.45, hi: 0.6, in: { a: N("noise", { scale: 6, detail: 6 }) } }) } }), roughness: N("mix", { in: { a: N("number", { value: 0.3 }), b: N("number", { value: 0.9 }), t: N("noise", { scale: 6, detail: 6 }) } }), bump: N("noise", { scale: 14, detail: 4 }) } }) },
  tiles: { name: "Floor tiles", make: () => ({ out: { color: N("mix", { in: { a: N("color", { value: "#2a2e36" }), b: N("color", { value: "#d8dce6" }), t: N("checker", { scale: 6 }) } }), roughness: N("number", { value: 0.25 }) } }) },
  hologram: { name: "Hologram (see-through glow)", make: () => ({ out: { color: N("color", { value: "#0a1a24" }), emissive: N("multiply", { in: { a: N("color", { value: "#3ad7ff" }), b: N("add", { in: { a: N("fresnel", { power: 2 }), b: N("stripes", { scale: 18, soft: 0.2, in: { p: N("position", { space: "world" }) } }) } }) } }), opacity: N("add", { in: { a: N("fresnel", { power: 1.5 }), b: N("number", { value: 0.25 }) } }) } }) }
};
export const POSTS = {
  sepia: { name: "Old photo (sepia)", make: () => ({ out: { color: N("multiply", { in: { a: N("hsv", { s: 0, v: 1.15, in: { a: N("screen") } }), b: N("color", { value: "#e6c9a0" }) } }) } }) },
  night: { name: "Night vision", make: () => ({ out: { color: N("multiply", { in: { a: N("hsv", { s: 0, v: 1.6, in: { a: N("screen") } }), b: N("color", { value: "#62ff8a" }) } }) } }) },
  haze: { name: "Heat haze", make: () => ({ out: { color: N("screenAt", { amount: 0.004, in: { p: N("sine", { freq: 14, in: { a: N("add", { in: { a: N("axis", { axis: "y", in: { a: N("screenUv") } }), b: N("multiply", { in: { a: N("time", { speed: 1 }), b: N("number", { value: 0.2 }) } }) } }) } }) } }) } }) },
  dream: { name: "Dream (soft colours)", make: () => ({ out: { color: N("hsv", { h: 0.04, s: 1.35, v: 1.08, in: { a: N("mix", { in: { a: N("screen"), b: N("screenAt", { amount: 0.012, in: { p: N("number", { value: 1 }) } }), t: N("number", { value: 0.5 }) } }) } }) } }) }
};
