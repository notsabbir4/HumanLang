//! Design: reading a page in plain words (port of design.py's DesignParser) and the colour words.
//!
//!     show a page titled "Hello"
//!         put a text "Welcome" with size big
//!         put a button "Click me" with background green
use crate::ast::*;
use crate::colours::CSS;
use crate::errors::{suggest, Err};
use crate::lexer::{StrPiece, Tok};
use crate::parser::Parser;
use crate::value::Value;
use std::collections::{BTreeSet, HashMap};

type R<T> = Result<T, Err>;

pub const EXAMPLE_PAGE: &str = "show a page titled \"Hello\"";

pub const CONTAINERS: [&str; 4] = ["page", "box", "row", "drawing"];
pub const SHAPES: [&str; 8] = ["circle", "oval", "rectangle", "square", "triangle", "line", "polygon", "pixel art"];
pub const KINDS: [&str; 15] = [
    "box", "row", "text", "heading", "button", "input", "drawing", "circle", "oval", "rectangle", "square", "triangle", "line", "polygon", "pixel art",
];
const NEEDS_TEXT: [&str; 3] = ["text", "heading", "button"];

/// property name -> how its value is written
pub const PROPS: &[(&str, &str)] = &[
    ("background", "colour"),
    ("colour", "colour"),
    ("color", "colour"),
    ("border colour", "colour"),
    ("border color", "colour"),
    ("border", "number"),
    ("padding", "number"),
    ("space between", "number"),
    ("columns", "number"),
    ("width", "dim"),
    ("height", "dim"),
    ("radius", "number"),
    ("thickness", "number"),
    ("pixel size", "number"),
    ("rounded", "flag"),
    ("bold", "flag"),
    ("italic", "flag"),
    ("underlined", "flag"),
    ("centered", "flag"),
    ("centred", "flag"),
    ("shadow", "flag"),
    ("size", "size"),
    ("align", "choice"),
    ("font", "choice"),
    ("hint", "text"),
];

fn prop_kind(name: &str) -> Option<&'static str> {
    PROPS.iter().find(|(n, _)| *n == name).map(|(_, k)| *k)
}

fn prop_names() -> Vec<&'static str> {
    let mut v: Vec<&'static str> = Vec::new();
    for (n, _) in PROPS.iter() {
        if !v.contains(n) {
            v.push(n);
        }
    }
    v
}

fn choices(name: &str) -> &'static [&'static str] {
    if name == "align" {
        &["left", "center", "centre", "right"]
    } else {
        &["normal", "serif", "monospace", "mono", "rounded"]
    }
}

const SIZES: [&str; 5] = ["tiny", "small", "normal", "big", "huge"];

fn canon(n: &str) -> &str {
    match n {
        "color" => "colour",
        "border color" => "border colour",
        "centred" => "centered",
        _ => n,
    }
}

const TEXTY: [&str; 8] = ["colour", "size", "bold", "italic", "underlined", "align", "centered", "font"];
const BOXY: [&str; 8] = ["background", "border", "border colour", "rounded", "padding", "width", "height", "shadow"];
const LAYOUT: [&str; 6] = ["colour", "space between", "align", "centered", "font", "columns"];

fn allowed(kind: &str) -> Vec<&'static str> {
    let cat = |a: &[&'static str], b: &[&'static str]| -> Vec<&'static str> { a.iter().chain(b.iter()).copied().collect() };
    match kind {
        "page" => vec!["background", "colour", "padding", "space between", "align", "centered", "font", "width"],
        "box" | "row" => cat(&BOXY, &LAYOUT),
        "text" | "heading" => cat(&TEXTY, &["background", "padding", "rounded", "width"]),
        "button" => cat(&TEXTY, &BOXY),
        "input" => vec!["hint", "width", "size", "background", "colour", "border", "border colour", "rounded", "padding", "font"],
        "drawing" => vec!["width", "height", "background", "border", "border colour", "rounded", "shadow", "centered"],
        "circle" => vec!["radius", "colour", "border", "border colour"],
        "oval" => vec!["width", "height", "colour", "border", "border colour"],
        "rectangle" => vec!["width", "height", "colour", "border", "border colour", "rounded"],
        "square" => vec!["width", "colour", "border", "border colour", "rounded"],
        "triangle" => vec!["width", "height", "colour", "border", "border colour"],
        "line" => vec!["colour", "thickness"],
        "polygon" => vec!["colour", "border", "border colour"],
        _ => vec!["pixel size"], // pixel art
    }
}

