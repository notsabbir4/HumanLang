//! Lexer: turns HumanLang source text into indented lines of tokens (port of lexer.py).
use crate::errors::{Err, HlError};
use crate::hints;
use crate::num;
use crate::value::Value;
use std::rc::Rc;

#[derive(Clone, Debug)]
pub enum StrPiece {
    Text(String),
    Expr(String),
}

#[derive(Clone)]
pub enum Tok {
    /// the number, and its text as it is shown in messages
    Num(Value, String),
    Str(Vec<StrPiece>),
    Word(String),
    Op(char),
}

pub struct Line {
    pub no: usize,
    pub indent: usize,
    pub toks: Rc<Vec<Tok>>,
}

/// (line, message, hint)
pub type LexWarn = (usize, String, String);

const COMPARE_HINT: &str = "HL compares with words: is, is not, is less than, is greater than, is at least, is at most.";

pub fn is_py_space(c: char) -> bool {
    c.is_whitespace() || ('\u{1c}'..='\u{1f}').contains(&c)
}

/// Python's str.splitlines()
pub fn py_splitlines(s: &str) -> Vec<String> {
    let mut out = Vec::new();
    let mut cur = String::new();
    let mut it = s.chars().peekable();
    while let Some(c) = it.next() {
        match c {
            '\r' => {
                if it.peek() == Some(&'\n') {
                    it.next();
                }
                out.push(std::mem::take(&mut cur));
            }
            '\n' | '\u{0b}' | '\u{0c}' | '\u{1c}' | '\u{1d}' | '\u{1e}' | '\u{85}' | '\u{2028}' | '\u{2029}' => {
                out.push(std::mem::take(&mut cur));
            }
            _ => cur.push(c),
        }
    }
    if !cur.is_empty() {
        out.push(cur);
    }
    out
}

fn escape(c: char) -> Option<char> {
    Some(match c {
        'n' => '\n',
        't' => '\t',
        'r' => '\r',
        '"' => '"',
        '\\' => '\\',
        '{' => '{',
        '}' => '}',
        _ => return None,
    })
}

fn scan_string(s: &[char], mut i: usize, lineno: usize, mut warn: Option<&mut Vec<LexWarn>>) -> Result<(Vec<StrPiece>, usize), Err> {
    i += 1;
    let mut parts = Vec::new();
    let mut buf = String::new();
    while i < s.len() {
        let c = s[i];
        if c == '"' {
            if !buf.is_empty() {
                parts.push(StrPiece::Text(buf));
            }
            return Ok((parts, i + 1));
        }
        if c == '\\' && i + 1 < s.len() {
            let nxt = s[i + 1];
            match escape(nxt) {
                Some(e) => buf.push(e),
                None => {
                    if let Some(w) = warn.as_deref_mut() {
                        w.push((
                            lineno,
                            format!("I don't know the escape \"\\{}\" in this text, so it stays as two characters.", nxt),
                            "The escapes are: \\n (new line), \\t (tab), \\r (carriage return), \\\" (quote), \\\\ (one backslash), \\{ and \\}. To write a backslash, write two: \\\\".to_string(),
                        ));
                    }
                    buf.push('\\');
                    buf.push(nxt);
                }
            }
            i += 2;
            continue;
        }
        if c == '{' {
            let mut j = i + 1;
            let mut depth = 1;
            while j < s.len() && depth > 0 {
                if s[j] == '"' {
                    match s[j + 1..].iter().position(|&x| x == '"') {
                        None => break,
                        Some(k) => {
                            j = j + 1 + k + 1;
                            continue;
                        }
                    }
                }
                if s[j] == '{' {
                    depth += 1;
                } else if s[j] == '}' {
                    depth -= 1;
                }
                j += 1;
            }
            if depth > 0 {
                return Err(HlError::new(
                    "This text has a \"{\" without a matching \"}\".",
                    Some(lineno),
                    Some("To show a literal brace, write \\{ or \\}.".to_string()),
                ));
            }
            if !buf.is_empty() {
                parts.push(StrPiece::Text(std::mem::take(&mut buf)));
            }
            parts.push(StrPiece::Expr(s[i + 1..j - 1].iter().collect()));
            i = j;
            continue;
        }
        buf.push(c);
        i += 1;
    }
    Err(HlError::new("This text is missing its closing quote (\").", Some(lineno), None))
}

