# HL Native: HumanLang without Python

**Goal:** HumanLang runs by itself, fast, with no Python, like C. Later: 3D, games, movies.

The Python engine (`humanlang/`) stays and keeps working. The new engine is written in Rust in `native/`
and must give the **same output** as the Python one. We prove that by running the same programs through both.

## Phases

1. **Core (started):** numbers, text, lists, records, if / repeat / for each, define / give back, errors, `ask`.
   Fast by design (variables become numbered slots, no slow lookups). Done when `tools/native_diff.py` says MATCH for every core program.
2. **Pages and games:** designed pages, sprites, the game loop, physics, sound. Output to a window (not the browser).
3. **Browser version:** the native engine compiled to WebAssembly, so the website no longer needs Python (Pyodide).
4. **2D engine:** fast sprites and tilemaps, 60 frames per second with many objects.
5. **3D:** a real 3D engine: models, camera, lights, textures, a 3D scene in plain HL words.
6. **3D movies:** render scenes frame by frame to a video file.
7. **A and AA games:** collision, animation, audio, saving, large worlds. (AAA is not a goal for now.)

## Findings (2026-12-07)
- The browser (WebAssembly) build cannot be made inside the sandbox where Claude works (no download of the wasm target). It can be built on GitHub's computers (CI) or on the owner's computer, so phase 3 is still possible, just not testable here.
- Live pages and games are made to run inside the browser today, so they need phase 3 (or a window/server in the native engine).
- 3D pictures and movies were started first because they can be tested here: `docs/3d.md`.

## Honest note
Phases 5 to 7 are very large. Each is its own big project (months, not days). The order above is the order of the work.

## State
Phase 1 done, phase 2 started, a first slice of phase 5/6 (3D pictures, movies) works: the core language and designed pages run natively (pages build byte-identical HTML). Live pages, games and physics are next.
Phase 1: the core language runs natively. 24 of 24 core programs match the Python engine. 40 to 48 times faster than Python on loops and recursion so far.
