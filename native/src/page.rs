//! A finished page (a tree of plain data) and the HTML for it (port of render.py's `to_html`, byte for byte).
use std::collections::HashMap;

#[derive(Clone, Debug)]
pub enum PV {
    Num(f64),
    /// a colour ("#rrggbb" or "none") or a text
    Str(String),
    /// a choice word (small, left, full, ...)
    Word(String),
    /// a flag that was just written (bold, centered, rounded)
    True,
}

#[derive(Clone, Debug, Default)]
pub struct Props(pub Vec<(String, PV)>);

impl Props {
    pub fn get(&self, k: &str) -> Option<&PV> {
        self.0.iter().find(|(n, _)| n == k).map(|(_, v)| v)
    }
    pub fn has(&self, k: &str) -> bool {
        self.get(k).is_some()
    }
    pub fn set(&mut self, k: &str, v: PV) {
        if let Some(e) = self.0.iter_mut().find(|(n, _)| n == k) {
            e.1 = v;
        } else {
            self.0.push((k.to_string(), v));
        }
    }
    /// a number property (0 when it is not a number)
    pub fn num(&self, k: &str) -> Option<f64> {
        match self.get(k) {
            Some(PV::Num(n)) => Some(*n),
            _ => None,
        }
    }
    pub fn string(&self, k: &str) -> Option<&str> {
        match self.get(k) {
            Some(PV::Str(s)) | Some(PV::Word(s)) => Some(s),
            _ => None,
        }
    }
    /// Python truthiness of a flag
    pub fn flag(&self, k: &str) -> bool {
        match self.get(k) {
            Some(PV::True) => true,
            Some(PV::Num(n)) => *n != 0.0,
            Some(PV::Str(s)) | Some(PV::Word(s)) => !s.is_empty(),
            None => false,
        }
    }
}

#[derive(Clone, Debug)]
pub struct Node {
    pub kind: &'static str,
    pub text: Option<String>,
    pub name: Option<String>,
    pub at: Option<(f64, f64)>,
    pub points: Vec<(f64, f64)>,
    pub props: Props,
    pub children: Vec<Node>,
    pub rows: Vec<String>,
    pub legend: HashMap<char, Option<String>>,
}

impl Node {
    pub fn new(kind: &'static str) -> Node {
        Node { kind, text: None, name: None, at: None, points: Vec::new(), props: Props::default(), children: Vec::new(), rows: Vec::new(), legend: HashMap::new() }
    }
}

const FONT_NORMAL: &str = "system-ui,-apple-system,'Segoe UI',Roboto,sans-serif";
const FONT_SERIF: &str = "Georgia,'Times New Roman',serif";
const FONT_MONO: &str = "ui-monospace,SFMono-Regular,Menlo,Consolas,monospace";
const FONT_ROUNDED: &str = "'Trebuchet MS','Comic Sans MS',system-ui,sans-serif";

fn font(name: &str) -> &'static str {
    match name {
        "serif" => FONT_SERIF,
        "monospace" | "mono" => FONT_MONO,
        "rounded" => FONT_ROUNDED,
        _ => FONT_NORMAL,
    }
}