const TEXT_AT: [&str; 8] = ["colour", "size", "bold", "italic", "underlined", "font", "align", "centered"];

fn needs(kind: &str) -> &'static [&'static str] {
    match kind {
        "circle" => &["radius"],
        "oval" | "rectangle" | "triangle" => &["width", "height"],
        "square" => &["width"],
        _ => &[],
    }
}

fn example(kind: &str) -> &'static str {
    match kind {
        "page" => "show a page titled \"Hello\"",
        "circle" => "put a circle at 50, 80 with radius 20 and colour red",
        "oval" => "put an oval at 50, 80 with width 60 and height 30",
        "rectangle" => "put a rectangle at 10, 10 with width 80 and height 40",
        "square" => "put a square at 10, 10 with width 40",
        "triangle" => "put a triangle at 10, 10 with width 40 and height 40",
        "line" => "put a line from 0, 0 to 100, 50 with colour red",
        "polygon" => "put a polygon from 10, 10 to 60, 10 to 35, 50",
        "pixel art" => "put pixel art at 10, 10 with pixel size 8",
        "text" => "put a text \"Hello\" with size big",
        "heading" => "put a heading \"My page\"",
        "button" => "put a button \"Click me\"",
        "input" => "put an input with hint \"Your name\"",
        _ => "put a button \"Click me\" with background green",
    }
}

// ---- colours ----------------------------------------------------------------------
fn extra_colour(n: &str) -> Option<&'static str> {
    match n {
        "skin" => Some("#f1c27d"),
        "brightred" => Some("#ff1a1a"),
        _ => None,
    }
}

fn css_colour(n: &str) -> Option<&'static str> {
    CSS.binary_search_by(|(k, _)| (*k).cmp(n)).ok().map(|i| CSS[i].1)
}

fn mix(hex: &str, target: &str, amount: f64) -> String {
    let parse = |s: &str, i: usize| i64::from_str_radix(&s[i..i + 2], 16).unwrap_or(0);
    let mut out = String::from("#");
    for i in [1, 3, 5] {
        let (a, b) = (parse(hex, i) as f64, parse(target, i) as f64);
        let v = (a + (b - a) * amount).round_ties_even() as i64;
        out.push_str(&format!("{:02x}", v));
    }
    out
}

fn py_words(s: &str) -> Vec<&str> {
    s.split(crate::lexer::is_py_space).filter(|w| !w.is_empty()).collect()
}

/// Colour words ("dark blue", "red", "#ff8800") as #rrggbb, or None when they are not a colour.
pub fn resolve_colour(text: &str) -> Option<String> {
    let lowered = text.to_lowercase().replace('-', " ").replace('_', " ");
    let words = py_words(&lowered);
    if words.is_empty() {
        return None;
    }
    let text = words.join(" ");
    if let Some(digits) = text.strip_prefix('#') {
        let n = digits.chars().count();
        if (n == 3 || n == 6) && digits.chars().all(|c| "0123456789abcdef".contains(c)) {
            let d: String = if n == 3 { digits.chars().flat_map(|c| [c, c]).collect() } else { digits.to_string() };
            return Some(format!("#{}", d));
        }
        return None;
    }
    let joined: String = words.concat();
    if let Some(c) = extra_colour(&joined) {
        return Some(c.to_string());
    }
    if let Some(c) = css_colour(&joined) {
        return Some(c.to_string());
    }
    if ["dark", "light", "pale", "bright"].contains(&words[0]) && words.len() > 1 {
        if let Some(base) = resolve_colour(&words[1..].join(" ")) {
            let (target, amount) = if words[0] == "dark" {
                ("#000000", 0.35)
            } else if words[0] == "bright" {
                ("#ffffff", 0.0)
            } else {
                ("#ffffff", 0.35)
            };
            return Some(mix(&base, target, amount));
        }
    }
    None
}

fn colour_names() -> Vec<String> {
    let mut v: Vec<String> = CSS.iter().map(|(k, _)| k.to_string()).collect();
    v.push("skin".to_string());
    v.push("brightred".to_string());
    v.sort();
    v.dedup();
    v
}

/// The error text for something that is not a colour: (message, hint).
pub fn colour_problem(text: &str) -> (String, String) {
    let lowered = text.to_lowercase();
    let first = py_words(&lowered).join(" ");
    let hint = suggest(&first.replace(' ', ""), &colour_names())
        .unwrap_or_else(|| "Use a colour name like red, dark blue or sky blue, or a code like \"#ff8800\".".to_string());
    (format!("I don't know the colour \"{}\".", text), hint)
}

