//! The live window: shows a 3D scene and tells the program which keys are held down.
//! With no screen (a server, a test) set HL_HEADLESS=FRAMES to run that many pictures without a window.
//! HL_KEYS="3:left,10:space" holds a key from that picture on. HL_SAVE=file.png saves the last picture.
use crate::scene3d::png;
use std::collections::HashSet;

pub trait Display {
    /// false once the person closed the window
    fn alive(&mut self) -> bool;
    fn keys(&mut self) -> HashSet<String>;
    /// (x, y, left button down)
    fn mouse(&mut self) -> (f64, f64, bool);
    fn show(&mut self, rgb: &[u8], w: usize, h: usize);
    fn finish(&mut self) {}
}

pub struct Real {
    win: minifb::Window,
    buf: Vec<u32>,
}

fn key_name(k: minifb::Key) -> Option<String> {
    use minifb::Key::*;
    let s = match k {
        Left => "left",
        Right => "right",
        Up => "up",
        Down => "down",
        Space => "space",
        Enter => "enter",
        LeftShift | RightShift => "shift",
        LeftCtrl | RightCtrl => "control",
        Tab => "tab",
        Key0 => "0", Key1 => "1", Key2 => "2", Key3 => "3", Key4 => "4", Key5 => "5", Key6 => "6", Key7 => "7", Key8 => "8", Key9 => "9",
        A => "a", B => "b", C => "c", D => "d", E => "e", F => "f", G => "g", H => "h", I => "i", J => "j", K => "k", L => "l", M => "m",
        N => "n", O => "o", P => "p", Q => "q", R => "r", S => "s", T => "t", U => "u", V => "v", W => "w", X => "x", Y => "y", Z => "z",
        _ => return None,
    };
    Some(s.to_string())
}

pub fn open(title: &str, w: usize, h: usize) -> Result<Box<dyn Display>, String> {
    if let Ok(n) = std::env::var("HL_HEADLESS") {
        let frames: u64 = n.parse().map_err(|_| "HL_HEADLESS must be a number of pictures".to_string())?;
        let mut scripted: Vec<(u64, String)> = Vec::new();
        if let Ok(k) = std::env::var("HL_KEYS") {
            for part in k.split(',') {
                if let Some((f, name)) = part.split_once(':') {
                    if let Ok(f) = f.trim().parse() {
                        scripted.push((f, name.trim().to_lowercase()));
                    }
                }
            }
        }
        return Ok(Box::new(Headless { frames, shown: 0, scripted, last: Vec::new(), size: (w, h) }));
    }
    let win = minifb::Window::new(title, w, h, minifb::WindowOptions { resize: false, ..Default::default() })
        .map_err(|e| format!("{}", e))?;
    let mut real = Real { win, buf: vec![0; w * h] };
    real.win.set_target_fps(60);
    Ok(Box::new(real))
}

impl Display for Real {
    fn alive(&mut self) -> bool {
        self.win.is_open() && !self.win.is_key_down(minifb::Key::Escape)
    }
    fn keys(&mut self) -> HashSet<String> {
        self.win.get_keys().into_iter().filter_map(key_name).collect()
    }
    fn mouse(&mut self) -> (f64, f64, bool) {
        let (x, y) = self.win.get_mouse_pos(minifb::MouseMode::Clamp).unwrap_or((0.0, 0.0));
        (x as f64, y as f64, self.win.get_mouse_down(minifb::MouseButton::Left))
    }
    fn show(&mut self, rgb: &[u8], w: usize, h: usize) {
        for (i, px) in rgb.chunks(3).enumerate() {
            self.buf[i] = ((px[0] as u32) << 16) | ((px[1] as u32) << 8) | px[2] as u32;
        }
        let _ = self.win.update_with_buffer(&self.buf, w, h);
    }
}

struct Headless {
    frames: u64,
    shown: u64,
    scripted: Vec<(u64, String)>,
    last: Vec<u8>,
    size: (usize, usize),
}

impl Display for Headless {
    fn alive(&mut self) -> bool {
        self.shown < self.frames
    }
    fn keys(&mut self) -> HashSet<String> {
        self.scripted.iter().filter(|(f, _)| *f <= self.shown).map(|(_, k)| k.clone()).collect()
    }
    fn mouse(&mut self) -> (f64, f64, bool) {
        // HL_MOUSE="x,y,down" (down is 1 or 0)
        let v: Vec<f64> = std::env::var("HL_MOUSE").unwrap_or_default().split(',').filter_map(|p| p.trim().parse().ok()).collect();
        if v.len() >= 2 {
            (v[0], v[1], v.get(2).copied().unwrap_or(0.0) > 0.0)
        } else {
            (0.0, 0.0, false)
        }
    }
    fn show(&mut self, rgb: &[u8], w: usize, h: usize) {
        self.shown += 1;
        self.last = rgb.to_vec();
        self.size = (w, h);
    }
    fn finish(&mut self) {
        if let Ok(path) = std::env::var("HL_SAVE") {
            if !self.last.is_empty() {
                let _ = std::fs::write(path, png(&self.last, self.size.0, self.size.1));
            }
        }
    }
}
