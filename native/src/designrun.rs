//! Running a page: `show a page` and `put ...` build a tree of plain data (port of designrun.py).
use crate::ast::*;
use crate::design::{colour_problem, resolve_colour, CONTAINERS};
use crate::interp::{Flow, Interp, R};
use crate::page::{Node, Props, PV};
use crate::value::*;

pub const MAX_ELEMENTS: usize = 20000;
pub const MAX_TEXT: usize = 5000;
pub const MAX_NUMBER: f64 = 100000.0;
const NOT_NEGATIVE: [&str; 9] = ["radius", "width", "height", "thickness", "border", "padding", "space between", "rounded", "columns"];

/// Python's repr/str of a small number: whole numbers without a point
fn show_f(x: f64) -> String {
    if x == x.trunc() {
        format!("{}", x as i64)
    } else {
        format!("{}", x)
    }
}

impl Interp {
    pub fn dnumber(&mut self, e: &Expr, what: &str) -> R<f64> {
        let v = self.eval(e)?;
        let too_big = |me: &Interp| me.err(format!("{} is too big: numbers on a page stay between -{} and {}.", what, MAX_NUMBER as i64, MAX_NUMBER as i64), None);
        match &v {
            Value::Int(i) => {
                if (*i as f64).abs() <= MAX_NUMBER {
                    Ok(*i as f64)
                } else {
                    Err(too_big(self))
                }
            }
            Value::Big(_) => Err(too_big(self)),
            Value::Dec(d) => {
                let x: f64 = format!("{}e-{}", d.m, d.s).parse().unwrap_or(f64::NAN);
                if x.is_nan() || x.abs() > MAX_NUMBER {
                    return Err(too_big(self));
                }
                if x == x.trunc() {
                    Ok(x)
                } else {
                    Ok(format!("{:.3}", x).parse::<f64>().unwrap_or(x))
                }
            }
            other => Err(self.err(format!("{} needs a number, but got {}.", what, show(other)), None)),
        }
    }

    fn dcolour(&self, text: &str) -> R<String> {
        match resolve_colour(text) {
            Some(c) => Ok(c),
            None => {
                let (msg, hint) = colour_problem(text);
                Err(self.err(msg, Some(&hint)))
            }
        }
    }

    fn colour_value(&self, v: &Value) -> R<String> {
        let none = match v {
            Value::Text(t) => ["nothing", "none", "transparent"].contains(&t.to_lowercase().as_str()),
            Value::Nothing | Value::Unset => true,
            _ => false,
        };
        if none {
            Ok("none".to_string())
        } else {
            self.dcolour(&fmt(v))
        }
    }

    fn limited(&self, text: String) -> R<String> {
        if text.chars().count() > MAX_TEXT {
            return Err(self.err(format!("A piece of text on a page can have at most {} letters.", MAX_TEXT), None));
        }
        Ok(text)
    }

    fn dprops(&mut self, props: &[(String, PSpec)]) -> R<Props> {
        let mut out = Props::default();
        for (name, spec) in props {
            let name = name.as_str();
            match spec {
                PSpec::Colour(c) => out.set(name, PV::Str(c.clone())),
                PSpec::ColourExpr(e) => {
                    let v = self.eval(e)?;
                    let c = self.colour_value(&v)?;
                    out.set(name, PV::Str(c));
                }
                PSpec::ColourVar(v) => {
                    let loc = match self.find(v) {
                        Some(l) => l,
                        None => {
                            // not a variable either: it was a mistyped colour
                            let (msg, hint) = colour_problem(&v.name);
                            return Err(self.err(msg, Some(&hint)));
                        }
                    };
                    let val = self.at(loc).clone();
                    let c = self.colour_value(&val)?;
                    out.set(name, PV::Str(c));
                }
                PSpec::Num(e) => {
                    let n = self.dnumber(e, &format!("\"{}\"", name))?;
                    if NOT_NEGATIVE.contains(&name) && n < 0.0 {
                        return Err(self.err(format!("\"{}\" can't be negative, but got {}.", name, show_f(n)), None));
                    }
                    if name == "columns" && (n < 1.0 || n != n.trunc() || n > 100.0) {
                        return Err(self.err(format!("\"columns\" must be a whole number from 1 to 100, but got {}.", show_f(n)), None));
                    }
                    if (name == "pixel size" || name == "size") && n <= 0.0 {
                        return Err(self.err(format!("\"{}\" must be more than 0, but got {}.", name, show_f(n)), None));
                    }
                    out.set(name, PV::Num(n));
                }
                PSpec::Text(e) => {
                    let v = self.eval(e)?;
                    let t = self.limited(fmt(&v))?;
                    out.set(name, PV::Str(t));
                }
                PSpec::Flag(None) => out.set(name, PV::True),
                PSpec::Flag(Some(e)) => {
                    let n = self.dnumber(e, &format!("\"{}\"", name))?;
                    out.set(name, PV::Num(n));
                }
                PSpec::Word(w) => out.set(name, PV::Word(w.clone())),
            }
        }
        Ok(out)
    }