fn first_words() -> Vec<&'static str> {
    let mut v: Vec<&'static str> = Vec::new();
    for (n, _) in PROPS.iter() {
        let f = n.split(' ').next().unwrap();
        if !v.contains(&f) {
            v.push(f);
        }
    }
    v
}

fn nice(allowed: &[&str]) -> String {
    let set: BTreeSet<&str> = allowed.iter().map(|p| canon(p)).collect();
    set.into_iter().collect::<Vec<_>>().join(", ")
}

// ---- reading it (part of the Parser) -----------------------------------------------
impl Parser {
    /// Is the token k places ahead the start of a property (background, width, ...)?
    pub(crate) fn prop_word(&self, k: usize) -> bool {
        match self.peek(k) {
            Some(Tok::Word(w)) => first_words().contains(&w.as_str()),
            _ => false,
        }
    }

    pub(crate) fn st_page(&mut self) -> R<Kind> {
        let lvl = self.level;
        self.example = Some(example("page").to_string());
        if self.in_design > 0 {
            return Err(self.fail("A page can't be inside another page", Some("Put the second page after the first one, not inside it.")));
        }
        self.expect("a")?;
        self.expect("page")?;
        self.design_content = true;
        let r = self.page_head();
        self.design_content = false;
        let (title, props) = r?;
        self.in_design += 1;
        let body = self.body(lvl);
        self.in_design -= 1;
        Ok(Kind::Page(Box::new(PageStmt { title, props, body: body? })))
    }

    fn page_head(&mut self) -> R<(Option<Expr>, Vec<(String, PSpec)>)> {
        let title = if self.accept("titled") { Some(self.arith()?) } else { None };
        let props = if self.accept("with") { self.design_props("page", false)? } else { Vec::new() };
        self.end()?;
        Ok((title, props))
    }

    fn comma(&mut self, what: &str) -> R<()> {
        if self.is_op(',', 0) {
            self.i += 1;
            return Ok(());
        }
        Err(self.fail(&format!("I expected a comma here, between the two numbers of {}", what), None))
    }

    fn point(&mut self, what: &str) -> R<(Expr, Expr)> {
        let x = self.arith()?;
        self.comma(what)?;
        Ok((x, self.arith()?))
    }

    pub(crate) fn st_put(&mut self) -> R<Kind> {
        self.design_content = true;
        let r = self.st_put_inner();
        self.design_content = false;
        r
    }

