# HumanLang Play: 3D games and movies

Play is a page of the website (**Play** in the menu, `play.html`) and a desktop app for Windows, Mac and Linux.
It is a Blender-style editor with two workspaces. You always start the same way:

1. **Make a project file** (New project, or open a `.hlstudio` file). Projects are also kept in your browser and listed as "Recent projects".
2. **Choose Game or Movie.** The two workspaces are different.
3. Build, then play, render or export.

## The interface (web and desktop)
Laid out like Unreal Engine 5 and Blender, made for beginners:
- **Start screen (project browser):** Home with recent projects (with pictures), *New project* with Game / Movie, template tiles, a preview and a "what you get" list, *Open a project file*, and *Get the desktop app*.
- **Editor:** menu bar (File, Edit, Add, View, Help) and a toolbar (Save, Undo, Redo, Add, and a big green **Play** or blue **Render movie** button in the middle). A slim labelled tool column (Move, Rotate, Scale, Snap, World/Local, view buttons). Viewport pills **Perspective / Lit / Show** (camera views, Standard or Ultra look, grid and helpers). **Outliner** with search and a Type column; **Details** with foldable sections. The bottom panel is the timeline (movie) or the code (game). A status bar shows the object count and quality.
- **Quick tour:** Help > Quick tour (or the Tour button) walks through the screen in six steps; it also shows once the first time.

## Starting a project
The New project screen offers a **Blank project** first (an empty world: add every shape, light, character and rule yourself), then the sample projects. Blank works for games and movies.

**App and web:** the desktop app is the full version of Play. The website is a demo: it gets the features that are realistic in a browser, and bigger features may be app-only. Help > "What is in the app and what is coming" lists them.

## Particles
Add > Effects gives ten ready effects (fire, smoke, sparks, explosion, debris, snow, rain, leaves, fireflies, magic dust). Every number can be changed in the Particles tab: where they come from (point, sphere, box, cone, disc, ring, or the surface of an object), how many and how often (rate, bursts, stop and repeat), movement (speed, gravity, drag, wind, turbulence, swirl, pull to the centre), **collisions** (ground height, or objects and terrain; bounce, friction, life lost on a hit, a splash or spray on impact), how they look (flat pictures, streaks, or 3D shapes: cube, ball, shard, leaf, cone; eight built-in pictures; glow or solid blend; colour and opacity over life) and an emitter light. Script and Flow: *start effect*, *stop effect*, *burst effect*.

Also: **trails** behind each particle (ribbons that taper and fade), **soft edges** where particles meet surfaces (a depth picture of the scene is taken each frame), **sprite sheets** and **your own pictures** as particles (set columns and rows; plays over life or looping), and a **graphics-card mode** that runs up to 2,000,000 particles. Honest limits: the normal mode is simulated on the CPU (up to 200,000; the graphics-card mode goes to 2,000,000). Particles hit objects exactly for balls, cylinders and cones, as boxes for everything else (models use one box per part), and terrain; the graphics-card mode settles on a flat ground, up to 8 nearby boxes and balls, and the terrain, but does not bounce, sort, trail, make sub-effects or emit from a surface. In the path tracer (app) ordinary particles appear as small glowing or solid spheres in the still; graphics-card particles do not appear.

## Menus and buttons
Games have a **Menus** button in the toolbar. A project holds any number of *screens*; each screen holds text, buttons, boxes, pictures and bars placed by an anchor (a corner, an edge or the centre) plus an offset, so they stay put on any window shape. A screen is shown at the start with the game waiting (title screen), always (health and score), or hidden until a button, a key or a script opens it. Buttons can close their screen, open another, restart or leave the game with no code, and fire *the button X is clicked* for scripts. Also: sliders, switches, text entry, scrolling lists and dropdowns (each sets a variable that scripts and bars can read), fonts (six built in, or add your own font file), outlines, shadows, hover colours, click sounds, screen animations (fade, slide, zoom), and keyboard and gamepad navigation while a menu is open (arrows or D-pad to move, Enter or A to press). Auto-layout stacks arrange items in a column, row or grid. Honest limit: text is drawn by the browser, so it uses browser text rendering and system or uploaded fonts.

## Functions and lists
Reusable steps, in Script and in Flow (nodes: "Define a function", "Run a function", "Give back", lists).
```
define double with n
    give back n * 2

when the game starts
    set a to double(4)          # a function used inside a sum
    run spawnWave with 3        # a function used as a step (it may wait)
    make list Targets
    add 5 to list Targets
    for each t in Targets
        add t to score
    set first to item 1 of Targets
    set howMany to length of Targets
    if Targets contains 5
        remove item 1 from list Targets
```
- Functions can take up to 6 inputs, use `let x be ...` for their own private variables, and call each other (up to 40 deep).
- A function used inside a sum runs straight through, so any *wait* inside it is skipped. As a step (`run name`) it can wait.
- Lists count from 1. `random item of L`, `list of 1, 2, 3` also work. Lists are saved with the game.
- Lists and functions: a `wait` inside a function used in a sum now really waits; functions take up to 16 inputs and nest 400 deep; `for each` goes over up to a million items.

