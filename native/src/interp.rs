//! The interpreter. Variables are numbered slots (see resolve.rs): a function call pushes its slots on one
//! shared stack, so a call allocates nothing, and no name is ever looked up while the program runs.
use crate::ast::*;
use crate::errors::{suggest, Err, HlError};
use crate::hints;
use crate::num::{self, NumErr};
use crate::value::*;
use std::io::{BufRead, Write};
use std::rc::Rc;

pub type R<T> = Result<T, Err>;

pub const MAX_DEPTH: usize = 1000;
pub const MAX_TEXT: usize = 50_000_000;
pub const MAX_ITEMS: usize = 10_000_000;
pub const MAX_OUTPUT: u64 = 20_000_000;

#[derive(Clone, Copy, PartialEq, Eq)]
pub enum Flow {
    Next,
    Stop,
    Skip,
    Return,
}

#[derive(Clone, Copy)]
pub enum Loc {
    L(usize),
    G(usize),
}

#[derive(Clone, Copy)]
pub enum Step {
    Index(usize),
    Field(usize),
}

pub struct Interp {
    pub globals: Vec<Value>,
    pub gnames: Vec<Rc<str>>,
    pub stack: Vec<Value>,
    pub base: usize,
    pub cur: Option<Rc<FuncDef>>,
    pub line: u32,
    pub depth: usize,
    pub modules: u8,
    pub out: Vec<u8>,
    pub printed: u64,
    pub max_output: u64,
    pub ret: Value,
    pub nothing_from: Vec<(Rc<str>, Rc<str>, u32)>,
    pub rng: u64,
    pub source_lines: Vec<String>,
    pub stdin: std::io::BufReader<std::io::Stdin>,
    /// the pages shown so far, newest last
    pub designs: Vec<crate::page::Node>,
    /// the page and the boxes being built right now
    pub design_stack: Vec<crate::page::Node>,
    pub design_names: std::collections::HashSet<String>,
    pub design_count: usize,
    pub scenes: std::collections::HashMap<String, crate::scene3d::Scene>,
    /// the keys held down right now (lowercase names), while a window is open
    pub keys: std::collections::HashSet<String>,
    /// where the mouse is in the window (pixels)
    pub mouse: (f64, f64),
}

pub fn pl(n: usize) -> &'static str {
    if n == 1 {
        ""
    } else {
        "s"
    }
}

fn commas(n: usize) -> String {
    let s = n.to_string();
    let mut out = String::new();
    for (i, c) in s.chars().enumerate() {
        if i > 0 && (s.len() - i) % 3 == 0 {
            out.push(',');
        }
        out.push(c);
    }
    out
}

