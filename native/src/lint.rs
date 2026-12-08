//! Heads-up warnings that do not change how a program runs (port of lint.py and the name-clash check).
use crate::ast::*;
use crate::errors::Warning;
use std::collections::{HashMap, HashSet};

fn blocks(s: &Stmt) -> Vec<&Vec<Stmt>> {
    match &s.kind {
        Kind::If(branches, els) => {
            let mut v: Vec<&Vec<Stmt>> = branches.iter().map(|(_, b)| b).collect();
            if let Some(e) = els {
                if !e.is_empty() {
                    v.push(e);
                }
            }
            v
        }
        Kind::While(_, b) | Kind::Times(_, b) | Kind::For(_, _, b) => vec![b],
        Kind::Try(a, b, _) => vec![a, b],
        Kind::Page(p) => vec![&p.body],
        Kind::Window(w) => vec![&w.body],
        Kind::Put(p) => {
            if p.body.is_empty() {
                vec![]
            } else {
                vec![&p.body]
            }
        }
        _ => vec![],
    }
}

fn own_name(s: &Stmt) -> Option<&str> {
    match &s.kind {
        Kind::Set(v, _) => Some(&v.name),
        Kind::Ask { var, .. } => Some(&var.name),
        Kind::For(v, _, _) => Some(&v.name),
        _ => None,
    }
}

pub fn assigned_names(stmts: &[Stmt]) -> HashSet<String> {
    let mut names = HashSet::new();
    for s in stmts {
        if let Some(n) = own_name(s) {
            names.insert(n.to_string());
        }
        for b in blocks(s) {
            names.extend(assigned_names(b));
        }
    }
    names
}

fn expr_vars(e: &Expr, f: &mut dyn FnMut(&str)) {
    match e {
        Expr::Lit(_) => {}
        Expr::Str(parts) => {
            for p in parts {
                if let StrPart::Expr(x) = p {
                    expr_vars(x, f);
                }
            }
        }
        Expr::Var(v) => f(&v.name),
        Expr::List(items) => items.iter().for_each(|x| expr_vars(x, f)),
        Expr::Record(pairs) => pairs.iter().for_each(|(_, x)| expr_vars(x, f)),
        Expr::Item(a, b) | Expr::Field(a, b) | Expr::HasField(a, b) | Expr::Contains(a, b) | Expr::And(a, b) | Expr::Or(a, b) | Expr::Bin(_, a, b) | Expr::Cmp(_, a, b) => {
            expr_vars(a, f);
            expr_vars(b, f);
        }
        Expr::Neg(a) | Expr::Not(a) | Expr::TypeIs(_, a) => expr_vars(a, f),
        Expr::Call(_, args) | Expr::Fn(_, args) => args.iter().for_each(|x| expr_vars(x, f)),
    }
}

fn place_vars(p: &Place, f: &mut dyn FnMut(&str)) {
    match p {
        Place::Var(_) => {}
        Place::Item(e, inner) | Place::Field(e, inner) => {
            expr_vars(e, f);
            place_vars(inner, f);
        }
    }
}

fn spec_vars(props: &[(String, PSpec)], f: &mut dyn FnMut(&str)) {
    for (_, spec) in props {
        match spec {
            PSpec::ColourExpr(e) | PSpec::Num(e) | PSpec::Text(e) | PSpec::Flag(Some(e)) => expr_vars(e, f),
            _ => {}
        }
    }
}

/// every variable the statement's own expressions look at (nested blocks are skipped)
fn reads(s: &Stmt, f: &mut dyn FnMut(&str)) {
    match &s.kind {
        Kind::Say(e) | Kind::Fail(e) | Kind::Set(_, e) | Kind::Change(_, e) => expr_vars(e, f),
        Kind::SetField(p, k, e) | Kind::ChangeItem(p, k, e) | Kind::ChangeField(p, k, e) => {
            place_vars(p, f);
            expr_vars(k, f);
            expr_vars(e, f);
        }
        Kind::Add(e, p) | Kind::Subtract(e, p) | Kind::Remove(e, p) | Kind::RemoveAt(e, p) => {
            expr_vars(e, f);
            place_vars(p, f);
        }
        Kind::Append(a, b) | Kind::Write(a, b) | Kind::WriteCsv(a, b) => {
            expr_vars(a, f);
            expr_vars(b, f);
        }
        Kind::Ask { prompt, .. } => expr_vars(prompt, f),
        Kind::If(branches, _) => branches.iter().for_each(|(c, _)| expr_vars(c, f)),
        Kind::While(c, _) | Kind::Times(c, _) => expr_vars(c, f),
        Kind::For(_, seq, _) => match seq {
            Seq::Expr(e) => expr_vars(e, f),
            Seq::Range(a, b) => {
                expr_vars(a, f);
                expr_vars(b, f);
            }
        },
        Kind::Give(Some(e)) => expr_vars(e, f),
        Kind::CallStmt(_, args) => args.iter().for_each(|x| expr_vars(x, f)),
        Kind::Page(p) => {
            if let Some(t) = &p.title {
                expr_vars(t, f);
            }
            spec_vars(&p.props, f);
        }
        Kind::Put(p) => {
            if let Some(c) = &p.content {
                expr_vars(c, f);
            }
            if let Some((x, y)) = &p.pos {
                expr_vars(x, f);
                expr_vars(y, f);
            }
            for (x, y) in &p.points {
                expr_vars(x, f);
                expr_vars(y, f);
            }
            spec_vars(&p.props, f);
        }
        Kind::Scene(sc) => sc.args.iter().for_each(|(_, e)| expr_vars(e, f)),
        Kind::Window(w) => {
            if let Some(t) = &w.title {
                expr_vars(t, f);
            }
        }
        _ => {}
    }
}

