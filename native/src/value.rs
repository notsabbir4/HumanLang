//! The runtime value. 16 bytes; text, lists and records are shared with `Rc` and copied only when changed
//! (copy-on-write), so "set b to a" is cheap but still behaves like a real copy.
use crate::ast::FuncDef;
use crate::bigint::BigInt;
use crate::num;
use std::rc::Rc;

pub const NO_FRAME: usize = usize::MAX;

/// A non-whole number: m / 10^s, with s >= 1 and m not divisible by 10. (Whole numbers are Int or Big.)
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Dec {
    pub m: i128,
    pub s: u32,
}

pub struct FuncObj {
    pub def: Rc<FuncDef>,
    /// the frame that was running when the function was made (for a function inside a function)
    pub parent: usize,
}

#[derive(Clone)]
pub enum Value {
    Nothing,
    Bool(bool),
    Int(i64),
    Big(Rc<BigInt>),
    Dec(Rc<Dec>),
    Text(Rc<String>),
    List(Rc<Vec<Value>>),
    Record(Rc<Vec<(Rc<str>, Value)>>),
    Func(Rc<FuncObj>),
    /// a variable that has no value yet (never seen by the program)
    Unset,
}

impl Value {
    pub fn text(s: impl Into<String>) -> Value {
        Value::Text(Rc::new(s.into()))
    }
    pub fn list(v: Vec<Value>) -> Value {
        Value::List(Rc::new(v))
    }
    pub fn is_num(&self) -> bool {
        matches!(self, Value::Int(_) | Value::Big(_) | Value::Dec(_))
    }
    pub fn is_unset(&self) -> bool {
        matches!(self, Value::Unset)
    }
}

/// How a value is described in an error message.
pub fn desc(v: &Value) -> &'static str {
    match v {
        Value::Bool(_) => "yes/no",
        Value::Int(_) | Value::Big(_) | Value::Dec(_) => "a number",
        Value::Text(_) => "text",
        Value::List(_) => "a list",
        Value::Record(_) => "a record",
        Value::Nothing | Value::Unset => "nothing",
        Value::Func(_) => "a function",
    }
}

/// How a value is shown by "say" and in "{...}" texts.
pub fn fmt(v: &Value) -> String {
    let mut s = String::new();
    fmt_into(v, &mut s);
    s
}

pub fn fmt_into(v: &Value, out: &mut String) {
    use std::fmt::Write;
    match v {
        Value::Text(t) => out.push_str(t),
        Value::Nothing | Value::Unset => out.push_str("nothing"),
        Value::Bool(b) => out.push_str(if *b { "yes" } else { "no" }),
        Value::Int(i) => {
            let _ = write!(out, "{}", i);
        }
        Value::Big(b) => out.push_str(&b.to_string()),
        Value::Dec(d) => out.push_str(&num::show_dec(d)),
        Value::List(l) => {
            if l.is_empty() {
                out.push_str("empty list");
            } else {
                out.push_str("list of ");
                for (i, x) in l.iter().enumerate() {
                    if i > 0 {
                        out.push_str(", ");
                    }
                    fmt_in(x, out);
                }
            }
        }
        Value::Record(r) => {
            if r.is_empty() {
                out.push_str("empty record");
            } else {
                out.push_str("record with ");
                for (i, (k, x)) in r.iter().enumerate() {
                    if i > 0 {
                        out.push_str(" and ");
                    }
                    out.push_str(k);
                    out.push(' ');
                    fmt_in(x, out);
                }
            }
        }
        Value::Func(f) => {
            out.push_str("a function called ");
            out.push_str(&f.def.name);
        }
    }
}

/// A value inside a list or record: lists and records get brackets.
fn fmt_in(x: &Value, out: &mut String) {
    if matches!(x, Value::List(_) | Value::Record(_)) {
        out.push('(');
        fmt_into(x, out);
        out.push(')');
    } else {
        fmt_into(x, out);
    }
}

/// A value for an error message: text is quoted so it can't be mistaken for a word.
pub fn show(v: &Value) -> String {
    match v {
        Value::Text(t) => format!("\"{}\"", t),
        _ => fmt(v),
    }
}

/// HL equality: numbers by value, lists item by item, records by field; different kinds are never equal.
pub fn hl_eq(a: &Value, b: &Value) -> bool {
    match (a, b) {
        (Value::Int(x), Value::Int(y)) => x == y,
        (Value::Text(x), Value::Text(y)) => Rc::ptr_eq(x, y) || x == y,
        (Value::Bool(x), Value::Bool(y)) => x == y,
        (Value::Nothing, Value::Nothing) => true,
        (x, y) if x.is_num() && y.is_num() => num::cmp(x, y) == std::cmp::Ordering::Equal,
        (Value::List(x), Value::List(y)) => {
            Rc::ptr_eq(x, y) || (x.len() == y.len() && x.iter().zip(y.iter()).all(|(p, q)| hl_eq(p, q)))
        }
        (Value::Record(x), Value::Record(y)) => {
            x.len() == y.len() && x.iter().all(|(k, v)| y.iter().any(|(k2, v2)| k == k2 && hl_eq(v, v2)))
        }
        (Value::Func(x), Value::Func(y)) => Rc::ptr_eq(x, y),
        _ => false,
    }
}

