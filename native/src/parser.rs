//! Parser: lines of tokens -> tree (port of parser.py). Pages, games, live pages, physics and memory are not
//! part of the native engine yet: they give an "unsupported" error.
use crate::ast::*;
use crate::errors::{suggest, Err, HlError};
use crate::hints;
use crate::lexer::{tokenize, Line, StrPiece, Tok};
use crate::value::Value;
use std::collections::HashSet;
use std::rc::Rc;

type R<T> = Result<T, Err>;

pub const UNSUPPORTED_TEXT: &str = "This needs a part of HumanLang the native engine does not have yet (pages, games). Run it with the Python engine: python -m humanlang run FILE";

pub const STATEMENT_WORDS: [&str; 17] = [
    "say", "set", "change", "add", "subtract", "remove", "ask", "if", "repeat", "for", "define", "give", "stop", "skip", "use", "try", "write",
];

const RESERVED_EXTRA: [&str; 21] = [
    "otherwise", "while", "in", "with", "and", "or", "not", "is", "yes", "no", "nothing", "list", "item", "items", "of", "to", "from", "times", "plus", "minus", "divided",
];

fn reserved(w: &str) -> bool {
    STATEMENT_WORDS.contains(&w) || RESERVED_EXTRA.contains(&w) || w == "mod" || w == "then"
}

const MODULES: [&str; 5] = ["math", "random", "text", "files", "dates"];

const PREFIXES: [(&[&str], Builtin); 31] = [
    (&["the", "distance", "from"], Builtin::Distance),
    (&["the", "x", "of"], Builtin::ObjX),
    (&["the", "y", "of"], Builtin::ObjY),
    (&["the", "z", "of"], Builtin::ObjZ),
    (&["the", "mouse", "x"], Builtin::MouseX),
    (&["the", "mouse", "y"], Builtin::MouseY),
    (&["sine", "of"], Builtin::Sine),
    (&["cosine", "of"], Builtin::Cosine),
    (&["key", "pressed"], Builtin::KeyPressed),
    (&["length", "of"], Builtin::Length),
    (&["uppercase", "of"], Builtin::Upper),
    (&["lowercase", "of"], Builtin::Lower),
    (&["number", "of"], Builtin::ToNumber),
    (&["text", "of"], Builtin::ToText),
    (&["square", "root", "of"], Builtin::Sqrt),
    (&["absolute", "value", "of"], Builtin::Abs),
    (&["round", "of"], Builtin::Round),
    (&["floor", "of"], Builtin::Floor),
    (&["ceiling", "of"], Builtin::Ceiling),
    (&["read", "csv"], Builtin::ReadCsv),
    (&["read", "file"], Builtin::ReadFile),
    (&["file", "exists"], Builtin::FileExists),
    (&["sum", "of"], Builtin::Sum),
    (&["largest", "of"], Builtin::Largest),
    (&["smallest", "of"], Builtin::Smallest),
    (&["sorted", "of"], Builtin::Sorted),
    (&["keys", "of"], Builtin::Keys),
    (&["reversed", "of"], Builtin::Reversed),
    (&["trim", "of"], Builtin::Trim),
    (&["the", "date", "today"], Builtin::Today),
    (&["the", "time", "now"], Builtin::Now),
];

fn example_for(w: &str) -> Option<&'static str> {
    Some(match w {
        "say" => "say \"Hello\"",
        "set" => "set age to 20",
        "change" => "change age to 21",
        "add" => "add 1 to count",
        "subtract" => "subtract 1 from count",
        "remove" => "remove \"red\" from colors",
        "ask" => "ask \"What is your name?\" and save it as name",
        "if" => "if age is at least 18",
        "repeat" => "repeat 3 times",
        "for" => "for each color in colors",
        "define" => "define add with a and b",
        "give" => "give back a + b",
        "use" => "use math   or   use \"helpers.hum\"",
        "write" => "write \"hi\" to file \"out.txt\"",
        _ => return None,
    })
}

const VALUE_WORDS: [&str; 5] = ["yes", "no", "nothing", "list", "item"];

pub struct Parser {
    pub(crate) lines: Vec<Line>,
    pub(crate) pos: usize,
    pub(crate) toks: Rc<Vec<Tok>>,
    pub(crate) i: usize,
    pub(crate) lineno: usize,
    pub(crate) level: usize,
    pub(crate) example: Option<String>,
    pub(crate) in_function: usize,
    pub(crate) in_loop: usize,
    pub(crate) in_design: usize,
    pub(crate) design_content: bool,
    defined: HashSet<String>,
    pub(crate) declared: HashSet<String>,
    pub warnings: Vec<(usize, String, String)>,
}

fn unsupported() -> Err {
    let mut e = HlError::new(UNSUPPORTED_TEXT, None, None);
    e.unsupported = true;
    e
}

fn lit_text(s: &str) -> Expr {
    Expr::Lit(Value::text(s))
}

impl Parser {
    pub fn new(lines: Vec<Line>) -> Parser {
        Parser {
            lines,
            pos: 0,
            toks: Rc::new(Vec::new()),
            i: 0,
            lineno: 0,
            level: 0,
            example: None,
            in_function: 0,
            in_loop: 0,
            in_design: 0,
            design_content: false,
            defined: HashSet::new(),
            declared: HashSet::new(),
            warnings: Vec::new(),
        }
    }

    // ---- token helpers ---------------------------------------------------
    pub(crate) fn peek(&self, k: usize) -> Option<&Tok> {
        self.toks.get(self.i + k)
    }

    pub(crate) fn word(&self, w: &str, k: usize) -> bool {
        matches!(self.peek(k), Some(Tok::Word(x)) if x == w)
    }

    pub(crate) fn words(&self, ws: &[&str]) -> bool {
        ws.iter().enumerate().all(|(k, w)| self.word(w, k))
    }

    pub(crate) fn is_op(&self, c: char, k: usize) -> bool {
        matches!(self.peek(k), Some(Tok::Op(x)) if *x == c)
    }

    pub(crate) fn ahead(&self, w: &str) -> bool {
        self.toks.iter().skip(self.i + 1).any(|t| matches!(t, Tok::Word(x) if x == w))
    }

