/* HumanLang Play: bring 3D models in from other programs.
   Reads .glb .gltf (with its .bin and pictures) .obj .fbx .dae (Collada) .stl .ply, and .zip files that hold one of those with its pictures.
   Everything except .obj becomes one .glb (a single file with the pictures inside), so the saved project and an exported game only ever need the glTF loader. */
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";

export const MODEL_ACCEPT = ".glb,.gltf,.obj,.fbx,.dae,.stl,.ply,.zip";
const ORDER = ["glb", "gltf", "fbx", "dae", "obj", "stl", "ply"];
const ext = n => (String(n).match(/\.([a-z0-9]+)$/i) || [, ""])[1].toLowerCase();
const base = n => String(n).split(/[\\/]/).pop();

async function unzip(file) {
  const fflate = await import("three/addons/libs/fflate.module.js");
  const out = fflate.unzipSync(new Uint8Array(await file.arrayBuffer())), files = [];
  Object.keys(out).forEach(p => { if (!p.endsWith("/") && !/(^|\/)(__MACOSX|\.)/.test(p)) files.push(new File([out[p]], base(p))); });
  return files;
}

/** open the zips; { files: every file, models: one model per name (a .glb is preferred over the same model as .fbx or .obj) } */
export async function expandPicked(picked) {
  let files = [...picked]; const zips = files.filter(f => ext(f.name) === "zip");
  for (const z of zips) files.push(...await unzip(z));
  files = files.filter(f => ext(f.name) !== "zip");
  const by = new Map(); files.filter(f => ORDER.includes(ext(f.name))).forEach(f => { const k = f.name.replace(/\.[^.]+$/, "").toLowerCase(), old = by.get(k); if (!old || ORDER.indexOf(ext(f.name)) < ORDER.indexOf(ext(old.name))) by.set(k, f); });
  return { files, models: [...by.values()].sort((a, b) => a.name.localeCompare(b.name)) };
}
/** a .glb that points at picture files (Kenney and many others do): copy the pictures into the .glb itself, byte for byte (fast, nothing re-encoded). missing = pictures that were not found */
function embedGlbPictures(buf, files) {
  const dv = new DataView(buf); if (buf.byteLength < 28 || dv.getUint32(0, true) !== 0x46546C67) return { buf, missing: 0, changed: false };
  const jl = dv.getUint32(12, true), json = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, jl)));
  const outside = (json.images || []).filter(i => i.uri && !/^data:/.test(i.uri)); if (!outside.length) return { buf, missing: 0, changed: false };
  let bin = new Uint8Array(0), off = 20 + jl; if (off + 8 <= buf.byteLength && dv.getUint32(off + 4, true) === 0x004E4942) bin = new Uint8Array(buf, off + 8, dv.getUint32(off, true));
  const parts = [bin]; let len = bin.length, missing = 0; json.bufferViews = json.bufferViews || [];
  const mime = n => /\.jpe?g$/i.test(n) ? "image/jpeg" : "image/png";
  for (const im of outside) {
    const name = base(decodeURIComponent(im.uri)).toLowerCase(), f = files.find(x => base(x.name).toLowerCase() === name), bytes = f && f.__bytes;
    if (!bytes) { missing++; delete im.uri; continue; }
    const pad = (4 - len % 4) % 4; if (pad) { parts.push(new Uint8Array(pad)); len += pad; }
    json.bufferViews.push({ buffer: 0, byteOffset: len, byteLength: bytes.length }); im.bufferView = json.bufferViews.length - 1; im.mimeType = mime(name); delete im.uri; parts.push(bytes); len += bytes.length;
  }
  const pad2 = (4 - len % 4) % 4; if (pad2) { parts.push(new Uint8Array(pad2)); len += pad2; }
  json.buffers = [{ byteLength: len }];
  let js = new TextEncoder().encode(JSON.stringify(json)); const jpad = (4 - js.length % 4) % 4; if (jpad) { const t = new Uint8Array(js.length + jpad).fill(32); t.set(js); js = t; }
  const total = 12 + 8 + js.length + 8 + len, out = new Uint8Array(total), o = new DataView(out.buffer);
  o.setUint32(0, 0x46546C67, true); o.setUint32(4, 2, true); o.setUint32(8, total, true); o.setUint32(12, js.length, true); o.setUint32(16, 0x4E4F534A, true); out.set(js, 20);
  let p = 20 + js.length; o.setUint32(p, len, true); o.setUint32(p + 4, 0x004E4942, true); p += 8; parts.forEach(x => { out.set(x, p); p += x.length; });
  return { buf: out.buffer, missing, changed: true };
}
/** files the person picked -> { name, kind: "glb" | "obj", buf, note } */
export async function readModelFiles(picked) {
  const { files, models } = await expandPicked(picked), main = models[0];
  if (!main) throw new Error("There is no model in these files. Play reads .glb .gltf .obj .fbx .dae .stl .ply (or a .zip with one of them).");
  return readModel(main, files);
}
/** one model of the picked files (its pictures are looked for next to it) */
export async function readModel(main, files) {
  const e = ext(main.name), name = main.name.replace(/\.[^.]+$/, "");
  if (e === "glb") {
    const raw = await main.arrayBuffer(); const need = new Set(); try { const dv = new DataView(raw); JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 20, dv.getUint32(12, true)))).images.forEach(i => i.uri && need.add(base(decodeURIComponent(i.uri)).toLowerCase())); } catch (err) { }
    if (!need.size) return { name, kind: "glb", buf: raw, note: "" };
    for (const f of files) if (need.has(base(f.name).toLowerCase()) && !f.__bytes) f.__bytes = new Uint8Array(await f.arrayBuffer());
    const r = embedGlbPictures(raw, files); return { name, kind: "glb", buf: r.buf, note: r.missing ? r.missing + " picture file" + (r.missing === 1 ? " was" : "s were") + " not found: pick the pictures together with the model, or use a .zip. " : "" };
  }
  if (e === "obj") return { name, kind: "obj", buf: await main.arrayBuffer(), note: "" };
  // the pictures and data files that sit next to the model
  const urls = new Map(); files.forEach(f => { if (f !== main) urls.set(base(f.name).toLowerCase(), URL.createObjectURL(f)); });
  const manager = new THREE.LoadingManager(); manager.setURLModifier(u => { if (/^(blob|data):/.test(u)) return u; const b = base(decodeURIComponent(u.split("?")[0])).toLowerCase(); return urls.get(b) || u; });
  let scene, clips = [], missing = 0; manager.onError = () => { missing++; };
  try {
    if (e === "gltf") {
      const text = await main.text(); const g = await new Promise((res, rej) => new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder).parse(text, "", res, rej)); scene = g.scene; clips = g.animations || [];
    } else if (e === "fbx") {
      const { FBXLoader } = await import("three/addons/loaders/FBXLoader.js"); const r = new FBXLoader(manager).parse(await main.arrayBuffer(), ""); scene = r; clips = r.animations || [];
    } else if (e === "dae") {
      const { ColladaLoader } = await import("three/addons/loaders/ColladaLoader.js"); const r = new ColladaLoader(manager).parse(await main.text(), ""); scene = r.scene; clips = r.animations || [];
    } else if (e === "stl") {
      const { STLLoader } = await import("three/addons/loaders/STLLoader.js"); const geo = new STLLoader().parse(await main.arrayBuffer());
      if (!geo.attributes.normal) geo.computeVertexNormals(); scene = new THREE.Group(); scene.add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0xcfd3dc, roughness: 0.6, metalness: 0.1 })));
      if (geo.hasColors) scene.children[0].material.vertexColors = true;
    } else if (e === "ply") {
      const { PLYLoader } = await import("three/addons/loaders/PLYLoader.js"); const geo = new PLYLoader().parse(await main.arrayBuffer()); if (!geo.attributes.normal && geo.index) geo.computeVertexNormals();
      scene = new THREE.Group(); const hasCol = !!geo.attributes.color;
      scene.add(geo.index || !hasCol ? new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0xcfd3dc, roughness: 0.6, metalness: 0.1, vertexColors: hasCol })) : new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.02, vertexColors: true })));
    }
    // make sure nothing is left without light-reacting materials the exporter cannot write
    scene.traverse(c => { if (c.isMesh && c.geometry && !c.geometry.attributes.normal && c.geometry.attributes.position) c.geometry.computeVertexNormals(); });
    const { GLTFExporter } = await import("three/addons/exporters/GLTFExporter.js");
    const buf = await new Promise((res, rej) => new GLTFExporter().parse(scene, res, rej, { binary: true, animations: clips, onlyVisible: false, maxTextureSize: 4096 }));
    return { name, kind: "glb", buf, note: (clips.length ? clips.length + " animation" + (clips.length === 1 ? "" : "s") + " came with it. " : "") + (missing ? missing + " picture file" + (missing === 1 ? " was" : "s were") + " not found: pick the pictures together with the model, or use a .zip. " : "") };
  } finally { urls.forEach(u => URL.revokeObjectURL(u)); }
}
