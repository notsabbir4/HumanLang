//! A small 3D engine in plain Rust: shapes, a camera, lights, a depth buffer, and PNG pictures.
//! Pictures are drawn on the CPU, so they work on any computer, with or without a screen.

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct V3(pub f64, pub f64, pub f64);

impl V3 {
    pub fn add(self, o: V3) -> V3 {
        V3(self.0 + o.0, self.1 + o.1, self.2 + o.2)
    }
    pub fn sub(self, o: V3) -> V3 {
        V3(self.0 - o.0, self.1 - o.1, self.2 - o.2)
    }
    pub fn mul(self, k: f64) -> V3 {
        V3(self.0 * k, self.1 * k, self.2 * k)
    }
    pub fn dot(self, o: V3) -> f64 {
        self.0 * o.0 + self.1 * o.1 + self.2 * o.2
    }
    pub fn cross(self, o: V3) -> V3 {
        V3(self.1 * o.2 - self.2 * o.1, self.2 * o.0 - self.0 * o.2, self.0 * o.1 - self.1 * o.0)
    }
    pub fn len(self) -> f64 {
        self.dot(self).sqrt()
    }
    pub fn norm(self) -> V3 {
        let l = self.len();
        if l < 1e-12 {
            V3(0.0, 0.0, 0.0)
        } else {
            self.mul(1.0 / l)
        }
    }
}

#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Shape {
    Cube,
    Sphere,
    Plane,
    Cylinder,
    /// triangles loaded from a .obj file, centred and scaled so the biggest side is 1
    Model,
}

#[derive(Clone, Debug)]
pub struct Object {
    /// a name makes the thing findable later (move it, ask where it is, delete it)
    pub name: Option<String>,
    pub shape: Shape,
    pub at: V3,
    pub size: f64,
    /// turned around the up-axis, then tipped forward, in degrees
    pub turn: f64,
    pub tip: f64,
    pub colour: [u8; 3],
    /// a second colour and the size of a square: a chequered pattern drawn on the shape
    pub checker: Option<([u8; 3], f64)>,
    pub mesh: Option<std::rc::Rc<Vec<[V3; 3]>>>,
}

#[derive(Clone, Debug)]
pub struct Scene {
    pub width: usize,
    pub height: usize,
    pub background: [u8; 3],
    pub eye: V3,
    pub target: V3,
    pub fov: f64,
    pub lights: Vec<V3>,
    pub objects: Vec<Object>,
    pub shadows: bool,
    /// the sharpness of the shadows: bigger is nicer and slower
    pub shadow_res: usize,
}

impl Scene {
    pub fn new(width: usize, height: usize, background: [u8; 3]) -> Scene {
        Scene { width, height, background, eye: V3(0.0, 2.0, 6.0), target: V3(0.0, 0.0, 0.0), fov: 50.0, lights: Vec::new(), objects: Vec::new(), shadows: true, shadow_res: 1024 }
    }
}

struct Tri {
    p: [V3; 3],
    n: [V3; 3],
    colour: [u8; 3],
    obj: usize,
}

fn rotate(v: V3, turn: f64, tip: f64) -> V3 {
    let (t, p) = (turn.to_radians(), tip.to_radians());
    // tip around x, then turn around y
    let (sp, cp) = p.sin_cos();
    let a = V3(v.0, v.1 * cp - v.2 * sp, v.1 * sp + v.2 * cp);
    let (st, ct) = t.sin_cos();
    V3(a.0 * ct + a.2 * st, a.1, -a.0 * st + a.2 * ct)
}

fn push_quad(out: &mut Vec<Tri>, a: V3, b: V3, c: V3, d: V3, colour: [u8; 3], obj: usize) {
    let n = b.sub(a).cross(d.sub(a)).norm();
    out.push(Tri { p: [a, b, c], n: [n; 3], colour, obj });
    out.push(Tri { p: [a, c, d], n: [n; 3], colour, obj });
}