    fn value_start(&self, k: usize) -> bool {
        match self.peek(k) {
            None => false,
            Some(Tok::Num(..)) | Some(Tok::Str(_)) => true,
            Some(Tok::Op(c)) => *c == '(' || *c == '-',
            Some(Tok::Word(w)) => VALUE_WORDS.contains(&w.as_str()) || !reserved(w),
        }
    }

    fn pair_ahead(&self, firsts: &[&str], second: &str) -> Option<String> {
        let n = self.toks.len();
        let mut j = self.i + 1;
        while j + 1 < n {
            if let (Tok::Word(a), Tok::Word(b)) = (&self.toks[j], &self.toks[j + 1]) {
                if firsts.contains(&a.as_str()) && b == second {
                    return Some(a.clone());
                }
            }
            j += 1;
        }
        None
    }

    fn field_ahead(&self) -> bool {
        if !self.word("field", 0) {
            return false;
        }
        match self.peek(1) {
            None => false,
            Some(Tok::Word(w)) => !["of", "to", "and"].contains(&w.as_str()) && self.word("of", 2),
            Some(Tok::Op('(')) => {
                let mut depth = 0;
                for j in self.i + 1..self.toks.len() {
                    match &self.toks[j] {
                        Tok::Op('(') => depth += 1,
                        Tok::Op(')') => {
                            depth -= 1;
                            if depth == 0 {
                                return matches!(self.toks.get(j + 1), Some(Tok::Word(x)) if x == "of");
                            }
                        }
                        _ => {}
                    }
                }
                false
            }
            _ => false,
        }
    }

    fn field_key(&mut self) -> R<Expr> {
        match self.peek(0).cloned() {
            Some(Tok::Word(w)) => {
                self.i += 1;
                Ok(lit_text(&w))
            }
            Some(Tok::Op('(')) => {
                self.i += 1;
                let e = self.expr()?;
                if !self.is_op(')', 0) {
                    return Err(self.fail("I expected \")\" to close the bracket", None));
                }
                self.i += 1;
                Ok(e)
            }
            _ => Err(self.fail("I expected the name of a field here", Some("Example: field name of person"))),
        }
    }

    fn place(&mut self) -> R<Place> {
        if self.is_op('(', 0) {
            self.i += 1;
            let inner = self.place()?;
            if !self.is_op(')', 0) {
                return Err(self.fail("I expected \")\" to close the bracket", None));
            }
            self.i += 1;
            return Ok(inner);
        }
        if self.accept("item") {
            let idx = self.arith()?;
            self.expect("of")?;
            let p = self.place()?;
            return Ok(Place::Item(Box::new(idx), Box::new(p)));
        }
        if self.field_ahead() {
            self.i += 1;
            let key = self.field_key()?;
            self.expect("of")?;
            let p = self.place()?;
            return Ok(Place::Field(Box::new(key), Box::new(p)));
        }
        Ok(Place::Var(self.name()?))
    }

    fn places_ahead(&self) -> bool {
        if !self.word("to", 0) {
            return false;
        }
        let k;
        match self.peek(1) {
            None => return false,
            Some(Tok::Num(..)) => k = 2,
            Some(Tok::Word(w)) if !reserved(w) => k = 2,
            Some(Tok::Op('(')) => {
                let mut depth = 0;
                let mut kk = 2;
                while let Some(t) = self.peek(kk) {
                    match t {
                        Tok::Op('(') => depth += 1,
                        Tok::Op(')') => {
                            if depth == 0 {
                                break;
                            }
                            depth -= 1;
                        }
                        _ => {}
                    }
                    kk += 1;
                }
                k = kk + 1;
            }
            _ => return false,
        }
        matches!(self.peek(k), Some(Tok::Word(w)) if ["place", "places", "decimal", "decimals"].contains(&w.as_str()))
    }

    fn wrapped(&self, a: usize, b: usize) -> bool {
        if !matches!(self.toks[a], Tok::Op('(')) {
            return false;
        }
        let mut depth = 0;
        for j in a..b {
            match self.toks[j] {
                Tok::Op('(') => depth += 1,
                Tok::Op(')') => {
                    depth -= 1;
                    if depth == 0 {
                        return j == b - 1;
                    }
                }
                _ => {}
            }
        }
        false
    }

    pub(crate) fn accept(&mut self, w: &str) -> bool {
        if self.word(w, 0) {
            self.i += 1;
            true
        } else {
            false
        }
    }

    pub(crate) fn show(t: &Tok) -> String {
        match t {
            Tok::Str(parts) => {
                let mut s = String::from("\"");
                for p in parts {
                    match p {
                        StrPiece::Text(t) | StrPiece::Expr(t) => s.push_str(t),
                    }
                }
                s.push('"');
                s
            }
            Tok::Num(_, t) => t.clone(),
            Tok::Word(w) => w.clone(),
            Tok::Op(c) => c.to_string(),
        }
    }

    pub(crate) fn fail(&self, msg: &str, hint: Option<&str>) -> Err {
        let mut m = msg.to_string();
        if !(m.ends_with('.') || m.ends_with('?') || m.ends_with('!')) {
            m.push('.');
        }
        let h = match hint {
            Some(h) => Some(h.to_string()),
            None => self.example.as_ref().map(|e| format!("Example: {}", e)),
        };
        HlError::new(m, Some(self.lineno), h)
    }

    pub(crate) fn expect(&mut self, w: &str) -> R<()> {
        if self.accept(w) {
            return Ok(());
        }
        let t = match self.peek(0) {
            None => return Err(self.fail(&format!("The line ended too early; I expected \"{}\" here", w), None)),
            Some(t) => t.clone(),
        };
        let mut hint: Option<String> = None;
        if let Tok::Op('-') = t {
            let before = if self.i > 0 { self.toks.get(self.i - 1) } else { None };
            if let (Some(Tok::Word(b)), Some(Tok::Word(a))) = (before, self.peek(1)) {
                hint = Some(format!("A name can't contain a minus sign. Join the words with an underscore instead: {}_{}", b, a));
            }
        }
        Err(self.fail(&format!("I expected \"{}\" here but found \"{}\"", w, Self::show(&t)), hint.as_deref()))
    }

