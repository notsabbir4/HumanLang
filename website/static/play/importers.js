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

/** files the person picked -> { name, kind: "glb" | "obj", buf, note } */
export async function readModelFiles(picked) {
  let files = [...picked]; const zips = files.filter(f => ext(f.name) === "zip");
  for (const z of zips) files.push(...await unzip(z));
  files = files.filter(f => ext(f.name) !== "zip");
  const main = files.filter(f => ORDER.includes(ext(f.name))).sort((a, b) => ORDER.indexOf(ext(a.name)) - ORDER.indexOf(ext(b.name)))[0];
  if (!main) throw new Error("There is no model in these files. Play reads .glb .gltf .obj .fbx .dae .stl .ply (or a .zip with one of them).");
  const e = ext(main.name), name = main.name.replace(/\.[^.]+$/, "");
  if (e === "glb") return { name, kind: "glb", buf: await main.arrayBuffer(), note: "" };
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