fn build(o: &Object, obj: usize, out: &mut Vec<Tri>) {
    let h = o.size / 2.0;
    let place = |v: V3| rotate(v, o.turn, o.tip).add(o.at);
    let dir = |v: V3| rotate(v, o.turn, o.tip);
    match o.shape {
        Shape::Cube => {
            let c = |x: f64, y: f64, z: f64| V3(x * h, y * h, z * h);
            let faces = [
                (c(-1., -1., 1.), c(1., -1., 1.), c(1., 1., 1.), c(-1., 1., 1.)),
                (c(1., -1., -1.), c(-1., -1., -1.), c(-1., 1., -1.), c(1., 1., -1.)),
                (c(1., -1., 1.), c(1., -1., -1.), c(1., 1., -1.), c(1., 1., 1.)),
                (c(-1., -1., -1.), c(-1., -1., 1.), c(-1., 1., 1.), c(-1., 1., -1.)),
                (c(-1., 1., 1.), c(1., 1., 1.), c(1., 1., -1.), c(-1., 1., -1.)),
                (c(-1., -1., -1.), c(1., -1., -1.), c(1., -1., 1.), c(-1., -1., 1.)),
            ];
            for (a, b, cc, d) in faces {
                push_quad(out, place(a), place(b), place(cc), place(d), o.colour, obj);
            }
        }
        Shape::Plane => {
            let c = |x: f64, z: f64| place(V3(x * h, 0.0, z * h));
            push_quad(out, c(-1., 1.), c(1., 1.), c(1., -1.), c(-1., -1.), o.colour, obj);
        }
        Shape::Sphere => {
            let (rings, segs) = (20usize, 32usize);
            let pt = |i: usize, j: usize| {
                let th = std::f64::consts::PI * i as f64 / rings as f64;
                let ph = 2.0 * std::f64::consts::PI * j as f64 / segs as f64;
                V3(th.sin() * ph.cos(), th.cos(), th.sin() * ph.sin())
            };
            for i in 0..rings {
                for j in 0..segs {
                    let q = [pt(i, j), pt(i + 1, j), pt(i + 1, j + 1), pt(i, j + 1)];
                    let w: Vec<V3> = q.iter().map(|u| place(u.mul(h))).collect();
                    let nn: Vec<V3> = q.iter().map(|u| dir(*u)).collect();
                    out.push(Tri { p: [w[0], w[2], w[1]], n: [nn[0], nn[2], nn[1]], colour: o.colour, obj });
                    out.push(Tri { p: [w[0], w[3], w[2]], n: [nn[0], nn[3], nn[2]], colour: o.colour, obj });
                }
            }
        }
        Shape::Model => {
            if let Some(m) = &o.mesh {
                for t in m.iter() {
                    let (a, b, c) = (t[0].mul(o.size), t[1].mul(o.size), t[2].mul(o.size));
                    let n = dir(b.sub(a).cross(c.sub(a)).norm());
                    out.push(Tri { p: [place(a), place(b), place(c)], n: [n; 3], colour: o.colour, obj });
                }
            }
        }
        Shape::Cylinder => {
            let segs = 32usize;
            let ring = |j: usize, y: f64| {
                let a = 2.0 * std::f64::consts::PI * j as f64 / segs as f64;
                V3(a.cos() * h, y * h, a.sin() * h)
            };
            for j in 0..segs {
                let (a0, a1) = (ring(j, -1.0), ring(j + 1, -1.0));
                let (b0, b1) = (ring(j, 1.0), ring(j + 1, 1.0));
                let n0 = dir(V3(a0.0, 0.0, a0.2).norm());
                let n1 = dir(V3(a1.0, 0.0, a1.2).norm());
                out.push(Tri { p: [place(a0), place(a1), place(b1)], n: [n0, n1, n1], colour: o.colour, obj });
                out.push(Tri { p: [place(a0), place(b1), place(b0)], n: [n0, n1, n0], colour: o.colour, obj });
                let up = dir(V3(0.0, 1.0, 0.0));
                let down = up.mul(-1.0);
                out.push(Tri { p: [place(V3(0.0, h, 0.0)), place(b0), place(b1)], n: [up; 3], colour: o.colour, obj });
                out.push(Tri { p: [place(V3(0.0, -h, 0.0)), place(a1), place(a0)], n: [down; 3], colour: o.colour, obj });
            }
        }
    }
}