const CSS: &str = "*{box-sizing:border-box}
body{margin:0;font:18px/1.5 system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;color:#1d2433;background:#fff}
.hl-page{min-height:100vh;display:flex;flex-direction:column;align-items:flex-start;gap:12px;padding:24px;margin:0 auto}
.hl-box{display:flex;flex-direction:column;align-items:flex-start;gap:8px}
.hl-row{display:flex;flex-direction:row;flex-wrap:wrap;align-items:center;gap:8px}
.hl-text{margin:0}
.hl-box[style*=\"grid-template-columns\"]>button.hl,.hl-row[style*=\"grid-template-columns\"]>button.hl{width:100%}
h1.hl-text{font-size:2.2rem;line-height:1.2}
button.hl{font:inherit;cursor:pointer;padding:.45em 1em;border:1px solid #8a93a6;background:#eef0f4;border-radius:8px;color:inherit}
button.hl:hover{filter:brightness(.95)}
input.hl{font:inherit;padding:.4em .6em;border:1px solid #8a93a6;border-radius:8px;min-width:12em;color:inherit;background:#fff}
svg.hl{display:block;max-width:100%;height:auto}
";

/// Python's html.escape(str(x), quote=True)
pub fn esc(x: &str) -> String {
    let mut o = String::with_capacity(x.len());
    for c in x.chars() {
        match c {
            '&' => o.push_str("&amp;"),
            '<' => o.push_str("&lt;"),
            '>' => o.push_str("&gt;"),
            '"' => o.push_str("&quot;"),
            '\'' => o.push_str("&#x27;"),
            _ => o.push(c),
        }
    }
    o
}

/// render.py's num(): whole numbers without a point, others with at most 3 decimals
pub fn num(x: f64) -> String {
    if x == x.trunc() {
        format!("{}", x as i64)
    } else {
        let s = format!("{:.3}", x);
        s.trim_end_matches('0').trim_end_matches('.').to_string()
    }
}

fn size_px(p: &Props, key: &str, default: Option<f64>) -> Option<f64> {
    match p.get(key) {
        Some(PV::Word(w)) => Some(match w.as_str() {
            "tiny" => 12.0,
            "small" => 14.0,
            "normal" => 18.0,
            "big" => 30.0,
            _ => 52.0,
        }),
        Some(PV::Num(n)) => Some(*n),
        _ => default,
    }
}

fn is_full(p: &Props, k: &str) -> bool {
    matches!(p.get(k), Some(PV::Word(w)) if w == "full")
}

fn radius(p: &Props) -> f64 {
    match p.get("rounded") {
        Some(PV::Num(n)) => *n,
        _ => 10.0,
    }
}

fn align_of(p: &Props) -> Option<String> {
    match p.get("align") {
        Some(PV::Word(w)) => Some(w.clone()),
        _ => {
            if p.flag("centered") {
                Some("center".to_string())
            } else {
                None
            }
        }
    }
}

fn items_of(align: &str) -> &'static str {
    match align {
        "left" => "flex-start",
        "right" => "flex-end",
        _ => "center",
    }
}

fn style_for(kind: &str, p: &Props) -> String {
    let mut css: Vec<String> = Vec::new();
    if let Some(b) = p.string("background") {
        css.push(if b != "none" { format!("background:{}", b) } else { "background:transparent".to_string() });
    }
    if let Some(c) = p.string("colour") {
        css.push(format!("color:{}", c));
    }
    if let Some(n) = p.num("padding") {
        css.push(format!("padding:{}px", num(n)));
    }
    if let Some(n) = p.num("space between") {
        css.push(format!("gap:{}px", num(n)));
    }
    if let Some(n) = p.num("columns") {
        css.push(format!("display:grid;grid-template-columns:repeat({},1fr);align-items:stretch", n as i64));
    }
    if p.has("border") || p.has("border colour") {
        css.push(format!("border:{}px solid {}", num(p.num("border").unwrap_or(1.0)), p.string("border colour").unwrap_or("#8a93a6")));
    }
    if p.has("rounded") {
        css.push(format!("border-radius:{}px", num(radius(p))));
    }
    if p.has("width") {
        css.push(if is_full(p, "width") { "width:100%".to_string() } else { format!("width:{}px", num(p.num("width").unwrap_or(0.0))) });
    }
    if p.has("height") {
        css.push(if is_full(p, "height") { "height:100%".to_string() } else { format!("height:{}px", num(p.num("height").unwrap_or(0.0))) });
    }
    if p.has("size") {
        css.push(format!("font-size:{}px", num(size_px(p, "size", None).unwrap_or(0.0))));
    }
    if p.flag("bold") {
        css.push("font-weight:700".to_string());
    }
    if p.flag("italic") {
        css.push("font-style:italic".to_string());
    }
    if p.flag("underlined") {
        css.push("text-decoration:underline".to_string());
    }
    if let Some(f) = p.string("font") {
        css.push(format!("font-family:{}", font(f)));
    }
    if let Some(a) = align_of(p) {
        let a = if a == "centre" { "center".to_string() } else { a };
        let items = items_of(&a);
        css.push(format!("align-items:{};text-align:{}", items, a));
        if (kind == "text" || kind == "heading") && !p.has("width") {
            css.push("align-self:stretch".to_string());
        }
        if kind == "row" {
            css.push(format!("justify-content:{}", items));
        }
    }
    if p.flag("shadow") {
        css.push("box-shadow:0 4px 14px rgba(0,0,0,.25)".to_string());
    }
    if p.flag("centered") && (kind == "box" || kind == "row" || kind == "drawing") {
        css.push("margin-left:auto;margin-right:auto".to_string());
    }
    css.join(";")
}

// ---- drawings ------------------------------------------------------------------------
fn shape_svg(n: &Node) -> (String, f64, f64) {
    let k = n.kind;
    let p = &n.props;
    let fill = p.string("colour").unwrap_or("#000000");
    let mut border = String::new();
    if p.has("border") || p.has("border colour") {
        border = format!(" stroke=\"{}\" stroke-width=\"{}\"", p.string("border colour").unwrap_or("#000000"), num(p.num("border").unwrap_or(1.0)));
    }
    let stroke_w = p.num("border").unwrap_or(if p.has("border colour") { 1.0 } else { 0.0 });
    let pad = stroke_w / 2.0;
    let fill_attr = format!(" fill=\"{}\"", fill);
    let (x, y) = n.at.unwrap_or((0.0, 0.0));
    let w0 = p.num("width").unwrap_or(0.0);
    let h0 = p.num("height").unwrap_or(0.0);
    match k {
        "circle" => {
            let r = p.num("radius").unwrap_or(0.0);
            (format!("<circle cx=\"{}\" cy=\"{}\" r=\"{}\"{}{}/>", num(x), num(y), num(r), fill_attr, border), x + r + pad, y + r + pad)
        }
        "oval" => (
            format!("<ellipse cx=\"{}\" cy=\"{}\" rx=\"{}\" ry=\"{}\"{}{}/>", num(x), num(y), num(w0 / 2.0), num(h0 / 2.0), fill_attr, border),
            x + w0 / 2.0 + pad,
            y + h0 / 2.0 + pad,
        ),
        "rectangle" | "square" => {
            let h = if k == "rectangle" { h0 } else { w0 };
            let rx = if p.has("rounded") { format!(" rx=\"{}\"", num(radius(p))) } else { String::new() };
            (
                format!("<rect x=\"{}\" y=\"{}\" width=\"{}\" height=\"{}\"{}{}{}/>", num(x), num(y), num(w0), num(h), rx, fill_attr, border),
                x + w0 + pad,
                y + h + pad,
            )
        }
        "triangle" => {
            let pts = format!("{},{} {},{} {},{}", num(x + w0 / 2.0), num(y), num(x + w0), num(y + h0), num(x), num(y + h0));
            (format!("<polygon points=\"{}\"{}{}/>", pts, fill_attr, border), x + w0 + pad, y + h0 + pad)
        }
        "polygon" => {
            let pts: Vec<String> = n.points.iter().map(|(x, y)| format!("{},{}", num(*x), num(*y))).collect();
            let mx = n.points.iter().map(|p| p.0).fold(f64::MIN, f64::max);
            let my = n.points.iter().map(|p| p.1).fold(f64::MIN, f64::max);
            (format!("<polygon points=\"{}\"{}{}/>", pts.join(" "), fill_attr, border), mx + pad, my + pad)
        }
        "line" => {
            let (x1, y1) = n.points[0];
            let (x2, y2) = n.points[1];
            let t = p.num("thickness").unwrap_or(2.0);
            (
                format!(
                    "<line x1=\"{}\" y1=\"{}\" x2=\"{}\" y2=\"{}\" stroke=\"{}\" stroke-width=\"{}\" stroke-linecap=\"round\"/>",
                    num(x1),
                    num(y1),
                    num(x2),
                    num(y2),
                    p.string("colour").unwrap_or("#000000"),
                    num(t)
                ),
                x1.max(x2) + t / 2.0,
                y1.max(y2) + t / 2.0,
            )
        }
        "text" => {
            let size = size_px(p, "size", Some(18.0)).unwrap_or(18.0);
            let weight = if p.flag("bold") { " font-weight=\"700\"" } else { "" };
            let style = if p.flag("italic") { " font-style=\"italic\"" } else { "" };
            let deco = if p.flag("underlined") { " text-decoration=\"underline\"" } else { "" };
            let fnt = match p.string("font") {
                Some(f) => format!(" font-family=\"{}\"", esc(font(f))),
                None => String::new(),
            };
            let colour = p.string("colour").unwrap_or("currentColor");
            let text = n.text.clone().unwrap_or_default();
            (
                format!(
                    "<text x=\"{}\" y=\"{}\" font-size=\"{}\" fill=\"{}\" dominant-baseline=\"hanging\"{}{}{}{}>{}</text>",
                    num(x),
                    num(y),
                    num(size),
                    colour,
                    weight,
                    style,
                    deco,
                    fnt,
                    esc(&text)
                ),
                x + text.chars().count() as f64 * size * 0.62,
                y + size * 1.25,
            )
        }
        _ => {
            // pixel art
            let (body, w, h) = pixel_rects(n);
            (format!("<g transform=\"translate({},{})\" shape-rendering=\"crispEdges\">{}</g>", num(x), num(y), body), x + w, y + h)
        }
    }
}

fn pixel_rects(n: &Node) -> (String, f64, f64) {
    let ps = n.props.num("pixel size").unwrap_or(10.0);
    let mut out = String::new();
    for (r, row) in n.rows.iter().enumerate() {
        let row: Vec<char> = row.chars().collect();
        let mut c = 0usize;
        while c < row.len() {
            let colour = n.legend.get(&row[c]).cloned().unwrap_or(None);
            let colour = match colour {
                None => {
                    c += 1;
                    continue;
                }
                Some(x) => x,
            };
            let mut end = c;
            while end + 1 < row.len() && n.legend.get(&row[end + 1]).cloned().unwrap_or(None).as_deref() == Some(colour.as_str()) {
                end += 1;
            }
            out.push_str(&format!(
                "<rect x=\"{}\" y=\"{}\" width=\"{}\" height=\"{}\" fill=\"{}\"/>",
                num(c as f64 * ps),
                num(r as f64 * ps),
                num((end - c + 1) as f64 * ps),
                num(ps),
                colour
            ));
            c = end + 1;
        }
    }
    let w = n.rows.first().map(|r| r.chars().count()).unwrap_or(0) as f64 * ps;
    (out, w, n.rows.len() as f64 * ps)
}

fn drawing_svg(children: &[&Node], width: Option<f64>, height: Option<f64>, name: Option<&str>, style: &str, background: Option<&str>) -> String {
    let mut parts = String::new();
    let (mut right, mut bottom) = (0.0f64, 0.0f64);
    for n in children {
        let (svg, x2, y2) = shape_svg(n);
        parts.push_str(&svg);
        right = right.max(x2);
        bottom = bottom.max(y2);
    }
    let w = width.unwrap_or_else(|| right.ceil() + 1.0);
    let h = height.unwrap_or_else(|| bottom.ceil() + 1.0);
    let bg = match background {
        Some(b) if !b.is_empty() && b != "none" => format!("<rect width=\"100%\" height=\"100%\" fill=\"{}\"/>", b),
        _ => String::new(),
    };
    let idattr = match name {
        Some(n) if !n.is_empty() => format!(" id=\"{}\"", esc(n)),
        _ => String::new(),
    };
    let st = if style.is_empty() { String::new() } else { format!(" style=\"{}\"", style) };
    format!(
        "<svg class=\"hl\"{} xmlns=\"http://www.w3.org/2000/svg\" width=\"{}\" height=\"{}\" viewBox=\"0 0 {} {}\" shape-rendering=\"auto\"{}>{}{}</svg>",
        idattr,
        num(w),
        num(h),
        num(w),
        num(h),
        st,
        bg,
        parts
    )
}

fn standalone_pixel(n: &Node) -> String {
    let (body, w, h) = pixel_rects(n);
    let idattr = match &n.name {
        Some(x) if !x.is_empty() => format!(" id=\"{}\"", esc(x)),
        _ => String::new(),
    };
    format!(
        "<svg class=\"hl\"{} xmlns=\"http://www.w3.org/2000/svg\" width=\"{}\" height=\"{}\" viewBox=\"0 0 {} {}\" shape-rendering=\"crispEdges\">{}</svg>",
        idattr,
        num(w),
        num(h),
        num(w),
        num(h),
        body
    )
}

// ---- layout ---------------------------------------------------------------------------
fn is_placed(n: &Node) -> bool {
    n.at.is_some() || n.kind == "line" || n.kind == "polygon"
}

fn render_children(children: &[Node]) -> String {
    let mut out = String::new();
    let mut group: Vec<&Node> = Vec::new();
    for n in children {
        if is_placed(n) {
            group.push(n);
        } else {
            if !group.is_empty() {
                out.push_str(&drawing_svg(&group, None, None, None, "", None));
                group.clear();
            }
            out.push_str(&render(n));
        }
    }
    if !group.is_empty() {
        out.push_str(&drawing_svg(&group, None, None, None, "", None));
    }
    out
}

fn style_attr(st: &str) -> String {
    if st.is_empty() {
        String::new()
    } else {
        format!(" style=\"{}\"", st)
    }
}

fn render(n: &Node) -> String {
    let k = n.kind;
    let p = &n.props;
    let idattr = match &n.name {
        Some(x) if !x.is_empty() => format!(" id=\"{}\"", esc(x)),
        _ => String::new(),
    };
    let text = esc(n.text.as_deref().unwrap_or(""));
    match k {
        "box" | "row" => {
            let st = style_for(k, p);
            format!("<div class=\"hl-{}\"{}{}>{}</div>", k, idattr, style_attr(&st), render_children(&n.children))
        }
        "text" | "heading" => {
            let st = style_for(k, p);
            let tag = if k == "heading" { "h1" } else { "p" };
            format!("<{} class=\"hl-text\"{}{}>{}</{}>", tag, idattr, style_attr(&st), text, tag)
        }
        "button" => {
            let st = style_for(k, p);
            format!("<button type=\"button\" class=\"hl\"{}{}>{}</button>", idattr, style_attr(&st), text)
        }
        "input" => {
            let st = style_for(k, p);
            let raw = p.string("hint").unwrap_or("");
            let hint = esc(raw);
            let label = if hint.is_empty() { "text box".to_string() } else { hint.clone() };
            format!("<input type=\"text\" class=\"hl\"{} placeholder=\"{}\" aria-label=\"{}\"{}>", idattr, hint, label, style_attr(&st))
        }
        "drawing" => {
            let mut st: Vec<String> = Vec::new();
            if p.has("border") || p.has("border colour") {
                st.push(format!("border:{}px solid {}", num(p.num("border").unwrap_or(1.0)), p.string("border colour").unwrap_or("#8a93a6")));
            }
            if p.has("rounded") {
                st.push(format!("border-radius:{}px", num(radius(p))));
            }
            if p.flag("shadow") {
                st.push("box-shadow:0 4px 14px rgba(0,0,0,.25)".to_string());
            }
            if p.flag("centered") {
                st.push("margin-left:auto;margin-right:auto".to_string());
            }
            let w = if p.has("width") && !is_full(p, "width") { p.num("width").unwrap_or(300.0) } else { 300.0 };
            let h = if p.has("height") && !is_full(p, "height") { p.num("height").unwrap_or(200.0) } else { 200.0 };
            let kids: Vec<&Node> = n.children.iter().collect();
            drawing_svg(&kids, Some(w), Some(h), n.name.as_deref(), &st.join(";"), p.string("background"))
        }
        _ => standalone_pixel(n), // pixel art
    }
}

pub fn to_html(page: &Node) -> String {
    let p = &page.props;
    let title = match &page.text {
        Some(t) if !t.is_empty() => t.clone(),
        _ => "HumanLang page".to_string(),
    };
    let mut body_css: Vec<String> = Vec::new();
    if let Some(b) = p.string("background") {
        if b != "none" {
            body_css.push(format!("background:{}", b));
        }
    }
    if let Some(c) = p.string("colour") {
        body_css.push(format!("color:{}", c));
    }
    if let Some(f) = p.string("font") {
        body_css.push(format!("font-family:{}", font(f)));
    }
    let mut page_css: Vec<String> = Vec::new();
    if let Some(n) = p.num("padding") {
        page_css.push(format!("padding:{}px", num(n)));
    }
    if let Some(n) = p.num("space between") {
        page_css.push(format!("gap:{}px", num(n)));
    }
    if p.has("width") && !is_full(p, "width") {
        page_css.push(format!("max-width:{}px;width:100%", num(p.num("width").unwrap_or(0.0))));
    }
    if let Some(a) = align_of(p) {
        let a = if a == "centre" { "center".to_string() } else { a };
        page_css.push(format!("align-items:{};text-align:{}", items_of(&a), a));
    }
    format!(
        "<!doctype html>\n<html lang=\"en\">\n<head>\n<meta charset=\"utf-8\">\n<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n<title>{}</title>\n<style>{}</style>\n</head>\n<body{}>\n<main class=\"hl-page\"{}>{}</main>\n</body>\n</html>\n",
        esc(&title),
        CSS,
        if body_css.is_empty() { String::new() } else { format!(" style=\"{}\"", body_css.join(";")) },
        if page_css.is_empty() { String::new() } else { format!(" style=\"{}\"", page_css.join(";")) },
        render_children(&page.children)
    )
}
