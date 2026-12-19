/* HumanLang Play: water. A big plane of moving water: waves that lift the surface, ripples in the light, a colour that gets deeper
   at flat angles and clear at steep ones, and a see-through look. It has no collider: the player wades and swims (see stage.js). */
import * as THREE from "three";

export function waterParams(w) { return Object.assign({ size: 400, color: "#3f9fc0", deep: "#0a3a55", opacity: 0.82, waves: 0.35, scale: 0.12, speed: 1, ripple: 0.6, shine: 0.9, foam: 0.8, fade: 1, flow: 0, flowDir: 0 }, w || {}); }
/** the surface height at local x, z at time t (matches the shader) */
export function waveHeight(p, x, z, t) {
  const A = p.waves, k = p.scale, s = p.speed; if (p.flow) { const a = (p.flowDir || 0) * Math.PI / 180; x -= Math.cos(a) * p.flow * t; z -= Math.sin(a) * p.flow * t; } return A * (Math.sin(x * k * 1.0 + t * s * 1.3) * 0.5 + Math.sin(z * k * 1.3 - t * s * 1.1 + 1.7) * 0.35 + Math.sin((x + z) * k * 0.7 + t * s * 0.8 + 4.1) * 0.25) * 0.5;
}
export function makeWater(o) {
  const p = waterParams(o.water), g = new THREE.Group(), seg = Math.max(32, Math.min(220, Math.round(p.size / 2)));
  const geo = new THREE.PlaneGeometry(p.size, p.size, seg, seg); geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshStandardMaterial({ color: new THREE.Color(p.color), roughness: Math.max(0.02, 0.25 - p.shine * 0.2), metalness: 0.05, transparent: true, opacity: p.opacity, depthWrite: false, side: THREE.DoubleSide });
  const U = { uTime: { value: 0 }, uWaves: { value: p.waves }, uScale: { value: p.scale }, uSpeed: { value: p.speed }, uRipple: { value: p.ripple }, uShallow: { value: new THREE.Color(p.color) }, uShore: { value: null }, uHasShore: { value: 0 }, uSize: { value: p.size }, uCenter: { value: new THREE.Vector2() }, uFoam: { value: p.foam }, uFade: { value: p.fade }, uFlow: { value: new THREE.Vector2(Math.cos((p.flowDir || 0) * Math.PI / 180) * p.flow, Math.sin((p.flowDir || 0) * Math.PI / 180) * p.flow) }, uDeep: { value: new THREE.Color(p.deep) } };
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nuniform float uTime, uWaves, uScale, uSpeed; uniform vec2 uFlow;\nvarying vec3 vWP;\nfloat wh(vec2 p){ p -= uFlow * uTime; float k=uScale, s=uSpeed; return uWaves*(sin(p.x*k+uTime*s*1.3)*0.5+sin(p.y*k*1.3-uTime*s*1.1+1.7)*0.35+sin((p.x+p.y)*k*0.7+uTime*s*0.8+4.1)*0.25)*0.5; }")
      .replace("#include <beginnormal_vertex>", " vec2 wp0 = (modelMatrix*vec4(position,1.0)).xz; float e=0.5; float h0=wh(wp0); vec3 objectNormal = normalize(vec3(-(wh(wp0+vec2(e,0.0))-h0)/e, 1.0, -(wh(wp0+vec2(0.0,e))-h0)/e));\n#ifdef USE_TANGENT\n vec3 objectTangent = vec3( tangent.xyz );\n#endif")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\n transformed.y += h0;\n vWP = (modelMatrix*vec4(transformed,1.0)).xyz;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nuniform float uTime, uRipple, uSpeed, uHasShore, uSize, uFoam, uFade; uniform vec2 uCenter, uFlow; uniform vec3 uShallow, uDeep; uniform sampler2D uShore;\nvarying vec3 vWP;\nfloat hlN2(vec2 p){ return fract(sin(dot(floor(p), vec2(12.9898, 78.233))) * 43758.5453); }\nfloat hlSh(){ if (uHasShore < 0.5) return 9.0; vec2 uv = (vWP.xz - uCenter) / uSize + 0.5; if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return 9.0; return texture2D(uShore, uv).r * 12.0; }")
      .replace("#include <color_fragment>", "#include <color_fragment>\n { vec3 vd = normalize(vViewPosition); float fr = pow(1.0 - clamp(abs(dot(normalize(vNormal), vd)), 0.0, 1.0), 1.6); diffuseColor.rgb = mix(uDeep, uShallow, clamp(0.25 + fr * 1.1, 0.0, 1.0)); float dp = hlSh(); if (dp < 9.0) { diffuseColor.rgb = mix(uShallow * 1.15, diffuseColor.rgb, smoothstep(0.0, 3.5, dp)); diffuseColor.a *= mix(0.25 + 0.75 * smoothstep(0.0, 1.2 * uFade + 0.01, dp), 1.0, 1.0 - uFade); vec2 fq = vWP.xz * 1.3 - uFlow * uTime * 0.3; float fn = hlN2(fq * 2.0) * 0.5 + hlN2(fq * 5.0 + uTime * 0.3) * 0.5; float band = (1.0 - smoothstep(0.0, 0.55 + 0.25 * sin(uTime * 1.4 + vWP.x * 0.8), dp)) * smoothstep(-0.2, 0.15, dp + 0.2); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.95, 0.98, 1.0), clamp(band * (0.5 + fn) * uFoam, 0.0, 1.0)); diffuseColor.a = max(diffuseColor.a, band * uFoam * 0.9); } }")
      .replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\n { vec2 q = vWP.xz - uFlow * uTime; float t = uTime * uSpeed; vec2 r = vec2(sin(q.x*1.7+t*2.1)+sin(q.y*2.3-t*1.7), cos(q.y*1.9+t*1.9)+cos(q.x*2.9+t*1.3)) * 0.035 * uRipple; normal = normalize(normal + vec3(r.x, 0.0, r.y)); }");
  };
  const mesh = new THREE.Mesh(geo, mat); mesh.castShadow = false; mesh.receiveShadow = true; mesh.renderOrder = 2; mesh.userData.water = true; g.add(mesh);
  g.userData.water = { p, U, mat, mesh }; g.userData.waterTick = t => { U.uTime.value = t; };
  /** the depth of the water over the ground, as a picture the shader reads (for fading and shore foam). heightAt(x, z) gives the ground height or null. */
  g.userData.bakeShore = (cx, cz, surfaceY, heightAt) => {
    const n = 128, d = new Uint8Array(n * n * 4);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = cx + (i / (n - 1) - 0.5) * p.size, z = cz + (j / (n - 1) - 0.5) * p.size, gh = heightAt(x, z), dep = gh == null ? 12 : Math.max(0, Math.min(12, surfaceY - gh)); const k = (j * n + i) * 4; d[k] = Math.round(dep / 12 * 255); d[k + 3] = 255; }
    if (U.uShore.value) U.uShore.value.dispose(); const tx = new THREE.DataTexture(d, n, n, THREE.RGBAFormat); tx.magFilter = tx.minFilter = THREE.LinearFilter; tx.needsUpdate = true; U.uShore.value = tx; U.uHasShore.value = 1; U.uCenter.value.set(cx, cz);
  };
  return g;
}
