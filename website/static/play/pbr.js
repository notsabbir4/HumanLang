/* HumanLang Play: PBR surface maps.
   A material keeps its plain values (colour, metal, roughness, glow, opacity) and may also carry picture maps:
   m.texture (colour), m.maps = { normal, roughness, metalness, ao, height, emissive, opacity } (asset keys),
   and how they sit on the surface: m.tile [x, y], m.offset [x, y], m.rot (degrees), m.normalScale, m.normalFlip (DirectX normals),
   m.bump, m.aoStrength, m.cutout (opacity map cuts holes instead of fading), m.mapsOn (on a model: use these maps instead of its own materials). */
import * as THREE from "three";

/** the slots, in the order the panel shows them: [key, label, three.js property, colour picture?, hint] */
export const SLOTS = [
  ["color", "Colour (albedo)", "map", true, "The base colour picture."],
  ["normal", "Normal", "normalMap", false, "Fine bumps and dents (the blue-purple picture)."],
  ["roughness", "Roughness", "roughnessMap", false, "Where it is shiny (dark) and where it is dull (light)."],
  ["metalness", "Metal", "metalnessMap", false, "Where it is metal (white) and not (black)."],
  ["ao", "Ambient occlusion", "aoMap", false, "Soft shadow in cracks and corners."],
  ["height", "Height (bump)", "bumpMap", false, "Raised (light) and sunken (dark) parts."],
  ["emissive", "Glow", "emissiveMap", true, "Where it glows."],
  ["opacity", "Opacity", "alphaMap", false, "Where it is solid (white) and see-through (black)."]
];
export const SLOT_KEYS = SLOTS.map(s => s[0]);

/** a file name -> which slot it is for, by the words in its name (ambientCG, Poly Haven, Quixel, Substance and Blender names). "orm" means packed (AO in red, roughness in green, metal in blue). */
export function classify(name) {
  const n = String(name || "").toLowerCase().replace(/\.[a-z0-9]+$/, "").replace(/[^a-z0-9]+/g, " ");
  const has = (...w) => w.some(x => new RegExp("(^| )" + x + "( |$)").test(n) || (x.length > 4 && n.indexOf(x) >= 0));
  if (has("orm", "arm", "rma")) return "packed";
  if (has("normalgl", "normaldx", "normal", "nor", "nrm", "nrml", "norm", "normalmap")) return "normal";
  if (has("roughness", "rough", "rgh", "glossiness")) return "roughness";
  if (has("metalness", "metallic", "metal", "mtl")) return "metalness";
  if (has("ambientocclusion", "occlusion", "ao")) return "ao";
  if (has("displacement", "displace", "height", "disp", "bump")) return "height";
  if (has("emissive", "emission", "emit", "glow")) return "emissive";
  if (has("opacity", "alpha", "mask", "transparency")) return "opacity";
  if (has("basecolor", "base color", "albedo", "diffuse", "color", "colour", "col", "diff", "base")) return "color";
  return null;
}
/** the OpenGL/DirectX hint in a normal map's name: "dx" means the green channel is upside down for Play */
export function normalIsDirectX(name) { return /(^|[^a-z])(dx|directx|normaldx)([^a-z]|$)/i.test(String(name)); }

/** a set of files -> { slot: file, packed: file|null, dx: bool } (the best match per slot; "color" wins over a name that only says "diffuse") */
export function pickSet(files) {
  const out = {}, rank = f => (/\.(png)$/i.test(f.name) ? 0 : 1);
  files.forEach(f => { const k = classify(f.name); if (!k) return; if (!out[k] || rank(f) < rank(out[k]) || (k === "normal" && /gl/i.test(f.name) && !/gl/i.test(out[k].name))) out[k] = f; });
  return out;
}

/** does this material have anything that needs the maps code? */
export function hasMaps(m) { return !!(m && (m.texture || (m.maps && SLOT_KEYS.some(k => m.maps[k])))); }
export function mapKey(m, slot) { return slot === "color" ? m.texture : (m.maps && m.maps[slot]) || null; }

/** put the maps of material description `d` on the three.js material `mt`. stage.loadTexture(key, linear) gives the picture. Cheap when nothing changed. */
export function applyPBR(stage, mt, d) {
  if (!mt || !d) return;
  const sig = JSON.stringify([d.texture, d.maps, d.tile, d.offset, d.rot, d.normalScale, d.normalFlip, d.bump, d.aoStrength, d.cutout]);
  const ud = mt.userData; if (ud._pbr === sig) return; ud._pbr = sig;
  const tile = d.tile || [1, 1], off = d.offset || [0, 0], rot = (d.rot || 0) * Math.PI / 180;
  SLOTS.forEach(([slot, , prop, srgb]) => {
    const key = mapKey(d, slot);
    if (!key || !stage.project.assets[key]) { if (mt[prop]) { mt[prop] = null; mt.needsUpdate = true; } return; }
    stage.loadTexture(key, !srgb).then(base => {
      if (ud._pbr !== sig) return;
      const t = base.clone(); t.needsUpdate = true; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(tile[0] || 1, tile[1] || 1); t.offset.set(off[0] || 0, off[1] || 0); t.rotation = rot; t.center.set(0.5, 0.5);
      mt[prop] = t; mt.needsUpdate = true; stage.dirty = true;
      if (slot === "normal") { const s = d.normalScale == null ? 1 : d.normalScale; mt.normalScale = new THREE.Vector2(s, d.normalFlip ? -s : s); }
      if (slot === "height") mt.bumpScale = (d.bump == null ? 1 : d.bump) * 2;
      if (slot === "ao") mt.aoMapIntensity = d.aoStrength == null ? 1 : d.aoStrength;
      if (slot === "opacity") { if (d.cutout) { mt.alphaTest = 0.5; mt.transparent = false; } else { mt.alphaTest = 0; mt.transparent = true; } }
    }).catch(() => { });
  });
}

/** read a picture file for use as a map: small files as they are, big ones scaled down to 2048 (project size), TGA turned into PNG. Returns a data URL. */
export async function mapDataURL(file, slot) {
  const asURL = f => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(f); });
  const isTga = /\.tga$/i.test(file.name);
  if (!isTga && file.size < 1.5 * 1024 * 1024) return asURL(file);
  let src;
  if (isTga) {
    const { TGALoader } = await import("three/addons/loaders/TGALoader.js"); const d = new TGALoader().parse(await file.arrayBuffer());
    src = document.createElement("canvas"); src.width = d.width; src.height = d.height; const c = src.getContext("2d"), id = c.createImageData(d.width, d.height); id.data.set(d.data); c.putImageData(id, 0, 0);
  } else { src = await createImageBitmap(file); }
  const k = Math.min(1, 2048 / Math.max(src.width, src.height)), cv = document.createElement("canvas"); cv.width = Math.round(src.width * k); cv.height = Math.round(src.height * k); cv.getContext("2d").drawImage(src, 0, 0, cv.width, cv.height);
  const keepPng = slot === "normal" || slot === "opacity" || isTga; return cv.toDataURL(keepPng ? "image/png" : "image/jpeg", 0.92);
}
