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
}

#[derive(Clone, Debug)]
pub struct Object {
    pub shape: Shape,
    pub at: V3,
    pub size: f64,
    /// turned around the up-axis, then tipped forward, in degrees
    pub turn: f64,
    pub tip: f64,
    pub colour: [u8; 3],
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
}

impl Scene {
    pub fn new(width: usize, height: usize, background: [u8; 3]) -> Scene {
        Scene { width, height, background, eye: V3(0.0, 2.0, 6.0), target: V3(0.0, 0.0, 0.0), fov: 50.0, lights: Vec::new(), objects: Vec::new() }
    }
}

struct Tri {
    p: [V3; 3],
    n: [V3; 3],
    colour: [u8; 3],
}

fn rotate(v: V3, turn: f64, tip: f64) -> V3 {
    let (t, p) = (turn.to_radians(), tip.to_radians());
    // tip around x, then turn around y
    let (sp, cp) = p.sin_cos();
    let a = V3(v.0, v.1 * cp - v.2 * sp, v.1 * sp + v.2 * cp);
    let (st, ct) = t.sin_cos();
    V3(a.0 * ct + a.2 * st, a.1, -a.0 * st + a.2 * ct)
}

fn push_quad(out: &mut Vec<Tri>, a: V3, b: V3, c: V3, d: V3, colour: [u8; 3]) {
    let n = b.sub(a).cross(d.sub(a)).norm();
    out.push(Tri { p: [a, b, c], n: [n; 3], colour });
    out.push(Tri { p: [a, c, d], n: [n; 3], colour });
}

fn build(o: &Object, out: &mut Vec<Tri>) {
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
                push_quad(out, place(a), place(b), place(cc), place(d), o.colour);
            }
        }
        Shape::Plane => {
            let c = |x: f64, z: f64| place(V3(x * h, 0.0, z * h));
            push_quad(out, c(-1., 1.), c(1., 1.), c(1., -1.), c(-1., -1.), o.colour);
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
                    out.push(Tri { p: [w[0], w[2], w[1]], n: [nn[0], nn[2], nn[1]], colour: o.colour });
                    out.push(Tri { p: [w[0], w[3], w[2]], n: [nn[0], nn[3], nn[2]], colour: o.colour });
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
                out.push(Tri { p: [place(a0), place(a1), place(b1)], n: [n0, n1, n1], colour: o.colour });
                out.push(Tri { p: [place(a0), place(b1), place(b0)], n: [n0, n1, n0], colour: o.colour });
                let up = dir(V3(0.0, 1.0, 0.0));
                let down = up.mul(-1.0);
                out.push(Tri { p: [place(V3(0.0, h, 0.0)), place(b0), place(b1)], n: [up; 3], colour: o.colour });
                out.push(Tri { p: [place(V3(0.0, -h, 0.0)), place(a1), place(a0)], n: [down; 3], colour: o.colour });
            }
        }
    }
}

