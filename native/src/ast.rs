//! The program as a tree. The parser builds it with names; the resolver (resolve.rs) then gives every
//! variable a numbered slot so the interpreter never looks a name up while running.
use crate::value::Value;
use std::rc::Rc;

/// "no slot" marker
pub const NONE: u32 = u32::MAX;

#[derive(Clone, Debug)]
pub struct VarRef {
    pub name: Rc<str>,
    /// slot in the running function's frame (NONE at the top level, or when the function has no such variable)
    pub local: u32,
    /// slot in the global table (NONE when no part of the program makes a global with this name)
    pub global: u32,
}

impl VarRef {
    pub fn new(name: &str) -> VarRef {
        VarRef { name: Rc::from(name), local: NONE, global: NONE }
    }
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum BinOp {
    Add,
    Sub,
    Mul,
    Div,
    IDiv,
    Mod,
    Pow,
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum CmpOp {
    Eq,
    Lt,
    Gt,
    Ge,
    Le,
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum TypeKind {
    Number,
    Text,
    List,
    Record,
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Builtin {
    Length,
    Upper,
    Lower,
    ToNumber,
    ToText,
    Sqrt,
    Abs,
    Round,
    Floor,
    Ceiling,
    ReadCsv,
    ReadRows,
    ReadFile,
    FileExists,
    Sum,
    Largest,
    Smallest,
    Sorted,
    Keys,
    Reversed,
    Trim,
    Today,
    Now,
    SortBy,
    RoundTo,
    Fixed,
    First,
    Last,
    Slice,
    Find,
    KeyPressed,
    Sine,
    Cosine,
    Distance,
    ObjX,
    ObjY,
    ObjZ,
    MouseX,
    MouseY,
    Random,
    Pick,
    Split,
    Join,
    Replace,
}

pub const MOD_MATH: u8 = 1;
pub const MOD_RANDOM: u8 = 2;
pub const MOD_TEXT: u8 = 4;
pub const MOD_FILES: u8 = 8;
pub const MOD_DATES: u8 = 16;

pub fn module_name(bit: u8) -> &'static str {
    match bit {
        MOD_MATH => "math",
        MOD_RANDOM => "random",
        MOD_TEXT => "text",
        MOD_FILES => "files",
        _ => "dates",
    }
}

impl Builtin {
    /// the module a built-in needs (0 for none), as in the Python engine's MODULE_FNS
    pub fn module(self) -> u8 {
        use Builtin::*;
        match self {
            Sqrt | Abs | Round | Floor | Ceiling | Sum | Largest | Smallest | RoundTo | Sine | Cosine => MOD_MATH,
            ReadFile | FileExists | ReadCsv | ReadRows => MOD_FILES,
            Split | Join | Replace | Trim | First | Last | Slice | Find => MOD_TEXT,
            Today | Now => MOD_DATES,
            Pick => MOD_RANDOM,
            _ => 0,
        }
    }
}

pub enum StrPart {
    Text(String),
    Expr(Expr),
}

pub enum Expr {
    Lit(Value),
    Str(Vec<StrPart>),
    Var(VarRef),
    List(Vec<Expr>),
    Record(Vec<(Rc<str>, Expr)>),
    /// item INDEX of SEQ
    Item(Box<Expr>, Box<Expr>),
    /// field KEY of RECORD
    Field(Box<Expr>, Box<Expr>),
    HasField(Box<Expr>, Box<Expr>),
    Contains(Box<Expr>, Box<Expr>),
    Neg(Box<Expr>),
    Not(Box<Expr>),
    And(Box<Expr>, Box<Expr>),
    Or(Box<Expr>, Box<Expr>),
    Bin(BinOp, Box<Expr>, Box<Expr>),
    Cmp(CmpOp, Box<Expr>, Box<Expr>),
    TypeIs(TypeKind, Box<Expr>),
    Call(VarRef, Vec<Expr>),
    Fn(Builtin, Vec<Expr>),
}

pub enum Place {
    Var(VarRef),
    Item(Box<Expr>, Box<Place>),
    Field(Box<Expr>, Box<Place>),
}

pub enum Seq {
    Expr(Expr),
    Range(Expr, Expr),
}

/// How a property of a page thing was written (before it is worked out)
pub enum PSpec {
    /// colour words that were understood while reading ("#rrggbb", or "none")
    Colour(String),
    /// a colour in quotes (or with { }): worked out when the page is built
    ColourExpr(Expr),
    /// one word that is not a colour: maybe a variable that holds one
    ColourVar(VarRef),
    Num(Expr),
    Text(Expr),
    /// just the word (rounded may have a number)
    Flag(Option<Expr>),
    Word(String),
}

pub struct PixelArt {
    pub rows: Vec<String>,
    /// letter -> colour ("#rrggbb"), None for see-through
    pub legend: std::collections::HashMap<char, Option<String>>,
}

pub struct PageStmt {
    pub title: Option<Expr>,
    pub props: Vec<(String, PSpec)>,
    pub body: Vec<Stmt>,
}

/// 3D: `make a scene`, `put a cube in NAME ...`, `save NAME as picture "x.png"`
pub struct SceneStmt {
    /// "scene", "object" or "save"
    pub op: &'static str,
    /// cube, sphere, plane, cylinder, camera, light (for "object")
    pub what: String,
    pub name: String,
    /// named numbers and texts: x y z, size, width, height, colour, background, turned, tipped, look x/y/z, view, path
    pub args: Vec<(String, Expr)>,
}

/// `open a window for NAME` and the lines that run again for every picture shown
pub struct WindowStmt {
    pub name: String,
    pub title: Option<Expr>,
    pub body: Vec<Stmt>,
}

pub struct PutStmt {
    pub kind: &'static str,
    pub content: Option<Expr>,
    pub name: Option<String>,
    pub pos: Option<(Expr, Expr)>,
    pub points: Vec<(Expr, Expr)>,
    pub props: Vec<(String, PSpec)>,
    pub body: Vec<Stmt>,
    pub extra: Option<PixelArt>,
}

pub struct FuncDef {
    pub name: Rc<str>,
    pub params: Vec<Rc<str>>,
    pub body: Vec<Stmt>,
    pub nlocals: usize,
    pub local_names: Vec<Rc<str>>,
}

pub struct Stmt {
    pub line: u32,
    pub kind: Kind,
}

pub enum Kind {
    Say(Expr),
    Fail(Expr),
    Set(VarRef, Expr),
    SetField(Place, Expr, Expr),
    Change(VarRef, Expr),
    ChangeItem(Place, Expr, Expr),
    ChangeField(Place, Expr, Expr),
    Add(Expr, Place),
    Subtract(Expr, Place),
    Remove(Expr, Place),
    RemoveAt(Expr, Place),
    Append(Expr, Expr),
    Write(Expr, Expr),
    WriteCsv(Expr, Expr),
    Ask { numeric: bool, prompt: Expr, var: VarRef },
    If(Vec<(Expr, Vec<Stmt>)>, Option<Vec<Stmt>>),
    While(Expr, Vec<Stmt>),
    Times(Expr, Vec<Stmt>),
    For(VarRef, Seq, Vec<Stmt>),
    Define(Rc<FuncDef>, u32),
    Give(Option<Expr>),
    Stop,
    Skip,
    Exit,
    Use(u8),
    Try(Vec<Stmt>, Vec<Stmt>, [VarRef; 3]),
    CallStmt(VarRef, Vec<Expr>),
    Page(Box<PageStmt>),
    Put(Box<PutStmt>),
    Scene(Box<SceneStmt>),
    Window(Box<WindowStmt>),
}