struct Cam {
    eye: V3,
    right: V3,
    up: V3,
    fwd: V3,
    focal: f64,
    aspect: f64,
    w: usize,
    h: usize,
}

impl Cam {
    fn new(eye: V3, target: V3, fov: f64, w: usize, h: usize) -> Cam {
        let fwd = target.sub(eye).norm();
        let mut right = fwd.cross(V3(0.0, 1.0, 0.0));
        if right.len() < 1e-9 {
            right = V3(1.0, 0.0, 0.0);
        }
        let right = right.norm();
        let up = right.cross(fwd).norm();
        Cam { eye, right, up, fwd, focal: 1.0 / (fov.to_radians() / 2.0).tan(), aspect: w as f64 / h as f64, w, h }
    }
    fn to_cam(&self, p: V3) -> V3 {
        let d = p.sub(self.eye);
        V3(d.dot(self.right), d.dot(self.up), d.dot(self.fwd))
    }
    /// screen x, y (in pixels) for a point in camera space
    fn screen(&self, c: V3) -> (f64, f64) {
        let x = (c.0 * self.focal / self.aspect / c.2) * 0.5 + 0.5;
        let y = 0.5 - (c.1 * self.focal / c.2) * 0.5;
        (x * self.w as f64, y * self.h as f64)
    }
}

const NEAR: f64 = 0.05;

/// Clip a triangle against the near plane, then call `f` on each triangle of the result.
fn for_clipped(t: &Tri, cam: &Cam, mut f: impl FnMut(&[(V3, V3, V3); 3])) {
    let c: Vec<V3> = t.p.iter().map(|p| cam.to_cam(*p)).collect();
    let mut poly: Vec<(V3, V3, V3)> = Vec::new(); // (camera pos, world pos, normal)
    for i in 0..3 {
        let (a, b) = (i, (i + 1) % 3);
        let (ca, cb) = (c[a], c[b]);
        let (ina, inb) = (ca.2 > NEAR, cb.2 > NEAR);
        if ina {
            poly.push((ca, t.p[a], t.n[a]));
        }
        if ina != inb {
            let k = (NEAR - ca.2) / (cb.2 - ca.2);
            poly.push((ca.add(cb.sub(ca).mul(k)), t.p[a].add(t.p[b].sub(t.p[a]).mul(k)), t.n[a].add(t.n[b].sub(t.n[a]).mul(k))));
        }
    }
    if poly.len() < 3 {
        return;
    }
    for k in 1..poly.len() - 1 {
        f(&[poly[0], poly[k], poly[k + 1]]);
    }
}

/// Visit every pixel a triangle covers: (index, depth, barycentric weights already made perspective-correct)
fn cover(tri: &[(V3, V3, V3); 3], cam: &Cam, mut f: impl FnMut(usize, f64, [f64; 3])) {
    let (w, h) = (cam.w, cam.h);
    let s: Vec<(f64, f64, f64)> = tri
        .iter()
        .map(|(c, _, _)| {
            let (x, y) = cam.screen(*c);
            (x, y, 1.0 / c.2)
        })
        .collect();
    let min_x = s.iter().map(|p| p.0).fold(f64::INFINITY, f64::min).floor().max(0.0);
    let max_x = s.iter().map(|p| p.0).fold(f64::NEG_INFINITY, f64::max).ceil().min(w as f64 - 1.0);
    let min_y = s.iter().map(|p| p.1).fold(f64::INFINITY, f64::min).floor().max(0.0);
    let max_y = s.iter().map(|p| p.1).fold(f64::NEG_INFINITY, f64::max).ceil().min(h as f64 - 1.0);
    if max_x < min_x || max_y < min_y {
        return;
    }
    let area = (s[1].0 - s[0].0) * (s[2].1 - s[0].1) - (s[2].0 - s[0].0) * (s[1].1 - s[0].1);
    if area.abs() < 1e-9 {
        return;
    }
    for y in (min_y as usize)..=(max_y as usize) {
        for x in (min_x as usize)..=(max_x as usize) {
            let (px, py) = (x as f64 + 0.5, y as f64 + 0.5);
            let w0 = ((s[1].0 - px) * (s[2].1 - py) - (s[2].0 - px) * (s[1].1 - py)) / area;
            let w1 = ((s[2].0 - px) * (s[0].1 - py) - (s[0].0 - px) * (s[2].1 - py)) / area;
            let w2 = 1.0 - w0 - w1;
            if w0 < 0.0 || w1 < 0.0 || w2 < 0.0 {
                continue;
            }
            let z = 1.0 / (w0 * s[0].2 + w1 * s[1].2 + w2 * s[2].2);
            f(y * w + x, z, [w0 * s[0].2 * z, w1 * s[1].2 * z, w2 * s[2].2 * z]);
        }
    }
}