## Modelling (make your own shapes)
Add > **Modelling (editable shapes)** gives a cube, plane, grid, circle, cylinder, cone, sphere, ico sphere or torus. Any basic shape can be edited too: select it and press **Tab** (or the Mesh tab > Edit shape).
**Edit mode** (points, edges, faces: keys 1 2 3). Click, Shift+click, drag a box, Alt+click an edge for a whole loop. Move / turn / scale with the handle (G R S). Tools: **Extrude** (E), **Inset** (I), **Loop cut** (Ctrl+R, hover then click), **Subdivide**, **Delete** (X), **Dissolve**, **Join points** (M), **Weld close**, **Fill** (F), **Flip**, **Fix normals**, **Smooth points**, **Triangles**, edge **Sharp** levels, **Soft move** (nearby points follow), **See through**.
**Modifiers** (Mesh tab, shown live, bake them in Edit mode): Mirror X/Y/Z, smooth subdivision (Catmull-Clark, edges marked Sharp stay crisp, so it also rounds corners like a bevel), thickness (solid shell), copies in a row, smooth-shading angle.
**Sculpt mode:** brushes Draw, Clay, Inflate, Smooth, Grab, Pinch, Flatten, Crease, Nudge; size, strength, edge softness, mirror X/Y/Z, Ctrl inverts, Shift smooths. **More detail** adds small triangles under the brush as you paint, so you can keep adding detail.
**Combine shapes:** Join, Cut out or Keep overlap between two shapes. **Tidy:** apply size, pivot to middle, export .obj. Meshes work everywhere: physics (convex shape), movies, games, the path tracer, exported games.
**Blender-style tools (Edit mode):** true **Bevel** (B: width, round steps, roundness), **Knife** (K, drag a line across the shape), **Bridge** (join two edge loops), **Spin** (lathe a profile), **Fatten / Shrink**, **Separate** and **Duplicate** faces, **Symmetrize**, **Remesh** (rebuild with even faces) and **Clean up** (merge doubles, flat extra edges, tiny faces). **Cut out / Join / Overlap** now tidy their result by themselves.
**UVs and textures:** Mark seam, then **Unwrap** (smart patches, along seams with a real flattening, box, cylinder, sphere, flat). The **UV editor** window shows the map: pick faces or whole pieces, drag them, rotate, flip, scale, fit, **Pack**, a stretch view and a **Checker** pattern on the shape. UVs follow the shape through your edits.
**Paint mode:** paint colours on the points (paint, add, subtract, multiply, lighten, darken, blur, erase), fill, clear, mirror. Painted colour shows in games and movies.
**Rig mode (rigging your own shapes):** Person skeleton (T, A or arms down), Chain, One bone, or draw bones by dragging on the shape; move bone ends with the handle, rename, re-parent, mirror. **Auto weights**, Rigid weights, and **Paint weights** with a colour map. Animation: make clips, turn bones, **Set key**, scrub the time, play; ready-made idle, walk, run, wave and jump for the Person skeleton. The shape gets a Rig tab, so clips work for the Player and in movies like any character.
**Sculpt:** More detail now also joins tiny edges under the brush, so smooth parts lose triangles instead of only gaining them.
Remaining limits (honest): the knife cuts straight through in a flat plane (no freehand path along the surface); Remesh and Clean up do not keep painted UV seams exactly (UVs are carried by nearest surface); auto weights use distance, so thin parts that touch (fingers, arms against a body) may need a little weight painting; the rig has no IK or physics bones yet; there is no automatic retopology to quads (Remesh gives even, mostly quad faces).

## Landscape, foliage and water
- **Landscape tools:** select a Terrain and press **Tab** (or Terrain tab > Sculpt and paint the land). **Sculpt** brushes: Raise, Lower, Smooth, Flatten, Rough, Terrace, Erode, Mountain ridge (size, strength, edge; hold still to keep building; Ctrl does the opposite, Shift smooths). **Paint** four ground layers (Grass, Dirt, Rock, Sand; each has its own colour) with a brush, or press Auto paint (rock on slopes, sand low down). Whole-land tools: Smooth all, Erode all, raise / lower / flatten, **import and export a grey height picture**, Reset. Edits sit on top of the noise the terrain starts from, are saved in the project, change the physics ground, and work with undo.
- **Foliage painting:** in the Landscape tools, Foliage: add a group (+ Trees, + Rocks, + Bushes, + Grass) and paint it on the land with size, density, spacing, skip steep ground; Ctrl or Erase removes. Each group is a normal Scatter object, drawn with instancing like a random forest.
- **Water:** Add > Water (lake, sea, river): moving waves, ripples, shallow and deep colour, see-through, shine. The player wades in shallow water and swims in deep water (Space swims up). Script: `when the player is swimming`.
- The land can have holes (Terrain tab: cut a hole where you are looking) for cave mouths and pits, and you fall in, so build the cave with meshes underneath. The sculpt grid can be as fine as 0.25 m per point (set *Sculpting detail* before the first sculpt, up to 1025 points a side). Water has shore foam, depth fade where it is shallow, river flow (speed and direction), and dynamic objects float (*Floats in water* in the physics section); boats are a vehicle kind.

