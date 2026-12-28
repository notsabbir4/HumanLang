# Changelog

## 0.9.2 - 2026-12-29 - "Forge" (Play 1.0)
This release is **Play 1.0 "Forge"**. The HumanLang language itself did not change; the 0.9.2 number labels the release files. Play and HL now have separate version numbers (Play 1.0 / HL 0.9.2).
- Built-in asset library: the Kenney Retro Urban Kit, Blocky Characters and texture packs (CC0) are in the Content Browser, ready to place.
- Clean-up: removed an unused logo file and 5 unused code pieces; each thing now has one place: no second Add menu, no second view-options button in the 3D view, and the Front/Right/Top views only in the view pill and the gizmo; Glow is part of Surface, the one-line Note section on basic shapes is part of Model it, and the bottom panel has one toggle (the status bar) besides the Script button.
- **Play: PBR textures, rigging for any model, car rigs.** Material tab: full PBR maps (colour, normal, roughness, metal, occlusion, height, glow, opacity), tiling, whole sets or zips loaded by file name, packed ORM, on shapes and on imported models. Rig tab: your own skeleton on any model (bones, parts that follow bones, smooth skin, cutting a mesh into loose pieces, clips). Car rig: Easy (mark the wheels, Play builds the rig and makes it drivable) and Independent (your own bones mapped to body and wheels).
- **Games page: games made in Play.** The first one is Courier Run (Kenney assets, CC0). A "Play" game is one page shown in a frame, with a Full screen button.
- **Play: fixes found by building a real game with a Kenney asset pack.** .glb models with outside pictures now keep their textures (no more white models). A zip or pick with many models fills Content > Models at true size. Imported-model heroes now touch pickups and goals (Play waits for models to load before starting). Deeper floor slab and safer start for walking models. The win screen shows the stealth rating only in stealth games.
- **Play: a more professional editor (problem 5).** Content Browser tiles are real 3D pictures with a right-click menu. Selection toolkit (select similar, invert, children/parent, isolate, lasso, F2 rename). Group objects (Ctrl+G). Outliner drag to attach, Shift range select, right-click menu. Asset variants that follow their base asset. Streaming levels that wake and sleep by player distance (activation, not memory streaming).
- **Play: trust (problem 4).** File > Earlier versions of this project (automatic copies: when opened, every 10 minutes, newest 12; open as a copy). Help > Report a problem (system, graphics, counts and errors in one copy-paste, no project content) and a calm message when something unexpected happens. Old project files from earlier Play versions are now part of the tests (they must keep opening and playing); newer-version files are refused safely and extra fields are kept. A new GitHub check runs the real desktop app on Windows, Mac and Linux. The docs' feature table was brought up to date and is now checked by a test.
- **Play: a higher ceiling (problem 3).**
  - **Import**: .fbx, .dae, .stl, .ply and .gltf (with its files) join .glb and .obj; .zip files work too. Models become one .glb in the project, animations included.
  - **Shader code**: a Shader code (GLSL) box for node materials and post-process, with errors shown instead of a black object.
  - **Game as a program** (desktop app): File > Export > Game as a program makes a folder with a program that runs on its own.
- **Play: a real scripting toolbox (problem 2: "the scripting is small").**
  - **Console and debugger**: press the backtick key while playing. Runtime errors and warnings now show with the Script line (no more silent failures), `log` / `warn` / `error` / `assert` steps, a command line to run steps and read values live, a Variables tab, a Profiler tab (time per block, per frame, draw calls), breakpoints (click a line number, or write `breakpoint`) with Continue / Step / Pause.
  - **Tests**: `test "name"` blocks with `assert`, run from Console > Tests inside the running game.
  - **Language**: messages that carry values (`send message "hit" with 5, 7` / `when the message "hit" arrives with a and b`), extra script files (`logic/*.hum` in project folders) with errors that name the file.
  - **Plugins**: your own actions and values written in JavaScript (`Play.action`, `Play.value`, `Play.onFrame`), usable from Script, saved as `plugins/*.js`. Play asks before running a project's plugins.
- **Play (desktop app): project folders, like real code.** File > "Save project as a folder..." / "Open project folder...". The project becomes plain files: `logic/main.hum` (your script), one small JSON file per object in `scene/`, `prefabs/`, `materials/`, `anim.json`, and your real image/sound files in `assets/files/`. Play saves only the files that changed, so Git shows exactly what you did. Edit any file in VS Code and Play reloads it (the camera stays where it was); a broken file pauses saving instead of being overwritten. Your own files and `.git` are never touched.
- **Play: Content Browser, spawnable assets, modifier stack, node canvas, animation editor, curves and geometry nodes, Epic bounce light.**
  - **Content Browser** (Ctrl+Space or the Content button): your assets, shapes, editable shapes, lights, characters and vehicles, your material library and sounds in one drawer; drag a tile into the 3D view (materials and sounds drop onto an object) or double-click. Scripts can now `spawn <asset name> at <object>`: assets you saved are created while the game runs, with their parts attached to each other.
  - **Modifier stack** on every editable shape: Mirror, Array, Solidify, Subdivision, Bevel, Smooth, Displace (noise), Decimate, Triangulate, Wave, Twist, Taper. Add as many as you like, reorder, switch off, bake. Older projects open the same.
  - **Node canvas** for materials and post-process: boxes you drag, wires you pull between dots, free boxes, a big editor window. (The old list is still there: "Show as list".)
  - **Animation editor** for movies (Animation editor button under the timeline): Dope sheet (select, drag, duplicate, delete keys) and Graph editor (curves per X/Y/Z, drag points in time and value, choose how keys blend).
  - **Curves**: Add > Curve: a smooth line through points that becomes a pipe, road strip or plank; drag the dots in the 3D view. **Geometry nodes**: Add > Geometry nodes shape: shapes, move/turn/size, scatter points on a surface, put copies on every point, mirror, array, smooth, bumpy, twist, taper, wave, bevel, spiral and pipe-along-points. Both bake to an ordinary editable shape.
  - **Epic bounce light** (desktop app, Ultra look): a much finer light-probe grid (up to 64x20x64), glossy bounce on shiny surfaces, smoothing over time. Still probe-based, not Unreal's Lumen.