    fn st_put_inner(&mut self) -> R<Kind> {
        let lvl = self.level;
        if !(self.accept("a") || self.accept("an")) {
            self.accept("some");
        }
        let t = match self.peek(0) {
            Some(Tok::Word(w)) => w.clone(),
            _ => {
                self.example = Some(example("put").to_string());
                return Err(self.fail("I expected what to put on the page here, like a button or a text", None));
            }
        };
        let kind: &'static str;
        if t == "pixel" && self.word("art", 1) {
            kind = "pixel art";
            self.i += 2;
        } else {
            let k = match t.as_str() {
                "column" => "box",
                "title" => "heading",
                "ellipse" => "oval",
                "pixelart" => "pixel art",
                x => x,
            };
            match KINDS.iter().find(|x| **x == k) {
                Some(x) => kind = x,
                None => {
                    self.example = Some(example("put").to_string());
                    let mut with_col: Vec<&str> = KINDS.to_vec();
                    with_col.push("column");
                    let a = suggest(&t, &with_col);
                    let b = suggest(&t, &KINDS);
                    let hint = format!("{}{}You can put: {}.", a.unwrap_or_default(), if b.is_some() { "  " } else { "" }, KINDS.join(", "));
                    return Err(self.fail(&format!("I don't know how to put \"{}\" on a page", t), Some(&hint)));
                }
            }
            self.i += 1;
        }
        self.example = Some(example(kind).to_string());

        let mut content: Option<Expr> = None;
        let mut name: Option<String> = None;
        let mut pos: Option<(Expr, Expr)> = None;
        let mut points: Vec<(Expr, Expr)> = Vec::new();
        let mut props: Vec<(String, PSpec)> = Vec::new();
        let headword = |t: &Tok| matches!(t, Tok::Word(w) if ["called", "at", "from", "with"].contains(&w.as_str()));
        match self.peek(0).cloned() {
            Some(nxt) if !headword(&nxt) => {
                if NEEDS_TEXT.contains(&kind) {
                    content = Some(self.arith()?);
                } else {
                    return Err(self.fail(&format!("A {} doesn't have words of its own, so I didn't expect \"{}\" here", kind, Parser::show(&nxt)), None));
                }
            }
            _ => {
                if NEEDS_TEXT.contains(&kind) {
                    return Err(self.fail(&format!("A {} needs the words to show, in quotes", kind), None));
                }
            }
        }
        let mut seen: Vec<String> = Vec::new();
        let fw = first_words();
        while let Some(t) = self.peek(0).cloned() {
            if let Tok::Op(',') = t {
                self.i += 1;
                continue;
            }
            let tv = match &t {
                Tok::Word(w) if ["called", "at", "from", "with"].contains(&w.as_str()) || fw.contains(&w.as_str()) => w.clone(),
                _ => break,
            };
            let w: String = if fw.contains(&tv.as_str()) { "with".to_string() } else { tv.clone() };
            if seen.contains(&w) {
                return Err(self.fail(&format!("\"{}\" is there twice", tv), None));
            }
            seen.push(w.clone());
            if w != "with" || tv == "with" {
                self.i += 1;
            }
            match w.as_str() {
                "called" => name = Some(self.name()?.name.to_string()),
                "at" => {
                    let line_like = kind == "line" || kind == "polygon";
                    if (!SHAPES.contains(&kind) && kind != "text") || line_like {
                        let hint = if line_like {
                            "Only drawings can: circle, oval, rectangle, square, triangle, pixel art, and a text. A line or polygon uses from ... to ..."
                        } else {
                            "Only shapes, pixel art and a text can be placed at a spot."
                        };
                        return Err(self.fail(&format!("A {} can't be placed \"at\" a spot", kind), Some(hint)));
                    }
                    pos = Some(self.point("the spot")?);
                }
                "from" => {
                    if kind != "line" && kind != "polygon" {
                        return Err(self.fail(&format!("A {} doesn't use \"from ... to ...\"", kind), Some("That is for a line or a polygon.")));
                    }
                    points.push(self.point("a corner")?);
                    while self.accept("to") {
                        points.push(self.point("a corner")?);
                    }
                }
                _ => props = self.design_props(kind, pos.is_some())?,
            }
        }
        self.end()?;
        if kind == "line" && points.len() != 2 {
            return Err(self.fail("A line needs a start and an end", None));
        }
        if kind == "polygon" && points.len() < 3 {
            return Err(self.fail("A polygon needs at least three corners", None));
        }
        if SHAPES.contains(&kind) && !["line", "polygon", "pixel art"].contains(&kind) && pos.is_none() {
            return Err(self.fail(&format!("A {} needs a spot: at X, Y", kind), None));
        }
        for need in needs(kind) {
            if !props.iter().any(|(n, _)| n == need) {
                let hint = format!("Example: {}", example(kind));
                return Err(self.fail(&format!("A {} needs a {}", kind, need), Some(&hint)));
            }
        }
        self.design_content = false; // the lines indented below are ordinary statements again
        let mut extra = None;
        let mut body = Vec::new();
        if kind == "pixel art" {
            extra = Some(self.pixel_rows(lvl)?);
        } else if CONTAINERS.contains(&kind) {
            body = self.design_body(lvl)?;
        }
        Ok(Kind::Put(Box::new(PutStmt { kind, content, name, pos, points, props, body, extra })))
    }

    fn design_body(&mut self, lvl: usize) -> R<Vec<Stmt>> {
        if self.pos < self.lines.len() && self.lines[self.pos].indent > lvl {
            self.in_design += 1;
            let r = self.body(lvl);
            self.in_design -= 1;
            return r;
        }
        Ok(Vec::new())
    }