impl Interp {
    pub fn new(gnames: Vec<Rc<str>>, source_lines: Vec<String>) -> Interp {
        let seed = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_nanos() as u64).unwrap_or(88172645463325252) ^ (std::process::id() as u64).wrapping_mul(0x9E3779B97F4A7C15);
        Interp {
            globals: vec![Value::Unset; gnames.len()],
            gnames,
            stack: Vec::with_capacity(1 << 16),
            base: 0,
            cur: None,
            line: 0,
            depth: 0,
            modules: 0,
            out: Vec::with_capacity(1 << 16),
            printed: 0,
            max_output: MAX_OUTPUT,
            ret: Value::Nothing,
            nothing_from: Vec::new(),
            rng: seed | 1,
            source_lines,
            stdin: std::io::BufReader::new(std::io::stdin()),
            designs: Vec::new(),
            design_stack: Vec::new(),
            design_names: std::collections::HashSet::new(),
            design_count: 0,
            scenes: std::collections::HashMap::new(),
            keys: std::collections::HashSet::new(),
            mouse: (0.0, 0.0),
        }
    }

    pub fn flush(&mut self) {
        if !self.out.is_empty() {
            let so = std::io::stdout();
            let mut h = so.lock();
            let _ = h.write_all(&self.out);
            let _ = h.flush();
            self.out.clear();
        }
    }

    pub fn err(&self, msg: impl Into<String>, hint: Option<&str>) -> Err {
        HlError::new(msg, Some(self.line as usize), hint.map(|h| h.to_string()))
    }

    fn big(&self) -> Err {
        self.err("That number is too big for me to work with.", None)
    }

    pub fn num_err(&self, _e: NumErr) -> Err {
        self.big()
    }

    // ---- running ---------------------------------------------------------
    pub fn run(&mut self, stmts: &[Stmt]) -> Result<(), Err> {
        match self.exec_block(stmts) {
            Ok(_) => Ok(()),
            Err(mut e) => {
                if e.exit {
                    return Ok(());
                }
                self.explain_nothing(&mut e);
                Err(e)
            }
        }
    }

    fn explain_nothing(&self, e: &mut HlError) {
        let line = match e.line {
            Some(l) if l >= 1 && l <= self.source_lines.len() && e.message.contains("nothing") => l,
            _ => return,
        };
        let text = &self.source_lines[line - 1];
        let mut words: Vec<String> = Vec::new();
        let mut cur = String::new();
        for c in text.chars() {
            if c.is_alphanumeric() || c == '_' {
                cur.push(c);
            } else if !cur.is_empty() {
                words.push(std::mem::take(&mut cur));
            }
        }
        if !cur.is_empty() {
            words.push(cur);
        }
        let notes: Vec<String> = self
            .nothing_from
            .iter()
            .filter(|(n, _, _)| words.iter().any(|w| **w == **n))
            .map(|(n, f, l)| format!("\"{}\" is nothing because \"{}\" finished without giving back a value (line {}).", n, f, l))
            .collect();
        if !notes.is_empty() {
            let joined = notes.join("\n");
            e.hint = Some(match &e.hint {
                Some(h) => format!("{}\n{}", h, joined),
                None => joined,
            });
        }
    }

    // ---- output --------------------------------------------------------
    #[inline]
    fn emit(&mut self, s: &str) -> R<()> {
        self.printed += if s.is_ascii() { s.len() } else { s.chars().count() } as u64;
        if self.max_output != 0 && self.printed > self.max_output {
            return Err(self.err(
                format!("The program printed more than {} letters, so I stopped it.", commas(self.max_output as usize)),
                Some("Check that every \"repeat while\" loop can end. (hl run --max-output LETTERS changes this; 0 means no limit.)"),
            ));
        }
        self.out.extend_from_slice(s.as_bytes());
        if self.out.len() > (1 << 16) {
            self.flush();
        }
        Ok(())
    }

    // ---- variables -----------------------------------------------------
    #[inline(always)]
    pub fn find(&self, v: &VarRef) -> Option<Loc> {
        if v.local != NONE {
            let i = self.base + v.local as usize;
            if !self.stack[i].is_unset() {
                return Some(Loc::L(i));
            }
        }
        if v.global != NONE {
            let g = v.global as usize;
            if !self.globals[g].is_unset() {
                return Some(Loc::G(g));
            }
        }
        None
    }

    #[inline(always)]
    pub fn at(&self, l: Loc) -> &Value {
        match l {
            Loc::L(i) => &self.stack[i],
            Loc::G(g) => &self.globals[g],
        }
    }

    #[inline(always)]
    pub fn at_mut(&mut self, l: Loc) -> &mut Value {
        match l {
            Loc::L(i) => &mut self.stack[i],
            Loc::G(g) => &mut self.globals[g],
        }
    }

    #[inline(always)]
    fn assign(&mut self, v: &VarRef, val: Value) {
        if v.local != NONE {
            let i = self.base + v.local as usize;
            self.stack[i] = val;
        } else if v.global != NONE {
            self.globals[v.global as usize] = val;
        }
    }

    fn defined_names(&self) -> Vec<String> {
        let mut v: Vec<String> = Vec::new();
        if let Some(f) = &self.cur {
            for (i, n) in f.local_names.iter().enumerate() {
                if !self.stack[self.base + i].is_unset() {
                    v.push(n.to_string());
                }
            }
        }
        for (i, n) in self.gnames.iter().enumerate() {
            if !self.globals[i].is_unset() {
                v.push(n.to_string());
            }
        }
        v
    }

    pub fn unknown(&self, name: &str, creating: bool, command: bool) -> Err {
        let mut cands = self.defined_names();
        if command {
            cands.extend(crate::parser::STATEMENT_WORDS.iter().map(|s| s.to_string()));
        }
        let mut hint = suggest(name, &cands);
        if creating {
            let extra = format!("To make a new variable, use: set {} to ...", name);
            hint = Some(match hint {
                Some(h) => format!("{} {}", h, extra),
                None => extra,
            });
        } else if hint.is_none() {
            hint = Some(hints::for_word(name).unwrap_or_else(|| format!("Create it first with: set {} to ...", name)));
        }
        self.err(format!("I don't know \"{}\".", name), hint.as_deref())
    }

    fn target(&self, v: &VarRef) -> R<Loc> {
        self.find(v).ok_or_else(|| self.unknown(&v.name, true, false))
    }

    fn note_nothing(&mut self, name: &Rc<str>, node: &Expr, val: &Value, line: u32) {
        if !matches!(val, Value::Nothing) {
            self.nothing_from.retain(|(n, _, _)| n != name);
        } else {
            let fname = match node {
                Expr::Call(v, _) | Expr::Var(v) => Some(v),
                _ => None,
            };
            if let Some(f) = fname {
                if let Some(l) = self.find(f) {
                    if matches!(self.at(l), Value::Func(_)) {
                        self.nothing_from.retain(|(n, _, _)| n != name);
                        self.nothing_from.push((name.clone(), f.name.clone(), line));
                    }
                }
            }
        }
    }

    // ---- statements ----------------------------------------------------
    pub fn exec_block(&mut self, stmts: &[Stmt]) -> R<Flow> {
        for s in stmts {
            self.line = s.line;
            let f = self.exec(s)?;
            if f != Flow::Next {
                return Ok(f);
            }
        }
        Ok(Flow::Next)
    }

    fn exec(&mut self, s: &Stmt) -> R<Flow> {
        match &s.kind {
            Kind::Page(p) => return self.x_page(p),
            Kind::Scene(sc) => return self.x_scene(sc),
            Kind::Window(w) => return self.x_window(w),
            Kind::Put(p) => return self.x_put(p),
            Kind::Say(e) => {
                let v = self.eval(e)?;
                match &v {
                    Value::Text(t) => {
                        self.emit(t)?;
                    }
                    _ => {
                        let t = fmt(&v);
                        self.emit(&t)?;
                    }
                }
                self.emit("\n")?;
            }
            Kind::Set(v, e) => {
                let val = self.eval(e)?;
                let nothing = matches!(val, Value::Nothing);
                if nothing || !self.nothing_from.is_empty() {
                    let name = v.name.clone();
                    let copy = val.clone();
                    self.assign(v, val);
                    self.note_nothing(&name, e, &copy, s.line);
                } else {
                    self.assign(v, val);
                }
            }
            Kind::Change(v, e) => {
                let loc = self.target(v)?;
                let val = self.eval(e)?;
                let loc = self.find(v).unwrap_or(loc);
                let nothing = matches!(val, Value::Nothing);
                if nothing || !self.nothing_from.is_empty() {
                    let copy = val.clone();
                    *self.at_mut(loc) = val;
                    let name = v.name.clone();
                    self.note_nothing(&name, e, &copy, s.line);
                } else {
                    *self.at_mut(loc) = val;
                }
            }
            Kind::SetField(p, k, e) => {
                let (loc, steps) = self.record_at(p)?;
                let key = self.key_of(k)?;
                let val = self.eval(e)?;
                self.field_set(loc, &steps, key, val, false, p)?;
            }
            Kind::ChangeField(p, k, e) => {
                let (loc, steps) = self.record_at(p)?;
                let key = self.key_of(k)?;
                if let Some(Value::Record(r)) = self.read_path(loc, &steps) {
                    if !r.iter().any(|(n, _)| **n == *key) {
                        let keys: Vec<String> = r.iter().map(|(n, _)| n.to_string()).collect();
                        return Err(self.no_field(&key, &keys, &self.place_text(p), true));
                    }
                }
                let val = self.eval(e)?;
                self.field_set(loc, &steps, key, val, true, p)?;
            }
            Kind::ChangeItem(p, idx, e) => {
                let (loc, steps) = self.locate(p)?;
                match self.read_path(loc, &steps) {
                    Some(Value::List(_)) => {}
                    Some(other) => {
                        let d = desc(other);
                        return Err(self.err(format!("\"{}\" is {}, not a list.", self.place_text(p), d), None));
                    }
                    None => return Err(self.err("That place no longer exists.", None)),
                }
                let iv = self.eval(idx)?;
                let n = self.list_len(loc, &steps);
                let i = self.index(&iv, n)?;
                let val = self.eval(e)?;
                match self.mut_path(loc, &steps) {
                    Some(Value::List(rc)) => {
                        let l = Rc::make_mut(rc);
                        if i < l.len() {
                            l[i] = val;
                        }
                    }
                    _ => {}
                }
            }
            Kind::Add(e, p) => {
                if let Place::Var(v) = p {
                    let loc = self.target(v)?;
                    if let Some(b) = self.peek_int(e) {
                        if let Value::Int(a) = self.at(loc) {
                            if let Some(r) = a.checked_add(b) {
                                *self.at_mut(loc) = Value::Int(r);
                                return Ok(Flow::Next);
                            }
                        }
                    }
                    let val = self.eval(e)?;
                    self.add_to(loc, &[], val, &v.name)?;
                } else {
                    let val = self.eval(e)?;
                    let (loc, steps) = self.locate(p)?;
                    let name = self.place_text(p);
                    self.add_to(loc, &steps, val, &name)?;
                }
            }
            Kind::Subtract(e, p) => {
                let (loc, steps, name, val): (Loc, Vec<Step>, std::borrow::Cow<str>, Value) = if let Place::Var(v) = p {
                    let loc = self.target(v)?;
                    let val = self.eval(e)?;
                    (loc, Vec::new(), std::borrow::Cow::Borrowed(&*v.name), val)
                } else {
                    let val = self.eval(e)?;
                    let (loc, steps) = self.locate(p)?;
                    (loc, steps, std::borrow::Cow::Owned(self.place_text(p)), val)
                };
                let cur = match self.read_path(loc, &steps) {
                    Some(c) => c.clone(),
                    None => return Err(self.err("That place no longer exists.", None)),
                };
                if !(cur.is_num() && val.is_num()) {
                    return Err(self.err(format!("You can't subtract {} from \"{}\", which holds {}.", desc(&val), name, desc(&cur)), Some("Only numbers can be subtracted.")));
                }
                let r = num::sub(&cur, &val).map_err(|e| self.num_err(e))?;
                if let Some(slot) = self.mut_path(loc, &steps) {
                    *slot = r;
                }
            }
            Kind::Remove(e, p) => {
                let (loc, steps, name, val) = if let Place::Var(v) = p {
                    let loc = self.target(v)?;
                    let val = self.eval(e)?;
                    (loc, Vec::new(), v.name.to_string(), val)
                } else {
                    let val = self.eval(e)?;
                    let (loc, steps) = self.locate(p)?;
                    (loc, steps, self.place_text(p), val)
                };
                let pos = match self.read_path(loc, &steps) {
                    Some(Value::List(l)) => l.iter().position(|x| hl_eq(x, &val)),
                    Some(other) => return Err(self.err(format!("\"{}\" is {}, not a list.", name, desc(other)), None)),
                    None => return Err(self.err("That place no longer exists.", None)),
                };
                match pos {
                    Some(i) => {
                        if let Some(Value::List(rc)) = self.mut_path(loc, &steps) {
                            Rc::make_mut(rc).remove(i);
                        }
                    }
                    None => return Err(self.err(format!("{} isn't in the list \"{}\".", fmt(&val), name), None)),
                }
            }
            Kind::RemoveAt(idx, p) => {
                let (loc, steps) = self.locate(p)?;
                match self.read_path(loc, &steps) {
                    Some(Value::List(_)) => {}
                    Some(other) => {
                        let d = desc(other);
                        return Err(self.err(format!("\"{}\" is {}, not a list.", self.place_text(p), d), None));
                    }
                    None => return Err(self.err("That place no longer exists.", None)),
                }
                let iv = self.eval(idx)?;
                let n = self.list_len(loc, &steps);
                let i = self.index(&iv, n)?;
                if let Some(Value::List(rc)) = self.mut_path(loc, &steps) {
                    let l = Rc::make_mut(rc);
                    if i < l.len() {
                        l.remove(i);
                    }
                }
            }
            Kind::Append(e, path) | Kind::Write(e, path) => {
                let is_append = matches!(s.kind, Kind::Append(..));
                self.require(MOD_FILES)?;
                let text = self.eval(e)?;
                let p = self.eval(path)?;
                self.write_file(&p, &fmt(&text), is_append)?;
            }
            Kind::WriteCsv(e, path) => {
                self.require(MOD_FILES)?;
                let rows = self.eval(e)?;
                let p = self.eval(path)?;
                self.write_csv(&rows, &p)?;
            }
            Kind::Ask { numeric, prompt, var } => {
                let pv = self.eval(prompt)?;
                let mut text = fmt(&pv);
                text.push(' ');
                loop {
                    self.out.extend_from_slice(text.as_bytes());
                    self.flush();
                    let mut raw = String::new();
                    let n = self.stdin.read_line(&mut raw).unwrap_or(0);
                    if n == 0 {
                        return Err(self.err("The program asked a question, but there was no answer to read.", None));
                    }
                    if raw.ends_with('\n') {
                        raw.pop();
                    }
                    if raw.ends_with('\r') {
                        raw.pop();
                    }
                    if !*numeric {
                        self.assign(var, Value::text(raw));
                        break;
                    }
                    if let Some(v) = num::parse_text(&raw) {
                        self.assign(var, v);
                        break;
                    }
                    let msg = format!("\"{}\" isn't a number. Please type a number.\n", crate::errors::py_strip(&raw));
                    self.emit(&msg)?;
                }
            }
            Kind::If(branches, els) => {
                for (cond, body) in branches {
                    self.line = s.line;
                    if self.eval_bool(cond)? {
                        return self.exec_block(body);
                    }
                }
                if let Some(b) = els {
                    return self.exec_block(b);
                }
            }
            Kind::While(cond, body) => loop {
                self.line = s.line;
                if !self.eval_bool(cond)? {
                    break;
                }
                match self.exec_block(body)? {
                    Flow::Stop => break,
                    Flow::Return => return Ok(Flow::Return),
                    _ => {}
                }
            },
            Kind::Times(n, body) => {
                let nv = self.eval(n)?;
                let count: u64 = match &nv {
                    Value::Int(i) if *i >= 0 => *i as u64,
                    Value::Big(b) if !b.is_neg() => u64::MAX,
                    _ => return Err(self.err(format!("\"repeat\" needs a whole number of times (0 or more), but got {}.", show(&nv)), None)),
                };
                let mut k = 0u64;
                while k < count {
                    k += 1;
                    match self.exec_block(body)? {
                        Flow::Stop => break,
                        Flow::Return => return Ok(Flow::Return),
                        _ => {}
                    }
                }
            }
            Kind::For(var, seq, body) => {
                match seq {
                    Seq::Range(a, b) => {
                        let av = self.eval(a)?;
                        let bv = self.eval(b)?;
                        let mut ends = [0i64; 2];
                        for (k, v) in [&av, &bv].iter().enumerate() {
                            match v {
                                Value::Int(i) => ends[k] = *i,
                                _ => {
                                    return Err(self.err(
                                        format!("\"for each ... from A to B\" needs whole numbers, but got {}.", show(v)),
                                        Some("Example: for each number from 1 to 10"),
                                    ))
                                }
                            }
                        }
                        let (lo, hi) = (ends[0], ends[1]);
                        if (hi as i128) - (lo as i128) + 1 > MAX_ITEMS as i128 {
                            return Err(self.err(format!("That is more than {} numbers to go through.", MAX_ITEMS), None));
                        }
                        let mut i = lo;
                        while i <= hi {
                            self.assign(var, Value::Int(i));
                            match self.exec_block(body)? {
                                Flow::Stop => break,
                                Flow::Return => return Ok(Flow::Return),
                                _ => {}
                            }
                            if i == i64::MAX {
                                break;
                            }
                            i += 1;
                        }
                    }
                    Seq::Expr(e) => {
                        let sv = self.eval(e)?;
                        match sv {
                            Value::List(l) => {
                                for item in l.iter() {
                                    self.assign(var, item.clone());
                                    match self.exec_block(body)? {
                                        Flow::Stop => break,
                                        Flow::Return => return Ok(Flow::Return),
                                        _ => {}
                                    }
                                }
                            }
                            Value::Text(t) => {
                                for c in t.chars() {
                                    self.assign(var, Value::text(c.to_string()));
                                    match self.exec_block(body)? {
                                        Flow::Stop => break,
                                        Flow::Return => return Ok(Flow::Return),
                                        _ => {}
                                    }
                                }
                            }
                            other => {
                                return Err(self.err(format!("\"for each\" needs a list or text to go through, but got {}.", desc(&other)), None));
                            }
                        }
                    }
                }
            }
            Kind::Define(def, slot) => {
                if *slot != NONE {
                    self.globals[*slot as usize] = Value::Func(Rc::new(FuncObj { def: def.clone(), parent: NO_FRAME }));
                }
            }
            Kind::Give(e) => {
                self.ret = match e {
                    Some(e) => self.eval(e)?,
                    None => Value::Nothing,
                };
                return Ok(Flow::Return);
            }
            Kind::Stop => return Ok(Flow::Stop),
            Kind::Skip => return Ok(Flow::Skip),
            Kind::Exit => {
                let mut e = HlError::new("", None, None);
                e.exit = true;
                return Err(e);
            }
            Kind::Use(bit) => self.modules |= bit,
            Kind::Fail(e) => {
                let m = self.eval(e)?;
                match m {
                    Value::Text(t) => {
                        let mut err = HlError::new(t.as_str(), Some(self.line as usize), None);
                        err.own = true;
                        return Err(err);
                    }
                    other => {
                        return Err(self.err(format!("\"fail with\" needs a message in text, but got {}.", desc(&other)), Some("Example: fail with \"That is not allowed\"")));
                    }
                }
            }
            Kind::Try(body, fail_body, vars) => {
                let (slen, sbase, sdepth) = (self.stack.len(), self.base, self.depth);
                let scur = self.cur.clone();
                match self.exec_block(body) {
                    Ok(f) => return Ok(f),
                    Err(e) => {
                        if e.exit || e.unsupported {
                            return Err(e);
                        }
                        self.stack.truncate(slen);
                        self.base = sbase;
                        self.depth = sdepth;
                        self.cur = scur;
                        self.assign(&vars[0], Value::text(e.message.clone()));
                        self.assign(&vars[1], Value::Int(e.line.unwrap_or(0) as i64));
                        self.assign(&vars[2], Value::text(if e.own { "fail" } else { "error" }));
                        self.line = s.line;
                        return self.exec_block(fail_body);
                    }
                }
            }
            Kind::CallStmt(v, args) => {
                if args.is_empty() {
                    if let Some(l) = self.find(v) {
                        if !matches!(self.at(l), Value::Func(_)) {
                            return Err(self.err(format!("\"{}\" on its own doesn't do anything.", v.name), Some(&format!("To show it, write: say {}", v.name))));
                        }
                    }
                }
                self.call(v, args)?;
            }
        }
        Ok(Flow::Next)
    }

    fn add_to(&mut self, loc: Loc, steps: &[Step], val: Value, name: &str) -> R<()> {
        // fast path: whole numbers
        if let (Some(Value::Int(a)), Value::Int(b)) = (self.read_path(loc, steps), &val) {
            if let Some(r) = a.checked_add(*b) {
                if let Some(slot) = self.mut_path(loc, steps) {
                    *slot = Value::Int(r);
                }
                return Ok(());
            }
        }
        let kind = match self.read_path(loc, steps) {
            Some(Value::List(_)) => 0,
            Some(c) if c.is_num() && val.is_num() => 1,
            Some(Value::Text(_)) if matches!(val, Value::Text(_)) => 2,
            Some(c) => {
                return Err(self.err(
                    format!("You can't add {} to \"{}\", which holds {}.", desc(&val), name, desc(c)),
                    Some("Numbers add to numbers, text to text, and anything can be added to a list."),
                ))
            }
            None => return Err(self.err("That place no longer exists.", None)),
        };
        match kind {
            0 => {
                if let Some(Value::List(rc)) = self.mut_path(loc, steps) {
                    Rc::make_mut(rc).push(val);
                }
            }
            1 => {
                let cur = self.read_path(loc, steps).unwrap().clone();
                let r = num::add(&cur, &val).map_err(|e| self.num_err(e))?;
                if let Some(slot) = self.mut_path(loc, steps) {
                    *slot = r;
                }
            }
            _ => {
                let add = match &val {
                    Value::Text(t) => t.clone(),
                    _ => unreachable!(),
                };
                let cur_len = match self.read_path(loc, steps) {
                    Some(Value::Text(t)) => t.len(),
                    _ => 0,
                };
                if cur_len + add.len() > MAX_TEXT && char_len(&add) + cur_len > MAX_TEXT {
                    return Err(self.too_long("text", MAX_TEXT));
                }
                if let Some(Value::Text(rc)) = self.mut_path(loc, steps) {
                    Rc::make_mut(rc).push_str(&add);
                }
            }
        }
        Ok(())
    }

    // ---- places --------------------------------------------------------------
    pub fn place_text(&self, p: &Place) -> String {
        match p {
            Place::Var(v) => v.name.to_string(),
            Place::Field(k, inner) => {
                let key = match &**k {
                    Expr::Lit(Value::Text(t)) => t.to_string(),
                    Expr::Var(v) => v.name.to_string(),
                    _ => "...".to_string(),
                };
                format!("field {} of {}", key, self.place_text(inner))
            }
            Place::Item(idx, inner) => {
                let n = match &**idx {
                    Expr::Lit(v) => format!("item {}", fmt(v)),
                    Expr::Var(v) => format!("item {}", v.name),
                    _ => "an item".to_string(),
                };
                format!("{} of {}", n, self.place_text(inner))
            }
        }
    }

    pub fn read_path(&self, loc: Loc, steps: &[Step]) -> Option<&Value> {
        let mut v = self.at(loc);
        for st in steps {
            v = match (v, st) {
                (Value::List(l), Step::Index(i)) => l.get(*i)?,
                (Value::Record(r), Step::Field(i)) => &r.get(*i)?.1,
                _ => return None,
            };
        }
        Some(v)
    }

    pub fn mut_path(&mut self, loc: Loc, steps: &[Step]) -> Option<&mut Value> {
        let mut v = match loc {
            Loc::L(i) => &mut self.stack[i],
            Loc::G(g) => &mut self.globals[g],
        };
        for st in steps {
            v = match (v, st) {
                (Value::List(l), Step::Index(i)) => Rc::make_mut(l).get_mut(*i)?,
                (Value::Record(r), Step::Field(i)) => &mut Rc::make_mut(r).get_mut(*i)?.1,
                _ => return None,
            };
        }
        Some(v)
    }

    fn list_len(&self, loc: Loc, steps: &[Step]) -> usize {
        match self.read_path(loc, steps) {
            Some(Value::List(l)) => l.len(),
            _ => 0,
        }
    }

    /// Where does a place live? Gives the variable and the way down to it.
    fn locate(&mut self, p: &Place) -> R<(Loc, Vec<Step>)> {
        match p {
            Place::Var(v) => Ok((self.target(v)?, Vec::new())),
            Place::Item(idx, inner) => {
                let (loc, mut steps) = self.locate(inner)?;
                match self.read_path(loc, &steps) {
                    Some(Value::List(_)) => {}
                    Some(other) => {
                        let d = desc(other);
                        return Err(self.err(format!("\"{}\" is {}, not a list.", self.place_text(inner), d), None));
                    }
                    None => return Err(self.err("That place no longer exists.", None)),
                }
                let iv = self.eval(idx)?;
                let n = self.list_len(loc, &steps);
                let i = self.index(&iv, n)?;
                steps.push(Step::Index(i));
                Ok((loc, steps))
            }
            Place::Field(key, inner) => {
                let (loc, mut steps) = self.locate(inner)?;
                match self.read_path(loc, &steps) {
                    Some(Value::Record(_)) => {}
                    Some(other) => {
                        let d = desc(other);
                        return Err(self.err(format!("\"{}\" is {}, not a record.", self.place_text(inner), d), None));
                    }
                    None => return Err(self.err("That place no longer exists.", None)),
                }
                let k = self.key_of(key)?;
                let found = match self.read_path(loc, &steps) {
                    Some(Value::Record(r)) => {
                        let pos = r.iter().position(|(n, _)| **n == *k);
                        if pos.is_none() {
                            let keys: Vec<String> = r.iter().map(|(n, _)| n.to_string()).collect();
                            return Err(self.no_field(&k, &keys, &self.place_text(inner), false));
                        }
                        pos.unwrap()
                    }
                    _ => 0,
                };
                steps.push(Step::Field(found));
                Ok((loc, steps))
            }
        }
    }

    /// the record a place holds (for set/change field)
    fn record_at(&mut self, p: &Place) -> R<(Loc, Vec<Step>)> {
        let (loc, steps) = self.locate(p)?;
        match self.read_path(loc, &steps) {
            Some(Value::Record(_)) => Ok((loc, steps)),
            Some(other) => {
                let d = desc(other);
                Err(self.err(
                    format!("\"{}\" is {}, not a record.", self.place_text(p), d),
                    Some("To make a record, write: set person to record with name \"Ann\" and age 30"),
                ))
            }
            None => Err(self.err("That place no longer exists.", None)),
        }
    }

    fn field_set(&mut self, loc: Loc, steps: &[Step], key: Rc<str>, val: Value, _must_exist: bool, _p: &Place) -> R<()> {
        if let Some(Value::Record(rc)) = self.mut_path(loc, steps) {
            let r = Rc::make_mut(rc);
            if let Some(slot) = r.iter_mut().find(|(n, _)| **n == *key) {
                slot.1 = val;
            } else {
                r.push((key, val));
            }
        }
        Ok(())
    }

    fn key_of(&mut self, e: &Expr) -> R<Rc<str>> {
        let k = self.eval(e)?;
        match k {
            Value::Text(t) => Ok(Rc::from(t.as_str())),
            other => Err(self.err(format!("A field name must be text, but got {}.", desc(&other)), None)),
        }
    }

    pub fn no_field(&self, key: &str, rec_keys: &[String], name: &str, can_add: bool) -> Err {
        let mut hint = suggest(key, rec_keys).unwrap_or_else(|| {
            if rec_keys.is_empty() {
                "It has no fields yet.".to_string()
            } else {
                format!("It has: {}.", rec_keys.join(", "))
            }
        });
        if can_add {
            hint.push_str(&format!("  To add a new field, write: set field {} of {} to ...", key, name));
        }
        let shown = if name.starts_with("this") || name.starts_with("one") { name.to_string() } else { format!("\"{}\"", name) };
        self.err(format!("{} has no field called \"{}\".", shown, key), Some(&hint))
    }

    pub fn index(&self, idx: &Value, n: usize) -> R<usize> {
        match idx {
            Value::Int(i) => {
                if *i < 1 || (*i as u64) > n as u64 {
                    return Err(self.err(
                        format!("You asked for item {}, but there {} only {} {}.", i, if n == 1 { "is" } else { "are" }, n, if n == 1 { "item" } else { "items" }),
                        Some("Item numbers start at 1."),
                    ));
                }
                Ok((*i - 1) as usize)
            }
            Value::Big(_) => Err(self.err(
                format!("You asked for item {}, but there {} only {} {}.", fmt(idx), if n == 1 { "is" } else { "are" }, n, if n == 1 { "item" } else { "items" }),
                Some("Item numbers start at 1."),
            )),
            _ => Err(self.err(format!("An item number must be a whole number, but got {}.", fmt(idx)), None)),
        }
    }

    pub fn too_long(&self, what: &str, limit: usize) -> Err {
        let unit = if what == "text" { "letters" } else { "items" };
        self.err(
            format!("That {} would have more than {} {}, which is more than HumanLang allows.", what, commas(limit), unit),
            Some("Check for a loop or a calculation that keeps making it bigger."),
        )
    }

    pub fn require(&self, module: u8) -> R<()> {
        if self.modules & module == 0 {
            let m = module_name(module);
            return Err(self.err(format!("This needs the \"{}\" module.", m), Some(&format!("Write \"use {}\" near the top of your program.", m))));
        }
        Ok(())
    }

    // ---- expressions -------------------------------------------------------
    pub fn truth(&self, v: &Value) -> R<bool> {
        match v {
            Value::Bool(b) => Ok(*b),
            _ => {
                let mut hint = String::from("Use a comparison such as \"is\", \"is greater than\" or \"is at least\".");
                if v.is_num() {
                    hint.push_str(" To ask whether a number is anything but zero, write: if x is not 0");
                }
                Err(self.err(format!("I expected yes or no here, but got {}.", desc(v)), Some(&hint)))
            }
        }
    }

    /// A whole number that can be read in place (a number written in the program, or a variable holding one):
    /// no copy, no checks. The hot loops live on this.
    #[inline(always)]
    fn peek_int(&self, e: &Expr) -> Option<i64> {
        match e {
            Expr::Lit(Value::Int(i)) => Some(*i),
            Expr::Var(v) => {
                if v.local != NONE {
                    if let Value::Int(i) = &self.stack[self.base + v.local as usize] {
                        return Some(*i);
                    }
                }
                if v.global != NONE && v.local == NONE {
                    if let Value::Int(i) = &self.globals[v.global as usize] {
                        return Some(*i);
                    }
                }
                None
            }
            _ => None,
        }
    }

    pub fn eval_bool(&mut self, e: &Expr) -> R<bool> {
        match e {
            Expr::Cmp(op, a, b) => {
                if let (Some(p), Some(q)) = (self.peek_int(a), self.peek_int(b)) {
                    return Ok(match op {
                        CmpOp::Eq => p == q,
                        CmpOp::Lt => p < q,
                        CmpOp::Gt => p > q,
                        CmpOp::Ge => p >= q,
                        CmpOp::Le => p <= q,
                    });
                }
                let x = self.eval(a)?;
                let y = self.eval(b)?;
                if let (Value::Int(p), Value::Int(q)) = (&x, &y) {
                    return Ok(match op {
                        CmpOp::Eq => p == q,
                        CmpOp::Lt => p < q,
                        CmpOp::Gt => p > q,
                        CmpOp::Ge => p >= q,
                        CmpOp::Le => p <= q,
                    });
                }
                self.cmp_values(*op, &x, &y)
            }
            Expr::And(a, b) => {
                if !self.eval_bool(a)? {
                    return Ok(false);
                }
                self.eval_bool(b)
            }
            Expr::Or(a, b) => {
                if self.eval_bool(a)? {
                    return Ok(true);
                }
                self.eval_bool(b)
            }
            Expr::Not(a) => Ok(!self.eval_bool(a)?),
            _ => {
                let v = self.eval(e)?;
                self.truth(&v)
            }
        }
    }

    pub fn eval(&mut self, e: &Expr) -> R<Value> {
        match e {
            Expr::Lit(v) => Ok(v.clone()),
            Expr::Var(v) => match self.find(v) {
                None => Err(self.unknown(&v.name, false, false)),
                Some(l) => {
                    let x = self.at(l);
                    if let Value::Func(f) = x {
                        let f = f.clone();
                        if !f.def.params.is_empty() {
                            let n = f.def.params.len();
                            return Err(self.err(
                                format!("\"{}\" is a function that needs {} value{}.", v.name, n, pl(n)),
                                Some(&format!("Use it like: {} with {}", v.name, f.def.params.join(" and "))),
                            ));
                        }
                        return self.call_fn(&f, 0, Vec::new());
                    }
                    Ok(x.clone())
                }
            },
            Expr::Str(parts) => {
                let mut s = String::new();
                for p in parts {
                    match p {
                        StrPart::Text(t) => s.push_str(t),
                        StrPart::Expr(x) => {
                            let v = self.eval(x)?;
                            fmt_into(&v, &mut s);
                        }
                    }
                }
                Ok(Value::Text(Rc::new(s)))
            }
            Expr::Bin(op, a, b) => {
                if matches!(op, BinOp::Add | BinOp::Sub | BinOp::Mul) {
                    if let (Some(p), Some(q)) = (self.peek_int(a), self.peek_int(b)) {
                        let r = match op {
                            BinOp::Add => p.checked_add(q),
                            BinOp::Sub => p.checked_sub(q),
                            _ => p.checked_mul(q),
                        };
                        if let Some(r) = r {
                            return Ok(Value::Int(r));
                        }
                    }
                }
                let x = self.eval(a)?;
                let y = self.eval(b)?;
                if let (Value::Int(p), Value::Int(q)) = (&x, &y) {
                    let (p, q) = (*p, *q);
                    match op {
                        BinOp::Add => {
                            if let Some(r) = p.checked_add(q) {
                                return Ok(Value::Int(r));
                            }
                        }
                        BinOp::Sub => {
                            if let Some(r) = p.checked_sub(q) {
                                return Ok(Value::Int(r));
                            }
                        }
                        BinOp::Mul => {
                            if let Some(r) = p.checked_mul(q) {
                                return Ok(Value::Int(r));
                            }
                        }
                        BinOp::Mod => {
                            if q > 0 {
                                let r = p % q;
                                return Ok(Value::Int(if r < 0 { r + q } else { r }));
                            }
                        }
                        BinOp::Div => {
                            if q != 0 && q != -1 && p % q == 0 {
                                return Ok(Value::Int(p / q));
                            }
                        }
                        _ => {}
                    }
                }
                self.bin_values(*op, x, y)
            }
            Expr::Cmp(..) | Expr::And(..) | Expr::Or(..) | Expr::Not(..) => Ok(Value::Bool(self.eval_bool(e)?)),
            Expr::Call(v, args) => self.call(v, args),
            Expr::Item(idx, seq) => {
                let s = self.eval(seq)?;
                let i = self.eval(idx)?;
                if let (Value::List(l), Value::Int(n)) = (&s, &i) {
                    if *n >= 1 && (*n as u64) <= l.len() as u64 {
                        return Ok(l[(*n - 1) as usize].clone());
                    }
                }
                self.item_values(&s, &i)
            }
            Expr::List(items) => {
                let mut v = Vec::with_capacity(items.len());
                for x in items {
                    v.push(self.eval(x)?);
                }
                Ok(Value::list(v))
            }
            Expr::Record(pairs) => {
                let mut v = Vec::with_capacity(pairs.len());
                for (k, x) in pairs {
                    v.push((k.clone(), self.eval(x)?));
                }
                Ok(Value::Record(Rc::new(v)))
            }
            Expr::Field(key, rec) => {
                let r = self.eval(rec)?;
                let k = self.key_of(key)?;
                match &r {
                    Value::Record(fields) => match fields.iter().find(|(n, _)| **n == *k) {
                        Some((_, v)) => Ok(v.clone()),
                        None => {
                            let keys: Vec<String> = fields.iter().map(|(n, _)| n.to_string()).collect();
                            Err(self.no_field(&k, &keys, "this record", false))
                        }
                    },
                    other => Err(self.err(
                        format!("\"field {} of\" needs a record, but got {}.", k, desc(other)),
                        Some("To make a record, write: set person to record with name \"Ann\" and age 30"),
                    )),
                }
            }
            Expr::HasField(rec, key) => {
                let r = self.eval(rec)?;
                match &r {
                    Value::Record(fields) => {
                        let k = self.key_of(key)?;
                        Ok(Value::Bool(fields.iter().any(|(n, _)| **n == *k)))
                    }
                    other => Err(self.err(format!("\"has field\" needs a record, but got {}.", desc(other)), None)),
                }
            }
            Expr::Contains(a, b) => {
                let x = self.eval(a)?;
                let y = self.eval(b)?;
                match (&x, &y) {
                    (Value::Text(s), Value::Text(t)) => Ok(Value::Bool(s.contains(t.as_str()))),
                    (Value::List(l), _) => Ok(Value::Bool(l.iter().any(|i| hl_eq(i, &y)))),
                    _ => Err(self.err(
                        format!("\"contains\" needs text or a list on the left, but got {}.", desc(&x)),
                        Some("Examples: name contains \"a\"   or   colors contains \"red\""),
                    )),
                }
            }
            Expr::Neg(a) => {
                let v = self.eval(a)?;
                if !v.is_num() {
                    return Err(self.err(format!("I can only put a minus sign in front of a number, not {}.", desc(&v)), None));
                }
                Ok(num::neg_value(&v))
            }
            Expr::TypeIs(k, a) => {
                let v = self.eval(a)?;
                Ok(Value::Bool(match k {
                    TypeKind::Number => v.is_num(),
                    TypeKind::Record => matches!(v, Value::Record(_)),
                    TypeKind::Text => matches!(v, Value::Text(_)),
                    TypeKind::List => matches!(v, Value::List(_)),
                }))
            }
            Expr::Fn(b, args) => self.builtin(*b, args),
        }
    }

    fn item_values(&self, seq: &Value, idx: &Value) -> R<Value> {
        match seq {
            Value::List(l) => {
                let i = self.index(idx, l.len())?;
                Ok(l[i].clone())
            }
            Value::Text(t) => {
                let n = char_len(t);
                let i = self.index(idx, n)?;
                let c = if t.is_ascii() { t.as_bytes()[i] as char } else { t.chars().nth(i).unwrap_or(' ') };
                Ok(Value::text(c.to_string()))
            }
            _ => Err(self.err(format!("\"item ... of\" needs a list or text, but got {}.", desc(seq)), None)),
        }
    }

    pub fn cmp_values(&self, op: CmpOp, a: &Value, b: &Value) -> R<bool> {
        use std::cmp::Ordering::*;
        match (a, b) {
            (Value::Text(x), Value::Text(y)) => {
                let o = x.as_str().cmp(y.as_str());
                return Ok(ord_test(op, o));
            }
            _ if a.is_num() && b.is_num() => {
                let o = num::cmp(a, b);
                return Ok(ord_test(op, o));
            }
            _ => {}
        }
        if op == CmpOp::Eq {
            return Ok(hl_eq(a, b));
        }
        let _ = (Less, Equal, Greater);
        let phrase = match op {
            CmpOp::Lt => "is less than",
            CmpOp::Gt => "is greater than",
            CmpOp::Ge => "is at least",
            CmpOp::Le => "is at most",
            CmpOp::Eq => "is",
        };
        let mut hint = String::from("Both sides must be numbers, or both must be text.");
        if (matches!(a, Value::Text(_)) && b.is_num()) || (a.is_num() && matches!(b, Value::Text(_))) {
            hint.push_str(" To read a number from the user, write: ask number \"Question?\" and save it as x");
        }
        Err(self.err(format!("I can't compare {} with {} using \"{}\".", desc(a), desc(b), phrase), Some(&hint)))
    }

    pub fn bin_values(&self, op: BinOp, a: Value, b: Value) -> R<Value> {
        if matches!(op, BinOp::Add | BinOp::Sub | BinOp::Mul) && a.is_num() && b.is_num() {
            let r = match op {
                BinOp::Add => num::add(&a, &b),
                BinOp::Sub => num::sub(&a, &b),
                _ => num::mul(&a, &b),
            };
            return r.map_err(|e| self.num_err(e));
        }
        if op == BinOp::Add {
            match (&a, &b) {
                (Value::Text(x), Value::Text(y)) => {
                    if x.len() + y.len() > MAX_TEXT && char_len(x) + char_len(y) > MAX_TEXT {
                        return Err(self.too_long("text", MAX_TEXT));
                    }
                    let mut s = String::with_capacity(x.len() + y.len());
                    s.push_str(x);
                    s.push_str(y);
                    return Ok(Value::Text(Rc::new(s)));
                }
                (Value::List(x), Value::List(y)) => {
                    if x.len() + y.len() > MAX_ITEMS {
                        return Err(self.too_long("list", MAX_ITEMS));
                    }
                    let mut v = Vec::with_capacity(x.len() + y.len());
                    v.extend(x.iter().cloned());
                    v.extend(y.iter().cloned());
                    return Ok(Value::list(v));
                }
                _ => {}
            }
            if (matches!(a, Value::Text(_)) && b.is_num()) || (a.is_num() && matches!(b, Value::Text(_))) {
                let what = if matches!(a, Value::Text(_)) { "a number to text" } else { "text to a number" };
                return Err(self.err(
                    format!("You tried to add {}.", what),
                    Some("Use number of \"5\" to turn text into a number, or build text with braces, like \"Total: {x}\"."),
                ));
            }
            return Err(self.err(format!("You can't add {} and {}.", desc(&a), desc(&b)), None));
        }
        if !(a.is_num() && b.is_num()) {
            let verb = match op {
                BinOp::Sub => "subtract",
                BinOp::Mul => "multiply",
                BinOp::Div | BinOp::IDiv => "divide",
                BinOp::Mod => "use mod on",
                _ => "raise",
            };
            return Err(self.err(format!("I can only {} numbers, but this has {} and {}.", verb, desc(&a), desc(&b)), Some("To turn text into a number, use: number of \"5\"")));
        }
        if op == BinOp::Pow {
            return self.power(&a, &b);
        }
        if num::is_zero(&b) {
            return Err(self.err("You can't divide by zero.", Some("Check the number you are dividing by first.")));
        }
        let r = match op {
            BinOp::IDiv => num::floor_div(&a, &b),
            BinOp::Div => num::div(&a, &b),
            _ => num::modulo(&a, &b),
        };
        r.map_err(|e| self.num_err(e))
    }

    fn power(&self, a: &Value, b: &Value) -> R<Value> {
        let whole_b = matches!(b, Value::Int(_) | Value::Big(_));
        let whole_a = matches!(a, Value::Int(_) | Value::Big(_));
        let too_big = || self.err("That power is too big for me to work with.", None);
        if whole_a && whole_b && !num::is_neg(b) {
            if !matches!(b, Value::Int(i) if *i <= 10000) {
                return Err(too_big());
            }
            return num::pow(a, b).map_err(|e| self.num_err(e));
        }
        if num::is_zero(a) && num::is_neg(b) {
            return Err(self.err("You can't divide by zero.", Some("Zero to a negative power means 1 / 0.")));
        }
        if num::is_neg(a) && !whole_b {
            return Err(self.err("A negative number to a fractional power has no real answer.", None));
        }
        let big_exp = match b {
            Value::Int(i) => i.unsigned_abs() > 10000,
            Value::Big(_) => true,
            _ => num::to_f64(b).abs() > 10000.0,
        };
        if big_exp {
            return Err(too_big());
        }
        num::pow(a, b).map_err(|e| self.num_err(e))
    }

    // ---- calls -----------------------------------------------------------
    fn call(&mut self, v: &VarRef, args: &[Expr]) -> R<Value> {
        let f = match self.find(v) {
            None => return Err(self.unknown(&v.name, false, true)),
            Some(l) => match self.at(l) {
                Value::Func(f) => f.clone(),
                other => {
                    return Err(self.err(format!("\"{}\" holds {}, not a function, so I can't use \"with\" on it.", v.name, desc(other)), None));
                }
            },
        };
        let need = f.def.params.len();
        if args.len() != need {
            let names = if need > 0 { format!(" ({})", f.def.params.join(" and ")) } else { String::new() };
            return Err(self.err(format!("\"{}\" needs {} value{}{}, but you gave {}.", v.name, need, pl(need), names, args.len()), None));
        }
        let start = self.stack.len();
        for a in args {
            match self.eval(a) {
                Ok(val) => self.stack.push(val),
                Err(e) => {
                    self.stack.truncate(start);
                    return Err(e);
                }
            }
        }
        self.call_fn(&f, start, Vec::new())
    }

    /// Run a function whose inputs are already on the stack from `start` (or have none, when start is the stack top).
    fn call_fn(&mut self, f: &Rc<FuncObj>, start: usize, _unused: Vec<Value>) -> R<Value> {
        let start = if f.def.params.is_empty() { self.stack.len() } else { start };
        if self.depth >= MAX_DEPTH {
            self.stack.truncate(start);
            return Err(self.err(
                format!("\"{}\" kept calling itself more than {} times.", f.def.name, MAX_DEPTH),
                Some("Check that it has a way to stop (an if that gives back a value)."),
            ));
        }
        let def = f.def.clone();
        let n = def.nlocals;
        while self.stack.len() < start + n {
            self.stack.push(Value::Unset);
        }
        let call_line = self.line;
        let old_base = self.base;
        let old_cur = self.cur.replace(def.clone());
        self.base = start;
        self.depth += 1;
        let res = self.exec_block(&def.body);
        self.depth -= 1;
        self.base = old_base;
        self.cur = old_cur;
        self.stack.truncate(start);
        match res {
            Ok(Flow::Return) => {
                self.line = call_line;
                Ok(std::mem::replace(&mut self.ret, Value::Nothing))
            }
            Ok(_) => {
                self.line = call_line;
                Ok(Value::Nothing)
            }
            Err(mut e) => {
                if !e.exit && !e.unsupported {
                    e.trace.push((def.name.to_string(), call_line as usize));
                }
                Err(e)
            }
        }
    }
}

fn ord_test(op: CmpOp, o: std::cmp::Ordering) -> bool {
    use std::cmp::Ordering::*;
    match op {
        CmpOp::Eq => o == Equal,
        CmpOp::Lt => o == Less,
        CmpOp::Gt => o == Greater,
        CmpOp::Ge => o != Less,
        CmpOp::Le => o != Greater,
    }
}

pub fn char_len(s: &str) -> usize {
    if s.is_ascii() {
        s.len()
    } else {
        s.chars().count()
    }
}
