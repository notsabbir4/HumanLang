//! Friendly errors, and the "Did you mean ...?" helper (a port of Python's difflib matching).
use std::collections::HashMap;

#[derive(Debug, Clone)]
pub struct HlError {
    pub message: String,
    pub line: Option<usize>,
    pub hint: Option<String>,
    /// (function, line it was called from), innermost first
    pub trace: Vec<(String, usize)>,
    /// true for "fail with" (the program's own problem)
    pub own: bool,
    /// the native engine does not have this part of HumanLang yet
    pub unsupported: bool,
    /// "stop the program": ends everything quietly
    pub exit: bool,
}

pub type Err = Box<HlError>;

impl HlError {
    pub fn new(message: impl Into<String>, line: Option<usize>, hint: Option<String>) -> Err {
        Box::new(HlError { message: message.into(), line, hint, trace: Vec::new(), own: false, unsupported: false, exit: false })
    }

    pub fn format(&self, source_lines: &[String]) -> String {
        let mut out = Vec::new();
        match self.line {
            Some(l) if l > 0 => out.push(format!("Line {}: {}", l, self.message)),
            _ => out.push(self.message.clone()),
        }
        if let Some(l) = self.line {
            if l >= 1 && l <= source_lines.len() {
                out.push(format!("    {}", py_strip(&source_lines[l - 1])));
            }
        }
        if let Some(h) = &self.hint {
            out.push(h.clone());
        }
        if !self.trace.is_empty() {
            out.extend(trace_lines(&self.trace, 8));
        }
        out.join("\n")
    }
}

/// Python's str.strip(): remove whitespace from both ends.
pub fn py_strip(s: &str) -> &str {
    s.trim_matches(|c: char| c.is_whitespace() || ('\u{1c}'..='\u{1f}').contains(&c))
}

fn trace_lines(trace: &[(String, usize)], limit: usize) -> Vec<String> {
    let mut steps = Vec::new();
    for (k, (_fn, line)) in trace.iter().enumerate() {
        let inside = if k + 1 < trace.len() { format!(", inside \"{}\"", trace[k + 1].0) } else { String::new() };
        steps.push(format!("  line {}{}", line, inside));
    }
    if steps.len() > limit {
        let n = steps.len();
        let mut cut: Vec<String> = steps[..limit - 3].to_vec();
        cut.push(format!("  ... {} more calls ...", n - limit + 1));
        cut.extend_from_slice(&steps[n - 2..]);
        steps = cut;
    }
    let mut out = vec![format!("This happened inside \"{}\", which was called from:", trace[0].0)];
    out.extend(steps);
    out
}

// ---- difflib.SequenceMatcher.ratio ------------------------------------------

fn longest_match(a: &[char], b2j: &HashMap<char, Vec<usize>>, alo: usize, ahi: usize, blo: usize, bhi: usize) -> (usize, usize, usize) {
    let (mut besti, mut bestj, mut bestsize) = (alo, blo, 0usize);
    let mut j2len: HashMap<usize, usize> = HashMap::new();
    for i in alo..ahi {
        let mut new: HashMap<usize, usize> = HashMap::new();
        if let Some(js) = b2j.get(&a[i]) {
            for &j in js {
                if j < blo {
                    continue;
                }
                if j >= bhi {
                    break;
                }
                let k = if j > 0 { j2len.get(&(j - 1)).copied().unwrap_or(0) } else { 0 } + 1;
                new.insert(j, k);
                if k > bestsize {
                    besti = i + 1 - k;
                    bestj = j + 1 - k;
                    bestsize = k;
                }
            }
        }
        j2len = new;
    }
    (besti, bestj, bestsize)
}

fn matching(a: &[char], b2j: &HashMap<char, Vec<usize>>, alo: usize, ahi: usize, blo: usize, bhi: usize) -> usize {
    if alo >= ahi || blo >= bhi {
        return 0;
    }
    let (i, j, k) = longest_match(a, b2j, alo, ahi, blo, bhi);
    if k == 0 {
        return 0;
    }
    k + matching(a, b2j, alo, i, blo, j) + matching(a, b2j, i + k, ahi, j + k, bhi)
}

pub fn ratio(a: &str, b: &str) -> f64 {
    let a: Vec<char> = a.chars().collect();
    let b: Vec<char> = b.chars().collect();
    let total = a.len() + b.len();
    if total == 0 {
        return 1.0;
    }
    let mut b2j: HashMap<char, Vec<usize>> = HashMap::new();
    for (j, c) in b.iter().enumerate() {
        b2j.entry(*c).or_default().push(j);
    }
    let m = matching(&a, &b2j, 0, a.len(), 0, b.len());
    2.0 * m as f64 / total as f64
}

/// A "Did you mean ...?" hint, or None.
pub fn suggest<S: AsRef<str>>(word: &str, candidates: &[S]) -> Option<String> {
    let wlen = word.chars().count();
    let mut seen = std::collections::HashSet::new();
    let mut best: Option<(f64, &str)> = None;
    for c in candidates {
        let c = c.as_ref();
        if !seen.insert(c) {
            continue;
        }
        // a much longer name that merely contains the word is not a typo of it
        if c.contains(word) && c.chars().count() > wlen + 2 {
            continue;
        }
        let r = ratio(c, word);
        if r >= 0.6 {
            let better = match best {
                None => true,
                Some((br, bc)) => r > br || (r == br && c > bc),
            };
            if better {
                best = Some((r, c));
            }
        }
    }
    best.map(|(_, c)| format!("Did you mean \"{}\"?", c))
}

/// A heads-up: (line, message, hint)
#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord)]
pub struct Warning {
    pub line: usize,
    pub message: String,
    pub hint: String,
}

pub fn format_warning(w: &Warning, source_lines: &[String]) -> String {
    let mut out = vec![format!("Heads up, line {}: {}", w.line, w.message)];
    if w.line >= 1 && w.line <= source_lines.len() {
        out.push(format!("    {}", py_strip(&source_lines[w.line - 1])));
    }
    if !w.hint.is_empty() {
        out.push(w.hint.clone());
    }
    out.join("\n")
}
