# HumanLang Play: 3D games and movies

Play is a page of the website (**Play** in the menu, `play.html`) and a desktop app for Windows, Mac and Linux.
It is a Blender-style editor with two workspaces. You always start the same way:

1. **Make a project file** (New project, or open a `.hlstudio` file). Projects are also kept in your browser and listed as "Recent projects".
2. **Choose Game or Movie.** The two workspaces are different.
3. Build, then play, render or export.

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

## Honest limits
- Play draws with WebGL. Real-time mode is very good for games and short films, and the desktop app's Cinematic mode produces film-quality stills and movies (true path tracing). It is still not Unreal Engine 5: no Nanite or Lumen (huge photo-scanned worlds with real-time global illumination), no skeletal animation editor, no sound, no physics beyond walking and jumping. Path tracing is offline (final pictures), not real time.
- Video rendering needs a browser with WebCodecs (Chrome, Edge, the desktop app, recent Safari and Firefox). Otherwise use the PNG frames option.
- The HumanLang script export uses HumanLang's own small software renderer, so it looks simpler than Play's picture.
- The Mac and Windows apps are built by GitHub but could not be tested where they were written; the Linux app is smoke-tested (`desktop/test/electron_smoke.js`).

## Files
`website/static/play/`: `play-core.js` (project, keyframes, HumanLang export, zip and WebM writers; tested without a browser), `stage.js` (3D scene, drawing, playing; shared by editor, renderer and exported games), `play.js` (the editor), `play.css`. The 3D library is in `website/static/vendor/three/` (three.js r160, MIT).
Tests: `tests/test_play.py`.