    pub(crate) fn end(&self) -> R<()> {
        if let Some(t) = self.peek(0) {
            let mut hint: Option<String> = None;
            if let Tok::Op('(') = t {
                if self.i > 0 {
                    if let Tok::Word(prev) = &self.toks[self.i - 1] {
                        hint = Some(hints::for_word(prev).unwrap_or_else(|| {
                            "HL doesn't put brackets after a name to use it. To use a function, write: name with value.  Brackets are only for calculations like (a + b) * 2.".to_string()
                        }));
                    }
                }
            }
            return Err(self.fail(&format!("I didn't expect \"{}\" here", Self::show(t)), hint.as_deref()));
        }
        Ok(())
    }

    pub(crate) fn name(&mut self) -> R<VarRef> {
        match self.peek(0) {
            None => Err(self.fail("The line ended too early; I expected a name here", None)),
            Some(Tok::Word(w)) => {
                if reserved(w) {
                    let hint = format!("Pick another name, for example \"my_{}\".", w);
                    return Err(self.fail(&format!("\"{}\" is a word HL already uses, so it can't be a name", w), Some(&hint)));
                }
                let v = VarRef::new(w);
                self.i += 1;
                Ok(v)
            }
            Some(t) => Err(self.fail(&format!("I expected a name here but found \"{}\"", Self::show(t)), None)),
        }
    }

    // ---- blocks and statements --------------------------------------------
    pub(crate) fn load(&mut self, idx: usize) {
        self.toks = self.lines[idx].toks.clone();
        self.i = 0;
        self.lineno = self.lines[idx].no;
        self.level = self.lines[idx].indent;
    }

    pub fn parse_program(&mut self) -> R<Vec<Stmt>> {
        for ln in &self.lines {
            let t = &ln.toks;
            if t.len() > 1 {
                if let (Tok::Word(a), Tok::Word(b)) = (&t[0], &t[1]) {
                    if a == "define" {
                        self.declared.insert(b.clone());
                    }
                }
            }
        }
        self.parse_block(0)
    }

    fn parse_block(&mut self, level: usize) -> R<Vec<Stmt>> {
        let mut stmts = Vec::new();
        while self.pos < self.lines.len() {
            let ind = self.lines[self.pos].indent;
            if ind < level {
                break;
            }
            if ind > level {
                return Err(HlError::new(
                    "This line is indented more than it should be.",
                    Some(self.lines[self.pos].no),
                    Some("Only indent lines that belong under if, repeat, for each, define or try.".to_string()),
                ));
            }
            stmts.push(self.parse_statement()?);
        }
        Ok(stmts)
    }

    pub(crate) fn body(&mut self, lvl: usize) -> R<Vec<Stmt>> {
        if self.pos >= self.lines.len() || self.lines[self.pos].indent <= lvl {
            return Err(HlError::new(
                "I expected an indented block under this line.",
                Some(self.lineno),
                Some("Indent the lines that belong to it by 4 spaces.".to_string()),
            ));
        }
        if self.lines[self.pos].indent != lvl + 1 {
            return Err(HlError::new(
                "This line is indented too far.",
                Some(self.lines[self.pos].no),
                Some("Indent by exactly 4 spaces (one level) under the line above.".to_string()),
            ));
        }
        self.parse_block(lvl + 1)
    }

    fn loop_body(&mut self, lvl: usize) -> R<Vec<Stmt>> {
        self.in_loop += 1;
        let r = self.body(lvl);
        self.in_loop -= 1;
        r
    }

    fn parse_statement(&mut self) -> R<Stmt> {
        let idx = self.pos;
        self.pos += 1;
        self.load(idx);
        self.example = None;
        let w = match &self.toks[0] {
            Tok::Word(w) => w.clone(),
            t => {
                return Err(self.fail(
                    &format!("A line can't start with \"{}\"", Self::show(t)),
                    Some("Lines start with a word like say, set, if or repeat."),
                ))
            }
        };
        let line = self.lineno as u32;
        if w == "otherwise" {
            return Err(self.fail("\"otherwise\" must come right after an \"if\" block", None));
        }
        if w == "fail" && !self.declared.contains("fail") && self.word("with", 1) {
            self.i = 1;
            self.example = Some("fail with \"That is not allowed\"".to_string());
            return self.st_fail();
        }
        let nd = |s: &Parser, x: &str| !s.declared.contains(x);
        let unsup = (w == "when" && nd(self, "when") && self.word("the", 1) && (self.word("button", 2) || self.word("input", 2) || self.word("box", 2)))
            || (w == "remember" && nd(self, "remember") && self.peek(1).is_some())
            || (w == "forget" && nd(self, "forget") && self.peek(1).is_some())
            || (w == "make" && nd(self, "make") && ((self.word("the", 1) && self.word("body", 2)) || (self.word("a", 1) && (self.word("sprite", 2) || self.word("map", 2) || self.word("body", 2)))))
            || (w == "update" && nd(self, "update") && self.word("the", 1) && self.word("body", 2))
            || (w == "continue" && nd(self, "continue") && self.word("the", 1) && self.word("music", 2))
            || (w == "play" && nd(self, "play") && ((self.word("a", 1) && self.word("game", 2)) || (self.word("the", 1) && (self.word("sound", 2) || self.word("music", 2) || self.word("video", 2))) || self.word("video", 1)))
            || (w == "draw" && nd(self, "draw") && self.word("the", 1) && (self.word("sprite", 2) || self.word("map", 2) || self.word("picture", 2)))
            || (w == "move" && nd(self, "move") && self.word("the", 1) && (self.word("camera", 2) || self.word("body", 2)))
            || (w == "change" && nd(self, "change") && ((self.word("tile", 1) && (self.word("in", 2) || self.word("at", 2))) || (self.word("the", 1) && self.word("tile", 2))));
        if unsup {
            return Err(unsupported());
        }
        if let Some(kind) = self.try_scene(&w, nd(self, &w))? {
            return Ok(Stmt { line, kind });
        }
        if w == "show" && nd(self, "show") && self.word("a", 1) && self.word("page", 2) {
            self.i = 1;
            let kind = self.st_page()?;
            return Ok(Stmt { line, kind });
        }
        if w == "put" && nd(self, "put") {
            if self.in_design == 0 && self.in_function == 0 {
                self.example = Some(crate::design::EXAMPLE_PAGE.to_string());
                return Err(self.fail("\"put\" only works inside a page", Some("Start a page first, then indent what goes on it:\nshow a page\n    put a button \"Click me\"")));
            }
            self.i = 1;
            let kind = self.st_put()?;
            return Ok(Stmt { line, kind });
        }
        if STATEMENT_WORDS.contains(&w.as_str()) {
            self.i = 1;
            self.example = example_for(&w).map(|s| s.to_string());
            let kind = match w.as_str() {
                "say" => self.st_say()?,
                "set" => self.st_set()?,
                "change" => self.st_change()?,
                "add" => self.value_then("add", "to")?,
                "subtract" => self.value_then("subtract", "from")?,
                "remove" => self.st_remove()?,
                "ask" => self.st_ask()?,
                "if" => self.st_if()?,
                "repeat" => self.st_repeat()?,
                "for" => self.st_for()?,
                "define" => self.st_define(line)?,
                "give" => self.st_give()?,
                "stop" => self.st_stop()?,
                "skip" => self.loop_word(Kind::Skip, "skip")?,
                "use" => self.st_use()?,
                "try" => self.st_try()?,
                _ => self.st_write()?,
            };
            return Ok(Stmt { line, kind });
        }
        let kind = self.st_call()?;
        Ok(Stmt { line, kind })
    }

