//! The resolver: gives every variable a numbered slot, once, before the program runs.
//!
//! * Names made at the top level live in the global table.
//! * Inside a function, every name the function makes (inputs, set, ask, for each, try) is a numbered
//!   slot in the function's frame. A name the function only reads is found in the global table.
//!   (At run time a local that has no value yet falls back to the global of the same name, exactly
//!   like the Python engine, where a function sees the program's variables until it makes its own.)
use crate::ast::*;
use std::collections::HashMap;
use std::rc::Rc;

struct Res {
    gmap: HashMap<Rc<str>, u32>,
}

type Scope = HashMap<Rc<str>, u32>;

fn add_name(names: &mut Vec<Rc<str>>, seen: &mut HashMap<Rc<str>, u32>, n: &Rc<str>) {
    if !seen.contains_key(n) {
        seen.insert(n.clone(), names.len() as u32);
        names.push(n.clone());
    }
}

fn collect(stmts: &[Stmt], names: &mut Vec<Rc<str>>, seen: &mut HashMap<Rc<str>, u32>, with_defines: bool) {
    for s in stmts {
        match &s.kind {
            Kind::Set(v, _) => add_name(names, seen, &v.name),
            Kind::Ask { var, .. } => add_name(names, seen, &var.name),
            Kind::For(v, _, b) => {
                add_name(names, seen, &v.name);
                collect(b, names, seen, with_defines);
            }
            Kind::Define(d, _) => {
                if with_defines {
                    add_name(names, seen, &d.name);
                }
            }
            Kind::If(branches, els) => {
                for (_, b) in branches {
                    collect(b, names, seen, with_defines);
                }
                if let Some(e) = els {
                    collect(e, names, seen, with_defines);
                }
            }
            Kind::While(_, b) | Kind::Times(_, b) => collect(b, names, seen, with_defines),
            Kind::Page(p) => collect(&p.body, names, seen, with_defines),
            Kind::Put(p) => collect(&p.body, names, seen, with_defines),
            Kind::Window(w) => collect(&w.body, names, seen, with_defines),
            Kind::Try(a, b, vars) => {
                for v in vars.iter() {
                    add_name(names, seen, &v.name);
                }
                collect(a, names, seen, with_defines);
                collect(b, names, seen, with_defines);
            }
            _ => {}
        }
    }
}

/// Resolve the whole program. Gives back the names of the global slots.
pub fn resolve(stmts: &mut Vec<Stmt>) -> Vec<Rc<str>> {
    let mut gnames = Vec::new();
    let mut gmap = HashMap::new();
    collect(stmts, &mut gnames, &mut gmap, true);
    let mut r = Res { gmap };
    r.stmts(stmts, None);
    gnames
}

impl Res {
    fn read(&self, v: &mut VarRef, scope: Option<&Scope>) {
        v.local = scope.and_then(|s| s.get(&v.name).copied()).unwrap_or(NONE);
        v.global = self.gmap.get(&v.name).copied().unwrap_or(NONE);
    }

    fn assign(&self, v: &mut VarRef, scope: Option<&Scope>) {
        match scope {
            Some(s) => {
                v.local = s.get(&v.name).copied().unwrap_or(NONE);
                v.global = NONE;
            }
            None => {
                v.local = NONE;
                v.global = self.gmap.get(&v.name).copied().unwrap_or(NONE);
            }
        }
    }

    fn stmts(&mut self, stmts: &mut Vec<Stmt>, scope: Option<&Scope>) {
        for s in stmts.iter_mut() {
            self.stmt(s, scope);
        }
    }