struct ShadowMap {
    cam: Cam,
    depth: Vec<f64>,
}

impl ShadowMap {
    fn new(light: V3, scene: &Scene, tris: &[Tri]) -> ShadowMap {
        // aim at the middle of the things, and open wide enough to see all of them
        let n = scene.objects.len().max(1) as f64;
        let mut mid = V3(0.0, 0.0, 0.0);
        for o in &scene.objects {
            mid = mid.add(o.at.mul(1.0 / n));
        }
        let aim = mid.sub(light).norm();
        let mut widest: f64 = 0.2;
        for o in &scene.objects {
            let to = o.at.sub(light);
            let d = to.len().max(1e-6);
            let ang = (to.dot(aim) / d).clamp(-1.0, 1.0).acos();
            let reach = (o.size * 0.9 / d).clamp(0.0, 1.5).asin();
            widest = widest.max(ang + reach);
        }
        let fov = (widest.to_degrees() * 2.0 + 6.0).clamp(30.0, 150.0);
        let res = scene.shadow_res.clamp(128, 4096);
        let cam = Cam::new(light, mid, fov, res, res);
        let mut depth = vec![f64::INFINITY; res * res];
        for t in tris {
            for_clipped(t, &cam, |tri| {
                cover(tri, &cam, |i, z, _| {
                    if z < depth[i] {
                        depth[i] = z;
                    }
                })
            });
        }
        ShadowMap { cam, depth }
    }

    /// 0 = fully in shadow, 1 = fully lit (a soft 3x3 edge)
    fn lit(&self, p: V3, n: V3, to_light: V3) -> f64 {
        let c = self.cam.to_cam(p);
        if c.2 <= NEAR {
            return 1.0;
        }
        let (sx, sy) = self.cam.screen(c);
        let (w, h) = (self.cam.w as i64, self.cam.h as i64);
        // how far apart two neighbouring map pixels are in the world here, made bigger on slanted surfaces
        let cosine = n.dot(to_light).abs().clamp(0.05, 1.0);
        let tan = ((1.0 - cosine * cosine).sqrt() / cosine).min(10.0);
        let texel = 2.0 * c.2 / (self.cam.focal * self.cam.w as f64);
        let bias = texel * (1.5 + 2.0 * tan) + 0.01;
        let mut lit = 0.0;
        for dy in -1..=1i64 {
            for dx in -1..=1i64 {
                let (x, y) = (sx as i64 + dx, sy as i64 + dy);
                if x < 0 || y < 0 || x >= w || y >= h {
                    lit += 1.0;
                } else if c.2 - bias <= self.depth[(y * w + x) as usize] {
                    lit += 1.0;
                }
            }
        }
        lit / 9.0
    }
}