    // -- properties ------------------------------------------------------------------
    fn design_props(&mut self, kind: &str, positioned: bool) -> R<Vec<(String, PSpec)>> {
        let allowed: Vec<&str> = if !(kind == "text" && positioned) { allowed(kind) } else { TEXT_AT.to_vec() };
        let mut props: Vec<(String, PSpec)> = Vec::new();
        loop {
            let tv = match self.peek(0) {
                Some(Tok::Word(w)) => w.clone(),
                _ => {
                    return Err(self.fail(
                        if props.is_empty() { "I expected a property here, like background or size" } else { "I expected another property after the comma" },
                        None,
                    ))
                }
            };
            let mut name = tv.clone();
            let two = match self.peek(1) {
                Some(Tok::Word(w2)) => {
                    let n2 = format!("{} {}", tv, w2);
                    if prop_kind(&n2).is_some() {
                        Some(n2)
                    } else {
                        None
                    }
                }
                _ => None,
            };
            if let Some(n2) = two {
                name = n2;
                self.i += 2;
            } else if prop_kind(&name).is_some() {
                self.i += 1;
            } else {
                let names = prop_names();
                let s = suggest(&name, &names);
                let hint = format!("{}{}A {} can have: {}.", s.clone().unwrap_or_default(), if s.is_some() { "  " } else { "" }, kind, nice(&allowed));
                return Err(self.fail(&format!("A {} doesn't have \"{}\"", kind, name), Some(&hint)));
            }
            let c = canon(&name).to_string();
            if !allowed.iter().any(|p| canon(p) == c) {
                let hint = format!("It can have: {}.", nice(&allowed));
                let at = if positioned && kind == "text" { " placed at a spot" } else { "" };
                return Err(self.fail(&format!("A {}{} doesn't have \"{}\"", kind, at, name), Some(&hint)));
            }
            let v = self.prop_value(&c)?;
            props.push((c, v));
            if self.is_op(',', 0) {
                self.i += 1;
                self.accept("and");
                continue;
            }
            if self.accept("and") {
                continue;
            }
            break;
        }
        Ok(props)
    }

    fn colour_words(&mut self, what: &str) -> R<PSpec> {
        if let Some(Tok::Str(_)) = self.peek(0) {
            return Ok(PSpec::ColourExpr(self.arith()?));
        }
        let mut words: Vec<String> = Vec::new();
        while let Some(Tok::Word(w)) = self.peek(0) {
            if w == "and" {
                break;
            }
            words.push(w.clone());
            self.i += 1;
        }
        if words.is_empty() {
            return Err(self.fail(&format!("I expected a colour after {}, like red or dark blue", what), None));
        }
        let text = words.join(" ");
        if text == "nothing" || text == "none" || text == "transparent" {
            return Ok(PSpec::Colour("none".to_string()));
        }
        match resolve_colour(&text) {
            Some(c) => Ok(PSpec::Colour(c)),
            None => {
                if words.len() == 1 {
                    // maybe a variable that holds a colour: set c to "red", then colour c
                    return Ok(PSpec::ColourVar(VarRef::new(&words[0])));
                }
                let (msg, hint) = colour_problem(&text);
                Err(self.fail(&msg, Some(&hint)))
            }
        }
    }

    fn prop_value(&mut self, name: &str) -> R<PSpec> {
        match prop_kind(name).unwrap_or("choice") {
            "colour" => self.colour_words(name),
            "number" => Ok(PSpec::Num(self.arith()?)),
            "text" => Ok(PSpec::Text(self.arith()?)),
            "flag" => {
                let numeric = matches!(self.peek(0), Some(Tok::Num(..))) || self.is_op('(', 0);
                if name == "rounded" && numeric {
                    return Ok(PSpec::Flag(Some(self.arith()?)));
                }
                Ok(PSpec::Flag(None))
            }
            "dim" => {
                if self.accept("full") {
                    return Ok(PSpec::Word("full".to_string()));
                }
                Ok(PSpec::Num(self.arith()?))
            }
            "size" => {
                if let Some(Tok::Word(w)) = self.peek(0) {
                    if SIZES.contains(&w.as_str()) {
                        let w = w.clone();
                        self.i += 1;
                        return Ok(PSpec::Word(w));
                    }
                }
                let ok = match self.peek(0) {
                    None => false,
                    Some(Tok::Num(..)) | Some(Tok::Word(_)) => true,
                    Some(Tok::Op(c)) => *c == '(' || *c == '-',
                    _ => false,
                };
                if !ok {
                    return Err(self.fail(&format!("I expected a size here: {}, or a number", SIZES.join(", ")), None));
                }
                Ok(PSpec::Num(self.arith()?))
            }
            _ => {
                let options = choices(name);
                match self.peek(0) {
                    Some(Tok::Word(w)) if options.contains(&w.as_str()) => {
                        let w = w.clone();
                        self.i += 1;
                        Ok(PSpec::Word(w))
                    }
                    _ => Err(self.fail(&format!("\"{}\" can be: {}", name, options.join(", ")), None)),
                }
            }
        }
    }