    pub fn x_page(&mut self, p: &PageStmt) -> R<Flow> {
        if !self.design_stack.is_empty() {
            return Err(self.err("A page can't be inside another page.", None));
        }
        let mut page = Node::new("page");
        if let Some(t) = &p.title {
            let v = self.eval(t)?;
            page.text = Some(self.limited(fmt(&v))?);
        }
        page.props = self.dprops(&p.props)?;
        self.design_stack.push(page);
        self.design_names.clear();
        self.design_count = 0;
        let r = self.exec_block(&p.body);
        let page = self.design_stack.pop().expect("the page is on the stack");
        match r {
            Ok(Flow::Next) => {
                self.designs.push(page);
                Ok(Flow::Next)
            }
            other => other,
        }
    }

    pub fn x_put(&mut self, s: &PutStmt) -> R<Flow> {
        let parent_kind = match self.design_stack.last() {
            None => {
                return Err(self.err(
                    "\"put\" only works while a page is being built.",
                    Some("Put it inside: show a page ... (not inside a function that runs later)."),
                ))
            }
            Some(n) => n.kind,
        };
        let kind = s.kind;
        if parent_kind == "drawing" && !crate::design::SHAPES.contains(&kind) && kind != "text" {
            return Err(self.err(format!("A drawing can only hold shapes, pixel art and text placed at a spot, not a {}.", kind), None));
        }
        self.design_count += 1;
        if self.design_count > MAX_ELEMENTS {
            return Err(self.err(format!("This page has more than {} things on it, so I stopped.", MAX_ELEMENTS), None));
        }
        let mut node = Node::new(kind);
        if let Some(c) = &s.content {
            let v = self.eval(c)?;
            node.text = Some(self.limited(fmt(&v))?);
        }
        if let Some(name) = &s.name {
            if self.design_names.contains(name) {
                return Err(self.err(format!("Two things on this page are called \"{}\".", name), Some("Give each one its own name.")));
            }
            self.design_names.insert(name.clone());
            node.name = Some(name.clone());
        }
        if let Some((x, y)) = &s.pos {
            let a = self.dnumber(x, "The spot's first number (across)")?;
            let b = self.dnumber(y, "The spot's second number (down)")?;
            node.at = Some((a, b));
        }
        if !s.points.is_empty() {
            let mut pts = Vec::new();
            for (x, y) in &s.points {
                let a = self.dnumber(x, "A corner's first number")?;
                let b = self.dnumber(y, "A corner's second number")?;
                pts.push((a, b));
            }
            node.points = pts;
        }
        node.props = self.dprops(&s.props)?;
        if let Some(px) = &s.extra {
            node.rows = px.rows.clone();
            node.legend = px.legend.clone();
        }
        let _ = CONTAINERS;
        if !s.body.is_empty() {
            self.design_stack.push(node);
            let r = self.exec_block(&s.body);
            let node = self.design_stack.pop().expect("the thing is on the stack");
            self.design_stack.last_mut().expect("the page is on the stack").children.push(node);
            return r;
        }
        self.design_stack.last_mut().expect("the page is on the stack").children.push(node);
        Ok(Flow::Next)
    }
}