/// Draw the scene. `scale` > 1 draws bigger and averages down (smooth edges).
pub fn render_rgb(scene: &Scene, scale: usize) -> Vec<u8> {
    let (w, h) = (scene.width * scale, scene.height * scale);
    let mut tris = Vec::new();
    for (i, o) in scene.objects.iter().enumerate() {
        build(o, i, &mut tris);
    }
    let cam = Cam::new(scene.eye, scene.target, scene.fov, w, h);
    let mut img = vec![0u8; w * h * 3];
    for px in img.chunks_mut(3) {
        px.copy_from_slice(&scene.background);
    }
    let mut depth = vec![f64::INFINITY; w * h];
    let lights: Vec<V3> = if scene.lights.is_empty() { vec![scene.eye.add(V3(2.0, 6.0, 2.0))] } else { scene.lights.clone() };
    let maps: Vec<Option<ShadowMap>> = lights.iter().map(|l| if scene.shadows { Some(ShadowMap::new(*l, scene, &tris)) } else { None }).collect();
    let nl = lights.len() as f64;
    for t in &tris {
        for_clipped(t, &cam, |tri| {
            cover(tri, &cam, |idx, z, b| {
                if z >= depth[idx] {
                    return;
                }
                depth[idx] = z;
                let wp = tri[0].1.mul(b[0]).add(tri[1].1.mul(b[1])).add(tri[2].1.mul(b[2]));
                let n = tri[0].2.mul(b[0]).add(tri[1].2.mul(b[1])).add(tri[2].2.mul(b[2])).norm();
                let mut colour = t.colour;
                if let Some((c2, cell)) = scene.objects[t.obj].checker {
                    // rounded first, so a flat floor at exactly y = -1 does not flicker between two squares
                    let sq = |v: f64| (((v / cell) * 1e4).round() / 1e4).floor() as i64;
                    let k = sq(wp.0) + sq(wp.1) + sq(wp.2);
                    if k.rem_euclid(2) == 1 {
                        colour = c2;
                    }
                }
                let mut lum = 0.22;
                for (li, l) in lights.iter().enumerate() {
                    let to_l = l.sub(wp).norm();
                    let facing = n.dot(to_l);
                    let mut k = 0.85 * facing.abs() * if facing >= 0.0 { 1.0 } else { 0.35 };
                    if facing > 0.0 {
                        if let Some(m) = &maps[li] {
                            k *= m.lit(wp, n, to_l);
                        }
                    } else {
                        k *= 0.5;
                    }
                    lum += k / nl;
                }
                let lum = lum.min(1.2);
                for ch in 0..3 {
                    img[idx * 3 + ch] = (colour[ch] as f64 * lum).min(255.0) as u8;
                }
            })
        });
    }
    if scale == 1 {
        return img;
    }
    let (ow, oh) = (scene.width, scene.height);
    let mut out = vec![0u8; ow * oh * 3];
    for y in 0..oh {
        for x in 0..ow {
            for ch in 0..3 {
                let mut sum = 0u32;
                for dy in 0..scale {
                    for dx in 0..scale {
                        sum += img[((y * scale + dy) * w + x * scale + dx) * 3 + ch] as u32;
                    }
                }
                out[(y * ow + x) * 3 + ch] = (sum / (scale * scale) as u32) as u8;
            }
        }
    }
    out
}

// ---- PNG (no compression: simple, and still a valid picture) ---------------------------
fn crc32(data: &[u8]) -> u32 {
    let mut table = [0u32; 256];
    for n in 0..256u32 {
        let mut c = n;
        for _ in 0..8 {
            c = if c & 1 != 0 { 0xEDB88320 ^ (c >> 1) } else { c >> 1 };
        }
        table[n as usize] = c;
    }
    let mut c = 0xFFFFFFFFu32;
    for b in data {
        c = table[((c ^ *b as u32) & 0xFF) as usize] ^ (c >> 8);
    }
    c ^ 0xFFFFFFFF
}

fn chunk(out: &mut Vec<u8>, kind: &[u8; 4], data: &[u8]) {
    out.extend_from_slice(&(data.len() as u32).to_be_bytes());
    let mut body = kind.to_vec();
    body.extend_from_slice(data);
    out.extend_from_slice(&body);
    out.extend_from_slice(&crc32(&body).to_be_bytes());
}