    fn st_say(&mut self) -> R<Kind> {
        let e = self.expr()?;
        self.end()?;
        Ok(Kind::Say(e))
    }

    fn st_fail(&mut self) -> R<Stmt> {
        let line = self.lineno as u32;
        self.expect("with")?;
        let e = self.expr()?;
        self.end()?;
        Ok(Stmt { line, kind: Kind::Fail(e) })
    }

    fn st_set(&mut self) -> R<Kind> {
        if self.field_ahead() {
            self.i += 1;
            let key = self.field_key()?;
            self.expect("of")?;
            let target = self.place()?;
            self.expect("to")?;
            let e = self.expr()?;
            self.end()?;
            return Ok(Kind::SetField(target, key, e));
        }
        let name = self.name()?;
        self.expect("to")?;
        let e = self.expr()?;
        self.end()?;
        Ok(Kind::Set(name, e))
    }

    fn st_change(&mut self) -> R<Kind> {
        if self.accept("item") {
            let idx = self.arith()?;
            self.expect("of")?;
            let name = self.place()?;
            self.expect("to")?;
            let e = self.expr()?;
            self.end()?;
            return Ok(Kind::ChangeItem(name, idx, e));
        }
        if self.field_ahead() {
            self.i += 1;
            let key = self.field_key()?;
            self.expect("of")?;
            let target = self.place()?;
            self.expect("to")?;
            let e = self.expr()?;
            self.end()?;
            return Ok(Kind::ChangeField(target, key, e));
        }
        let name = self.name()?;
        self.expect("to")?;
        let e = self.expr()?;
        self.end()?;
        Ok(Kind::Change(name, e))
    }

    fn value_then(&mut self, kind: &str, word: &str) -> R<Kind> {
        let e = self.expr()?;
        self.expect(word)?;
        if kind == "add" && self.word("file", 0) && self.value_start(1) {
            self.i += 1;
            let path = self.expr()?;
            self.end()?;
            return Ok(Kind::Append(e, path));
        }
        let target = self.place()?;
        self.end()?;
        Ok(match kind {
            "add" => Kind::Add(e, target),
            "subtract" => Kind::Subtract(e, target),
            _ => Kind::Remove(e, target),
        })
    }

    fn st_remove(&mut self) -> R<Kind> {
        if self.word("item", 0) {
            let start = self.i;
            self.i += 1;
            let idx = self.arith().ok();
            if let Some(idx) = idx {
                if self.word("from", 0) {
                    self.i += 1;
                    let target = self.place()?;
                    self.end()?;
                    return Ok(Kind::RemoveAt(idx, target));
                }
            }
            self.i = start;
        }
        self.value_then("remove", "from")
    }

    fn st_ask(&mut self) -> R<Kind> {
        let numeric = self.word("number", 0) && !self.word("and", 1);
        if numeric {
            self.i += 1;
        }
        let prompt = self.arith()?;
        for w in ["and", "save", "it", "as"] {
            self.expect(w)?;
        }
        let var = self.name()?;
        self.end()?;
        Ok(Kind::Ask { numeric, prompt, var })
    }

    fn cond_header(&mut self) -> R<Expr> {
        let c = self.expr()?;
        self.accept("then");
        self.end()?;
        Ok(c)
    }

    fn st_if(&mut self) -> R<Kind> {
        let lvl = self.level;
        let c = self.cond_header()?;
        let b = self.body(lvl)?;
        let mut branches = vec![(c, b)];
        let mut else_body = None;
        while self.pos < self.lines.len() {
            let nxt = &self.lines[self.pos];
            if nxt.indent != lvl || !matches!(nxt.toks.first(), Some(Tok::Word(w)) if w == "otherwise") {
                break;
            }
            let idx = self.pos;
            self.pos += 1;
            self.load(idx);
            self.i = 1;
            self.example = Some("otherwise if age is at least 13".to_string());
            if self.accept("if") {
                let cond = self.cond_header()?;
                let b = self.body(lvl)?;
                branches.push((cond, b));
            } else {
                self.example = Some("otherwise".to_string());
                self.end()?;
                else_body = Some(self.body(lvl)?);
                break;
            }
        }
        Ok(Kind::If(branches, else_body))
    }

    fn st_repeat(&mut self) -> R<Kind> {
        let lvl = self.level;
        if self.accept("while") {
            self.example = Some("repeat while count is less than 3".to_string());
            let cond = self.cond_header()?;
            return Ok(Kind::While(cond, self.loop_body(lvl)?));
        }
        if self.word("forever", 0) && self.peek(1).is_none() {
            self.i += 1;
            self.example = Some("repeat forever".to_string());
            return Ok(Kind::While(Expr::Lit(Value::Bool(true)), self.loop_body(lvl)?));
        }
        let n = self.arith()?;
        self.expect("times")?;
        self.end()?;
        Ok(Kind::Times(n, self.loop_body(lvl)?))
    }