    // -- pixel art ---------------------------------------------------------------------
    fn pixel_rows(&mut self, lvl: usize) -> R<PixelArt> {
        let mut rows: Vec<(usize, String)> = Vec::new();
        let mut legend: HashMap<char, Option<String>> = HashMap::new();
        legend.insert('.', None);
        legend.insert(' ', None);
        let mut first_row: Option<(usize, usize)> = None;
        if !(self.pos < self.lines.len() && self.lines[self.pos].indent > lvl) {
            return Err(self.fail(
                "Pixel art needs its rows, indented below it",
                Some("Example:\nput pixel art at 10, 10 with pixel size 8\n    where \"r\" is red\n    \"rr\"\n    \"rr\""),
            ));
        }
        while self.pos < self.lines.len() && self.lines[self.pos].indent > lvl {
            let idx = self.pos;
            if self.lines[idx].indent != lvl + 1 {
                self.lineno = self.lines[idx].no;
                return Err(self.fail("This line is indented too far", Some("Indent by exactly 4 spaces under the pixel art line.")));
            }
            self.pos += 1;
            self.load(idx);
            let ln_no = self.lines[idx].no;
            if self.word("where", 0) {
                self.i += 1;
                loop {
                    let letter = match self.peek(0) {
                        Some(Tok::Str(p)) if p.len() == 1 && matches!(&p[0], StrPiece::Text(s) if s.chars().count() == 1) => match &p[0] {
                            StrPiece::Text(s) => s.chars().next().unwrap(),
                            _ => unreachable!(),
                        },
                        _ => return Err(self.fail("After \"where\" write a one-letter text, then \"is\", then a colour, like: where \"r\" is red", None)),
                    };
                    self.i += 1;
                    self.expect("is")?;
                    let spec = self.colour_words("is")?;
                    let colour = match spec {
                        PSpec::ColourExpr(Expr::Lit(Value::Text(t))) => match resolve_colour(&t) {
                            Some(c) => c,
                            None => {
                                let (msg, hint) = colour_problem(&t);
                                return Err(self.fail(&msg, Some(&hint)));
                            }
                        },
                        PSpec::Colour(c) => c,
                        _ => {
                            return Err(self.fail("In pixel art, each letter is a colour name like red, or a code in quotes like \"#ff8800\"", None));
                        }
                    };
                    legend.insert(letter, if colour == "none" { None } else { Some(colour) });
                    if self.is_op(',', 0) {
                        self.i += 1;
                        self.accept("and");
                        continue;
                    }
                    if self.accept("and") {
                        continue;
                    }
                    break;
                }
                self.end()?;
            } else {
                let text = match (self.toks.len(), self.peek(0)) {
                    (1, Some(Tok::Str(parts))) if parts.iter().all(|p| matches!(p, StrPiece::Text(_))) => parts
                        .iter()
                        .map(|p| match p {
                            StrPiece::Text(s) => s.as_str(),
                            _ => "",
                        })
                        .collect::<String>(),
                    _ => {
                        return Err(self.fail(
                            "A pixel art row is a text like \"..rr..\", on a line by itself (no { } inside)",
                            Some("Or a line like: where \"r\" is red"),
                        ))
                    }
                };
                let n = text.chars().count();
                match first_row {
                    None => first_row = Some((n, ln_no)),
                    Some((fl, fno)) if fl != n => {
                        return Err(self.fail(
                            &format!(
                                "Every row of pixel art must be the same length: this one has {} letter{}, but the first row (line {}) has {}",
                                n,
                                if n != 1 { "s" } else { "" },
                                fno,
                                fl
                            ),
                            None,
                        ))
                    }
                    _ => {}
                }
                rows.push((ln_no, text));
            }
        }
        if rows.is_empty() {
            return Err(self.fail("Pixel art needs at least one row", None));
        }
        for (no, text) in &rows {
            for ch in text.chars() {
                if !legend.contains_key(&ch) {
                    self.lineno = *no;
                    let hint = format!("Add a line like: where \"{}\" is red", ch);
                    return Err(self.fail(&format!("The letter \"{}\" in this pixel art row has no colour yet", ch), Some(&hint)));
                }
            }
        }
        Ok(PixelArt { rows: rows.into_iter().map(|(_, r)| r).collect(), legend })
    }
}


// ---- 3D scenes -------------------------------------------------------------------------------
pub const SCENE_THINGS: [&str; 7] = ["cube", "sphere", "plane", "cylinder", "camera", "light", "model"];
const SCENE_EXAMPLE: &str = "make a scene called world with size 640 by 360\nput a cube in world at 0, 0, 0 with colour red, size 2\nput a camera in world at 0, 2, 6 looking at 0, 0, 0\nsave world as picture \"cube.png\"";