pub fn png(rgb: &[u8], width: usize, height: usize) -> Vec<u8> {
    let mut raw = Vec::with_capacity((width * 3 + 1) * height);
    for y in 0..height {
        raw.push(0);
        raw.extend_from_slice(&rgb[y * width * 3..(y + 1) * width * 3]);
    }
    let mut z = vec![0x78, 0x01];
    let mut chunks = raw.chunks(65535).peekable();
    while let Some(c) = chunks.next() {
        z.push(if chunks.peek().is_none() { 1 } else { 0 });
        z.extend_from_slice(&(c.len() as u16).to_le_bytes());
        z.extend_from_slice(&(!(c.len() as u16)).to_le_bytes());
        z.extend_from_slice(c);
    }
    let (mut a, mut b) = (1u32, 0u32);
    for x in &raw {
        a = (a + *x as u32) % 65521;
        b = (b + a) % 65521;
    }
    z.extend_from_slice(&((b << 16) | a).to_be_bytes());
    let mut out = vec![0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A];
    let mut ihdr = Vec::new();
    ihdr.extend_from_slice(&(width as u32).to_be_bytes());
    ihdr.extend_from_slice(&(height as u32).to_be_bytes());
    ihdr.extend_from_slice(&[8, 2, 0, 0, 0]);
    chunk(&mut out, b"IHDR", &ihdr);
    chunk(&mut out, b"IDAT", &z);
    chunk(&mut out, b"IEND", &[]);
    out
}

pub fn render_png(scene: &Scene) -> Vec<u8> {
    let rgb = render_rgb(scene, 2);
    png(&rgb, scene.width, scene.height)
}

/// Read a Wavefront .obj model (v and f lines; faces with more than 3 corners are cut into triangles).
pub fn load_obj(text: &str) -> Result<Vec<[V3; 3]>, String> {
    let mut verts: Vec<V3> = Vec::new();
    let mut tris: Vec<[V3; 3]> = Vec::new();
    for (n, line) in text.lines().enumerate() {
        let mut it = line.split_whitespace();
        match it.next() {
            Some("v") => {
                let c: Vec<f64> = it.take(3).filter_map(|x| x.parse().ok()).collect();
                if c.len() < 3 {
                    return Err(format!("line {} has a vertex (v) without three numbers", n + 1));
                }
                verts.push(V3(c[0], c[1], c[2]));
            }
            Some("f") => {
                let mut idx: Vec<usize> = Vec::new();
                for part in it {
                    let first = part.split('/').next().unwrap_or("");
                    let i: i64 = first.parse().map_err(|_| format!("line {} has a face (f) that I can't read", n + 1))?;
                    let k = if i < 0 { verts.len() as i64 + i } else { i - 1 };
                    if k < 0 || k as usize >= verts.len() {
                        return Err(format!("line {} uses a vertex that doesn't exist", n + 1));
                    }
                    idx.push(k as usize);
                }
                for j in 1..idx.len().saturating_sub(1) {
                    tris.push([verts[idx[0]], verts[idx[j]], verts[idx[j + 1]]]);
                }
            }
            _ => {}
        }
    }
    if tris.is_empty() {
        return Err("it has no faces (f lines)".to_string());
    }
    let (mut lo, mut hi) = (V3(f64::INFINITY, f64::INFINITY, f64::INFINITY), V3(f64::NEG_INFINITY, f64::NEG_INFINITY, f64::NEG_INFINITY));
    for t in &tris {
        for v in t {
            lo = V3(lo.0.min(v.0), lo.1.min(v.1), lo.2.min(v.2));
            hi = V3(hi.0.max(v.0), hi.1.max(v.1), hi.2.max(v.2));
        }
    }
    let mid = lo.add(hi).mul(0.5);
    let side = (hi.0 - lo.0).max(hi.1 - lo.1).max(hi.2 - lo.2).max(1e-9);
    for t in tris.iter_mut() {
        for v in t.iter_mut() {
            *v = v.sub(mid).mul(1.0 / side);
        }
    }
    Ok(tris)
}
