/* HumanLang Play: water. A big plane of moving water: waves that lift the surface, ripples in the light, a colour that gets deeper
   at flat angles and clear at steep ones, and a see-through look. It has no collider: the player wades and swims (see stage.js). */
import * as THREE from "three";

export function waterParams(w) { return Object.assign({ size: 400, color: "#3f9fc0", deep: "#0a3a55", opacity: 0.82, waves: 0.35, scale: 0.12, speed: 1, ripple: 0.6, shine: 0.9 }, w || {}); }
/** the surface height at local x, z at time t (matches the shader) */
export function waveHeight(p, x, z, t) {
  const A = p.waves, k = p.scale, s = p.speed; return A * (Math.sin(x * k * 1.0 + t * s * 1.3) * 0.5 + Math.sin(z * k * 1.3 - t * s * 1.1 + 1.7) * 0.35 + Math.sin((x + z) * k * 0.7 + t * s * 0.8 + 4.1) * 0.25) * 0.5;
}
export function makeWater(o) {
  const p = waterParams(o.water), g = new THREE.Group(), seg = Math.max(32, Math.min(220, Math.round(p.size / 2)));
  const geo = new THREE.PlaneGeometry(p.size, p.size, seg, seg); geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshStandardMaterial({ color: new THREE.Color(p.color), roughness: Math.max(0.02, 0.25 - p.shine * 0.2), metalness: 0.05, transparent: true, opacity: p.opacity, depthWrite: false, side: THREE.DoubleSide });
  const U = { uTime: { value: 0 }, uWaves: { value: p.waves }, uScale: { value: p.scale }, uSpeed: { value: p.speed }, uRipple: { value: p.ripple }, uShallow: { value: new THREE.Color(p.color) }, uDeep: { value: new THREE.Color(p.deep) } };
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nuniform float uTime, uWaves, uScale, uSpeed;\nvarying vec3 vWP;\nfloat wh(vec2 p){ float k=uScale, s=uSpeed; return uWaves*(sin(p.x*k+uTime*s*1.3)*0.5+sin(p.y*k*1.3-uTime*s*1.1+1.7)*0.35+sin((p.x+p.y)*k*0.7+uTime*s*0.8+4.1)*0.25)*0.5; }")
      .replace("#include <beginnormal_vertex>", " vec2 wp0 = (modelMatrix*vec4(position,1.0)).xz; float e=0.5; float h0=wh(wp0); vec3 objectNormal = normalize(vec3(-(wh(wp0+vec2(e,0.0))-h0)/e, 1.0, -(wh(wp0+vec2(0.0,e))-h0)/e));\n#ifdef USE_TANGENT\n vec3 objectTangent = vec3( tangent.xyz );\n#endif")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\n transformed.y += h0;\n vWP = (modelMatrix*vec4(transformed,1.0)).xyz;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nuniform float uTime, uRipple, uSpeed;\nuniform vec3 uShallow, uDeep;\nvarying vec3 vWP;")
      .replace("#include <color_fragment>", "#include <color_fragment>\n { vec3 vd = normalize(vViewPosition); float fr = pow(1.0 - clamp(abs(dot(normalize(vNormal), vd)), 0.0, 1.0), 1.6); diffuseColor.rgb = mix(uDeep, uShallow, clamp(0.25 + fr * 1.1, 0.0, 1.0)); }")
      .replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\n { vec2 q = vWP.xz; float t = uTime * uSpeed; vec2 r = vec2(sin(q.x*1.7+t*2.1)+sin(q.y*2.3-t*1.7), cos(q.y*1.9+t*1.9)+cos(q.x*2.9+t*1.3)) * 0.035 * uRipple; normal = normalize(normal + vec3(r.x, 0.0, r.y)); }");
  };
  const mesh = new THREE.Mesh(geo, mat); mesh.castShadow = false; mesh.receiveShadow = true; mesh.renderOrder = 2; mesh.userData.water = true; g.add(mesh);
  g.userData.water = { p, U, mat, mesh }; g.userData.waterTick = t => { U.uTime.value = t; };
  return g;
}