    fn stmt(&mut self, s: &mut Stmt, scope: Option<&Scope>) {
        match &mut s.kind {
            Kind::Say(e) | Kind::Fail(e) => self.expr(e, scope),
            Kind::Set(v, e) => {
                self.assign(v, scope);
                self.expr(e, scope);
            }
            Kind::Change(v, e) => {
                self.read(v, scope);
                self.expr(e, scope);
            }
            Kind::SetField(p, k, e) | Kind::ChangeItem(p, k, e) | Kind::ChangeField(p, k, e) => {
                self.place(p, scope);
                self.expr(k, scope);
                self.expr(e, scope);
            }
            Kind::Add(e, p) | Kind::Subtract(e, p) | Kind::Remove(e, p) | Kind::RemoveAt(e, p) => {
                self.expr(e, scope);
                self.place(p, scope);
            }
            Kind::Append(a, b) | Kind::Write(a, b) | Kind::WriteCsv(a, b) => {
                self.expr(a, scope);
                self.expr(b, scope);
            }
            Kind::Ask { prompt, var, .. } => {
                self.expr(prompt, scope);
                self.assign(var, scope);
            }
            Kind::If(branches, els) => {
                for (c, b) in branches.iter_mut() {
                    self.expr(c, scope);
                    self.stmts(b, scope);
                }
                if let Some(e) = els {
                    self.stmts(e, scope);
                }
            }
            Kind::While(c, b) | Kind::Times(c, b) => {
                self.expr(c, scope);
                self.stmts(b, scope);
            }
            Kind::For(v, seq, b) => {
                self.assign(v, scope);
                match seq {
                    Seq::Expr(e) => self.expr(e, scope),
                    Seq::Range(a, z) => {
                        self.expr(a, scope);
                        self.expr(z, scope);
                    }
                }
                self.stmts(b, scope);
            }
            Kind::Define(def, slot) => {
                *slot = self.gmap.get(&def.name).copied().unwrap_or(NONE);
                let d = Rc::get_mut(def).expect("function made once");
                let mut names: Vec<Rc<str>> = Vec::new();
                let mut map: Scope = HashMap::new();
                for p in &d.params {
                    add_name(&mut names, &mut map, p);
                }
                collect(&d.body, &mut names, &mut map, false);
                let mut body = std::mem::take(&mut d.body);
                self.stmts(&mut body, Some(&map));
                d.body = body;
                d.nlocals = names.len();
                d.local_names = names;
            }
            Kind::Give(e) => {
                if let Some(e) = e {
                    self.expr(e, scope);
                }
            }
            Kind::Try(a, b, vars) => {
                self.stmts(a, scope);
                for v in vars.iter_mut() {
                    self.assign(v, scope);
                }
                self.stmts(b, scope);
            }
            Kind::CallStmt(v, args) => {
                self.read(v, scope);
                for a in args.iter_mut() {
                    self.expr(a, scope);
                }
            }
            Kind::Page(p) => {
                if let Some(t) = &mut p.title {
                    self.expr(t, scope);
                }
                self.props(&mut p.props, scope);
                self.stmts(&mut p.body, scope);
            }
            Kind::Put(p) => {
                if let Some(c) = &mut p.content {
                    self.expr(c, scope);
                }
                if let Some((x, y)) = &mut p.pos {
                    self.expr(x, scope);
                    self.expr(y, scope);
                }
                for (x, y) in p.points.iter_mut() {
                    self.expr(x, scope);
                    self.expr(y, scope);
                }
                self.props(&mut p.props, scope);
                self.stmts(&mut p.body, scope);
            }
            Kind::Window(w) => {
                if let Some(t) = &mut w.title {
                    self.expr(t, scope);
                }
                self.stmts(&mut w.body, scope);
            }
            Kind::Scene(sc) => {
                for (_, e) in sc.args.iter_mut() {
                    self.expr(e, scope);
                }
            }
            Kind::Stop | Kind::Skip | Kind::Exit | Kind::Use(_) => {}
        }
    }

    fn props(&mut self, props: &mut Vec<(String, PSpec)>, scope: Option<&Scope>) {
        for (_, spec) in props.iter_mut() {
            match spec {
                PSpec::ColourExpr(e) | PSpec::Num(e) | PSpec::Text(e) | PSpec::Flag(Some(e)) => self.expr(e, scope),
                PSpec::ColourVar(v) => self.read(v, scope),
                _ => {}
            }
        }
    }

    fn place(&mut self, p: &mut Place, scope: Option<&Scope>) {
        match p {
            Place::Var(v) => self.read(v, scope),
            Place::Item(e, inner) | Place::Field(e, inner) => {
                self.place(inner, scope);
                self.expr(e, scope);
            }
        }
    }

    fn expr(&mut self, e: &mut Expr, scope: Option<&Scope>) {
        match e {
            Expr::Lit(_) => {}
            Expr::Str(parts) => {
                for p in parts.iter_mut() {
                    if let StrPart::Expr(x) = p {
                        self.expr(x, scope);
                    }
                }
            }
            Expr::Var(v) => self.read(v, scope),
            Expr::List(items) => items.iter_mut().for_each(|x| self.expr(x, scope)),
            Expr::Record(pairs) => pairs.iter_mut().for_each(|(_, x)| self.expr(x, scope)),
            Expr::Item(a, b) | Expr::Field(a, b) | Expr::HasField(a, b) | Expr::Contains(a, b) | Expr::And(a, b) | Expr::Or(a, b) | Expr::Bin(_, a, b) | Expr::Cmp(_, a, b) => {
                self.expr(a, scope);
                self.expr(b, scope);
            }
            Expr::Neg(a) | Expr::Not(a) | Expr::TypeIs(_, a) => self.expr(a, scope),
            Expr::Call(v, args) => {
                self.read(v, scope);
                args.iter_mut().for_each(|x| self.expr(x, scope));
            }
            Expr::Fn(_, args) => args.iter_mut().for_each(|x| self.expr(x, scope)),
        }
    }
}
