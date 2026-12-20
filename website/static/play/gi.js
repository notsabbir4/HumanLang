/* HumanLang Play: live global illumination (desktop app "Ultra" and up).
 *
 * A grid of light probes fills the scene. Every frame a few probes look around (six tiny pictures each), turn what they
 * see into 4 spherical-harmonic numbers per colour, and store them in 3D textures. Every surface reads the textures to
 * get bounced light and colour bleeding (a red wall tints the floor next to it). Because probes keep re-looking, the
 * light follows moving objects, opening doors and changing lights in real time.
 *
 * This is the same idea as the probe grids many engines use. It is soft diffuse bounce light, not Unreal's Lumen:
 * it does not give sharp bounced shadows or mirror reflections (the path tracer does that).
 */
import * as THREE from "three";

const FACES = [ // forward, up
  [[1, 0, 0], [0, 1, 0]], [[-1, 0, 0], [0, 1, 0]], [[0, 1, 0], [0, 0, -1]], [[0, -1, 0], [0, 0, 1]], [[0, 0, 1], [0, 1, 0]], [[0, 0, -1], [0, 1, 0]],
];
const N = 12; // pixels per probe face

export const GI_GLSL_HEAD = `
precision highp sampler3D;
uniform sampler3D giC0; uniform sampler3D giC1; uniform sampler3D giC2; uniform sampler3D giC3;
uniform vec3 giMin; uniform vec3 giSize; uniform mat4 giInvView; uniform float giGain; uniform float giSpec;
vec3 giEval(vec3 wp, vec3 n) {
  vec3 uvw = clamp((wp - giMin) / giSize, vec3(0.0), vec3(1.0));
  vec3 c0 = texture(giC0, uvw).rgb, c1 = texture(giC1, uvw).rgb, c2 = texture(giC2, uvw).rgb, c3 = texture(giC3, uvw).rgb;
  // c1 = y, c2 = z, c3 = x terms of the radiance; irradiance of a cosine lobe
  vec3 e = 3.14159265 * 0.282095 * c0 + (2.0943951) * 0.488603 * (c1 * n.y + c2 * n.z + c3 * n.x);
  return max(e, vec3(0.0)) * giGain;
}
`;