    fn st_for(&mut self) -> R<Kind> {
        let lvl = self.level;
        self.expect("each")?;
        let name = self.name()?;
        let seq;
        if self.accept("from") {
            self.example = Some("for each number from 1 to 10".to_string());
            let first = self.arith()?;
            self.expect("to")?;
            seq = Seq::Range(first, self.arith()?);
        } else {
            self.expect("in")?;
            seq = Seq::Expr(self.expr()?);
        }
        self.end()?;
        Ok(Kind::For(name, seq, self.loop_body(lvl)?))
    }

    fn st_define(&mut self, line: u32) -> R<Kind> {
        let lvl = self.level;
        let name = self.name()?;
        let mut params: Vec<VarRef> = Vec::new();
        if self.accept("with") {
            params.push(self.name()?);
            while self.accept("and") {
                params.push(self.name()?);
            }
        }
        let mut seen = HashSet::new();
        if !params.iter().all(|p| seen.insert(p.name.clone())) {
            return Err(self.fail("Two inputs of this function have the same name", None));
        }
        self.end()?;
        if self.in_function > 0 {
            return Err(unsupported());
        }
        let saved = self.in_loop;
        let saved_design = self.in_design;
        self.in_loop = 0;
        self.in_design = 0;
        self.defined.insert(name.name.to_string());
        self.in_function += 1;
        let body = self.body(lvl);
        self.in_function -= 1;
        self.in_loop = saved;
        self.in_design = saved_design;
        let body = body?;
        let def = FuncDef { name: name.name.clone(), params: params.into_iter().map(|p| p.name).collect(), body, nlocals: 0, local_names: Vec::new() };
        let _ = line;
        Ok(Kind::Define(Rc::new(def), NONE))
    }

    fn st_give(&mut self) -> R<Kind> {
        if self.in_function == 0 {
            return Err(self.fail("\"give back\" only works inside a \"define\" block", None));
        }
        self.expect("back")?;
        let e = if self.peek(0).is_none() { None } else { Some(self.expr()?) };
        self.end()?;
        Ok(Kind::Give(e))
    }

    fn loop_word(&mut self, k: Kind, kind: &str) -> R<Kind> {
        if self.in_loop == 0 {
            return Err(self.fail(&format!("\"{}\" only works inside a \"repeat\" or \"for each\" loop", kind), None));
        }
        self.end()?;
        Ok(k)
    }

    fn st_stop(&mut self) -> R<Kind> {
        if self.words(&["the", "game"]) || self.words(&["the", "music"]) {
            return Err(unsupported());
        }
        if self.words(&["the", "program"]) {
            self.i += 2;
            self.end()?;
            return Ok(Kind::Exit);
        }
        self.loop_word(Kind::Stop, "stop")
    }

    fn st_use(&mut self) -> R<Kind> {
        match self.peek(0).cloned() {
            Some(Tok::Str(parts)) => {
                if parts.iter().any(|p| matches!(p, StrPiece::Expr(_))) {
                    return Err(self.fail("The name of the file must be plain text in quotes, without { } in it", None));
                }
                if self.level > 0 || self.in_function > 0 {
                    return Err(self.fail("A \"use\" with a file name must be at the top of the program, not inside an \"if\", \"repeat\" or \"define\"", None));
                }
                // using other .hum files is not in the native engine yet
                Err(unsupported())
            }
            Some(Tok::Word(w)) => {
                if !MODULES.contains(&w.as_str()) {
                    let hint = format!(
                        "{}. To use your own file, write its name in quotes: use \"{}.hum\"",
                        suggest(&w, &MODULES).unwrap_or_else(|| format!("Modules: {}", MODULES.join(", "))),
                        w
                    );
                    return Err(self.fail(&format!("I don't know a module called \"{}\"", w), Some(&hint)));
                }
                self.i += 1;
                self.end()?;
                Ok(Kind::Use(match w.as_str() {
                    "math" => MOD_MATH,
                    "random" => MOD_RANDOM,
                    "text" => MOD_TEXT,
                    "files" => MOD_FILES,
                    _ => MOD_DATES,
                }))
            }
            _ => Err(self.fail("I expected a module name here, or the name of a file in quotes", Some("Examples: use math   or   use \"helpers.hum\""))),
        }
    }

    fn st_write(&mut self) -> R<Kind> {
        let mut csv = false;
        if self.word("csv", 0) && self.value_start(1) {
            self.i += 1;
            csv = true;
        }
        let value = self.expr()?;
        self.expect("to")?;
        self.expect("file")?;
        let path = self.expr()?;
        self.end()?;
        Ok(if csv { Kind::WriteCsv(value, path) } else { Kind::Write(value, path) })
    }

    fn st_try(&mut self) -> R<Kind> {
        let lvl = self.level;
        let line = self.lineno;
        self.end()?;
        let body = self.body(lvl)?;
        let ok = match self.lines.get(self.pos) {
            Some(nxt) => {
                nxt.indent == lvl
                    && nxt.toks.len() == 3
                    && matches!((&nxt.toks[0], &nxt.toks[1], &nxt.toks[2]), (Tok::Word(a), Tok::Word(b), Tok::Word(c)) if a == "if" && b == "that" && c == "fails")
            }
            None => false,
        };
        if !ok {
            return Err(HlError::new(
                "A \"try\" block needs an \"if that fails\" block right after it.",
                Some(line),
                Some("Example:\n    try\n        say 10 / 0\n    if that fails\n        say \"Oops\"".to_string()),
            ));
        }
        let idx = self.pos;
        self.pos += 1;
        self.load(idx);
        let fail_body = self.body(lvl)?;
        Ok(Kind::Try(body, fail_body, [VarRef::new("problem"), VarRef::new("problem_line"), VarRef::new("problem_kind")]))
    }