impl Parser {
    /// 3D words. Gives back None when the line is not one of them.
    pub(crate) fn try_scene(&mut self, w: &str, free: bool) -> R<Option<Kind>> {
        // while a scene line is read, "name with ..." is not a function call: "with" starts the properties
        let before = self.design_content;
        self.design_content = true;
        let r = self.try_scene_inner(w, free);
        self.design_content = before;
        r
    }

    fn try_scene_inner(&mut self, w: &str, free: bool) -> R<Option<Kind>> {
        if !free {
            return Ok(None);
        }
        let article = self.word("a", 1) || self.word("an", 1);
        let is_make = w == "make" && article && self.word("scene", 2);
        let is_put = w == "put" && article && matches!(self.peek(2), Some(Tok::Word(t)) if SCENE_THINGS.contains(&t.as_str()));
        let is_save = w == "save" && self.word("as", 2) && self.word("picture", 3);
        let is_clear = w == "clear" && self.word("the", 1) && self.word("scene", 2);
        let is_open = w == "open" && article && self.word("window", 2);
        if is_open {
            return self.st_window().map(Some);
        }
        let is_move = w == "move" && !self.word("the", 1) && self.ahead("in") && self.ahead("to");
        let is_turn = w == "turn" && !self.word("the", 1) && self.ahead("in") && self.ahead("to");
        let is_delete = w == "delete" && self.ahead("from");
        if is_move || is_turn || is_delete {
            self.example = Some("move player in world to 1, 0, 2\nturn player in world to 90\ndelete coin from world".to_string());
            self.i = 1;
            let called = self.obj_name()?;
            let mut args: Vec<(String, Expr)> = vec![("called".to_string(), called)];
            if is_delete {
                self.expect("from")?;
                let name = self.scene_name()?;
                self.end()?;
                return Ok(Some(Kind::Scene(Box::new(SceneStmt { op: "delete", what: String::new(), name, args }))));
            }
            self.expect("in")?;
            let name = self.scene_name()?;
            self.expect("to")?;
            if is_move {
                self.scene_triple(&mut args, "")?;
            } else {
                let e = self.arith()?;
                args.push(("turned".to_string(), e));
            }
            self.end()?;
            return Ok(Some(Kind::Scene(Box::new(SceneStmt { op: if is_move { "move" } else { "turn" }, what: String::new(), name, args }))));
        }
        if is_clear {
            self.example = Some(SCENE_EXAMPLE.to_string());
            self.i = 3;
            let name = self.scene_name()?;
            self.end()?;
            return Ok(Some(Kind::Scene(Box::new(SceneStmt { op: "clear", what: String::new(), name, args: Vec::new() }))));
        }
        if !(is_make || is_put || is_save) {
            return Ok(None);
        }
        self.example = Some(SCENE_EXAMPLE.to_string());
        self.i = 1;
        let mut args: Vec<(String, Expr)> = Vec::new();
        if is_save {
            let name = self.scene_name()?;
            self.expect("as")?;
            self.expect("picture")?;
            args.push(("path".to_string(), self.arith()?));
            self.end()?;
            return Ok(Some(Kind::Scene(Box::new(SceneStmt { op: "save", what: String::new(), name, args }))));
        }
        self.i += 1; // a / an
        if is_make {
            self.expect("scene")?;
            self.expect("called")?;
            let name = self.scene_name()?;
            if self.accept("with") {
                self.scene_props(&mut args)?;
            }
            self.end()?;
            return Ok(Some(Kind::Scene(Box::new(SceneStmt { op: "scene", what: String::new(), name, args }))));
        }
        let what = match self.peek(0) {
            Some(Tok::Word(t)) => t.clone(),
            _ => String::new(),
        };
        self.i += 1;
        let mut args: Vec<(String, Expr)> = Vec::new();
        if self.accept("called") {
            let called = self.obj_name()?;
            args.push(("called".to_string(), called));
        }
        self.expect("in")?;
        let name = self.scene_name()?;
        loop {
            if self.accept("at") {
                self.scene_triple(&mut args, "")?;
            } else if self.accept("from") {
                let e = self.arith()?;
                args.push(("model".to_string(), e));
            } else if self.words(&["looking", "at"]) {
                self.i += 2;
                self.scene_triple(&mut args, "look ")?;
            } else if self.accept("with") {
                self.scene_props(&mut args)?;
            } else {
                break;
            }
        }
        self.end()?;
        Ok(Some(Kind::Scene(Box::new(SceneStmt { op: "object", what, name, args }))))
    }