## Vehicles and path finding
- **Add > Vehicle (drivable car)** puts a car in the world. Walk up to it and press **F** to get in, **W A S D** to drive, **Space** is the handbrake, **F** gets you out. The Behaviour tab has top speed, acceleration, steering and grip (low grip = drifting).
- The car bumps into walls and slides along them, follows hills on terrain and leans with them, and falls off edges. Coins, goals and hazards still work while you drive.
- Script words: `when the player gets in a car`, `when the player gets out of a car`, `when the car arrives`, `put the player in Car`, `get the player out`, `send Truck to Spot` (it drives itself there, round walls), `stop Truck`, `the player is driving`, `speed of Car`.
- **Path finding:** guards, enemies and anything that walks to a place now find a way round walls instead of pushing into them (a walk-around map of the level, A* search). The map is rebuilt when doors open or close.
- Vehicles come as a car, pickup truck, buggy or boat (pick the kind and paint colour any time in the Behaviour tab); the body dips, rises and leans on springs; a vehicle can tow a trailer (type the trailer object's name in *Tows*); boats float on water, ride the waves and stop at the shore. Path finding follows moving platforms and vehicles (the map refreshes several times a second while things move), and characters change floors through markers named `Link 1 bottom` and `Link 1 top` (also `Stairs`, `Ramp`, `Ladder`, `Lift` and a number or name).

## Levels and save games
Project tab > Levels. Add a level and everything built so far becomes “Main”; every object has a *Belongs to* choice (or “Every level”: the player, lights and sky). Only the current level's objects exist while it plays. *Go to level X* carries variables, items, outfit, health and objectives to the next level, and the player appears at an object named Start (behaviour Marker) in that level. *Save the game* (to a slot) and *load the game* keep variables, items, health, objectives, the player's position, objects that moved, disappeared or were picked up, and open doors, in the browser or app storage. *Remember X* keeps a variable between plays (settings). Saves also keep guards and enemies (who is dead, their state and suspicion, health), copies spawned during play, running timers, health of destructible objects, the stats and the alert. A level can also be loaded *together with* neighbouring levels (Levels section), and moving between levels fades to black and back. Honest limits: a script that is half way through a sequence (for example waiting inside a repeat) starts that sequence fresh after a load; the new level is built while the screen is dark, so there is a short pause rather than true background streaming.

## Common to both
- Shapes (cube, sphere, plane, cylinder, cone, torus), lights (sun, point, spot), cameras, and imported models (`.glb`, `.obj`).
- Move / Rotate / Scale gizmos (G, R, S), snapping, undo and redo, duplicate (Shift+D), delete (X), frame (F), front / right / top views.
- Materials: colour, metal, roughness, opacity, glow, a picture on the surface (PNG or JPG), and one-click presets.
- World: sky (follows the Sun light) or plain colour, exposure, light from the sky, haze, glow (bloom), shadows, and four looks (Day, Sunset, Night, Studio).
- Drawing: physically based materials, soft shadows (4096 px sun shadow map), reflections from the sky, ACES film colours, 4x anti-aliasing, bloom, in half-float HDR.

## Game workspace
- Behaviours: Player, Solid, Pickup, Goal, Hazard, Spinner, Spin, Bob.
- **Play** runs the game inside the editor: walking, jumping, gravity, collisions with solids, collecting coins, hazards, falling off, win screen, third or first person.
- Exports: the game as **one web page (.html)** that runs by itself (everything inside, even the 3D library), a **HumanLang script (.hum)** for the native engine, and a `.hlstudio` project file.

## Movie workspace
- Timeline with keyframes for position, rotation and size (Auto-key, Insert key with I, drag keys, easing), camera cuts between cameras, look through the movie camera.
- **Render movie:** a video file (`.webm`, VP9, 720p to 4K, 24 / 30 / 60 fps, frame times are exact) or a `.zip` of PNG pictures (best quality; the README inside gives the ffmpeg line for MP4).
- Export: a baked HumanLang movie script, or the project file.

## Desktop app
`desktop/` is an Electron wrapper around the same page, so it works without internet. `.github/workflows/desktop.yml` builds
`HumanLang-Play-windows.exe`, `HumanLang-Play-mac.dmg` and `HumanLang-Play-linux.AppImage`; the release workflow attaches them to a release,
and the buttons on the Play page link to `releases/latest/download/<name>`. The apps are **not signed** (signing needs paid certificates), so Windows SmartScreen and macOS Gatekeeper warn the first time.
Try it locally: `python desktop/prepare.py && cd desktop && npm install && npm start`.

## Desktop app: Ultra and Cinematic (the top quality)
The desktop app has two extra quality levels (the web page does not show them, it shows a "Get the desktop app" box instead):
- **Ultra** (real time): ambient occlusion that darkens creases and contact points, plus a film grade (contrast, colour, vignette, grain). Works while you edit and while you play. Exported games keep it.
- **Cinematic** (path tracing): a GPU path tracer ([three-gpu-pathtracer](https://github.com/gkjohnson/three-gpu-pathtracer), MIT). Light really bounces: true reflections and glass, soft shadows from every light, colour bleeding, light from the sky, optional depth of field, denoising. Use the **Trace** button to preview it live, **File > Export > Cinematic still** for pictures up to 8K, or choose it in **Render movie** (video or PNG frames). A path-traced movie takes minutes per second of video on a good graphics card.
- To try it in a normal browser for testing, open `play.html?cinematic=1`.
- Rebuild the path tracer file with `tools/vendor_pathtracer.sh`.

## Physics, sound, characters and big worlds (web and desktop)
- **Physics**: real rigid-body physics with [Rapier](https://rapier.rs) (MIT, bundled, works offline). In the Object panel pick Physics: Static, Dynamic or Kinematic, a shape (box, ball, capsule, convex or the exact mesh), mass, friction and bounce. The player walks with a Rapier character controller (slopes, steps, pushing crates). In a **movie**, press **Physics** on the timeline to *bake* the simulation into keyframes you can edit.
- **Sound**: WebAudio, with 11 built-in sounds made by maths (jump, coin, hurt, win, click, boom, laser, step, wind, calm and action music) and your own files (**Add > Import sound**). Objects can be 3D emitters (louder when you are close). Game events (jump, pickup, hurt, win) and music are set in the Project panel. Movies get a **Sound** row on the timeline and the soundtrack is mixed into the WebM (Opus) or saved as `soundtrack.wav` beside the PNG frames.
- **Skeletal animation**: **Add > Character** gives a rigged mannequin with Idle, Walk, Run, Jump, Fall and Wave clips. Import a `.glb` with a skeleton and its clips appear too. The Rig panel plays and blends clips, lets you pose any bone (rotate it) and keyframe clips and bone poses on a movie timeline. The player blends Idle/Walk/Jump/Fall by itself.
- **Big worlds** (the "Nanite-like" part): **Add > Terrain** (noise hills, smooth/rough/rivers, colours by height, 4 levels of detail per piece with skirts so there are no cracks) and **Add > Forest** (scatter: pines, rocks, bushes, grass drawn as instanced meshes in cells, culled by distance, up to hundreds of thousands of pieces). Heavy imported models are simplified automatically into LOD levels with [meshoptimizer](https://github.com/zeux/meshoptimizer). Meshopt-compressed glb files load.
- Sample projects (each has a real picture in the New project screen). Games: *Starter meadow*, *Sky islands* (floating islands over lava), *Open world* (valley with forest, cabin, campfire, pond), *Physics toys* (bowling lane, dominoes, crate pyramid). Movies: *Empty studio*, *Animated showcase* (product shot with two cameras and music), *Open world* (golden-hour walk), *Physics shot* (a wrecking ball hits a brick wall, baked for you).

## Desktop app: live global illumination and live path tracing
- **Live bounce light** (Ultra): a grid of light probes (up to ~900) that keep re-looking around, a few per frame, and store the bounced light as spherical harmonics in 3D textures. Every surface reads them, so a red wall tints the floor next to it, a lit room lights its dark corners, and it follows moving objects and lights in real time. Settings: Project > Quality (on/off, strength).
- **Live path tracing while you play**: press **T** in Play mode (desktop app). The path tracer draws every frame at half size with 3 bounces, follows the camera at once and re-reads moving objects about twice a second. It needs a strong graphics card; on weak ones it is slow and noisy (press T again to go back).

## Animation graphs, IK and ragdolls

Select a rigged character (the built-in person, an imported model, or a shape you rigged yourself) and open the **Rig** tab.

- **Animation graph** (like Unreal's Animation Blueprint). Press *Make a walking graph* for Idle, Move (blends Walk into Run by speed), Jump and Fall with ready transitions, or start empty. A state plays a clip, or blends clips by a number. A transition moves between states when conditions are true (moving, running, on the ground, going up, falling, swimming, hurt, dead, speed, or your own values), with a blend time, and can wait for a clip to end. It drives the player and any character. In Script: *set animation value hurt of Guard to 1*, *fire animation trigger attack of Guard*.
- **IK (inverse kinematics).** Feet follow uneven ground and steps (the hips drop to the lowest foot), hands reach for any object by name, and the head looks at the player, the camera or an object, with a turn limit and a range. In Script: *make Guard look at the player*, *make Guard stop looking*.
- **Ragdoll.** Every limb becomes a physics body joined like a skeleton; the bones follow. *Go limp when eliminated* in the Rig tab, or in Script *make Guard go limp with a shove of 3* and *get up Guard*. Works without any other physics set up.

IK reaches with arms and legs, leans the body when something is out of reach, tilts feet onto slopes, and looks. Ragdoll knees and elbows bend only the right way, and a ragdoll eases back into its animation when it gets up (on the ground it lies on). Graph blending can be 1D or a 2D blend space (two numbers, for example speed and turn).

## Behaviour trees (visual AI)

Select a character (Behaviour tab, job Guard, Civilian, Target or Enemy) and press one of the ready trees, or start empty. The tree replaces the character's built-in habits and is read from the top, many times a second. Each box answers *success*, *failure* or *running*.

- **Decide** boxes: Sequence (children in order, stops at a failure), Selector (tries children until one works), Random choice, Do all at once.
- **Change a box**: Not, Always works, Repeat, Cool down, Time limit.
- **Ask a question**: can see the player, is close to something, health, a Script variable, a flag, a chance, the alarm.
- **Do something**: walk to (the player, `home`, any object), wander, walk its path, wait, turn to face, play a clip, say, hit the player, set a variable or a flag, sound the alarm, go limp.

Ready trees: Guard (patrols, chases and hits), Villager (wanders and waves), Coward (runs home when hurt). In Script: *set flag alarm of Guard to on*.

While a game plays, the boxes of the selected character light up (green running, blue worked, red failed). *Do its built-in habits* mixes the old guard behaviour into a tree, and *Tell everyone* / *Shared note* give all characters a shared blackboard.

## Node materials and post-process

- **Node material.** Select a shape, open the **Material** tab, and press a ready material (Marble, Lava, Rusty metal, Floor tiles, Hologram) or *Start empty*. A material is made of nodes in boxes: Values, Where (UV, position, edge glow, time), Patterns (noise, cells, checkerboard, stripes), Maths (add, mix, power, stretch, wave…) and Colour (ramp, hue/saturation). Each line (colour, shine, metal, glow, see-through, bumps) can be connected to a node, and a node's inputs can be connected to other nodes. The graph becomes shader code, so it runs on the graphics card and can move with Time.
- **Post-process** (World tab). Turn it on for vignette, film grain, contrast, colour strength, warm/cool, lens colour fringes, pixel size and scan lines. Add a ready effect (Old photo, Night vision, Heat haze, Dream) or build a **Custom effect** from nodes, starting from "The picture so far". It works in the editor, in games and in exports.

Name any node and use *Reuse a named node* to feed it to several places. Node materials work on shapes, your own meshes, imported models (every part) and the land. Post-process also has depth of field, motion blur (from camera movement) and screen-space reflections on floors and water.

## Sequencer extras (movies)

- **Curves.** In the Keys tab each key has a travel style: Smooth, Steady, Jump, Slow start, Slow end, Slow both ends, Overshoot, Bounce, Springy, *Curve through keys* (a smooth spline through the neighbouring keys) and *Custom curve* with two draggable handles, like a CSS cubic-bezier.
- **Rigs.** In the Rig tab of a movie: *Key the whole pose*, *Mirror the pose* (left and right swapped), and a pose library (save a pose, use it later). IK works in movies too: feet on the ground, hands reaching, the head looking at **camera** or any object, and you can key the strength of each (“Fade the IK in and out”).
- **Sequences.** Keys tab: save a time range as a named sequence, then *Place at playhead* as many times as you like. Each place can start at any time, run faster or slower, repeat, be moved and be turned. Placed sequences show as blue blocks on the timeline.

A placed sequence can *Blend in and out* over the object's own keys. Still true: sequences are not nested inside each other and are not written into the HumanLang (.hum) movie text.

## Honest limits
- Play draws with WebGL, so it is still not Unreal Engine 5. What is *equivalent in purpose* but not the same: the terrain/scatter/auto-LOD system is not Nanite (no virtualised micro-polygon streaming of photo-scanned assets; a multi-million-polygon scan is simplified, not streamed); the probe grid is soft diffuse bounce light, not Lumen (no sharp bounced shadows or mirror reflections in real time; use live path tracing or Cinematic for those); live path tracing is low resolution and noisy and depends on your graphics card; physics is Rapier rigid bodies (no soft bodies, cloth, fluids or destruction); the animation editor poses bones and plays clips but has no IK, retargeting or state-machine graph.
- Video rendering needs a browser with WebCodecs (Chrome, Edge, the desktop app, recent Safari and Firefox). Otherwise use the PNG frames option.
- The HumanLang script export uses HumanLang's own small software renderer, so it looks simpler than Play's picture.
- The Mac and Windows apps are built and smoke-tested by GitHub on real Windows, Mac and Linux machines (`.github/workflows/play-app.yml`), but those machines have no graphics card, so the pictures are drawn in software. Nobody has yet checked the look on a real graphics card in a Windows or Mac app.

## Files
`website/static/play/` (three.js r160, MIT, is in `website/static/vendor/three/`):
- `play-core.js` project format, keyframes, HumanLang export, zip and WebM writers (tested without a browser). `projdir.js` the project-folder format (tested without a browser).
- `stage.js` the 3D scene, drawing and playing (shared by editor, renderer and exported games). `world.js` terrain, scatter and detail levels. `water.js`, `particles.js`, `physics.js`, `vehicle.js`, `nav.js`, `audio.js`, `ui.js` (game menus), `gi.js` (bounce light), `matgraph.js` (node materials and shader code).
- Game rules: `script.js` (Script text and Flow to a program), `logic.js` (runs it, plus the Console data), `btree.js` (behaviour trees), `flow.js` (the Flow editor), `debugger.js` (the Console window).
- Characters: `anim.js`, `animgraph.js`, `animeditor.js`, `rigik.js`, `ragdoll.js`, `meshrig.js`, `rigtools.js`.
- Modelling: `meshedit.js` (shapes and the modifier stack), `modeler.js`, `csg.js`, `sculpt.js`, `curves.js`, `geonodes.js`, `uveditor.js`, `uvtools.js`, `landscape.js`.
- Editor: `play.js` (the editor), `play.css`, `blendernav.js` (Blender-style controls), `contentbrowser.js`, `pbr.js` (PBR surface maps), `modelrig.js` (your own skeleton on a model), `carrig.js` (car rig maths), `riggui.js` (the rig panels), `thumbs.js` (pictures for the Content Browser), `selecttools.js` (select similar, groups, lasso, Outliner drag), `uidesign.js` (menu designer), `importers.js` (model formats), `folderproj.js` (project folders in the app).
Desktop app: `desktop/` (`main.js`, `preload.js`, `folderio.js`, `standalone.js`). Tests: `tests/test_play.py`, `tests/projdir_test.mjs`, `desktop/test/`.

## Game rules: Script and Flow

When you start a **game**, you choose how you will write its rules. Both systems do the same things and run on the same engine, so choose the one you like.

- **Script** (write HumanLang): type plain English. Each `when ...` line starts a block, and the lines under it (pushed in by 4 spaces) happen when it does. The editor has a list of ready pieces to click, a list of your objects to insert, and it shows mistakes in plain words with the line number.
- **Flow** (connect blocks): nodes and wires, like Unreal Blueprints but simpler. Red *event* nodes start things, blue *action* nodes do things, green *value* nodes answer questions. White wires say what happens next; coloured wires carry values. Right-click to add a node, drag from a dot to connect, scroll to zoom, double-click a wire to remove it.
- You can change your mind: **Convert to Flow** turns your Script into nodes (your text is kept), and **Use Script instead** goes back.

Example (Script):

```
when the player touches Keycard
    give the player "keycard"
    show message "Got the keycard." for 3 seconds
```

Events: the game starts, the player touches / enters / leaves / uses (F) something, a key is pressed, a character is eliminated, a guard sees the player, a body is found, the player is caught, a timer ends, a message arrives, the player reaches the exit, every N seconds. Actions: messages, objectives, items, outfits, moving / turning / showing / hiding / removing things, opening doors, teleporting, sounds, variables, if / otherwise, repeat, wait, timers, alerting guards, sending a character somewhere, winning and failing the mission. Press **Guide** in the panel for the full list.

### The stealth kit (Hitman-style games)

Set these on an object with the **Behaviour** tab:

- **Character**: a *guard*, *civilian* or *target*, with an outfit name and colour, walking along markers named like `Lobby Path 1`, `Lobby Path 2`, with a view distance and field of view.
- **Item**, **Door** (lock it with an item), **Area** (restricted zone with allowed outfits), **Hiding place** (for bodies) and **Marker** (waypoints, invisible in the game).

In the game: **F** use or pick up, **X** take down a nearby character, **V** take a disguise from a body, **C** throw a coin to distract, hold **I** for instinct (see characters through walls). Guards see you inside a view cone with line of sight. Trespassing, carrying a body or being seen taking someone down raises suspicion; a full bar alerts the guards, who chase you until they lose you. Finding a body also raises the alert. When the mission ends you get a rating, up to *Silent Assassin* for no one spotted, no innocents hurt and no bodies found. The **Villa job** sample is a small mission you can read and change.

Honest limits: the artificial intelligence is simple (guards walk between markers, see in a cone and chase in a straight line, not around corners), there are no gun or inventory screens, and levels are as big as you build them, not Hitman-sized sandboxes. It is a toolkit for making sneaking games, not a copy of Hitman.

## Any kind of game, not only stealth

The Script and Flow rules and the object options are general. The **Arena survival** sample is a shooter: a gun (click), health, enemies that chase and bite or shoot, spawners, health packs and crates you can destroy. Add these to any game:

- **Health** for the player (Game tab: *Player health*) and for any object (Behaviour tab: *Health*). Actions: damage, heal, set health, respawn. Events: the player is hurt, the player dies, something is destroyed. Values: health of, the number of "Name".
- **A gun** (Game tab: *Player has a gun*): click to shoot, with damage you set. Enemies (Character with the job *Enemy*) hit when close or shoot from a distance.
- **Spawning:** `spawn Zombie at Spawn 1` makes a copy of a hidden template. Copies made while playing are not saved into your project.
- **Cameras:** behind the player, through their eyes, from above (top-down) or from the side (platformer).
- **On screen:** `show kills on the screen` shows a variable; objectives and a health bar show by themselves.

## How much of Unreal Engine 5 is in Play

Honest answer: not all of it, and not everything is possible in a web page. This is where things stand.

| Area | In Play now | Not yet | Not realistic here |
|---|---|---|---|
| Visual scripting (Blueprints) | Flow nodes and wires, Script text, events, variables, functions with inputs and return values, lists, messages that carry values, timers, extra script files, JavaScript plugins, Console, breakpoints, profiler and tests | Per-object variables as a feature of their own, macros | Compiling to native code |
| Gameplay | Walk, jump, physics, pickups, hazards, doors, items, health, gun, enemies, spawning (also your saved assets), objectives, stealth AI, behaviour trees, vehicles and path finding, 4 camera styles | Inventory screens | Large networked worlds (multiplayer is skipped) |
| World building | Shapes, editable meshes with a modifier stack, curves, geometry nodes, terrain with sculpting and painting, scatter forests, water, models (.glb .gltf .obj .fbx .dae .stl .ply .zip), lights, sky, fog, parenting, prefabs, Content Browser | Level streaming, prefab variants | Nanite and Lumen (Play has probe-based and path-traced light) |
| Characters and animation | Rigged mannequin, clips, bone posing, animation graphs, IK, ragdolls | Retargeting between rigs, motion matching | Motion capture tools |
| Movies (Sequencer) | Timeline, keyframes, Dope sheet and Graph editor, camera cuts, sound, physics baking, video export up to 4K, path-traced stills | Nested sub-sequences | Film-grade offline renderers |
| Sound | Built-in sounds, your own files, 3D emitters, music | Mixing and effects chains | |
| Effects (Niagara) | Particles, glow, shadows, fog, trails, soft particles, GPU particles | Node-based particle graphs | |
| Interface (UMG) | Menus, buttons, screens, objectives, variables, health bar | Custom widget scripting beyond the Script | |
| Materials | Colour, metal, roughness, glow, opacity, textures, node materials, your own shader code (GLSL), post-process graphs | | |
| Shipping | Web page export, and (desktop app) a game program that runs on its own | Console and mobile builds | App stores |

Play is built step by step. Everything marked "Not yet" is the plan; ask for it and it goes in the next version.

## Blender-style controls, parenting and your own assets

- **Moving the view (default):** middle mouse orbits, Shift + middle mouse slides, Ctrl + middle mouse or the wheel zooms towards the pointer, Alt + left mouse also orbits. The axis gizmo in the top right is clickable (X, Y, Z for the views, drag it to orbit) and has hand and zoom buttons for trackpads. Numpad 1 / 3 / 7 give front / right / top (Ctrl for back / left / bottom) as flat orthographic views, 5 switches perspective and orthographic, 0 is the camera, numpad . frames the selection, 2 4 6 8 turn the view in steps. Z toggles wireframe. View > Easy controls restores drag-to-look-around and right-drag to slide.
- **G / R / S:** works on objects and on points, edges and faces in edit mode. After pressing the key, move the mouse; press X, Y or Z to lock an axis (press again for the object's own axis); type a number for an exact amount; hold Ctrl to snap and Shift for fine steps; click or Enter to finish, Esc or right-click to cancel. Alt + G / R / S puts position, rotation or scale back.
- **Selecting:** click, Shift-click to add, drag a box on empty space, A for all, Alt + A for none. Moving, turning, scaling (about the middle of the group), duplicating (Shift + D), hiding (H, Alt + H shows all) and deleting (X) work on everything selected. Right-click opens a menu.
- **Parenting:** select the children, then the parent last, Ctrl + P. The child's numbers are then measured from the parent. Alt + P frees it. Deleting a parent leaves its children where they stand. Children follow their parent in play and in movies too, but a script that moves a child by name is overridden by the parent each frame; move the parent instead.
- **My assets:** select what you built, Edit > Save the selection as my asset, then Add > My assets > Place.

## Content Browser, modifiers, node canvas, animation editor, curves, geometry nodes

- **Content Browser:** Ctrl+Space (or the Content button at the bottom left of the 3D view). Categories: My assets, Shapes, Mesh shapes, Lights, Characters and vehicles, Materials (Save material stores the selected object's material), Sounds. Drag a tile into the view or double-click it. Right-click an asset or material tile to rename or delete it.
- **Spawning assets in a game:** after saving an asset, a script can say `spawn Street lamp at Spot` (any asset name, any marker or object as the place). The asset's parts keep their parent links.
- **Modifiers:** Mesh tab > Modifiers. They run from the top; the arrows reorder them. Bake modifiers (Edit mode) makes them permanent.
- **Node canvas:** Material tab (and World > post-process, and Geometry nodes). Drag a box by its title, pull a wire from its right dot to an input dot, click an input dot to unplug (the box stays as a free box), Open big editor for a roomy window.
- **Animation editor (movies):** Dope sheet: click or box-select keys, drag to retime (Ctrl snaps to 0.25 s, Shift is free), X deletes, Shift+D copies to the playhead, A selects all. Graph editor: tick which of X, Y, Z to show, drag points, wheel zooms (Ctrl+wheel for values), middle mouse pans, Home frames everything. The Interpolation menu sets how selected keys blend into the next key.
- **Curves and geometry nodes:** see Add > Procedural. Both write ordinary mesh data (so they export and play like any shape). Edit their points only after Bake to an editable shape.
- **Epic bounce light:** World/Quality > Bounce light quality (desktop app, Ultra look).

### What Play still cannot do (honest list)
- Nanite-style virtual geometry and Lumen's screen-traced global illumination are not possible in a browser engine like this; Epic bounce light is a dense probe grid with soft glossy bounce, and the path tracer (desktop app) gives true bouncing light for stills and movies.
- Geometry nodes have no loops or custom functions, and a node's output feeds only one input (use "Name (reuse)" in materials; geometry nodes have no reuse yet).
- The graph editor has no hand-drawn Bezier handles in the window (use the Bezier editor in the Inspector for that).
- Curves have no per-point thickness or tilt yet.


## Project folders (desktop app)

File > **Save project as a folder...** turns a project into plain files you can use with Git and VS Code. File > **Open project folder...** opens one again.

- `logic/main.hum`: your game rules (the Script).
- `scene/`: one small file per object. `prefabs/`, `materials/`, `anim.json`, `ui.json`: the rest.
- `assets/files/`: your real pictures and sounds.
- `hlplay.json`: project settings. `README.md`: a short note about the layout.

While a folder is open, Play saves into it by itself, rewriting only the files that changed. If you edit a file outside Play, Play reloads it. If a file is broken (bad JSON), Play shows the problem and stops saving until you fix it, so it never overwrites your edit. Files Play does not know about, and `.git`, are left alone. File > "Stop saving to the folder" goes back to normal saving. This is desktop-app only.


## Console, debugger, tests, extra files and plugins (desktop app and web)

**Console.** Press the backtick key (the one under Esc) while the game plays, or click Console in the top bar. After you stop, the Console tab in the Logic panel shows the last run.
- Messages: `log "text"` (also `warn` and `error`) in your Script. Runtime problems appear here with the line that caused them (for example "Dividing by zero gives 0", "There is no function called X", "There is no object called X"). Nothing is hidden in the browser console any more.
- `assert score is at least 0 with message "score went negative"` writes an error if the check fails and the game keeps going.
- **Command line** at the bottom: type a step (`set score to 5`, `show message "Hi" for 2 seconds`) or a value (`score`, `length of enemies`) and press Enter. `help` lists the rest.
- **Variables** tab: every variable right now (and the function's own ones while paused).
- **Profiler** tab: how long each block of your Script takes (times run, total, average, worst), logic time per frame, draw calls and triangles.

**Breakpoints.** Click a line number in the Script editor to put a red dot there, or write `breakpoint` as a step. When the game reaches it, it pauses and the Console shows the lines around it and the variables. Continue runs on, Step runs one line, and Pause freezes the whole game at any time (Step then moves one frame).

**Tests.** Write `test "name"` followed by steps and `assert` lines. Console > Tests > Run all tests starts the game, runs each test from a fresh set of variables (a bit faster than normal speed) and shows pass or fail with the line. A failed assert or a runtime error fails the test.

**Messages with values.** `send message "hit" with 5, 7` and `when the message "hit" arrives with damage and who` (the names are yours to choose).

**Extra script files.** "+ New file" above the Script editor adds more files (enemies, ui...). All of them run together with the main Script, and errors name the file and line. In a project folder they are `logic/<name>.hum`.

**Plugins (JavaScript).** Logic panel > Plugins. A plugin adds your own lines and values to the Script:
```
Play.action("shake the camera by {amount}", function* (ctx, a) { ... yield 0.03; ... });
Play.value("the height of {name}", function (ctx, a) { return ctx.object(a.name).g.position.y; });
Play.onFrame(function (dt, ctx) { ... });
```
`ctx` gives `say, log, warn, error, get, set, object, objects, player, send, time, sound, stage` and `THREE`. An action that is a generator can `yield seconds` to wait. The Script editor understands your patterns without running the code. Plugins can do anything JavaScript can do, so Play asks before running a project's plugins. In a project folder they are `plugins/<name>.js`.

Limits: tests run inside the live game (objects are not reset between tests), a breakpoint pauses before the line runs, and plugins are JavaScript only (no downloading packages).


## Bigger and more open: more model formats, your own shaders, game programs (problem 3)

- **More model formats.** File > Import 3D model reads .glb, .gltf (pick the .bin and picture files together with it), .obj, .fbx, .dae (Collada), .stl, .ply, and a .zip that holds one of them with its pictures. Everything except .obj is turned into one .glb inside your project, with its animations. Pictures that cannot be found are reported.
- **Shader code.** In a node material or a post-process, add the **Shader code (GLSL)** box (group Code). Write the body of `vec3 f(vec3 a, vec3 b, vec3 c)`; a, b and c are the boxes plugged into it. In a material you can also use `hlP` (position), `hlUV`, `hlNrm`, `hlTime`, `hlNz(p)` and `hlFbm(p, 4.0)`; in a post-process use `vUv` and plug "The picture so far" into a, b or c. A mistake is shown under the box (and in the Console while playing) instead of a silent black object.
- **Game as a program (desktop app).** File > Export > "Game as a program". Pick a folder: Play copies its own runtime next to your game, so you get a folder with a program that runs on its own (no editor, F11 for full screen). It runs on the same kind of computer as the one that made it (a Windows copy of Play makes a Windows game). The folder is large (about the size of the Play app) because it holds the whole runtime.
- Already there before: detail levels (automatic simpler copies of heavy models, terrain and forests), bounce light, path tracing.

What Play still is not: it is one program thread with WebGL (three.js), it does not have Nanite or Lumen, it has no network play, and it is not an entity-component engine. The honest ceiling is a few hundred thousand triangles on screen at a steady frame rate on a normal graphics card.


## Trust: earlier versions, reports, checks (problem 4)

- **Earlier versions.** File > "Earlier versions of this project…". Play keeps a copy of the project when you open it and one every 10 minutes while you work (the newest 12), in the app or browser. "Open as a copy" makes a new project; nothing is overwritten. For a real history use a project folder with Git.
- **Report a problem.** Help > "Report a problem". It shows your Play version, system, graphics, counts, the last game-run problems and the last Play errors. It contains no project content. Copy it into a new issue on GitHub. Play also shows a calm message (at most once a minute) when something unexpected happens, and your project is still saved.
- **Old files keep opening.** `tests/fixtures/play/` holds projects saved by earlier versions of Play. Every test run opens them (and plays the games). A project saved by a newer Play is refused with a clear message instead of being damaged, and fields a newer Play added are kept.
- **Real machines.** `.github/workflows/play-app.yml` runs the real desktop app on Windows, Mac and Linux machines (start, open a project, draw, export a game program, project folders). Those machines have no graphics card, so nobody has yet checked the look on a real graphics card in the Windows and Mac apps.
- **Docs.** A test fails when a file of Play is missing from the Files list or an old claim comes back.

## A more professional editor (problem 5)
- **Content Browser pictures**: every asset, shape, character and material tile shows a small 3D picture of itself, not an icon. Right-click an asset tile: Rename, Update from selection (variants follow), Make a variant, Delete.
- **Selection toolkit**: Shift+G select similar (same kind, name, colour, behaviour, model, siblings or level), Ctrl+I invert, `]` select children (Shift+`]` all descendants), `[` select parent, NumpadDivide isolate, Shift+H hide the rest, F2 rename, Ctrl+Shift+drag a lasso.
- **Groups**: Ctrl+G groups the selection under a Group object (move the group and everything inside moves); Ctrl+Shift+G ungroups.
- **Outliner**: drag a row onto another to attach, drop on empty space to free, Shift-click selects a range, right-click opens the object menu.
- **Asset variants**: change a copy of an asset, select it, right-click > "Save as a variant of an asset…". The variant remembers only what is different, so changing the base asset changes every variant, and the variant keeps its own changes.
- **Streaming levels** (Game tab > Streaming levels): give a level a centre and radius. It sleeps (hidden, no collision, no physics) until the player comes close, and sleeps again when they leave. Honest limit: this is activation by distance. Everything is still loaded in memory, so it is not Unreal's World Partition.
- Still not there: Nanite or Lumen, Blender's full tool set, nested variants of variants.

## Found by building a real game (Courier Run, Kenney assets)
- **Models with outside pictures**: a `.glb` that keeps its pictures in a `Textures` folder (Kenney and many others do) used to appear plain white. Pick the `.glb` together with its pictures, or use the `.zip`, and the pictures are copied into the model.
- **Model kits**: a `.zip` (or several files) with many models now goes into **Content > Models**, each at its true size, ready to drag into the 3D view. A single model still comes in alone, scaled to 3 m.
- **Imported hero fix**: Play now waits for models to load before a game starts. Before, a hero made from an imported model had an empty touch box, so pickups and goals did not react.
- **Floor fix**: the floor under a plane is now a deep slab, and a walking model no longer starts with its feet inside it.
- **Win screen**: the star rating and the stealth counters only appear in games that have guards or targets.

## PBR materials, rigging any model, car rigs
- **PBR surface maps** (Material tab > Surface maps): colour, normal, roughness, metal, ambient occlusion, height (bump), glow and opacity pictures, with tiling, shift, turn, normal strength, DirectX/OpenGL normals, occlusion and height strength, and cut-out opacity for leaves and fences. **Load a PBR set** takes a pile of files or a .zip (ambientCG, Poly Haven, Quixel, Substance names) and finds which picture is which from its name; a packed ORM picture (AO red, roughness green, metal blue) works too. PNG, JPG, WebP and TGA; pictures over 2048 px are scaled down. On a model, turn on "Use these maps on every part" to replace its own materials. Works in the editor, in games, in movies and in the path tracer. Not there: per-part materials on one model (all parts share your maps), height as real displacement (it is bump), and clear-coat, sheen or subsurface layers.
- **Your own skeleton on any model** (Rig tab > Skeleton): start from a person skeleton fitted to the model, a chain, or one bone; move bone ends by number or by clicking on the model; add, rename, re-parent, mirror and delete bones. Each part of the model follows one bone, or is smoothed between the near bones, or stays put. A part that is really several things in one mesh (four wheels inside one object) can be cut into its loose pieces. Then pose the bones and key clips (idle, walk, run, wave, jump come ready for the person skeleton). It is a normal rig afterwards: animation graph, IK and ragdoll work on it. Not there: painting skin weights on an imported model (use the shape editor's Rig mode for your own shapes), and bone roll.
- **Car rig, easy way** (Rig tab > Car rig > Easy): mark which parts are the wheels (Play guesses from names and shapes; a tyre and its rim can both be wheels), say which end is the front, press **Build the car rig**. Play makes Root, BodyGroup, Wheel_FL/FR/RL/RR (steer) and Spin_xx (turn), binds every part, turns the model to face the driving direction, works out the wheel radius, and makes the model a Vehicle. Test sliders show steering, wheel turn, nose dip and lean.
- **Car rig, independent way** (Car rig > Independent): build the bones yourself (or use the bones a model already has), then say which bone is the body and, for each wheel, which bone turns it and which one steers. The wheels turn around the bone's X axis and the model must face +Z.
- Honest limits: four-wheeled cars only (trucks with six wheels and tracked vehicles are not rigged), no engine, gears or damage, and the steering wheel inside the car does not turn.


## Built-in asset library (Kenney, CC0)

Content Browser > "Retro Urban Kit (built in)", "Blocky Characters (built in)" and "Textures (built in)": 124 city pieces (walls, roads, trucks, trees, props), 18 blocky characters (with their animations) and 117+ textures. Double-click or drag a model into the view; double-click or drop a texture on an object to use it as its colour picture. A model is copied into your project the first time you use it, so saved projects and exported games keep working offline.
- All of it is by Kenney (kenney.nl) under CC0, free for any use (see `website/static/play/library/LICENSE.txt`).
- The files are rebuilt with `python3 tools/build_play_library.py <folder with the unzipped Kenney packs>`.