// ---- sorting "the way people expect" ----------------------------------------------------------

/// Letters with accents -> plain letters (a practical stand-in for Unicode NFKD + dropping accents).
fn strip_accent(c: char) -> Option<&'static str> {
    Some(match c {
        'À' | 'Á' | 'Â' | 'Ã' | 'Ä' | 'Å' | 'Ā' | 'Ă' | 'Ą' => "A",
        'à' | 'á' | 'â' | 'ã' | 'ä' | 'å' | 'ā' | 'ă' | 'ą' => "a",
        'Ç' | 'Ć' | 'Ĉ' | 'Ċ' | 'Č' => "C",
        'ç' | 'ć' | 'ĉ' | 'ċ' | 'č' => "c",
        'Ď' => "D",
        'ď' => "d",
        'È' | 'É' | 'Ê' | 'Ë' | 'Ē' | 'Ĕ' | 'Ė' | 'Ę' | 'Ě' => "E",
        'è' | 'é' | 'ê' | 'ë' | 'ē' | 'ĕ' | 'ė' | 'ę' | 'ě' => "e",
        'Ĝ' | 'Ğ' | 'Ġ' | 'Ģ' => "G",
        'ĝ' | 'ğ' | 'ġ' | 'ģ' => "g",
        'Ĥ' => "H",
        'ĥ' => "h",
        'Ì' | 'Í' | 'Î' | 'Ï' | 'Ĩ' | 'Ī' | 'Ĭ' | 'Į' | 'İ' => "I",
        'ì' | 'í' | 'î' | 'ï' | 'ĩ' | 'ī' | 'ĭ' | 'į' => "i",
        'Ĵ' => "J",
        'ĵ' => "j",
        'Ķ' => "K",
        'ķ' => "k",
        'Ĺ' | 'Ļ' | 'Ľ' => "L",
        'ĺ' | 'ļ' | 'ľ' => "l",
        'Ñ' | 'Ń' | 'Ņ' | 'Ň' => "N",
        'ñ' | 'ń' | 'ņ' | 'ň' => "n",
        'Ò' | 'Ó' | 'Ô' | 'Õ' | 'Ö' | 'Ō' | 'Ŏ' | 'Ő' => "O",
        'ò' | 'ó' | 'ô' | 'õ' | 'ö' | 'ō' | 'ŏ' | 'ő' => "o",
        'Ŕ' | 'Ŗ' | 'Ř' => "R",
        'ŕ' | 'ŗ' | 'ř' => "r",
        'Ś' | 'Ŝ' | 'Ş' | 'Š' => "S",
        'ś' | 'ŝ' | 'ş' | 'š' => "s",
        'Ţ' | 'Ť' => "T",
        'ţ' | 'ť' => "t",
        'Ù' | 'Ú' | 'Û' | 'Ü' | 'Ũ' | 'Ū' | 'Ŭ' | 'Ů' | 'Ű' | 'Ų' => "U",
        'ù' | 'ú' | 'û' | 'ü' | 'ũ' | 'ū' | 'ŭ' | 'ů' | 'ű' | 'ų' => "u",
        'Ŵ' => "W",
        'ŵ' => "w",
        'Ý' | 'Ŷ' | 'Ÿ' => "Y",
        'ý' | 'ÿ' | 'ŷ' => "y",
        'Ź' | 'Ż' | 'Ž' => "Z",
        'ź' | 'ż' | 'ž' => "z",
        _ => return None,
    })
}

/// The key text sorts by: no accents, no capitals (casefold).
pub fn human_key_text(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for c in s.chars() {
        match strip_accent(c) {
            Some(p) => out.push_str(&p.to_lowercase()),
            None => {
                if c == 'ß' {
                    out.push_str("ss");
                } else {
                    for l in c.to_lowercase() {
                        out.push(l);
                    }
                }
            }
        }
    }
    out
}

/// Order two values the way HL sorts. None means "can't be compared" (mixed kinds).
pub fn human_cmp(a: &Value, b: &Value) -> Option<std::cmp::Ordering> {
    use std::cmp::Ordering;
    match (a, b) {
        (Value::Text(x), Value::Text(y)) => {
            let (kx, ky) = (human_key_text(x), human_key_text(y));
            Some(kx.cmp(&ky).then_with(|| x.as_str().cmp(y.as_str())))
        }
        (x, y) if x.is_num() && y.is_num() => Some(num::cmp(x, y)),
        (Value::List(x), Value::List(y)) => {
            for (p, q) in x.iter().zip(y.iter()) {
                match human_cmp(p, q)? {
                    Ordering::Equal => {}
                    o => return Some(o),
                }
            }
            Some(x.len().cmp(&y.len()))
        }
        _ => None,
    }
}
