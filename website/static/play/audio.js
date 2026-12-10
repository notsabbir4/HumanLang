/* HumanLang Play: sound. Built-in sounds are made from maths; your own .wav, .mp3 or .ogg files work too.
   Sounds can sit in the 3D world: they get louder as you walk closer and come from the right side. */
import * as THREE from "three";
const C = self.HLStudioCore;

export class Sound {
  constructor(project) {
    this.project = project; this.buf = new Map(); this.live = []; this.ctx = null; this.music = null;
  }

  ensure() {
    if (this.ctx) return this.ctx;
    const AC = self.AudioContext || self.webkitAudioContext; if (!AC) return null;
    this.ctx = new AC(); this.master = this.ctx.createGain(); this.master.gain.value = (this.project.settings.audio || {}).master ?? 1; this.master.connect(this.ctx.destination);
    return this.ctx;
  }
  resume() { const c = this.ensure(); if (c && c.state === "suspended") c.resume().catch(() => {}); }

  /** a decoded sound for "builtin:coin" or an imported file key */
  async get(key) {
    if (!key) return null; if (this.buf.has(key)) return this.buf.get(key);
    const c = this.ensure(); if (!c) return null; let b = null;
    if (key.startsWith("builtin:")) { const d = C.synthSound(key.slice(8), c.sampleRate); b = c.createBuffer(1, d.length, c.sampleRate); b.copyToChannel(d, 0); }
    else if (this.project.assets[key]) { const ab = await (await fetch(this.project.assets[key].data)).arrayBuffer(); b = await c.decodeAudioData(ab); }
    this.buf.set(key, b); return b;
  }

  /** play a sound once (or looping). pos: a Vector3 for a sound in the 3D world. Returns a stop() function. */
  async play(key, o) {
    o = o || {}; this.resume(); const b = await this.get(key), c = this.ctx; if (!b || !c) return () => {};
    const src = c.createBufferSource(); src.buffer = b; src.loop = !!o.loop;
    const g = c.createGain(); g.gain.value = o.volume == null ? 1 : o.volume;
    let last = g; src.connect(g);
    if (o.pos) { const p = c.createPanner(); p.panningModel = "HRTF"; p.distanceModel = "inverse"; p.refDistance = 1.5; p.maxDistance = o.range || 30; p.rolloffFactor = 1.2; p.positionX.value = o.pos.x; p.positionY.value = o.pos.y; p.positionZ.value = o.pos.z; g.connect(p); last = p; src._panner = p; }
    last.connect(this.master); src.start(); this.live.push(src);
    src.onended = () => { this.live = this.live.filter(x => x !== src); };
    return () => { try { src.stop(); } catch (e) { } };
  }

  /** the listener (your ears) follows the camera */
  listen(cam) {
    const c = this.ctx; if (!c) return; const L = c.listener; cam.updateMatrixWorld();
    const p = new THREE.Vector3().setFromMatrixPosition(cam.matrixWorld), f = new THREE.Vector3(0, 0, -1).transformDirection(cam.matrixWorld), u = new THREE.Vector3(0, 1, 0).transformDirection(cam.matrixWorld);
    if (L.positionX) { L.positionX.value = p.x; L.positionY.value = p.y; L.positionZ.value = p.z; L.forwardX.value = f.x; L.forwardY.value = f.y; L.forwardZ.value = f.z; L.upX.value = u.x; L.upY.value = u.y; L.upZ.value = u.z; }
    else { L.setPosition(p.x, p.y, p.z); L.setOrientation(f.x, f.y, f.z, u.x, u.y, u.z); }
  }

  /** start music and every object's own sound; call stop() when the game ends */
  async startWorld(nodes) {
    const a = this.project.settings.audio || {};
    if (a.music) this.musicStop = await this.play(a.music, { loop: true, volume: a.musicVolume == null ? 0.5 : a.musicVolume });
    for (const o of this.project.objects) {
      if (!o.sound || !o.sound.clip || o.visible === false) continue; const g = nodes.get(o.id);
      await this.play(o.sound.clip, { loop: o.sound.loop, volume: o.sound.volume, range: o.sound.range, pos: g ? g.position.clone() : new THREE.Vector3(...o.position) });
    }
  }
  /** an event of the game: "jump", "pickup", "hurt", "win" */
  event(name, pos) {
    const k = ((this.project.settings.audio || {}).events || {})[name]; if (!k) return;
    this.play(k, { volume: name === "jump" ? 0.7 : 1, pos: null });
  }
  stop() { this.live.forEach(s => { try { s.stop(); } catch (e) { } }); this.live = []; this.musicStop = null; if (this.ctx) { try { this.ctx.close(); } catch (e) { } this.ctx = null; this.buf.clear(); } }
}

/** Mix every sound of a movie into one stereo soundtrack (arrays of 48000 Hz samples), without needing a speaker. */
export async function mixMovieAudio(project, seconds, sr) {
  sr = sr || 48000; const items = [], cache = new Map();
  async function data(key) {
    if (cache.has(key)) return cache.get(key); let d = null;
    if (key.startsWith("builtin:")) d = C.synthSound(key.slice(8), sr);
    else if (project.assets[key]) {
      const ab = await (await fetch(project.assets[key].data)).arrayBuffer(); const oc = new (self.OfflineAudioContext || self.webkitOfflineAudioContext)(1, 1, sr);
      const buf = await oc.decodeAudioData(ab); const ch = buf.numberOfChannels, n = buf.length, ratio = buf.sampleRate / sr, m = Math.floor(n / ratio); d = new Float32Array(m);
      for (let c = 0; c < ch; c++) { const x = buf.getChannelData(c); for (let i = 0; i < m; i++) d[i] += x[Math.min(n - 1, Math.floor(i * ratio))] / ch; }
    }
    cache.set(key, d); return d;
  }
  const a = project.settings.audio || {};
  if (a.music) { const d = await data(a.music); if (d) items.push({ data: d, t: 0, volume: a.musicVolume == null ? 0.5 : a.musicVolume, loop: true }); }
  for (const ev of project.anim.audio || []) { const d = await data(ev.clip); if (d) items.push({ data: d, t: ev.t, volume: ev.volume == null ? 1 : ev.volume, loop: !!ev.loop, until: ev.until }); }
  for (const o of project.objects) { if (o.sound && o.sound.clip && o.visible !== false) { const d = await data(o.sound.clip); if (d) items.push({ data: d, t: 0, volume: o.sound.volume, loop: o.sound.loop }); } }
  if (!items.length) return null;
  return C.mixTracks(items, sr, seconds);
}
