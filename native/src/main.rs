//! `hl`: runs HumanLang (.hum) programs without Python.
mod ast;
mod builtins;
mod bigint;
mod colours;
mod design;
mod designrun;
mod errors;
mod hints;
mod interp;
mod lexer;
mod lint;
mod num;
mod page;
mod parser;
mod resolve;
mod scene3d;
mod window;
mod value;

use std::io::Write;

const USAGE: &str = "HumanLang Native\n\nUsage:\n  hl run FILE.hum      run a program (a program that shows a page saves it and opens the browser)\n  hl run --no-open FILE   ...without opening the browser\n  hl run --max-output LETTERS FILE   stop a program that prints more than this (0 = no limit)\n  hl build FILE.hum    run a program that shows a page, and save the page as FILE.html for the web\n  hl build FILE.hum --out PAGE.html   ...saved under another name\n  hl check FILE.hum    look for mistakes without running\n  hl version";

const NO_FLAG: &str = "The native engine does not have this yet. Run it with the Python engine: python -m humanlang";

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

fn run_file(path: &str, check_only: bool, opts: &Opts) -> i32 {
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
    if let Some(m) = opts.max_output {
        it.max_output = m;
    }
    let result = it.run(&stmts);
    it.flush();
    match result {
        Ok(()) => {}
        Err(e) => {
            if !e.exit {
                return fail(&e);
            }
        }
    }
    if !it.designs.is_empty() {
        if it.designs.len() > 1 {
            eprintln!("Your program showed {} pages; I'm using the last one.", it.designs.len());
        }
        let html = page::to_html(it.designs.last().unwrap());
        return match &opts.build {
            Some(out) => {
                let where_ = if out.is_empty() { format!("{}.html", splitext(path).0) } else { out.clone() };
                if write_page(&html, &where_) {
                    println!("Saved your page as {}. Open that file in a browser, or put it on any website.", where_);
                    0
                } else {
                    1
                }
            }
            None => {
                preview_page(&html, path, opts.open_browser);
                0
            }
        };
    }
    if opts.build.is_some() {
        eprintln!("This program doesn't show a page, so there is nothing to build.");
        eprintln!("Start a page with:  show a page titled \"My page\"   then indent what goes on it.");
        return 1;
    }
    0
}

/// Python's os.path.splitext
fn splitext(p: &str) -> (String, String) {
    let sep = p.rfind(|c| c == '/' || (cfg!(windows) && c == '\\')).map(|i| i as i64).unwrap_or(-1);
    if let Some(dot) = p.rfind('.') {
        if dot as i64 > sep {
            let bytes = p.as_bytes();
            let mut k = (sep + 1) as usize;
            while k < dot {
                if bytes[k] != b'.' {
                    return (p[..dot].to_string(), p[dot..].to_string());
                }
                k += 1;
            }
        }
    }
    (p.to_string(), String::new())
}

fn basename(p: &str) -> &str {
    p.rsplit(|c| c == '/' || (cfg!(windows) && c == '\\')).next().unwrap_or(p)
}

fn strerror(e: &std::io::Error) -> String {
    let s = e.to_string();
    match s.rfind(" (os error") {
        Some(i) => s[..i].to_string(),
        None => s,
    }
}

fn write_page(html: &str, where_: &str) -> bool {
    match std::fs::write(where_, html.as_bytes()) {
        Ok(()) => true,
        Err(e) => {
            eprintln!("I couldn't save the page as \"{}\": {}.", where_, strerror(&e));
            false
        }
    }
}

fn open_in_browser(url: &str) -> bool {
    use std::process::{Command, Stdio};
    let attempts: Vec<(&str, Vec<&str>)> = if cfg!(target_os = "macos") {
        vec![("open", vec![url])]
    } else if cfg!(windows) {
        vec![("cmd", vec!["/C", "start", "", url])]
    } else {
        vec![("xdg-open", vec![url]), ("sensible-browser", vec![url])]
    };
    for (cmd, args) in attempts {
        if Command::new(cmd).args(args).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).spawn().is_ok() {
            return true;
        }
    }
    false
}

