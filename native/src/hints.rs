//! Gentle pointers for people who already know another programming language (port of hints.py).

const SAY: &str = "In HL you show something with \"say\". Example: say \"Hello\"";
const ELSE: &str = "In HL the other case is called \"otherwise\". Example: otherwise";
const DEFINE: &str = "In HL you make a function with \"define\". Example: define add with a and b";
const SET: &str = "In HL you make a variable with \"set\". Example: set age to 20";
const FAIL: &str = "In HL you raise your own error with \"fail with\", and \"try\" catches it. Example: fail with \"That is not allowed\"";
const EXIT: &str = "In HL you end the program with \"stop the program\".";
const SLICE: &str = "In HL take part of a text with \"first 3 letters of\", \"last 3 letters of\" or \"letters 2 to 5 of\". Example: first 3 letters of name (needs: use text)";
const FIND: &str = "In HL find where something is with \"find\". Example: find \"a\" in name (gives 0 when it is not there; needs: use text)";
const RECORD: &str = "In HL, things with named parts are records. Example: set person to record with name \"Ann\" and age 30   then   field name of person";
const USE: &str = "In HL you switch on extras with \"use\", and bring in another HL file by writing its name in quotes. Examples: use math   or   use \"helpers.hum\"";
const ASK: &str = "In HL you read what someone types with \"ask\". Example: ask \"Your name?\" and save it as name";
const NOTHING: &str = "In HL the empty value is \"nothing\".";
const TRUEFALSE: &str = "HL uses \"yes\" and \"no\" instead of true and false.";
const SWITCH: &str = "HL has no \"switch\". Use \"if\" and \"otherwise if\" instead.";
const CATCH: &str = "In HL write \"if that fails\" after a \"try\" block.";
const ELIF: &str = "In HL write \"otherwise if\". Example: otherwise if age is at least 13";

pub fn words(w: &str) -> Option<&'static str> {
    Some(match w {
        "print" | "println" | "puts" | "echo" | "console" | "printf" => SAY,
        "return" => "In HL a function sends a value back with \"give back\". Example: give back a + b",
        "else" => ELSE,
        "elif" | "elseif" => ELIF,
        "def" | "function" | "func" | "fn" | "fun" => DEFINE,
        "while" => "In HL a loop that keeps going starts with \"repeat\". Example: repeat while count is less than 3",
        "var" | "let" | "const" | "my" => SET,
        "input" | "prompt" | "scanf" | "cin" | "readline" => ASK,
        "import" | "include" | "require" | "source" | "load" => USE,
        "csv" => "In HL read a CSV file with \"read csv\". Example: set rows to read csv \"data.csv\"  (needs: use files)",
        "break" => "In HL, leave a loop early with \"stop\".",
        "continue" => "In HL, jump to the next round of a loop with \"skip\".",
        "switch" | "case" => SWITCH,
        "catch" | "except" => CATCH,
        "finally" => "HL has no \"finally\". Put the code after the \"if that fails\" block.",
        "throw" | "raise" | "panic" | "assert" => FAIL,
        "exit" | "quit" | "abort" | "die" => EXIT,
        "substring" | "substr" | "slice" | "mid" | "left" | "right" => SLICE,
        "indexof" | "strpos" | "index" => FIND,
        "dict" | "dictionary" | "struct" | "object" | "class" | "map" | "hashmap" | "tuple" => RECORD,
        "true" | "false" => TRUEFALSE,
        "null" | "none" | "nil" | "undefined" => NOTHING,
        "len" => "In HL you count with \"length of\" or \"how many items in\". Example: length of name",
        "length" => "In HL write \"length of name\" (the word \"of\" is needed).",
        "append" => "In HL you add to a list with \"add\" (or to a file: add \"text\" to file \"notes.txt\"). Example: add \"pink\" to colors",
        "push" => "In HL you add to a list with \"add\". Example: add \"pink\" to colors",
        "int" | "float" => "In HL turn text into a number with \"number of\". Example: number of \"5\"",
        "str" => "In HL turn a value into text with \"text of\". Example: text of 5",
        _ => return None,
    })
}

pub fn character(c: char) -> Option<&'static str> {
    Some(match c {
        '&' | '|' => "HL uses the words \"and\", \"or\" and \"not\" instead of && || !",
        '{' | '}' => "HL has no braces. Indent the lines inside an \"if\" or \"repeat\" by 4 spaces. (Braces are only used inside text, like \"Hi {name}\".)",
        ';' => "HL doesn't need semicolons. Each line is one instruction.",
        ':' => "HL doesn't use colons, except in comments: note: like this",
        '[' | ']' => "HL makes lists with words. Example: set colors to list of \"red\", \"green\"  and  item 1 of colors",
        '.' => "HL has no dots for calling things. Use phrases like \"length of name\".",
        '\'' => "Use double quotes for text, like \"this\".",
        '#' => "Comments in HL start with \"note:\". Example: note: this is a comment",
        '$' => "HL names are plain words. To put a value in text, use braces: \"Hi {name}\".",
        '@' => "HL doesn't use this symbol.",
        '^' => "To raise to a power, write \"to the power of\". Example: 2 to the power of 10",
        '~' => "HL doesn't use this symbol.",
        '?' => "In HL a question is a comparison like \"age is at least 18\".",
        _ => return None,
    })
}

/// A hint for a word borrowed from another language.
pub fn for_word(word: &str) -> Option<String> {
    let low = word.to_lowercase();
    if word != low
        && ["say", "set", "change", "add", "subtract", "remove", "ask", "if", "repeat", "for", "define", "give", "stop", "skip", "use", "try", "write"]
            .contains(&low.as_str())
    {
        return Some(format!("HL's words are all lowercase. Write \"{}\".", low));
    }
    words(&low).map(|s| s.to_string())
}