fn hex_rgb(hex: &str) -> [u8; 3] {
    let h = hex.trim_start_matches('#');
    let p = |i: usize| u8::from_str_radix(&h[i..i + 2], 16).unwrap_or(0);
    if h.len() >= 6 {
        [p(0), p(2), p(4)]
    } else {
        [0, 0, 0]
    }
}

impl Interp {
    fn scene_arg<'a>(&self, sc: &'a SceneStmt, key: &str) -> Option<&'a Expr> {
        sc.args.iter().find(|(k, _)| k == key).map(|(_, e)| e)
    }

    fn scene_num(&mut self, sc: &SceneStmt, key: &str, what: &str, default: f64) -> R<f64> {
        match self.scene_arg(sc, key) {
            Some(e) => self.dnumber(e, what),
            None => Ok(default),
        }
    }

    fn scene_rgb(&mut self, sc: &SceneStmt, key: &str, default: [u8; 3]) -> R<[u8; 3]> {
        match self.scene_arg(sc, key) {
            Some(e) => {
                let v = self.eval(e)?;
                Ok(hex_rgb(&self.dcolour(&fmt(&v))?))
            }
            None => Ok(default),
        }
    }

    pub fn x_scene(&mut self, sc: &SceneStmt) -> R<Flow> {
        use crate::scene3d::*;
        let name = sc.name.clone();
        match sc.op {
            "scene" => {
                let w = self.scene_num(sc, "width", "The scene's width", 640.0)?;
                let h = self.scene_num(sc, "height", "The scene's height", 360.0)?;
                if !(16.0..=4096.0).contains(&w) || !(16.0..=4096.0).contains(&h) || w != w.trunc() || h != h.trunc() {
                    return Err(self.err(format!("A scene's size must be whole numbers from 16 to 4096, but got {} by {}.", show_f(w), show_f(h)), None));
                }
                let bg = self.scene_rgb(sc, "background", [24, 28, 40])?;
                let mut scene = Scene::new(w as usize, h as usize, bg);
                if let Some(e) = self.scene_arg(sc, "shadows") {
                    let v = self.eval(e)?;
                    scene.shadows = !matches!(&v, Value::Bool(false)) && fmt(&v) != "no";
                }
                scene.fov = self.scene_num(sc, "view", "The view", 50.0)?.clamp(10.0, 120.0);
                self.scenes.insert(name, scene);
            }
            "move" | "turn" | "delete" => {
                let who = match self.scene_arg(sc, "called") {
                    Some(e) => {
                        let v = self.eval(e)?;
                        fmt(&v)
                    }
                    None => String::new(),
                };
                let (x, y, z) = (self.scene_num(sc, "x", "The spot's first number (across)", 0.0)?, self.scene_num(sc, "y", "The spot's second number (up)", 0.0)?, self.scene_num(sc, "z", "The spot's third number (towards you)", 0.0)?);
                let deg = self.scene_num(sc, "turned", "\"turned\"", 0.0)?;
                let scene = match self.scenes.get_mut(&name) {
                    Some(s) => s,
                    None => return Err(self.err(format!("I don't know a scene called \"{}\".", name), Some(&format!("Make it first: make a scene called {}", name)))),
                };
                let pos = scene.objects.iter().position(|o| o.name.as_deref() == Some(who.as_str()));
                match pos {
                    None => {
                        let names: Vec<String> = scene.objects.iter().filter_map(|o| o.name.clone()).collect();
                        let hint = crate::errors::suggest(&who, &names).unwrap_or_else(|| if names.is_empty() { format!("Give a thing a name when you put it: put a cube called {} in {} at 0, 0, 0", who, name) } else { format!("The named things are: {}.", names.join(", ")) });
                        return Err(self.err(format!("There is nothing called \"{}\" in \"{}\".", who, name), Some(&hint)));
                    }
                    Some(i) => match sc.op {
                        "move" => scene.objects[i].at = V3(x, y, z),
                        "turn" => scene.objects[i].turn = deg,
                        _ => {
                            scene.objects.remove(i);
                        }
                    },
                }
            }
            "clear" => match self.scenes.get_mut(&name) {
                Some(s) => {
                    s.objects.clear();
                    s.lights.clear();
                }
                None => return Err(self.err(format!("I don't know a scene called \"{}\".", name), Some(&format!("Make it first: make a scene called {}", name)))),
            },
            "object" => {
                if !self.scenes.contains_key(&name) {
                    let known: Vec<String> = self.scenes.keys().cloned().collect();
                    let hint = crate::errors::suggest(&name, &known).unwrap_or_else(|| format!("Make it first: make a scene called {}", name));
                    return Err(self.err(format!("I don't know a scene called \"{}\".", name), Some(&hint)));
                }
                let x = self.scene_num(sc, "x", "The spot's first number (across)", 0.0)?;
                let y = self.scene_num(sc, "y", "The spot's second number (up)", 0.0)?;
                let z = self.scene_num(sc, "z", "The spot's third number (towards you)", 0.0)?;
                let at = V3(x, y, z);
                match sc.what.as_str() {
                    "camera" => {
                        let (lx, ly, lz) = (self.scene_num(sc, "look x", "The look-at spot", 0.0)?, self.scene_num(sc, "look y", "The look-at spot", 0.0)?, self.scene_num(sc, "look z", "The look-at spot", 0.0)?);
                        let s = self.scenes.get_mut(&name).unwrap();
                        s.eye = at;
                        s.target = V3(lx, ly, lz);
                    }
                    "light" => self.scenes.get_mut(&name).unwrap().lights.push(at),
                    other => {
                        let size = self.scene_num(sc, "size", "\"size\"", 1.0)?;
                        if size <= 0.0 {
                            return Err(self.err(format!("\"size\" must be more than 0, but got {}.", show_f(size)), None));
                        }
                        let turn = self.scene_num(sc, "turned", "\"turned\"", 0.0)?;
                        let tip = self.scene_num(sc, "tipped", "\"tipped\"", 0.0)?;
                        let colour = self.scene_rgb(sc, "colour", [200, 200, 205])?;
                        let mut mesh = None;
                        if other == "model" {
                            let file = match self.scene_arg(sc, "model") {
                                Some(e) => self.eval(e)?,
                                None => return Err(self.err("A model needs its file.", Some("Write: put a model in world from \"ship.obj\" at 0, 0, 0"))),
                            };
                            let file = fmt(&file);
                            self.require(MOD_FILES)?;
                            let text = self.read_text(&file)?;
                            match load_obj(&text) {
                                Ok(m) => mesh = Some(std::rc::Rc::new(m)),
                                Err(why) => return Err(self.err(format!("I couldn't read the model \"{}\": {}.", file, why), Some("HumanLang reads .obj models (the usual text format)."))),
                            }
                        }
                        let shape = match other {
                            "model" => Shape::Model,
                            "cube" => Shape::Cube,
                            "sphere" => Shape::Sphere,
                            "plane" => Shape::Plane,
                            _ => Shape::Cylinder,
                        };
                        let s0 = self.scenes.get_mut(&name).unwrap();
                        if s0.objects.len() >= 20000 {
                            return Err(self.err("This scene has more than 20,000 things in it, so I stopped.", None));
                        }
                        let checker = match self.scene_arg(sc, "checkers") {
                            Some(_) => {
                                let c2 = self.scene_rgb(sc, "checkers", [0, 0, 0])?;
                                let cell = self.scene_num(sc, "cell", "\"cell\"", 1.0)?;
                                if cell <= 0.0 {
                                    return Err(self.err(format!("\"cell\" must be more than 0, but got {}.", show_f(cell)), None));
                                }
                                Some((c2, cell))
                            }
                            None => None,
                        };
                        let s = self.scenes.get_mut(&name).unwrap();
                        let called = match self.scene_arg(sc, "called") {
                            Some(e) => {
                                let v = self.eval(e)?;
                                Some(fmt(&v))
                            }
                            None => None,
                        };
                        if let Some(n) = &called {
                            let s1 = self.scenes.get(&name).unwrap();
                            if s1.objects.iter().any(|o| o.name.as_deref() == Some(n.as_str())) {
                                return Err(self.err(format!("Two things in this scene are called \"{}\".", n), Some("Give each one its own name, or move the first one with: move NAME in SCENE to X, Y, Z")));
                            }
                        }
                        let s = self.scenes.get_mut(&name).unwrap();
                        s.objects.push(Object { name: called, shape, at, size, turn, tip, colour, checker, mesh });
                    }
                }
            }
            _ => {
                let scene = match self.scenes.get(&name) {
                    Some(s) => s.clone(),
                    None => {
                        let known: Vec<String> = self.scenes.keys().cloned().collect();
                        let hint = crate::errors::suggest(&name, &known).unwrap_or_else(|| format!("Make it first: make a scene called {}", name));
                        return Err(self.err(format!("I don't know a scene called \"{}\".", name), Some(&hint)));
                    }
                };
                let path = self.scene_arg(sc, "path").map(|e| self.eval(e)).transpose()?.unwrap_or(Value::Nothing);
                let path = match path {
                    Value::Text(p) => p.to_string(),
                    v => return Err(self.err(format!("A file name must be text, but got {}.", desc(&v)), None)),
                };
                self.require(MOD_FILES)?;
                let bytes = render_png(&scene);
                if let Err(e) = std::fs::write(&path, bytes) {
                    return Err(self.err(self.file_problem(&path, &e, "write"), None));
                }
            }
        }
        Ok(Flow::Next)
    }
}