export class ProbeGI {
  constructor(renderer) {
    this.r = renderer; this.enabled = false; this.gain = 1; this.epic = false; this.blend = 1;
    this.res = [10, 5, 10]; this.min = new THREE.Vector3(-20, 0, -20); this.size = new THREE.Vector3(40, 10, 40);
    this.rt = new THREE.WebGLRenderTarget(N, N, { type: THREE.FloatType, format: THREE.RGBAFormat, depthBuffer: true });
    this.cam = new THREE.PerspectiveCamera(90, 1, 0.05, 400);
    this.buf = new Float32Array(N * N * 4);
    this.cursor = 0; this.perFrame = 2; this.tex = []; this.data = []; this.dir = []; this.u = null; this.materials = new WeakSet();
    this.prep();
    // direction and solid angle of every pixel of a face
    FACES.forEach(([f, up]) => {
      const F = new THREE.Vector3(...f), U = new THREE.Vector3(...up), R = new THREE.Vector3().crossVectors(F, U);
      const list = [];
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const px = ((x + 0.5) / N) * 2 - 1, py = ((y + 0.5) / N) * 2 - 1;
        const d = F.clone().addScaledVector(R, px).addScaledVector(U, py); const l2 = d.lengthSq(); d.normalize();
        list.push({ d, w: (4 / (N * N)) / Math.pow(l2, 1.5) });
      }
      this.dir.push(list);
    });
    this.uniforms = { giSpec: { value: 0 }, giC0: { value: null }, giC1: { value: null }, giC2: { value: null }, giC3: { value: null }, giMin: { value: this.min }, giSize: { value: this.size }, giInvView: { value: new THREE.Matrix4() }, giSpec: { value: 0 }, giGain: { value: 1 } };
    this.build(this.res);
  }

  build(res) {
    this.res = res.slice(); const [nx, ny, nz] = res, count = nx * ny * nz;
    this.tex.forEach(t => t.dispose()); this.tex = []; this.data = [];
    for (let k = 0; k < 4; k++) {
      const d = new Uint16Array(count * 4); for (let i = 0; i < count; i++) d[i * 4 + 3] = THREE.DataUtils.toHalfFloat(1);
      const t = new THREE.Data3DTexture(d, nx, ny, nz); t.format = THREE.RGBAFormat; t.type = THREE.HalfFloatType; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = t.wrapR = THREE.ClampToEdgeWrapping; t.unpackAlignment = 1; t.needsUpdate = true;
      this.tex.push(t); this.data.push(d); this.uniforms && (this.uniforms["giC" + k].value = t);
    }
    this.cursor = 0; this.count = count;
  }

  prep() {}

  /** the light grid covers the scene (at most `maxSpan` metres wide) */
  fit(scene, skip) {
    const box = new THREE.Box3(), tmp = new THREE.Box3();
    scene.traverse(o => { if (!o.isMesh || !o.visible || (skip && skip(o))) return; if (o.isSky || o.userData.helper || o.isLine || o.isLineSegments) return; if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); if (o.isInstancedMesh) return; tmp.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld); if (isFinite(tmp.min.x) && tmp.max.x - tmp.min.x < 500 && tmp.max.y - tmp.min.y < 500 && tmp.max.z - tmp.min.z < 500) box.union(tmp); });
    if (box.isEmpty()) box.set(new THREE.Vector3(-10, 0, -10), new THREE.Vector3(10, 6, 10));
    const c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3());
    const span = this.epic ? 240 : 120; s.x = Math.min(Math.max(s.x, 8), span); s.z = Math.min(Math.max(s.z, 8), span); s.y = Math.min(Math.max(s.y, 4), 40);
    this.min.set(c.x - s.x / 2, box.min.y - 0.5, c.z - s.z / 2); this.size.copy(s); this.size.y += 1;
    let cell = Math.max(this.epic ? 0.8 : 1.5, Math.max(s.x, s.z) / (this.epic ? 40 : 14)), res;
    for (;;) { res = [Math.max(2, Math.min(this.epic ? 64 : 32, Math.round(s.x / cell))), Math.max(2, Math.min(this.epic ? 20 : 10, Math.round(this.size.y / cell))), Math.max(2, Math.min(this.epic ? 64 : 32, Math.round(s.z / cell)))]; if (res[0] * res[1] * res[2] <= (this.epic ? 14000 : 900)) break; cell *= 1.15; }
    if (res.join() !== this.res.join()) this.build(res);
    this.cursor = 0;
  }

  /** make a material read the probes */
  patch(m) {
    if (!m || (!m.isMeshStandardMaterial) || this.materials.has(m)) return;
    this.materials.add(m);
    const self = this, prev = m.onBeforeCompile;
    m.onBeforeCompile = (sh, rr) => {
      if (prev) prev.call(m, sh, rr);
      Object.assign(sh.uniforms, self.uniforms);
      sh.fragmentShader = sh.fragmentShader.replace("void main() {", GI_GLSL_HEAD + "\nvoid main() {")
        .replace("#include <lights_fragment_end>", "#include <lights_fragment_end>\n{ vec3 gwp = (giInvView * vec4(-vViewPosition, 1.0)).xyz; vec3 gn = inverseTransformDirection(normal, viewMatrix); reflectedLight.indirectDiffuse += giEval(gwp, gn) * BRDF_Lambert(material.diffuseColor); if (giSpec > 0.0) { vec3 gR = inverseTransformDirection(reflect(-geometryViewDir, geometryNormal), viewMatrix); float gr = material.roughness; reflectedLight.indirectSpecular += giEval(gwp, normalize(mix(gR, gn, gr * gr))) * material.specularColor * (1.0 - gr * 0.7) * giSpec; } }");
    };
    const key = m.customProgramCacheKey; m.customProgramCacheKey = () => "gi" + (key ? key.call(m) : "");
    m.needsUpdate = true;
  }

  patchScene(scene) { scene.traverse(o => { if (o.isMesh || o.isPoints) { (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => this.patch(m)); } }); }

  /** look around from `n` probes. `prepare()` hides sky and helpers for the pictures; `restore()` brings them back. */
  update(scene, camera, prepare, restore, n) {
    this.uniforms.giInvView.value.copy(camera.matrixWorld); this.uniforms.giGain.value = this.enabled ? this.gain : 0; this.uniforms.giSpec.value = this.enabled && this.epic ? 1 : 0;
    if (!this.enabled || !this.count) return;
    const r = this.r, [nx, ny, nz] = this.res; const saved = { sa: r.shadowMap.autoUpdate, rt: r.getRenderTarget(), xr: r.xr.enabled };
    r.shadowMap.autoUpdate = false; prepare && prepare();
    const sun = new THREE.Vector3();
    try {
      for (let k = 0; k < (n || this.perFrame); k++) {
        const idx = this.cursor; this.cursor = (this.cursor + 1) % this.count;
        const ix = idx % nx, iy = Math.floor(idx / nx) % ny, iz = Math.floor(idx / (nx * ny));
        sun.set(this.min.x + (ix + 0.5) / nx * this.size.x, this.min.y + (iy + 0.5) / ny * this.size.y, this.min.z + (iz + 0.5) / nz * this.size.z);
        const sh = new Float32Array(12);
        FACES.forEach(([f, up], fi) => {
          this.cam.position.copy(sun); this.cam.up.set(...up); this.cam.lookAt(sun.x + f[0], sun.y + f[1], sun.z + f[2]); this.cam.updateMatrixWorld(true);
          r.setRenderTarget(this.rt); r.clear(); r.render(scene, this.cam);
          r.readRenderTargetPixels(this.rt, 0, 0, N, N, this.buf);
          const list = this.dir[fi];
          for (let p = 0; p < N * N; p++) {
            const d = list[p].d, w = list[p].w, R = this.buf[p * 4], G = this.buf[p * 4 + 1], B = this.buf[p * 4 + 2];
            if (!(R + G + B < 1e4)) continue;
            const b = [0.282095, 0.488603 * d.y, 0.488603 * d.z, 0.488603 * d.x];
            for (let c = 0; c < 4; c++) { sh[c * 3] += R * b[c] * w; sh[c * 3 + 1] += G * b[c] * w; sh[c * 3 + 2] += B * b[c] * w; }
          }
        });
        const bl = this.epic ? 0.5 : 1; for (let c = 0; c < 4; c++) { const d = this.data[c], o = idx * 4; for (let q = 0; q < 3; q++) { const nv = sh[c * 3 + q]; d[o + q] = THREE.DataUtils.toHalfFloat(bl < 1 ? THREE.DataUtils.fromHalfFloat(d[o + q]) * (1 - bl) + nv * bl : nv); } }
      }
      this.tex.forEach(t => { t.needsUpdate = true; });
    } finally { r.setRenderTarget(saved.rt); r.shadowMap.autoUpdate = saved.sa; restore && restore(); }
  }

  dispose() { this.tex.forEach(t => t.dispose()); this.rt.dispose(); }
}