- **Play: Blender-style controls.** Middle mouse orbits, Shift+middle slides, Ctrl+middle or wheel zooms (towards the pointer); numpad 1/3/7 (Ctrl for the other side) give flat orthographic views, 5 switches perspective/orthographic, 0 is the camera, numpad . frames the selection; a clickable axis gizmo with hand/zoom buttons; right-click menu; Z for wireframe. G / R / S now work like Blender, on objects and on points/edges/faces in edit mode: move the mouse, press X Y Z to lock an axis (again for its own direction), type a number, hold Ctrl to snap, Shift for fine, click or Enter to finish, Esc to cancel; Alt+G/R/S resets. Select several things (Shift-click, drag a box on empty space, A, Alt+A) and move, rotate, scale, duplicate (Shift+D), hide (H) or delete them together. View > "Easy controls" brings back drag-to-look-around.
- **Play: parenting and My assets.** Attach objects to each other (Ctrl+P: pick the children, then the parent last; Alt+P frees them; or use the Parent box in the Object tab). Attached things move, turn and grow with their parent, also in games and movies, and the outliner shows them indented. Anything you build can be saved with "Save the selection as my asset" and placed again from Add > My assets, so you build your own library instead of using ready-made ones.

## 0.9.1 - 2026-12-09 - "Play"
- **Play: limits removed.** Waits inside function values, 16 function inputs, huge lists; behaviour-tree habits, shared notes and live highlight; 2D blend spaces, hinge-limited ragdolls that get up smoothly, foot tilt and body-leaning reach; sequence blends; reusable nodes and node materials on models and land; depth of field, motion blur and reflections; shore foam, depth fade, river flow and floating objects; holes in the land and finer sculpting; pickup trucks, buggies, boats, suspension and trailers; moving-platform path finding and floor links; 200,000 CPU particles.
- **Play: Sequencer extras.** Movies: 11 ways to travel between keys incl. a spline and a draggable custom curve; whole-pose keys, mirror pose and a pose library for rigs; IK in movies (feet, hands, look at the camera) with keyable strength; reusable sub-sequences you save from the timeline and place again, faster, looping, moved or turned.
- **Play: node materials and post-process.** Material tab: build a surface from nodes (noise, cells, stripes, checkerboard, colour ramps, edge glow, time) for colour, shine, metal, glow, see-through and bumps, or start from Marble, Lava, Rusty metal, Floor tiles or Hologram. World tab: post-process with vignette, grain, contrast, colour, warm/cool, lens fringes, pixel size, scan lines, ready effects (Old photo, Night vision, Heat haze, Dream) and a custom node effect.
- **Play: behaviour trees (visual AI).** Behaviour tab for characters: build a tree of boxes (Sequence, Selector, Random, Not, Repeat, Cool down, questions like *can see the player* or *health*, actions like *walk to*, *wander*, *wait*, *attack*, *say*), or start from a ready Guard, Villager or Coward tree. New Script action: set flag.
- **Play: animation graphs, IK and ragdolls.** Rig tab: an animation graph (states, blends by speed, conditions, blend times, your own values and triggers) that drives the player and any character; IK so feet follow uneven ground, hands reach objects and the head looks at things; ragdolls (physics-driven limp bodies) for knock-outs and falls, also on death. New Script actions: make X go limp, get up, look at, stop looking, set animation value, fire animation trigger.
- **Play: make 3D games and movies with your mouse** (new **Play** page, and a desktop app). Make a project file, choose **Game** or **Movie**; the two workspaces are different. Blender-style editor with shapes, lights, cameras, models (.glb/.obj), materials, sky, shadows, reflections and glow. Games: behaviours, a Play button with walking, jumping and collisions, export as one web page or a HumanLang script. Movies: a keyframe timeline, camera cuts, render to a video (up to 4K) or PNG frames. Desktop apps for Windows, Mac and Linux are built by the release workflow. **The desktop app is the top-quality version:** *Ultra* (ambient occlusion and a film look, in the editor and in games) and *Cinematic*, a GPU **path tracer** (true bouncing light, reflections and glass, soft shadows, depth of field, denoising) for live previews, stills up to 8K and whole movies. Details and honest limits: `docs/play.md`.
- **Play, bigger:** real physics (Rapier rigid bodies, baked to keyframes in movies), sound (built-in sounds, your own files, 3D emitters, music, a movie soundtrack), skeletal animation (rigged mannequin, glb clips, bone posing, clip blending), big worlds (terrain with level of detail, forests of instanced scatter, automatic LOD for heavy models), and in the desktop app live bounce light from a light-probe grid plus live path tracing while you play (key T). Honest limits are in `docs/play.md`.
- **Play game rules: Script and Flow.** When you start a game you choose **Script** (write HumanLang in plain English, with clickable pieces and plain-word error messages) or **Flow** (Blueprints-style nodes and wires, simpler). Both run on the same engine and Script converts to Flow. New **stealth kit**: guards and civilians with vision, a target, disguises, items, locked doors, restricted areas, hiding places, objectives, alert and a Silent Assassin rating, plus a new **Villa job** sample game. Details: `docs/play.md`.
- **Play: any kind of game.** Player health and object health, a gun, enemies that chase and attack, spawning copies, top-down and side cameras, variables on screen; new Script and Flow events and actions for them, and a new **Arena survival** shooter sample. `docs/play.md` now says plainly how much of Unreal Engine 5 is and is not in Play.
- **Play: Blank project.** The New project screen now starts with a **Blank project** (game or movie): an empty world, nothing placed, so you can build from zero. The sample projects are still there. The **desktop app is the full version** of Play and the website is a demo that only gets what works in a browser; Help > "What is in the app and what is coming" lists which is which.
- **Play: particles (an effects system).** Add > Effects: fire, smoke, sparks, explosion, debris chunks, snow, rain, falling leaves, fireflies, magic dust. Each can be reshaped in a full Particles tab: emitter shapes (point, sphere, box, cone, disc, ring, or the surface of any object), bursts, wind, drag, turbulence, swirl, attraction, **collisions with the ground, objects and terrain** (bounce, friction, splashes and sparks on impact), flat, streak or **real 3D mesh particles**, colour and size over life, glow or solid blending, sorting, an emitter light, up to 20,000 particles. Script and Flow get *start effect*, *stop effect* and *burst effect*. Movies render them the same every time. Also trails, soft edges where particles meet surfaces, sprite sheets and your own pictures, and a graphics-card mode for up to 2 million particles.
- **Play: menus and buttons (like Unreal's UMG, made simple).** New **Menus** button in games opens a designer: pick a ready screen (Title, Pause menu, Game over, health and score display) or an empty one, then add text, buttons, boxes, pictures and bars, drag them on a 16:9 picture, and set colours, sizes and what a button does (close, open another screen, restart, leave) with no code. Bars can show health, score or any variable; text like {score} shows live values. Title and pause screens stop the game while open; a key (P) opens and closes a screen. Script and Flow get *the button X is clicked*, *show screen*, *hide screen*, *set text of*, *restart the game*, *quit the game*. Also sliders, switches, text entry, scrolling lists, dropdowns, fonts (or your own font file), screen animations and keyboard/gamepad navigation.
- **Play: levels and save games.** Project tab > Levels: split a game into levels (each object says which level it belongs to, or every level); *go to level X* moves the player there, carrying variables, items, health and objectives, and the player appears at an object named Start in that level. *Save the game* / *load the game* store variables, items, health, objectives, the player's place, where things have moved or been picked up, and which doors are open; a title-screen Continue button loads it (greyed out when there is no save). *Remember X* keeps a variable (for example a volume slider) between plays. New: *when the level X starts*, *a saved game exists*, *the current level is X*. Menus also got auto-layout stacks (column, row, grid); graphics-card particles now settle on nearby boxes and balls.
- **Play: fewer limits.** Saves now keep guards and enemies (dead or alive, suspicion, health), spawned copies, timers and destructible health; levels can be loaded together with neighbours and changes fade through black; particles hit cylinders and cones exactly and models part by part, graphics-card particles land on terrain, and the path tracer shows particles as glowing or solid spheres.
- **Play: functions and lists.** *define name with inputs*, *run name with ...*, *give back*, private *let* variables, and lists (*make list*, *add to list*, *remove item*, *for each*, *item N of*, *length of*, *contains*, *random item of*) in both Script and Flow.
- **Play: vehicles and path finding.** Add > Vehicle gives a drivable car (F to get in/out, drifting, hills, walls, autopilot with *send Car to Spot*, Script events and words). Guards and enemies now walk round walls (A* path finding on a walk-around map).
- **Play: 3D modelling.** Make your own shapes: editable meshes (Add > Modelling, or press Tab on any shape). Edit mode with points/edges/faces, extrude, inset, loop cut, subdivide, dissolve, weld, fill, soft move, mirror, smooth subdivision with sharp edges, thickness, copies; Sculpt mode with 9 brushes and live extra detail; booleans (join, cut out, keep overlap); .obj export. No true bevel, UV editor or vertex paint yet.
- **Play: modelling without the old limits.** True Bevel, Knife, Bridge, Spin, Fatten/Shrink, Separate, Duplicate, Symmetrize, Remesh and Clean up; Cut out now cleans itself. A UV editor (seams, unwrap methods, packing, stretch view, checker). Vertex painting with colour brushes. Sculpting can remove triangles as well as add them. Rigging of your own meshes: skeleton templates, auto and painted weights, bone editing, keyframed clips with ready-made walk, run, idle, wave and jump.
- **Play: landscape, foliage and water.** Sculpt a terrain with brushes (raise, lower, smooth, flatten, rough, terrace, erode, ridge), paint four ground layers, erode the whole land, import and export height pictures; paint trees, rocks, bushes and grass by hand; Add > Water with waves and ripples, and the player can wade and swim (`when the player is swimming`).
- **Play editor:** drag the edges of the right panel, the bottom panel and the outliner to resize them (remembered; View > Reset panel sizes), a cleaner default layout (the code panel starts hidden in games), and you can grab any object in the viewport and drag it: it follows the mouse at once (Shift lifts it up and down).
- **Play samples:** all 8 sample projects rebuilt with much richer scenes and real preview pictures; characters now show their idle pose in the editor and movie clips and bone keys play on the timeline.
- A second engine written in Rust that runs HumanLang without Python (folder `native/`, command `hl`). It matches the Python engine's output on every core program (`python tools/native_diff.py`) and is about 40 to 48 times faster on loops and recursion. Designed pages and sprites pictures work and build the same HTML; live pages and games are not in it yet. **3D:** scenes with shapes, lights and a camera saved as PNG pictures, and movies frame by frame a live window you steer with the keyboard and mouse, and named things you can move, ask about and remove, enough for a small 3D game (`docs/3d.md`). Plan: `docs/native.md`.


## 0.8.1 - "Sprite Editor"
- The Playground's Run button no longer gets ignored while the page is loading or a preview is building: a click is remembered and runs as soon as it can.
- Pressing Run while HumanLang is still loading now says so in the output box and runs your program by itself when loading finishes; the automatic first run can no longer get stuck.
- The Playground preview now checks that the page really drew; a blank white preview reloads itself (up to 3 times) and tells you if it still cannot show.
- The scientific calculator's screen is full width, shrinks long numbers and never spills out of the box.
- Big answers on the calculator show the short way (5.99999e+20) and the history line is shortened instead of spilling out.
**The Visual Sprite Editor: draw a sprite with your mouse, get the HumanLang code.** Open **Sprites** in the website menu.
Nothing changes in the language: the editor writes (and reads) the same `make a sprite called NAME with pixel size N and M frames`
letter-grid text HumanLang already has, so what it makes runs in the real interpreter unchanged and the old way of writing
sprites by hand works exactly as before. You can go back and forth: draw, export, edit the code by hand, import it again.
- **A real calculator in the Examples menu:** "A scientific calculator" replaces the old "A calculator's looks" (which only drew the buttons). It is a full calculator: digits, + - × ÷, brackets, ^, x², √, !, %, sin cos tan (degrees), ln, log, abs, 1/x, π and e, an Ans button, backspace and AC, and a friendly message instead of a crash (for example for a division by zero). It is written in HumanLang itself with live pages and `calculate`.
- **A tidy Examples menu in the Playground:** 13 useful examples in four groups (Start here, Small programs, Pictures and pages, Games) with friendly names instead of file names. The test files and duplicates are gone from the menu (the files stay in the repo), and every game on the Games page still opens in the Playground from its "Edit in Playground" link.
- **A hands-on lesson with the mascot:** the first time you open the editor (and any time from the Help button) the HumanLang mascot teaches you in 7 short steps: pick a colour, draw a heart, erase a pixel, add a second frame, draw the heart again higher, press Play, and export. The picture to draw is shown on the canvas as faint dashed squares (with a counter such as "Coloured 7 of 11 squares"), the pixel to erase is marked with a red cross, and each step highlights the right button and waits until you have really done it (Next stays grey until then). The last card says what to do with the code. A progress bar shows how far you are, and Back and Skip are always there. It runs on a practice sprite, and your own sprite is put back afterwards.
- **A workspace laid out like Blender's:** tools in a slim column on the left (all eight always visible), the picture in the middle with its options and zoom above it, Colour and Sprite panels on the right (click a title to fold it), the frames timeline along the bottom and a status line under that. On a computer the editor fills the window, so nothing needs scrolling. Phones get a stacked layout.
- **Tools:** Draw, Erase, Fill (flood fill), Pick (eyedropper), Line, Box and Circle (outline or filled), Move. Click-and-drag,
  zoom (wheel, pinch or buttons), pan (Space, middle mouse, or Move), a see-through checkerboard, a grid, always-sharp pixels,
  and the pixel under the cursor shown. Shortcuts: P E F I L R C H, Ctrl+Z / Ctrl+Y, Ctrl+S.
- **Colours:** a colour picker, a hex box, recent colours, and a custom palette you can add to and remove from.
- **Sprite settings:** any size from 1 to 256 (8x8 up to 64x64, or your own), resize, and the pixel size 1 to 64.
- **Animation:** frame thumbnails, add / copy / delete / move frames, a faint "frame before" to line things up, playback with a speed
  control, and a Preview that shows it as a game would.
- **Export to HumanLang:** the code with a Copy button, a Download, and a ready-to-run example program. Common colours get their usual
  letters (r, b, g, y, p ...) and colour words (`red`, `skin`); others get `"#rrggbb"`. Colours are never dropped: if a picture has
  more colours than letters, the editor says so and offers "Fewer colours".
- **Export has two choices:** **Ready to run** (default: the sprite plus a tiny game that shows it, so pasting it into the Playground and
  pressing Run shows your picture) and **Just the sprite** (to put in your own game). A sprite-only program in the Playground now
  explains that a sprite needs a game to draw it, instead of saying "printed nothing".
- **Playground game preview fixes (phones):** a small game was stretched tall (the preview was measured while hidden, and a text-screen
  minimum height squashed pixel art), and a game that listens to no keys no longer shows touch buttons.
- **Import code:** paste or open a sprite written by hand and it becomes a picture to edit; a mistake is explained by line.
- **Save and open** in your browser (and as files), and **in your website account** when you are signed in (Save keeps both up to date, Open lists them under "In your account", and they show on your Account page), undo and redo that remember only what changed, a draft that survives a closed
  tab, a short hands-on lesson, and a layout that works on phones.

## 0.7.1 - 2026-11-27 - "Flash"
**HL v0.7.1 - Flash: a faster, smoother HumanLang everywhere** (the website, the Playground, and `hl` on your computer, because they
all run the same HumanLang engine). The courses, Odyssey and the other 0.6.2 work are part of this release too.
- **A faster engine.** Sums, tests, `item of`, `if`, `set`, `add`, `give back` and calls inside code that runs again and again
  (every frame, functions, loops) are turned into ready-made small functions the second time they run; drawing colours are
  remembered, and `floor of` / `abs` are quick. Results and mistake messages are exactly the same (tested against the plain way).
  Games gain the most: a frame of HUMANLANG ODYSSEY takes about 35% less time and PLANET DEFENDERS 2 about 45% less (measured in the
  browser's Python). Plain programs with loops get about 10-25% faster.
- **No more sudden hiccups.** Python's clean-up used to look through the game's whole program every so often (10-20 ms on a computer,
  much more on a phone), which showed as a sudden stutter. The program is now set aside while the game plays, so the clean-up is
  instant (0.03 ms) and rarer. Sound effects also stopped re-making their "noise" every shot, and the same sound twice within
  45 ms plays once.
- **Even pace on slow devices.** A device that cannot keep up now plays the game a little slower but evenly (every frame drawn),
  instead of jumping; a quick device that hits a small hiccup catches up with up to 3 frames in one go. The next frame starts
  the moment the last one is back. Games you run with `hl run` or save with `hl build` get this too.
- **Lighter drawing:** the game screen is opaque (faster to put on the screen), and ODYSSEY's painting world uses a quicker colour lookup.
- **Intro video as a curtain (HUMANLANG ODYSSEY and future games):** the logo video plays the moment you press Play while the game
  loads behind it. A game opts in with a `curtain` file in games/index.json. On phones there is no Skip button.

## 0.6.2 - 2026-11-16 (rolled into 0.7.1)
**All four courses are interactive now**, and the mascot is in them.
- **Designer Go, Game Maker and Master 2.0** are interactive like Beginner+: 6 units each with short lessons, quick questions
  (predict, fill the gap, put in order, find the bug, write a line, follow the program, follow a game frame by frame), a test after
  every unit, extra practice from your own mistakes, a 20-question final exam, a grade (A+ to F) and a certificate with the course
  name. Every answer is checked by really running HumanLang. Pages you build in Designer Go are shown right in the question.
- **The HL mascot** reacts to what you do, using the 20 reaction pictures: a thumbs up or "Good job!" for a right answer, "cool"
  for a streak, a sad or dizzy face for mistakes, a party for a perfect round, and it falls asleep if you stop for a while.
- **Smoother, livelier screens:** screens and cards glide in one after another, buttons press down and bounce back, answers pop
  or shake, put-in-order tiles glide to their new place, numbers count up, the progress bar fills smoothly, and there is
  confetti for good results. People who ask their device for less motion get none of it.
- **Home and Account:** the Home button continues the course you used last. The Account page shows all four courses, and your
  progress in every course is kept in your account when you are signed in.
- **Intro video as a curtain (HUMANLANG ODYSSEY and future games):** the logo video plays the moment you press Play while the game
  loads behind it, so you don't wait. A game opts in with a `curtain` file in games/index.json. On phones there is no Skip button.
- **PLANET DEFENDERS 2 update:** bosses last long on every level (XERON 90, OBLIVAR 220 hits) and only hit harder on harder levels.
  A **health bar** replaces the lives: red as blood, and with OBLIVAR-X it turns **purple**, in the style of OBLIVAR, takes the
  hits first and heals you a little. The extra-life skill is now a health pack (and bosses drop two while you fight them). Every boss
  has several attacks, and each one has a way through, with a hint on the screen: XERON uses a fan of shots, twin guns, a wall of
  fire with a hole and a diving attack (a red column shows where it will land); OBLIVAR uses a fan with a gap where you stand, fast
  shots, fire rain, laser beams (flashing warning lines first) and a faster wall of fire.
- Course pages are now one page each (the old lesson-by-lesson pages for these three courses are gone; "Read all chapters" still works).
- **Videos in games:** `play video "intro.mp4"` (also `play the video "intro.mp4"`) shows a video over the game; the game waits until it
  ends, and a click, tap, Esc, Space or Enter skips it. Video files go next to the program (up to 3 MB) and work in the Playground,
  `hl build`, and on the Games page.
- **Playground: Upload and a new toolbar.** A new **Upload** button opens a `.hum` file from your computer in the editor (or drop the file
  on the editor). The toolbar is tidier: Run, Stop and Step through on the left; Upload, Download and Save, then Share link,
  Collaborate and Post to Community as grouped buttons with icons, all one height; and it wraps neatly on small screens.
- **Phones: games fit the screen and play sideways by default.** On a phone the game opens in landscape on its own (full screen and a
  landscape lock where the phone allows it; where it does not, the page turns the game itself). There is no "Play in landscape" button
  any more, and a round ✕ in the corner goes back to the games list. The touch buttons now live inside the game box, so they stay on
  screen in full screen too. Nothing changes on computers.
- **New touch controls, built for thumbs:** the left thumb gets a cross (or two big run buttons when the game does not use up/down);
  the right thumb gets a big **A** (jump) in the corner and **B** on a small arc above it. Buttons are 56 to 88 pixels, sit clear of
  the screen edges, can be slid between without lifting the thumb, work with several fingers at once, and buzz a little on Android.
- **HumanLang Odyssey:** once all seven worlds are finished, the Motherboard night sky holds a fireworks show: six rockets take turns and burst into colourful sparks.
- **New word: `continue the music "song.mp3"`.** Playing another song puts the first one on a shelf where it stopped; `continue the music`
  takes it off the shelf and goes on from that place (it starts from the beginning if nothing was interrupted).
- **PLANET DEFENDERS 2:** four new songs (home page, game, XERON, OBLIVAR). The game song stops when a boss comes and goes on from the same
  place after the boss is beaten. A new level, **TRAINING**: tiny hits, gentle bosses (as long as ever) that drop six skills instead of two.
- **PLANET DEFENDERS 2:** a boss now comes after every 6 waves (after wave 6, 12, 18 ...). It was every third wave.
  Special fights: after wave 40, OBLIVAR and then XERON; 6 normal waves later, OBLIVAR and then 2 XERON; then normal again; and after wave 60 an OBLIVAR who always drops **OBLIVAR-X FOREVER** (the ship stays transformed, no time limit, and the purple bar slowly fills again).
- **Engine fix (bodies and tiles):** a body wider or taller than one tile no longer falls through a single tile or walks through a single
  block. Landing and wall checks now look along the whole edge of the body, not just its corners.
- **HumanLang Odyssey:** losing all 3 hearts now restarts the level (it used to hand out 3 new hearts). Falling in a pit costs a heart.
  Level 6 is easier: a flat arena with two low shelves, a slower boss with 8 hits, and a warning before each bolt.
  New music: Exploration Menu plays on the title screen and in the hub, and Nimble Motif plays in every level.
- **New game, HUMANLANG ODYSSEY:** the HL mascot hero, a 480 x 270 screen, your logo reveal at the start and seven worlds: Say Hello, Lists and
  Machines, Word and Number Town (code gates with Echo), Pixel Gallery (paint a picture), Platform Peaks, the Boss Citadel (the Glitch King) and
  Your World (build, save and play your own level). All art is drawn at pixel size 1.

## 0.6.1.1 - 2026-11-13
- **New licence:** HumanLang is still **free to use** (the website, Playground, installers, courses and games), and what you make
  with it is yours. From this version it is **not free to copy**: the new [HumanLang License](https://github.com/notsabbir4/HumanLang/blob/main/LICENSE)
  does not allow publishing copies, forks or modified versions, or using the HumanLang name and logo for something else.
  Releases up to 0.6.1 stay under the MIT License they were published with.
- Website footer and README now say "free to use" and link the licence.

## 0.6.1 - 2026-11-13
HumanLang can now build **real apps**: pages that react to clicks, formulas, saved data, your own pictures and music,
platformer physics, a step-by-step debugger, and games and pages that work on phones and offline.

### New
- **Live pages:** `put an input called amount`, then `when the button "Add" is clicked` (or `when the input amount changes`).
  `the number in amount` / `the text in amount` read a text box. After a click the page's own lines run again, so the page
  always shows the latest values. Works in the Playground, in VS Code and in saved pages (`hl build`).
- **Formulas from text:** `calculate "2 * (3 + 4)"`: brackets, order of operations, `^`, `%`, `!`, `pi`, `sqrt`, `sin`... Safe
  for anything a person types.
- **Remembering:** `remember score`, `remember 5 as "lucky"`, `recall score`, `forget score`. Saved in `.hl-memory` next to the
  program, or in the browser (Playground, saved pages and games).
- **Phones:** games show touch buttons on phones and tablets (only the keys the game uses).
- **Offline:** `hl build FILE.hum --offline` packs Python for the browser inside the page (about 18 MB), so pages and games work
  with no internet at all.
- **Post to Community** button in the Playground: opens the GitHub post form with your title, category and code filled in.
- **VS Code:** `Run` now plays a game (and runs live pages) in a panel beside the editor.
- **Platformer physics:** `make a body called hero at 20, 40 with size 12 by 16`, `make the body hero run left / jump`,
  `update the body hero on the map level with solid "#"`, `draw the sprite hero at the body hero`.
- **Your own files:** pictures, sounds and music next to the program (Playground: the **Files** tab):
  `draw the picture "face.png" at 10, 10 with size 32 by 32`, `play the sound "boom.wav"`, `play the music "theme.mp3"`,
  `stop the music`. Five built-in background tunes: `adventure`, `chill`, `chase`, and `boss`, `doom` for boss fights.
- **Debugger:** `hl debug FILE.hum` and the Playground's **Step through** button show every line in plain words, with the
  variables that changed.
- **Speed:** a faster path for whole-number maths in games (the four arcade games take under 1 ms a frame).
- **PLANET DEFENDERS 2** on the Games page: a full game with a home page, an instruction guide, four levels (easy, medium,
  hard, impossible: fewer skills and one life), endless waves, score for every second you survive, skills that drop and must
  be caught (shield, full power, invisible, time warp, nova, extra life), a bonus UFO, background music, saved best scores,
  and phone play (drag to steer, touching fires). Inspect explains how it was made.
  **Boss fights:** every third wave XERON or the main boss OBLIVAR (4 fights in 10) comes, tougher on harder levels. OBLIVAR turns the
  sky blood red, changes the music (new built-in tunes `boss` and `doom`) and can drop the rare skill **OBLIVAR-X**, which
  transforms your ship into a new one (5 guns, piercing shots, double boss damage, bombs cannot hurt it).
- Games on a phone: a finger dragged over a game counts as clicks, the touch buttons fit narrow screens, the game fills a phone's
  width, and text in a game can be centred (`align center`) or right-aligned.
- Tutorial chapters 15-18, reference sections, editor words.
- **Website accounts:** sign in with GitHub (Account page) and edit your profile: display name, about you, favourite thing,
  your colour, a badge, and whether to show your GitHub photo.
- **Code together, live:** in the Playground press **Collaborate**, start a shared program and send the code or link. Everyone
  sees the same text, who is in the room, where each person's cursor is, and what they are typing, in their own colour.
- **Tutorial courses:** the Tutorial page now asks you to choose a course: **Beginner+**, **Designer Go**, **Game Maker** or
  **Master 2.0**. Each course is a few short lessons, one page each, with Back and Next and a progress bar (kept in your
  browser only). You do not have to learn everything. All 19 chapters are still on one page for people who want them.
- **Beginner+ is now interactive, like Duolingo:** 10 units, each taught part by part with short questions (predict the output,
  fill the gap, put lines in order, find the bug, write a line, follow a variable). Wrong answers come back until you get them
  right and show a tip for that exact kind of mistake. A part that goes badly gets extra practice, every unit ends with a test,
  and **Practise my weak spots** builds new questions from the mistakes you make. A 25-question final exam gives a grade
  (**A+, A, A-, B, C, D, F**; F is a fail) and a **certificate** with your name, drawn as a proper certificate (PNG or print/PDF). Every answer in the course
  is checked by really running HumanLang in the tests.
  **Sound effects:** a happy chime for a right answer, a low buzz for a wrong one, little taps, and short tunes when you finish a
  part, pass a test or get your grade. Made in the browser (no sound files), with a mute button that is remembered.
  **Certificate:** your own certificate with your name, grade, date and score, as a PNG or to print. **Home page:** a
  "Continue Beginner+" button that shows your progress. **Account:** when you are signed in, Beginner+ progress is kept in your
  account (private to you), so it follows you to other devices, and your Account page shows it.
- **Download and save:** the Playground has **Download .hum** (your program as a file) and **Save** (keeps it in your account;
  sign in with GitHub). Saved programs are listed on the Account page, where you can open or delete them.
- **Phone menu:** on a phone, every page link sits under a three-dot button; Sign in stays visible. The Playground's button
  row scrolls sideways instead of piling up.

## 0.5.1 - 2026-11-07
HumanLang can now make **2D arcade games**: platformers, maze chasers, shoot-em-ups, ladder climbers. A game is
written in plain words (sprites, tile maps, keys and a frame loop), runs in the Playground, opens in your browser with
`hl run`, and saves as one web page with `hl build`.

### New
- **Sprites:** `make a sprite called ship`, then `where` letters and one line of text per row of squares (like pixel
  art). `with 2 frames` makes a flip-book; `draw the sprite ship at x, y frame 2 facing left` draws one.
- **Maps:** `make a map called level with tile size 16`. A tile is a colour or a sprite. `tile at x, y of level`,
  `tile in column 3, row 2 of level`, `change tile at x, y of level to "."`, `how many columns in level`.
- **The game:** `play a game titled "T" with size 320 by 240 and background black`, with parts `when the game starts`,
  `every frame`, `every 2 seconds`, `when the key "space" is pressed` and `when the mouse is clicked`.
- **Inside a game:** `key "left" is down`, `mouse x`, `the sprite A at x, y touches the sprite B at x, y`,
  `move the camera to x, y` (scrolling levels), `play the sound "coin"` (11 built-in sounds, no files),
  `stop the game`, `frame number`, `game time`. The shapes and text of pages (`put a circle ...`) also draw in a game.
- **Everywhere:** `for each n from 1 to 10` (a loop over whole numbers).
- **Four original arcade games** on the **Games** page (and in the `games` folder): Planet Defenders, Maze Muncher,
  Crate Climber and Sky Runner. Each has a test that plays it, and the platformer and the ladder game are checked to be
  winnable.
- **Inspect:** every game on the Games page (the stories too) has an **Inspect** button: the real code with line
  numbers, and a step-by-step explanation; press a step and its lines light up.
- **Play and share:** the Playground runs a game in the Preview tab (about 60 pictures a second); `hl run game.hum`
  opens it in the browser; `hl build game.hum` saves `game.html` for any website (it needs the internet to start, to
  load the part that runs HL in the browser).
- Tutorial chapter 14 "Games: sprites, keys and a game loop" (the old chapter 14 is now 15) and a reference section,
  with every example played by the docs tests.
- Editors: new words and snippets (`sprite`, `map`, `game`, `key`) in VS Code, and completion for the game words.
- A heads-up when `set` inside a game part makes a private variable that hides one made outside (use `change`).

- **Games page:** the four arcade games sit beside the story games, with pictures, a Play button and **Inspect**:
  the real code next to a step-by-step "How it works" for every game.
- **Community page:** share what you made with HumanLang. Every post gets its own **Post ID** the moment it is made,
  you can find any post by its ID, and the Playground can run a post. A bot reads each post (it never runs it) and only
  publishes programs that are 100% HumanLang; copies and rule-breaking lead to removal and a ban (see the rules on the
  page). Official HumanLang examples are posted by the **HumanLang profile, marked with a blue tick**.

### Fixed
- Pixel art: a colour written as a code in quotes (`where "a" is "#ff8800"`) now works.

### Good to know
- The Windows, macOS and Linux programs now carry HumanLang's own files so `hl build` works for games there too.
- Not yet: touch controls for phones, sound files, and games that ask questions with `ask`.

## 0.4.1 - 2026-11-06

HumanLang can now **design**. Until now a program could only print words. Now it can show a page with text, buttons,
boxes and grids, draw shapes (a football, a house) and make pixel art (a little person), all in plain words, so a
beginner can make how something looks without learning another language. Clicks and buttons that do things come next.

### New
- **Pages:** `show a page titled "My page"` starts a page, and `put a heading`, `put a text`, `put a button`,
  `put an input`, `put a box` and `put a row` fill it. Looks go after `with`: `background`, `colour`, `size`, `bold`,
  `rounded`, `shadow`, `padding`, `space between`, `columns` (a grid), `width`, `height`, `align` and more. Colours are
  names (`sky blue`, `dark red`), codes like `"#ff8800"`, or a variable holding one.
- **Drawings:** `put a drawing`, then shapes at a spot: `circle`, `oval`, `rectangle`, `square`, `triangle`, `line`,
  `polygon` and `text`.
- **Pixel art:** `put pixel art` with `where "h" is brown` and one line of letters per row of squares.
- Pages are built by a real program, so `for each`, `repeat`, `if`, variables and functions work inside them.
  A calculator's 16 buttons are one loop; a function can draw a ball again and again.
- **See it where you work:** the website Playground shows a **Preview** tab that follows your typing; in VS Code the
  Run button (or "HumanLang: Open design preview") shows a preview beside your code; `hl run` opens the page in your
  browser; `hl build FILE.hum` saves it as one web page (`FILE.html`) you can put on any website; `hl page` gives the
  page to other tools.
- Clear mistakes for pages: unknown colours suggest the right one, a thing that can't have a look lists what it can
  have, pixel-art rows that don't match say which line is wrong.
- New tutorial chapter "Design: pages, buttons and drawings" and a reference section, with the real result shown
  next to every example on the website. Three examples in the Playground: a calculator's looks, a football, a pixel hero.
- Editors: new colours and snippets (`page`, `button`, `drawing`, `pixelart`) in VS Code, and completion for the new words.

### Notes
- The new words (`show a page`, `put a ...`) only mean something at the start of a line in a page, so programs that
  already use `show`, `put` or `page` as names keep working.
- Pages are safe: they contain no scripts, and everything you write is escaped.

## 0.3.1.1 - 2026-11-03

### New
- **Download page.** The website now has real download buttons (it picks your system), a very simple step-by-step
  install guide for Windows, Mac and Linux, and one-line installs for Mac and Linux. The "install with Python" option
  was removed from the page.
- **VS Code extension download.** `HumanLang-VSCode.vsix` is now part of every release. It gives colours, live error
  messages, snippets and a **Run** button (also Ctrl+F5) for `.hum` files.
- **Editors guide.** A new page explains, step by step, how to set up VS Code (and VSCodium, Cursor, Windsurf) and how
  to run HumanLang from Notepad++, Sublime Text, JetBrains editors, Vim/Neovim, Emacs, Helix and Zed, plus language
  server settings for editors that support them.
- **What's new page** on the website, built from this changelog.
- **New game: PROJECT ORPHEUS** on the Games page, and pictures for both games (on the cards and on each game's page).
- **Typing animation in games.** Game text now appears letter by letter, like someone typing, so there is time to
  read it. Click the screen or press Space to skip ahead, and choose Slow, Normal, Fast or Instant. The choice is
  remembered, and people who ask their computer for less motion get Instant.
- Version numbers now follow the rules in `docs/versioning.md`: small `0.3.1` to `0.3.1.1`, big `0.3.1` to `0.3.2`,
  massive `0.3.1` to `0.4.1`. `python tools/bump_version.py small|big|massive` does the bump.

## 0.3.1 - 2026-11-02

### New
- **Windows installer.** Each release now has `HumanLang-Setup.exe`. Double-click it and `.hum` files get the HumanLang
  icon in File Explorer, double-clicking a `.hum` file runs it (the window stays open so you can read the result),
  and you can type `hl` in any terminal. It installs for you only (no administrator password) and uninstalls from
  Windows "Installed apps". Windows may show a "protected your PC" notice because the installer is not signed:
  choose "More info", then "Run anyway".

### Fixed
- The release no longer tries to upload to PyPI (the name `humanlang` there belongs to another project).
- The README install line no longer points to that other project.

## 0.3.0 - 2026-11-02
Found by stress-testing HumanLang with a CSV processor, a five-file project and 94 deliberately broken programs
(see `stress/FINDINGS_4-6.md`). Every problem those programs hit is addressed below.

### New
- **Use other files:** `use "helpers.hum"` brings in another HumanLang file (once, however often it is named; names are
  looked up next to the file that says `use`). Errors, heads-ups and `hl check` name the file and line.
  HL prints a heads-up when a `define` (or `set`) replaces a function or variable of the same name, in any file.
- **Exact numbers.** `0.1 + 0.2 is 0.3` is now `yes`, and money adds up like it does on paper. New phrases:
  `round of X to 2 places`, `text of X to 2 places` (so `12.5` prints as `12.50`), and `A divided evenly by B`
  (the whole part of a division, exact for numbers of any size).
- **Limits and safe stops.** A text or list made by joining is stopped at 50 million letters / 10 million items, a
  program that prints more than 20 million letters is stopped, and running out of memory is a message instead of a
  crash. `hl run --time-limit SECONDS` and `--max-output LETTERS` stop a runaway program, and Ctrl+C says which line
  it was on. `repeat forever` is a loop you leave with `stop`.
- **Where an error happened.** An error inside a function lists the calls that led to it ("called from line 4, inside
  middle").
- **Telling errors apart.** Inside `if that fails`, `problem_line` is the line it happened on and `problem_kind` is
  `"fail"` for your own `fail with` and `"error"` for a mistake HumanLang found. `problem` is unchanged.
- **CSV:** `read csv PATH` (a list of records named by the first line), `read csv PATH as rows`, and
  `write csv LIST to file PATH`. Quoted commas, quotes and line breaks, blank lines, Windows line endings and a
  leading byte-order mark all work.
- **Escapes:** `"\r"` is a carriage return. An escape HL does not know (like `\U` in `"C:\Users"`) now prints a
  heads-up; it still stays as two characters.
- **Places:** brackets around a place work (`change field out of (item at of books) to 9`), and
  `remove item 3 from list` removes by position.
- Clearer messages: text values are quoted (`but got "a"`), `my-name` explains that names use `_`, a number used as
  yes/no suggests `if x is not 0`, and `import`/`include`/`require` point to `use "file.hum"`.

### Breaking (and how to update)
- **Numbers are exact decimals instead of binary floats.** Programs that printed `0.3` for `0.1 + 0.2` still do; what
  changes is that comparisons now agree with what is shown (`0.1 + 0.2 is 0.3` was `no`, and is now `yes`), and
  `round` of values like `5 * 1.005 * 100` follows the exact value. Fractions keep 40 digits, so `1 / 3 * 3 is 1` is
  still `no`. Results beyond 40 digits are rounded and shown like `1.5e+400` (they were `infinity` before 1e308).
- `split TEXT by ""` and `replace "" by ... in TEXT` are now errors (they split into letters / put text between
  every letter, which was almost never meant). To go through the letters, write `for each letter in text`.
- `"\r"` in text is now a carriage return (it was two characters, a backslash and `r`).
- `number of` and `ask number` accept only the digits 0 to 9 (they accepted other scripts' digits, such as Arabic-Indic).

### Still planned
- The rule that a function call takes everything to its right (see 0.2.0) is unchanged and still has a heads-up.

## 0.2.0 - 2026-11-01
Found by stress-testing HumanLang with a calculator, a grade manager and a file-based contact manager
(see `stress/FINDINGS_1-3.md`). Every problem those programs hit is addressed below.

### New
- **Heads-ups.** `hl run`, `hl check`, the editor and the playground now warn when `set` inside a function
  hides a variable of the same name from outside (use `change` to update it). The program still runs the same.
- **`fail with "message"`** raises your own error; `try` catches it. **`stop the program`** ends everything,
  from inside functions and loops too.
- **Records:** `record with name "Ann" and age 30`, `field name of person`, `change field` / `set field`,
  `person has field phone`, `keys of person`, `empty record`, `is a record`.
- **Changing things inside things:** `add 5 to item 2 of scores`, `change item 2 of item 1 of grid to 9`,
  `remove`/`subtract` the same way, and `field KEY of ...` anywhere a place is allowed.
- **Sorting by a field:** `sorted of people by field age`.
- **Text:** `first 3 letters of`, `last 3 letters of`, `letters 2 to 4 of`, `find "x" in text` (position or 0);
  the same on lists with `items`. (`use text`)
- **Files:** `file exists PATH`, `add VALUE to file PATH` (append), clearer errors that tell a missing file from a
  folder or a permission problem, and `read file` and program files skip a leading byte-order mark.
- **Type tests:** `x is a number`, `is a text`, `is a list`, `is a record` (and `is not a ...`).
- **Better error trail:** when `nothing` causes an error later, the message says which function gave it back.
- Nested lists print with brackets, `list of (list of 1, 2), (list of 3)`, so you can tell the nesting.
- Migration hints for `raise`/`throw`, `exit`, `substring`, `indexOf`, `dict`/`struct` and more.

### Breaking (and how to update)
- **`sorted of` text now sorts like a dictionary**: capitals and accents are ignored, so
  `apple, Banana, Émile, Zoe` instead of `Banana, Zoe, apple, Émile`. Numbers are unchanged. Programs that relied on
  capitals sorting first will see a different order.

### Deprecated (will change in a later 0.x version)
- **A function call takes everything to its right as its input** (`f with 2 + 1` is `f with (2 + 1)`), unlike
  the built-in phrases. 0.2.0 only prints a heads-up. To be safe, write `f with (2 + 1)` or `(f with 2) + 1`.

### Fixed
- `hl` and the playground accept program files saved with a byte-order mark (some Windows editors add one).
- Writing to a folder or a file you may not change now says so.

## 0.1.1 - 2026-10-29
- Faster: programs run about twice as fast (loops, arithmetic, text, function calls).
- Friendlier errors for people coming from other languages: `print`, `return`, `else`, `elif`, `while`,
  `true`/`false`/`null`, `==`, `&&`, `[ ]`, `len(x)` and more now point to the HL way
  (see "Coming from another language" in the reference).
- Suggestions no longer propose a longer name that merely contains the word you typed.
- New: versioning policy, language-proposal process, roadmap, issue forms and community guide.

## 0.1.0 - first public release
- Language: variables, text with `{...}` interpolation, numbers, yes/no, lists, `if`/`otherwise`,
  `repeat`, `for each`, functions (`define` / `give back`), `try` / `if that fails`.
- Strict types: no silent conversion between text and numbers.
- Friendly errors with "Did you mean ...?" suggestions.
- Modules: `math`, `text`, `files`, `random`, `dates`.
- Tools: `hl run`, `hl check`, `hl format`, `hl run --trace`, REPL, language server (`hl lsp`),
  VS Code extension, in-browser playground.