fn free_reads(body: &[Stmt], params: &HashSet<String>) -> HashSet<String> {
    let mut local: HashSet<String> = params.clone();
    let mut free = HashSet::new();
    fn visit(stmts: &[Stmt], local: &mut HashSet<String>, free: &mut HashSet<String>) {
        for s in stmts {
            if let Kind::Define(def, _) = &s.kind {
                local.insert(def.name.to_string());
                continue;
            }
            reads(s, &mut |n| {
                if !local.contains(n) {
                    free.insert(n.to_string());
                }
            });
            if let Some(o) = own_name(s) {
                local.insert(o.to_string());
            }
            for b in blocks(s) {
                visit(b, local, free);
            }
        }
    }
    visit(body, &mut local, &mut free);
    free
}

pub fn lint(stmts: &[Stmt]) -> Vec<Warning> {
    let mut warnings = Vec::new();
    let known: HashSet<String> = HashSet::new();
    let everywhere = assigned_names(stmts);
    let mut known = known;
    top(stmts, &everywhere, &mut known, &mut warnings);
    warnings
}

fn top(stmts: &[Stmt], everywhere: &HashSet<String>, known: &mut HashSet<String>, warnings: &mut Vec<Warning>) {
    for s in stmts {
        if let Kind::Define(def, _) = &s.kind {
            function(def, known, everywhere, warnings, &HashSet::new());
            continue;
        }
        if let Some(o) = own_name(s) {
            known.insert(o.to_string());
        }
        for b in blocks(s) {
            top(b, everywhere, known, warnings);
        }
    }
}

fn function(def: &FuncDef, known: &HashSet<String>, everywhere: &HashSet<String>, warnings: &mut Vec<Warning>, enclosing: &HashSet<String>) {
    let params: HashSet<String> = def.params.iter().map(|p| p.to_string()).collect();
    let free = free_reads(&def.body, &params);
    let mut outside: HashSet<String> = known.clone();
    outside.extend(enclosing.iter().cloned());
    outside.extend(everywhere.intersection(&free).cloned());
    for p in &params {
        outside.remove(p);
    }
    let mut seen = HashSet::new();
    scan(&def.body, &outside, &def.name, warnings, &mut seen);
}

fn scan(stmts: &[Stmt], outside: &HashSet<String>, function: &str, warnings: &mut Vec<Warning>, seen: &mut HashSet<String>) {
    for s in stmts {
        let (var, how) = match &s.kind {
            Kind::Set(v, _) => (Some(&v.name), format!("\"set {} to ...\"", v.name)),
            Kind::Ask { var, .. } => (Some(&var.name), format!("\"ask ... and save it as {}\"", var.name)),
            _ => (None, String::new()),
        };
        if let Some(var) = var {
            let var: &str = var;
            if outside.contains(var) && !seen.contains(var) {
                seen.insert(var.to_string());
                warnings.push(Warning {
                    line: s.line as usize,
                    message: format!("{} inside \"{}\" makes a new private \"{}\"; the \"{}\" outside the function stays as it is.", how, function, var, var),
                    hint: format!("To update the outside \"{}\", write: change {} to ...   If you wanted a separate variable, give it another name.", var, var),
                });
            }
        }
        for b in blocks(s) {
            scan(b, outside, function, warnings, seen);
        }
    }
}

/// Heads-ups for a name that two parts of the program both make: a later one replaces the earlier one.
pub fn name_clashes(stmts: &[Stmt]) -> Vec<Warning> {
    let mut found = Vec::new();
    let mut seen: HashMap<String, (&'static str, usize)> = HashMap::new();
    for s in stmts {
        let (kind, name): (&'static str, String) = match &s.kind {
            Kind::Define(d, _) => ("define", d.name.to_string()),
            Kind::Set(v, _) => ("set", v.name.to_string()),
            Kind::Ask { var, .. } => ("ask", var.name.to_string()),
            _ => continue,
        };
        let before = seen.get(&name).copied();
        if let Some((bkind, bline)) = before {
            let wh = format!("line {}", bline);
            if kind == "define" {
                found.push(Warning {
                    line: s.line as usize,
                    message: format!("\"{}\" is already {} ({}); this \"define\" replaces it.", name, if bkind == "define" { "a function" } else { "a variable" }, wh),
                    hint: "Two parts of the program use the same name and would break each other. Give one of them another name.".to_string(),
                });
            } else if bkind == "define" {
                found.push(Warning {
                    line: s.line as usize,
                    message: format!("\"{}\" is already a function ({}); this makes a variable with the same name.", name, wh),
                    hint: "Give one of them another name.".to_string(),
                });
            }
        }
        if kind == "define" || before.is_none() {
            seen.insert(name, (kind, s.line as usize));
        }
    }
    found
}