fn word_start(c: char) -> bool {
    c.is_alphabetic() || c == '_'
}
fn word_char(c: char) -> bool {
    c.is_alphanumeric() || c == '_'
}

/// The number as the Python lexer shows it: 007 -> 7, 2.50 -> 2.5
fn num_text(t: &str) -> String {
    match t.split_once('.') {
        None => {
            let z = t.trim_start_matches('0');
            if z.is_empty() { "0".to_string() } else { z.to_string() }
        }
        Some((ip, fp)) => {
            let f = fp.trim_end_matches('0');
            let z = ip.trim_start_matches('0');
            let z = if z.is_empty() { "0" } else { z };
            if f.is_empty() { z.to_string() } else { format!("{}.{}", z, f) }
        }
    }
}

pub fn tokenize(src: &str, lineno: usize, warn: Option<&mut Vec<LexWarn>>) -> Result<Vec<Tok>, Err> {
    let s: Vec<char> = src.chars().collect();
    let mut warn = warn;
    let mut toks = Vec::new();
    let mut i = 0;
    let n = s.len();
    while i < n {
        let c = s[i];
        if c == ' ' || c == '\t' {
            i += 1;
        } else if c == '"' {
            let (parts, j) = scan_string(&s, i, lineno, warn.as_deref_mut())?;
            toks.push(Tok::Str(parts));
            i = j;
        } else if c.is_ascii_digit() {
            let mut j = i;
            while j < n && s[j].is_ascii_digit() {
                j += 1;
            }
            if j + 1 < n && s[j] == '.' && s[j + 1].is_ascii_digit() {
                j += 1;
                while j < n && s[j].is_ascii_digit() {
                    j += 1;
                }
            }
            let text: String = s[i..j].iter().collect();
            toks.push(Tok::Num(num::parse_literal(&text), num_text(&text)));
            i = j;
        } else if word_start(c) {
            let mut j = i + 1;
            while j < n && word_char(s[j]) {
                j += 1;
            }
            toks.push(Tok::Word(s[i..j].iter().collect()));
            i = j;
        } else if "+-*/%(),".contains(c) {
            toks.push(Tok::Op(c));
            i += 1;
        } else {
            let hint: Option<String> = if c == '=' {
                Some("To store a value, write: set name to value.  To compare two things, write: name is value  (or: is not, is less than, is greater than, is at least, is at most).".to_string())
            } else if c == '<' || c == '>' || c == '!' {
                Some(COMPARE_HINT.to_string())
            } else if c == '\u{201c}' || c == '\u{201d}' {
                Some("Use straight quotes (\") around text.".to_string())
            } else {
                hints::character(c).map(|h| h.to_string())
            };
            return Err(HlError::new(format!("I don't understand the character \"{}\".", c), Some(lineno), hint));
        }
    }
    Ok(toks)
}

pub fn lex(source: &str, warn: &mut Vec<LexWarn>) -> Result<Vec<Line>, Err> {
    let mut lines = Vec::new();
    let src = source.trim_start_matches('\u{feff}');
    for (k, raw) in py_splitlines(src).iter().enumerate() {
        let no = k + 1;
        let raw = raw.trim_end_matches(is_py_space);
        let stripped = raw.trim_start_matches(|c| c == ' ' || c == '\t');
        if stripped.is_empty() || stripped.starts_with("note:") {
            continue;
        }
        let lead = &raw[..raw.len() - stripped.len()];
        if lead.contains('\t') {
            return Err(HlError::new(
                "Tabs aren't allowed for indenting.",
                Some(no),
                Some("Use 4 spaces for each level of indentation, so every file looks the same everywhere.".to_string()),
            ));
        }
        let n = lead.chars().count();
        if n % 4 != 0 {
            return Err(HlError::new(
                format!("This line is indented by {} spaces, but indentation must be a multiple of 4.", n),
                Some(no),
                Some("Use exactly 4 spaces for each level.".to_string()),
            ));
        }
        let toks = tokenize(stripped, no, Some(warn))?;
        lines.push(Line { no, indent: n / 4, toks: Rc::new(toks) });
    }
    Ok(lines)
}