    fn st_call(&mut self) -> R<Kind> {
        let first = match &self.toks[0] {
            Tok::Word(w) => w.clone(),
            _ => String::new(),
        };
        if !self.defined.contains(&first) && !self.word("with", 1) {
            if let Some(hint) = hints::for_word(&first) {
                return Err(self.fail(&format!("I don't understand \"{}\" at the start of a line", first), Some(&hint)));
            }
        }
        let name = self.name()?;
        if self.peek(0).is_none() {
            return Ok(Kind::CallStmt(name, Vec::new()));
        }
        if self.word("with", 0) {
            self.i += 1;
            let args = self.call_args(&name.name)?;
            self.end()?;
            return Ok(Kind::CallStmt(name, args));
        }
        let hint = hints::for_word(&name.name)
            .or_else(|| suggest(&name.name, &STATEMENT_WORDS))
            .unwrap_or_else(|| "Lines start with a word like say, set, change, if, repeat or define.".to_string());
        Err(self.fail(&format!("I don't understand \"{}\" at the start of a line", name.name), Some(&hint)))
    }

    fn call_args(&mut self, name: &str) -> R<Vec<Expr>> {
        let mut args = vec![self.call_arg(name)?];
        while self.accept("and") {
            args.push(self.call_arg(name)?);
        }
        Ok(args)
    }

    fn call_arg(&mut self, name: &str) -> R<Expr> {
        let start = self.i;
        let node = self.arith()?;
        if matches!(node, Expr::Bin(..)) && !self.wrapped(start, self.i) {
            let text = self.toks[start..self.i].iter().map(Self::show).collect::<Vec<_>>().join(" ");
            self.warnings.push((
                self.lineno,
                format!("\"{} with {}\" gives the whole calculation \"{}\" to {} as its input.", name, text, text, name),
                format!(
                    "Put brackets to show what you mean: \"{} with ({})\". If you wanted to calculate after the call, write \"({} with ...) + ...\". Without brackets this will become an error in a future version.",
                    name, text, name
                ),
            ));
        }
        Ok(node)
    }

    // ---- expressions ---------------------------------------------------------
    pub(crate) fn expr(&mut self) -> R<Expr> {
        let mut left = self.and_()?;
        while self.accept("or") {
            let r = self.and_()?;
            left = Expr::Or(Box::new(left), Box::new(r));
        }
        Ok(left)
    }

    fn and_(&mut self) -> R<Expr> {
        let mut left = self.not_()?;
        while self.accept("and") {
            let r = self.not_()?;
            left = Expr::And(Box::new(left), Box::new(r));
        }
        Ok(left)
    }

    fn not_(&mut self) -> R<Expr> {
        if self.accept("not") {
            let e = self.not_()?;
            return Ok(Expr::Not(Box::new(e)));
        }
        self.cmp()
    }

    fn cmp(&mut self) -> R<Expr> {
        let left = self.arith()?;
        if self.words(&["has", "field"]) && self.peek(2).is_some() {
            self.i += 2;
            let k = self.field_key()?;
            return Ok(Expr::HasField(Box::new(left), Box::new(k)));
        }
        if self.accept("contains") {
            let r = self.arith()?;
            return Ok(Expr::Contains(Box::new(left), Box::new(r)));
        }
        if !self.accept("is") {
            return Ok(left);
        }
        let negate = self.accept("not");
        if self.word("a", 0) && !self.word("of", 2) {
            let kind = match self.peek(1) {
                Some(Tok::Word(k)) if k == "number" => Some(TypeKind::Number),
                Some(Tok::Word(k)) if k == "text" => Some(TypeKind::Text),
                Some(Tok::Word(k)) if k == "list" => Some(TypeKind::List),
                Some(Tok::Word(k)) if k == "record" => Some(TypeKind::Record),
                _ => None,
            };
            if let Some(k) = kind {
                self.i += 2;
                let node = Expr::TypeIs(k, Box::new(left));
                return Ok(if negate { Expr::Not(Box::new(node)) } else { node });
            }
        }
        let op = if self.words(&["less", "than"]) {
            self.i += 2;
            CmpOp::Lt
        } else if self.words(&["greater", "than"]) {
            self.i += 2;
            CmpOp::Gt
        } else if self.words(&["at", "least"]) {
            self.i += 2;
            CmpOp::Ge
        } else if self.words(&["at", "most"]) {
            self.i += 2;
            CmpOp::Le
        } else {
            CmpOp::Eq
        };
        let r = self.arith()?;
        let node = Expr::Cmp(op, Box::new(left), Box::new(r));
        Ok(if negate { Expr::Not(Box::new(node)) } else { node })
    }

    pub(crate) fn arith(&mut self) -> R<Expr> {
        let mut left = self.term()?;
        loop {
            let op = match self.peek(0) {
                Some(Tok::Op('+')) => BinOp::Add,
                Some(Tok::Op('-')) => BinOp::Sub,
                Some(Tok::Word(w)) if w == "plus" => BinOp::Add,
                Some(Tok::Word(w)) if w == "minus" => BinOp::Sub,
                _ => break,
            };
            self.i += 1;
            let r = self.term()?;
            left = Expr::Bin(op, Box::new(left), Box::new(r));
        }
        Ok(left)
    }

    fn term(&mut self) -> R<Expr> {
        let mut left = self.unary()?;
        loop {
            let op;
            match self.peek(0) {
                Some(Tok::Op('*')) => {
                    op = BinOp::Mul;
                    self.i += 1;
                }
                Some(Tok::Op('/')) => {
                    op = BinOp::Div;
                    self.i += 1;
                }
                Some(Tok::Op('%')) => {
                    op = BinOp::Mod;
                    self.i += 1;
                }
                Some(Tok::Word(w)) if w == "times" && self.peek(1).is_some() => {
                    op = BinOp::Mul;
                    self.i += 1;
                }
                _ => {
                    if self.words(&["divided", "by"]) {
                        op = BinOp::Div;
                        self.i += 2;
                    } else if self.words(&["divided", "evenly", "by"]) {
                        op = BinOp::IDiv;
                        self.i += 3;
                    } else if self.word("mod", 0) {
                        op = BinOp::Mod;
                        self.i += 1;
                    } else if self.words(&["to", "the", "power", "of"]) {
                        op = BinOp::Pow;
                        self.i += 4;
                    } else {
                        break;
                    }
                }
            }
            let r = self.unary()?;
            left = Expr::Bin(op, Box::new(left), Box::new(r));
        }
        Ok(left)
    }