/// Save the page where the browser can open it, and open it.
fn preview_page(html: &str, name: &str, open_browser: bool) {
    let folder = std::env::temp_dir().join("humanlang-preview");
    let _ = std::fs::create_dir_all(&folder);
    let stem = splitext(basename(name)).0;
    let where_ = folder.join(format!("{}.html", stem)).to_string_lossy().into_owned();
    if !write_page(html, &where_) {
        return;
    }
    let no_open = std::env::var("HL_NO_OPEN").map(|v| !v.is_empty()).unwrap_or(false);
    let opened = if open_browser && !no_open {
        let url = format!("file:///{}", where_.replace(std::path::MAIN_SEPARATOR, "/").trim_start_matches('/'));
        Some(open_in_browser(&url))
    } else {
        None
    };
    if opened == Some(true) {
        eprintln!("Your page is open in the browser ({}).", where_);
    } else {
        eprintln!("Your page is ready. Open this file in a browser to see it:\n{}", where_);
    }
    eprintln!("To save it for the web, type:  hl build {}", name);
}

pub struct Opts {
    /// Some("") = build, save next to the program; Some(path) = build to that path
    pub build: Option<String>,
    pub open_browser: bool,
    pub max_output: Option<u64>,
}

fn start(args: Vec<String>) -> i32 {
    let cmd = args.first().cloned().unwrap_or_default();
    // flags work like the Python command line: --out and friends take a value
    let value_flags = ["--time-limit", "--max-output", "--out", "--dir"];
    let mut flags: Vec<String> = Vec::new();
    let mut rest: Vec<String> = Vec::new();
    let mut values: std::collections::HashMap<String, String> = std::collections::HashMap::new();
    let mut skip = false;
    for (k, a) in args.iter().skip(1).enumerate() {
        if skip {
            skip = false;
        } else if a.starts_with("--") {
            let (name, eq, value) = match a.find('=') {
                Some(i) => (a[..i].to_string(), true, a[i + 1..].to_string()),
                None => (a.clone(), false, String::new()),
            };
            if value_flags.contains(&name.as_str()) {
                let mut v = value;
                if !eq {
                    v = args.get(k + 2).cloned().unwrap_or_default();
                    skip = true;
                }
                values.insert(name.clone(), v);
            }
            flags.push(name);
        } else {
            rest.push(a.clone());
        }
    }
    let known = ["run", "check", "format", "build", "page", "debug"];
    if !known.contains(&cmd.as_str()) {
        rest = args.clone();
    }
    let mut numbers: std::collections::HashMap<String, f64> = std::collections::HashMap::new();
    for name in ["--time-limit", "--max-output"] {
        if let Some(v) = values.get(name) {
            match v.trim().parse::<f64>() {
                Ok(x) if x >= 0.0 && x.is_finite() => {
                    numbers.insert(name.to_string(), x);
                }
                _ => {
                    eprintln!("{} needs a number (0 or more), for example: {} 10", name, name);
                    return 1;
                }
            }
        }
    }
    if ["format", "page", "debug", "lsp"].contains(&cmd.as_str()) {
        eprintln!("{}", NO_FLAG);
        return 1;
    }
    if rest.is_empty() {
        println!("{}", USAGE);
        return 1;
    }
    if flags.iter().any(|f| f == "--trace") || numbers.get("--time-limit").map(|x| *x != 0.0).unwrap_or(false) {
        eprintln!("{}", NO_FLAG);
        return 1;
    }
    let mut build = None;
    if cmd == "build" {
        let b = values.get("--out").cloned().unwrap_or_default();
        if flags.iter().any(|f| f == "--out") && b.is_empty() {
            eprintln!("--out needs a file name, for example: --out page.html");
            return 1;
        }
        build = Some(b);
    }
    let opts = Opts {
        build,
        open_browser: !flags.iter().any(|f| f == "--no-open"),
        max_output: numbers.get("--max-output").map(|x| *x as u64),
    };
    let check = cmd == "check";
    let path = rest[0].clone();
    // the work runs on a thread with a big stack, so deep recursion in a program is fine
    std::thread::Builder::new()
        .stack_size(1 << 30)
        .spawn(move || run_file(&path, check, &opts))
        .unwrap()
        .join()
        .unwrap_or(1)
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let code = match args.first().map(|s| s.as_str()) {
        None | Some("-h") | Some("--help") | Some("help") => {
            println!("{}", USAGE);
            0
        }
        Some("-v") | Some("--version") | Some("--version=") | Some("version") => {
            println!("HumanLang Native {}", env!("CARGO_PKG_VERSION"));
            0
        }
        Some("lsp") => {
            eprintln!("{}", NO_FLAG);
            1
        }
        _ => start(args),
    };
    std::process::exit(code);
}