    /// the name of a thing in a scene: a bare word (player), or text / a calculation: "coin{n}" or (key)
    fn obj_name(&mut self) -> R<Expr> {
        match self.peek(0).cloned() {
            Some(Tok::Word(n)) => {
                self.i += 1;
                Ok(Expr::Lit(Value::text(n)))
            }
            Some(_) => self.unary(),
            None => Err(self.fail("I expected the name of the thing here", Some("A bare word like player, text like \"coin{n}\", or a name in brackets like (key)"))),
        }
    }

    fn scene_name(&mut self) -> R<String> {
        match self.peek(0).cloned() {
            Some(Tok::Word(n)) => {
                self.i += 1;
                Ok(n)
            }
            _ => Err(self.fail("I expected the name of the scene here", Some("Name it when you make it: make a scene called world"))),
        }
    }

    fn scene_triple(&mut self, args: &mut Vec<(String, Expr)>, prefix: &str) -> R<()> {
        for (k, axis) in ["x", "y", "z"].iter().enumerate() {
            if k > 0 {
                self.comma("a 3D spot (across, up, towards you)")?;
            }
            let e = self.arith()?;
            args.push((format!("{}{}", prefix, axis), e));
        }
        Ok(())
    }

    /// colour red, size 2, turned 30 ...   (also: size 640 by 360, background "#112233", view 60)
    fn scene_props(&mut self, args: &mut Vec<(String, Expr)>) -> R<()> {
        loop {
            let name = match self.peek(0) {
                Some(Tok::Word(n)) => n.clone(),
                _ => return Err(self.fail("I expected a property here, like colour or size", Some("For example: with colour red, size 2"))),
            };
            self.i += 1;
            match name.as_str() {
                "colour" | "color" | "background" => {
                    let key = if name == "background" { "background" } else { "colour" };
                    let e = self.scene_colour()?;
                    args.push((key.to_string(), e));
                }
                "shadows" => {
                    let e = self.arith()?;
                    args.push(("shadows".to_string(), e));
                }
                "size" => {
                    let first = self.arith()?;
                    if self.accept("by") {
                        args.push(("width".to_string(), first));
                        args.push(("height".to_string(), self.arith()?));
                    } else {
                        args.push(("size".to_string(), first));
                    }
                }
                "checkers" => {
                    let e = self.scene_colour()?;
                    args.push(("checkers".to_string(), e));
                }
                "cell" | "view" | "turned" | "tipped" => {
                    let e = self.arith()?;
                    args.push((name.clone(), e));
                }
                other => {
                    let known = ["colour", "background", "size", "turned", "tipped", "view", "checkers", "cell", "shadows"];
                    let hint = suggest(other, &known).unwrap_or_else(|| format!("A 3D thing can have: {}.", known.join(", ")));
                    return Err(self.fail(&format!("I don't know the property \"{}\" for a 3D scene", other), Some(&hint)));
                }
            }
            if self.is_op(',', 0) || self.word("and", 0) {
                self.i += 1;
            } else {
                return Ok(());
            }
        }
    }

    /// a colour word written bare (red, dark blue) or any text/expression
    fn scene_colour(&mut self) -> R<Expr> {
        let mut words: Vec<String> = Vec::new();
        let mut k = 0;
        while let Some(Tok::Word(t)) = self.peek(k) {
            words.push(t.clone());
            k += 1;
            if words.len() == 2 {
                break;
            }
        }
        for n in (1..=words.len()).rev() {
            let phrase = words[..n].join(" ");
            if !self.declared.contains(&words[0]) && resolve_colour(&phrase).is_some() {
                self.i += n;
                return Ok(Expr::Lit(Value::text(phrase)));
            }
        }
        self.arith()
    }
}

impl Parser {
    /// open a window for NAME [titled "..."]   then the lines to repeat for every picture
    fn st_window(&mut self) -> R<Kind> {
        let lvl = self.level;
        self.example = Some("open a window for world titled \"My game\"\n    if key pressed \"left\"\n        change spin to spin - 2".to_string());
        self.i = 3; // open a window
        self.expect("for")?;
        let name = self.scene_name()?;
        let title = if self.accept("titled") { Some(self.arith()?) } else { None };
        self.end()?;
        self.in_loop += 1;
        let body = self.body(lvl);
        self.in_loop -= 1;
        Ok(Kind::Window(Box::new(WindowStmt { name, title, body: body? })))
    }
}