    pub(crate) fn unary(&mut self) -> R<Expr> {
        if self.is_op('-', 0) {
            self.i += 1;
            let e = self.unary()?;
            return Ok(Expr::Neg(Box::new(e)));
        }
        self.factor()
    }

    /// would a game / physics / live-page phrase start here? (those are not in the native engine)
    fn special_factor_ahead(&self, w: &str) -> bool {
        let nd = |x: &str| !self.declared.contains(x);
        let pw = |k: usize| match self.peek(k) {
            Some(Tok::Word(x)) => Some(x.as_str()),
            _ => None,
        };
        if w == "key" && nd("key") && matches!(self.peek(1), Some(Tok::Str(_))) {
            return true;
        }
        if w == "mouse" && nd("mouse") && matches!(pw(1), Some("x") | Some("y")) {
            return true;
        }
        if w == "tile" && nd("tile") && (self.word("at", 1) || (self.word("in", 1) && self.word("column", 2))) {
            return true;
        }
        if self.words(&["how", "many", "columns", "in"]) || self.words(&["how", "many", "rows", "in"]) {
            return true;
        }
        if self.words(&["the", "frame", "number"]) || self.words(&["frame", "number"]) || self.words(&["game", "time"]) || self.words(&["the", "game", "time"]) {
            return true;
        }
        if w == "the" {
            if self.word("sprite", 1) && nd("sprite") {
                return true;
            }
            if let Some(a) = pw(1) {
                if (a == "x" || a == "y") && self.word("of", 2) && self.word("the", 3) && self.word("body", 4) {
                    return true;
                }
                if (a == "horizontal" || a == "vertical") && self.word("speed", 2) && self.word("of", 3) && self.word("the", 4) && self.word("body", 5) {
                    return true;
                }
                if a == "body" && nd("body") && matches!(pw(2), Some(n) if !reserved(n)) && (self.words_at(3, &["is", "on", "the", "ground"]) || self.words_at(3, &["is", "falling"]) || self.words_at(3, &["is", "facing", "left"])) {
                    return true;
                }
                if (a == "text" || a == "number") && self.word("in", 2) && !self.declared.contains(a) {
                    return true;
                }
            }
        }
        false
    }

    fn words_at(&self, k: usize, ws: &[&str]) -> bool {
        ws.iter().enumerate().all(|(j, w)| self.word(w, k + j))
    }

    fn factor(&mut self) -> R<Expr> {
        let t = match self.peek(0) {
            None => return Err(self.fail("The line ended too early; I expected a value here", None)),
            Some(t) => t.clone(),
        };
        match &t {
            Tok::Num(v, _) => {
                self.i += 1;
                return Ok(Expr::Lit(v.clone()));
            }
            Tok::Str(_) => {
                self.i += 1;
                return self.string_node(&t);
            }
            Tok::Op(c) => {
                if *c == '(' {
                    self.i += 1;
                    let e = self.expr()?;
                    if !self.is_op(')', 0) {
                        return Err(self.fail("I expected \")\" to close the bracket", None));
                    }
                    self.i += 1;
                    return Ok(e);
                }
                return Err(self.fail(&format!("I expected a value here but found \"{}\"", c), None));
            }
            Tok::Word(_) => {}
        }
        let w = match &t {
            Tok::Word(w) => w.as_str(),
            _ => unreachable!(),
        };
        if (w == "recall" && !self.declared.contains("recall") && self.peek(1).is_some()) || (w == "calculate" && !self.declared.contains("calculate") && self.peek(1).is_some()) {
            return Err(unsupported());
        }
        if matches!(w, "key" | "mouse" | "tile" | "how" | "the" | "frame" | "game") && self.special_factor_ahead(w) {
            return Err(unsupported());
        }
        if w == "yes" || w == "no" {
            self.i += 1;
            return Ok(Expr::Lit(Value::Bool(w == "yes")));
        }
        if w == "nothing" {
            self.i += 1;
            return Ok(Expr::Lit(Value::Nothing));
        }
        if w == "list" && self.word("of", 1) {
            self.i += 2;
            let mut items = vec![self.arith()?];
            while self.is_op(',', 0) {
                self.i += 1;
                items.push(self.arith()?);
            }
            return Ok(Expr::List(items));
        }
        if w == "empty" && self.word("list", 1) {
            self.i += 2;
            return Ok(Expr::List(Vec::new()));
        }
        if w == "empty" && self.word("record", 1) {
            self.i += 2;
            return Ok(Expr::Record(Vec::new()));
        }
        if w == "record" && self.word("with", 1) && !self.declared.contains("record") {
            return self.record_literal();
        }
        if self.field_ahead() {
            self.i += 1;
            let key = self.field_key()?;
            self.expect("of")?;
            let f = self.factor()?;
            return Ok(Expr::Field(Box::new(key), Box::new(f)));
        }
        if w == "item" {
            self.i += 1;
            let idx = self.arith()?;
            self.expect("of")?;
            let f = self.factor()?;
            return Ok(Expr::Item(Box::new(idx), Box::new(f)));
        }
        if (w == "first" || w == "last") && self.value_start(1) {
            if let Some(kind) = self.pair_ahead(&["letters", "items"], "of") {
                self.i += 1;
                let n = self.arith()?;
                self.expect(&kind)?;
                self.expect("of")?;
                let u = self.unary()?;
                return Ok(Expr::Fn(if w == "first" { Builtin::First } else { Builtin::Last }, vec![n, u, lit_text(&kind)]));
            }
        }
        if (w == "letters" || w == "items") && self.value_start(1) && self.ahead("to") && self.ahead("of") {
            self.i += 1;
            let a = self.arith()?;
            self.expect("to")?;
            let b = self.arith()?;
            self.expect("of")?;
            let u = self.unary()?;
            return Ok(Expr::Fn(Builtin::Slice, vec![a, b, u, lit_text(w)]));
        }
        if w == "find" && self.value_start(1) && self.ahead("in") {
            self.i += 1;
            let what = self.arith()?;
            self.expect("in")?;
            let u = self.unary()?;
            return Ok(Expr::Fn(Builtin::Find, vec![what, u]));
        }
        if self.words(&["how", "many", "items", "in"]) {
            self.i += 4;
            let f = self.factor()?;
            return Ok(Expr::Fn(Builtin::Length, vec![f]));
        }
        if self.words(&["random", "number", "from"]) {
            self.i += 3;
            let a = self.arith()?;
            self.expect("to")?;
            let b = self.arith()?;
            return Ok(Expr::Fn(Builtin::Random, vec![a, b]));
        }
        if self.words(&["random", "item", "from"]) {
            self.i += 3;
            let f = self.factor()?;
            return Ok(Expr::Fn(Builtin::Pick, vec![f]));
        }
        for (word, joiner, b) in [("split", "by", Builtin::Split), ("join", "by", Builtin::Join)] {
            if self.word(word, 0) && self.ahead(joiner) {
                self.i += 1;
                let first = self.arith()?;
                self.expect(joiner)?;
                let second = self.arith()?;
                return Ok(Expr::Fn(b, vec![first, second]));
            }
        }
        if self.word("replace", 0) && self.ahead("by") && self.ahead("in") {
            self.i += 1;
            let old = self.arith()?;
            self.expect("by")?;
            let new = self.arith()?;
            self.expect("in")?;
            let text = self.arith()?;
            return Ok(Expr::Fn(Builtin::Replace, vec![old, new, text]));
        }
        for (phrase, b) in PREFIXES.iter() {
            if self.words(phrase) {
                self.i += phrase.len();
                if *b == Builtin::Today || *b == Builtin::Now || *b == Builtin::MouseX || *b == Builtin::MouseY {
                    return Ok(Expr::Fn(*b, Vec::new()));
                }
                if *b == Builtin::Distance {
                    self.example = Some("the distance from \"player\" to \"coin\" in \"world\"".to_string());
                    let a = self.unary()?;
                    self.expect("to")?;
                    let c = self.unary()?;
                    self.expect("in")?;
                    let sc = self.unary()?;
                    return Ok(Expr::Fn(*b, vec![a, c, sc]));
                }
                if matches!(*b, Builtin::ObjX | Builtin::ObjY | Builtin::ObjZ) {
                    self.example = Some("the x of \"player\" in \"world\"".to_string());
                    let a = self.unary()?;
                    self.expect("in")?;
                    let sc = self.unary()?;
                    return Ok(Expr::Fn(*b, vec![a, sc]));
                }
                let arg = self.unary()?;
                if *b == Builtin::Sorted && self.words(&["by", "field"]) {
                    self.i += 2;
                    let k = self.field_key()?;
                    return Ok(Expr::Fn(Builtin::SortBy, vec![arg, k]));
                }
                if *b == Builtin::ReadCsv && self.words(&["as", "rows"]) {
                    self.i += 2;
                    return Ok(Expr::Fn(Builtin::ReadRows, vec![arg]));
                }
                if (*b == Builtin::Round || *b == Builtin::ToText) && self.places_ahead() {
                    self.i += 1;
                    let places = self.unary()?;
                    self.i += 1;
                    return Ok(Expr::Fn(if *b == Builtin::Round { Builtin::RoundTo } else { Builtin::Fixed }, vec![arg, places]));
                }
                return Ok(Expr::Fn(*b, vec![arg]));
            }
        }
        if reserved(w) {
            return Err(self.fail(&format!("I expected a value here but found \"{}\"", w), None));
        }
        if self.word("with", 1) && !(self.design_content && self.prop_word(2)) {
            self.i += 2;
            let args = self.call_args(w)?;
            return Ok(Expr::Call(VarRef::new(w), args));
        }
        self.i += 1;
        Ok(Expr::Var(VarRef::new(w)))
    }

