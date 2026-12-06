//! `hl`: runs HumanLang (.hum) programs without Python.
mod ast;
mod builtins;
mod bigint;
mod errors;
mod hints;
mod interp;
mod lexer;
mod lint;
mod num;
mod parser;
mod resolve;
mod value;

use std::io::Write;

const USAGE: &str = "HumanLang Native\n\nUsage:\n  hl run FILE.hum     run a program\n  hl check FILE.hum   look for mistakes without running\n  hl version";

fn read_program(path: &str) -> Option<String> {
    match std::fs::read(path) {
        Ok(bytes) => {
            let s = String::from_utf8_lossy(&bytes).into_owned();
            Some(s.strip_prefix('\u{feff}').map(|x| x.to_string()).unwrap_or(s))
        }
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
            eprintln!("I can't find the file \"{}\".\nCheck the spelling and the folder.", path);
            None
        }
        Err(e) => {
            eprintln!("I couldn't read \"{}\": {}.", path, e);
            None
        }
    }
}

fn run_file(path: &str, check_only: bool) -> i32 {
    let source = match read_program(path) {
        Some(s) => s,
        None => return 1,
    };
    let lines = lexer::py_splitlines(&source);
    let fail = |e: &errors::Err| -> i32 {
        let _ = std::io::stdout().flush();
        eprintln!("{}", e.format(&lines));
        1
    };
    let mut lex_warn = Vec::new();
    let toks = match lexer::lex(&source, &mut lex_warn) {
        Ok(t) => t,
        Err(e) => return fail(&e),
    };
    let mut parser = parser::Parser::new(toks);
    let mut stmts = match parser.parse_program() {
        Ok(s) => s,
        Err(e) => return fail(&e),
    };
    let mut warns: Vec<errors::Warning> = Vec::new();
    warns.extend(lint::lint(&stmts));
    warns.extend(lint::name_clashes(&stmts));
    for (l, m, h) in parser.warnings.iter().chain(lex_warn.iter()) {
        warns.push(errors::Warning { line: *l, message: m.clone(), hint: h.clone() });
    }
    warns.sort();
    warns.dedup();
    for w in &warns {
        eprintln!("{}", errors::format_warning(w, &lines));
    }
    if check_only {
        let n = warns.len();
        if n == 0 {
            println!("No mistakes found.");
        } else {
            println!("No mistakes found, but {} heads-up{} above (the program still runs).", n, if n != 1 { "s" } else { "" });
        }
        return 0;
    }
    let gnames = resolve::resolve(&mut stmts);
    let mut it = interp::Interp::new(gnames, lines.clone());
    let result = it.run(&stmts);
    it.flush();
    match result {
        Ok(()) => 0,
        Err(e) => {
            if e.exit {
                return 0;
            }
            fail(&e)
        }
    }
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let code = match args.first().map(|s| s.as_str()) {
        None | Some("-h") | Some("--help") | Some("help") => {
            println!("{}", USAGE);
            0
        }
        Some("-v") | Some("--version") | Some("version") => {
            println!("HumanLang Native {}", env!("CARGO_PKG_VERSION"));
            0
        }
        Some("run") | Some("check") if args.len() >= 2 => {
            let check = args[0] == "check";
            // the work runs on a thread with a big stack, so deep recursion in a program is fine
            let path = args[1].clone();
            std::thread::Builder::new()
                .stack_size(1 << 30)
                .spawn(move || run_file(&path, check))
                .unwrap()
                .join()
                .unwrap_or(1)
        }
        Some(path) if path.ends_with(".hum") => run_file(path, false),
        _ => {
            eprintln!("{}", USAGE);
            1
        }
    };
    std::process::exit(code);
}
