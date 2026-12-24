/* HumanLang Play: small 3D pictures of things (for the Content Browser tiles).
   One shared off-screen renderer draws each thing once and the picture is remembered. */
import * as THREE from "three";
import { SLOTS, hasMaps, mapKey } from "./pbr.js";

let R = null, scene = null, cam = null;
const cache = new Map(), SIZE = 104;
function setup() {
  if (R) return;
  R = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); R.setPixelRatio(1); R.setSize(SIZE, SIZE, false); R.setClearColor(0x000000, 0); R.outputColorSpace = THREE.SRGBColorSpace;
  scene = new THREE.Scene(); scene.add(new THREE.HemisphereLight(0xffffff, 0x556070, 1.5)); const d = new THREE.DirectionalLight(0xffffff, 2.6); d.position.set(3, 5, 4); scene.add(d);
  cam = new THREE.PerspectiveCamera(32, 1, 0.01, 1000);
}
/** draw an Object3D from a pleasant three-quarter view; returns a small picture (data URL) or "" */
export function shot(root) {
  try {
    setup(); scene.add(root); root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(root); if (box.isEmpty()) { scene.remove(root); return ""; }
    const c = box.getCenter(new THREE.Vector3()), sz = box.getSize(new THREE.Vector3()), r = Math.max(0.05, sz.length() / 2), dist = r / Math.sin(THREE.MathUtils.degToRad(cam.fov / 2)) * 0.98;
    cam.position.copy(c).add(new THREE.Vector3(0.9, 0.7, 1.2).normalize().multiplyScalar(dist)); cam.near = dist / 100; cam.far = dist * 20; cam.updateProjectionMatrix(); cam.lookAt(c);
    R.render(scene, cam); scene.remove(root); return R.domElement.toDataURL("image/png");
  } catch (e) { try { scene && scene.remove(root); } catch (x) { } return ""; }
}
const std = (o) => new THREE.MeshStandardMaterial(o);
const SHAPES = { cube: () => new THREE.BoxGeometry(1, 1, 1), sphere: () => new THREE.SphereGeometry(0.6, 32, 20), plane: () => new THREE.PlaneGeometry(1.4, 1.4).rotateX(-Math.PI / 2.4), cylinder: () => new THREE.CylinderGeometry(0.5, 0.5, 1.1, 32), cone: () => new THREE.ConeGeometry(0.6, 1.2, 32), torus: () => new THREE.TorusGeometry(0.5, 0.2, 16, 40) };
function memo(key, make) { if (cache.has(key)) return cache.get(key); const v = make(); cache.set(key, v); return v; }
export const thumbShape = type => memo("shape:" + type, () => SHAPES[type] ? shot(new THREE.Mesh(SHAPES[type](), std({ color: 0x9fb4d6, roughness: 0.5, metalness: 0.05 }))) : "");
export const thumbMaterial = (m, stage) => {
  const key = "mat:" + JSON.stringify([m.color, m.roughness, m.metalness, m.emissive, m.opacity, m.texture, m.maps, m.tile]);
  if (cache.has(key)) return cache.get(key);
  const mt = std({ color: m.color || "#cccccc", roughness: m.maps && m.maps.roughness ? 1 : m.roughness == null ? 0.6 : m.roughness, metalness: m.maps && m.maps.metalness ? 1 : m.metalness || 0, emissive: m.emissive && m.emissive !== "#000000" ? m.emissive : 0x000000, transparent: m.opacity != null && m.opacity < 1, opacity: m.opacity == null ? 1 : m.opacity });
  const draw = () => { const u = shot(new THREE.Mesh(new THREE.SphereGeometry(0.6, 40, 24), mt)); cache.set(key, u); return u; };
  if (!stage || !hasMaps(m)) return draw();
  const pr = (async () => {
    await Promise.all(SLOTS.map(([slot, , prop, srgb]) => { const k = mapKey(m, slot); if (!k || !stage.project.assets[k]) return null; return stage.loadTexture(k, !srgb).then(b => { const t = b.clone(); t.needsUpdate = true; t.repeat.set((m.tile || [1, 1])[0], (m.tile || [1, 1])[1]); mt[prop] = t; if (slot === "normal") mt.normalScale.set(1, m.normalFlip ? -1 : 1); if (slot === "height") mt.bumpScale = 2; }).catch(() => { }); }));
    mt.needsUpdate = true; return draw();
  })(); cache.set(key, pr); return pr;
};
/** a saved asset (its objects, parented as they are in the world), drawn with the real stage's node builder */
export async function thumbAsset(stage, a) {
  const key = "asset:" + a.id + ":" + JSON.stringify(a.objs).length + ":" + a.objs.length; if (cache.has(key)) return cache.get(key);
  const root = new THREE.Group(), nodes = new Map(), skip = new Set(["light", "camera", "particles", "terrain", "scatter", "water"]);
  const list = a.objs.filter(o => !skip.has(o.type) && o.visible !== false);
  await Promise.all(list.filter(o => o.type === "model" && o.asset).map(o => stage.loadModel(o.asset).catch(() => null)));
  list.forEach(o => { try { const n = stage.makeNode(o); stage.updateNode(n, o); nodes.set(o.id, n); } catch (e) { } });
  await new Promise(r => setTimeout(r, 30));
  nodes.forEach((n, id) => { const o = list.find(x => x.id === id); (o.parent && nodes.get(o.parent) || root).add(n); });
  const url = shot(root); cache.set(key, url); return url;
}
export async function thumbBuiltin(stage, key) {
  if (cache.has("b:" + key)) return cache.get("b:" + key);
  let url = ""; try { const m = await stage.loadModel(key); url = shot(m.scene.clone(true)); } catch (e) { } cache.set("b:" + key, url); return url;
}