    fn record_literal(&mut self) -> R<Expr> {
        self.i += 2;
        let mut pairs: Vec<(Rc<str>, Expr)> = Vec::new();
        loop {
            let w = match self.peek(0) {
                Some(Tok::Word(w)) if w != "and" => w.clone(),
                _ => return Err(self.fail("I expected the name of a field here", Some("Example: record with name \"Ann\" and age 30"))),
            };
            if pairs.iter().any(|(k, _)| **k == *w) {
                return Err(self.fail(&format!("The field \"{}\" is written twice in this record", w), None));
            }
            self.i += 1;
            let e = self.arith()?;
            pairs.push((Rc::from(w.as_str()), e));
            if !self.accept("and") {
                break;
            }
        }
        Ok(Expr::Record(pairs))
    }

    fn string_node(&mut self, t: &Tok) -> R<Expr> {
        let pieces = match t {
            Tok::Str(p) => p,
            _ => unreachable!(),
        };
        let mut parts: Vec<StrPart> = Vec::new();
        for p in pieces {
            match p {
                StrPiece::Text(s) => parts.push(StrPart::Text(s.clone())),
                StrPiece::Expr(val) => {
                    let toks = tokenize(val, self.lineno, None)?;
                    if toks.is_empty() {
                        return Err(self.fail("This text has an empty { } in it", Some("Put a name or calculation inside, like \"Hello {name}\".")));
                    }
                    let saved_toks = std::mem::replace(&mut self.toks, Rc::new(toks));
                    let saved_i = std::mem::replace(&mut self.i, 0);
                    let saved_ex = self.example.take();
                    let saved_dc = std::mem::replace(&mut self.design_content, false);
                    let e = self.expr();
                    self.design_content = saved_dc;
                    let e = e?;
                    if self.peek(0).is_some() {
                        let msg = format!("I didn't understand \"{}\" inside the text", val);
                        return Err(self.fail(&msg, Some("Inside { } write a name or a calculation, like {age + 1}.")));
                    }
                    self.toks = saved_toks;
                    self.i = saved_i;
                    self.example = saved_ex;
                    parts.push(StrPart::Expr(e));
                }
            }
        }
        if parts.iter().all(|p| matches!(p, StrPart::Text(_))) {
            let mut s = String::new();
            for p in &parts {
                if let StrPart::Text(t) = p {
                    s.push_str(t);
                }
            }
            return Ok(Expr::Lit(Value::text(s)));
        }
        Ok(Expr::Str(parts))
    }
}