/// Draw the scene. `scale` > 1 draws bigger and averages down (smooth edges).
pub fn render_rgb(scene: &Scene, scale: usize) -> Vec<u8> {
    let (w, h) = (scene.width * scale, scene.height * scale);
    let mut tris = Vec::new();
    for o in &scene.objects {
        build(o, &mut tris);
    }
    // camera basis
    let fwd = scene.target.sub(scene.eye).norm();
    let mut right = fwd.cross(V3(0.0, 1.0, 0.0));
    if right.len() < 1e-9 {
        right = V3(1.0, 0.0, 0.0);
    }
    let right = right.norm();
    let up = right.cross(fwd).norm();
    let focal = 1.0 / (scene.fov.to_radians() / 2.0).tan();
    let aspect = w as f64 / h as f64;
    let mut img = vec![0u8; w * h * 3];
    for px in img.chunks_mut(3) {
        px.copy_from_slice(&scene.background);
    }
    let mut depth = vec![f64::INFINITY; w * h];
    let light_dirs: Vec<V3> = if scene.lights.is_empty() { vec![V3(0.4, 0.8, 0.5)] } else { scene.lights.clone() };
    // project to camera space
    let to_cam = |p: V3| {
        let d = p.sub(scene.eye);
        V3(d.dot(right), d.dot(up), d.dot(fwd))
    };
    const NEAR: f64 = 0.05;
    for t in &tris {
        let c: Vec<V3> = t.p.iter().map(|p| to_cam(*p)).collect();
        // build a polygon clipped against the near plane (3 or 4 vertices), then fan it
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
            continue;
        }
        for k in 1..poly.len() - 1 {
            let tri = [poly[0], poly[k], poly[k + 1]];
            raster(&tri, t.colour, scene, &light_dirs, focal, aspect, w, h, &mut img, &mut depth);
        }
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

#[allow(clippy::too_many_arguments)]
fn raster(tri: &[(V3, V3, V3); 3], colour: [u8; 3], scene: &Scene, lights: &[V3], focal: f64, aspect: f64, w: usize, h: usize, img: &mut [u8], depth: &mut [f64]) {
    // screen position of each corner
    let s: Vec<(f64, f64, f64)> = tri
        .iter()
        .map(|(c, _, _)| {
            let x = (c.0 * focal / aspect / c.2) * 0.5 + 0.5;
            let y = 0.5 - (c.1 * focal / c.2) * 0.5;
            (x * w as f64, y * h as f64, 1.0 / c.2)
        })
        .collect();
    let min_x = s.iter().map(|p| p.0).fold(f64::INFINITY, f64::min).floor().max(0.0) as usize;
    let max_x = s.iter().map(|p| p.0).fold(f64::NEG_INFINITY, f64::max).ceil().min(w as f64 - 1.0);
    let min_y = s.iter().map(|p| p.1).fold(f64::INFINITY, f64::min).floor().max(0.0) as usize;
    let max_y = s.iter().map(|p| p.1).fold(f64::NEG_INFINITY, f64::max).ceil().min(h as f64 - 1.0);
    if max_x < 0.0 || max_y < 0.0 {
        return;
    }
    let area = (s[1].0 - s[0].0) * (s[2].1 - s[0].1) - (s[2].0 - s[0].0) * (s[1].1 - s[0].1);
    if area.abs() < 1e-9 {
        return;
    }
    let _ = scene;
    for y in min_y..=(max_y as usize) {
        for x in min_x..=(max_x as usize) {
            let (px, py) = (x as f64 + 0.5, y as f64 + 0.5);
            let w0 = ((s[1].0 - px) * (s[2].1 - py) - (s[2].0 - px) * (s[1].1 - py)) / area;
            let w1 = ((s[2].0 - px) * (s[0].1 - py) - (s[0].0 - px) * (s[2].1 - py)) / area;
            let w2 = 1.0 - w0 - w1;
            if w0 < 0.0 || w1 < 0.0 || w2 < 0.0 {
                continue;
            }
            // perspective-correct: interpolate 1/z, then recover the rest
            let inv_z = w0 * s[0].2 + w1 * s[1].2 + w2 * s[2].2;
            let z = 1.0 / inv_z;
            let idx = y * w + x;
            if z >= depth[idx] {
                continue;
            }
            depth[idx] = z;
            let (b0, b1, b2) = (w0 * s[0].2 * z, w1 * s[1].2 * z, w2 * s[2].2 * z);
            let wp = tri[0].1.mul(b0).add(tri[1].1.mul(b1)).add(tri[2].1.mul(b2));
            let n = tri[0].2.mul(b0).add(tri[1].2.mul(b1)).add(tri[2].2.mul(b2)).norm();
            // light both sides of a flat shape, a little darker on the back
            let mut lum = 0.22;
            for l in lights {
                let to_l = if l.len() > 0.0 { l.sub(wp).norm() } else { V3(0.0, 1.0, 0.0) };
                lum += 0.85 * n.dot(to_l).abs().max(0.0) * if n.dot(to_l) >= 0.0 { 1.0 } else { 0.35 } / lights.len() as f64;
            }
            let lum = lum.min(1.2);
            for ch in 0..3 {
                img[idx * 3 + ch] = (colour[ch] as f64 * lum).min(255.0) as u8;
            }
        }
    }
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