impl Interp {
    /// open a window for NAME: run the lines again and again, showing the scene after each time
    pub fn x_window(&mut self, w: &WindowStmt) -> R<Flow> {
        use crate::scene3d::render_rgb;
        let (width, height) = match self.scenes.get(&w.name) {
            Some(s) => (s.width, s.height),
            None => {
                let known: Vec<String> = self.scenes.keys().cloned().collect();
                let hint = crate::errors::suggest(&w.name, &known).unwrap_or_else(|| format!("Make it first: make a scene called {}", w.name));
                return Err(self.err(format!("I don't know a scene called \"{}\".", w.name), Some(&hint)));
            }
        };
        let title = match &w.title {
            Some(t) => {
                let v = self.eval(t)?;
                fmt(&v)
            }
            None => "HumanLang".to_string(),
        };
        self.flush();
        let mut disp = match crate::window::open(&title, width, height) {
            Ok(d) => d,
            Err(why) => {
                return Err(self.err(
                    format!("I couldn't open a window: {}.", why),
                    Some("A window needs a screen. On a server or in a test, use: HL_HEADLESS=100 (runs 100 pictures without a window)."),
                ))
            }
        };
        let mut result = Ok(Flow::Next);
        while disp.alive() {
            self.keys = disp.keys();
            let (mx, my, down) = disp.mouse();
            self.mouse = (mx, my);
            if down {
                self.keys.insert("mouse".to_string());
            }
            match self.exec_block(&w.body) {
                Ok(Flow::Stop) => break,
                Ok(Flow::Return) => {
                    result = Ok(Flow::Return);
                    break;
                }
                Ok(_) => {}
                Err(e) => {
                    result = Err(e);
                    break;
                }
            }
            if let Some(s) = self.scenes.get_mut(&w.name) {
                s.shadow_res = 512;
                let rgb = render_rgb(s, 1);
                let (sw, sh) = (s.width, s.height);
                disp.show(&rgb, sw, sh);
            }
            self.flush();
        }
        disp.finish();
        self.keys.clear();
        result
    }
}
