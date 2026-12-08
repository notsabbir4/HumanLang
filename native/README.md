# HL Native

This is HumanLang **without Python**. It is a second engine, written in Rust, that runs `.hum` programs by itself.
The Python engine (`humanlang/`) is still the main one and keeps working. HL Native must print **exactly the same**
as the Python engine; a tool checks that (see below).

## Build and run

You need Rust (https://rustup.rs). Then:

    cd native
    cargo build --release
    target/release/hl run ../examples/hello.hum
    target/release/hl check ../examples/hello.hum

## What works now

The core language: say, set, change, add, subtract, remove, ask, if / otherwise, repeat, repeat while, for each,
define / give back, stop, skip, try / if that fails, fail with, lists, records, text and list phrases,
`use math`, `use random`, `use text`, `use files` (read, write, csv), `use dates`.
Error messages, hints and heads-ups are the same as the Python engine's.
**Designed pages** work too: `hl build page.hum` saves the very same HTML as the Python engine (checked byte for byte), and `hl run` saves and opens the page.

**3D works too** (native only): scenes with cubes, spheres, planes, cylinders, lights and a camera, saved as PNG pictures, movies made frame by frame, and a live window with the keyboard. See `docs/3d.md` and `native/examples3d/`.

## What does not work yet

Live pages (`when the button ... is clicked`), games and physics. A program that uses them stops with a message that says so.
The plan for them is in `docs/native.md`.

## Check that it matches Python

    python tools/native_diff.py

It runs every program in `tests/programs`, `native/tests` and `examples` with both engines and prints MATCH,
DIFF (a difference: a bug) or UNSUPPORTED. Today: 29 MATCH, 0 DIFF, 1 UNSUPPORTED (a live page). Pages are also checked by building them with both engines and comparing the HTML.

## Speed (10 million counting steps, and fibonacci of 27; same computer)

| program | Python engine | HL Native |
|---|---|---|
| count to 10 million | 10.4 s | 0.26 s (40x) |
| fibonacci 27 (recursion) | 1.7 s | 0.035 s (48x) |

Still not as fast as C. Next: a compiled form of the program (bytecode) and faster text and list work.
