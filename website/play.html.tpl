<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Play - make 3D games and movies - HumanLang</title>
<meta name="description" content="Play: build 3D games and movies with your mouse. Free, in your browser or as a desktop app.">
<link rel="icon" type="image/png" sizes="32x32" href="icon-32.png">
<link rel="icon" href="favicon.ico" sizes="any">
<meta property="og:title" content="HumanLang Play">
<meta property="og:description" content="Make 3D games and movies with your mouse. Free.">
<meta name="hl-build" content="%%BUILD%%">
<link rel="stylesheet" href="play/play.css?v=%%BUILD%%">
<script type="importmap">{"imports":{"three":"./vendor/three/three.module.min.js","three/addons/":"./vendor/three/addons/","three/examples/jsm/":"./vendor/three/addons/","rapier":"./vendor/rapier/rapier.js","meshopt-simplifier":"./vendor/meshopt/meshopt_simplifier.js"}}</script>
<script>
/* download buttons: only work when the newest release really has the app file; otherwise say so instead of a 404 */
(function () {
  var links = [].slice.call(document.querySelectorAll("#dl a[data-os]")); if (!links.length) return;
  var ua = navigator.userAgent, me = /Windows/.test(ua) ? "windows" : /Mac/.test(ua) ? "mac" : /Linux|X11/.test(ua) ? "linux" : ""; var card = me && document.querySelector("#dl [data-card=" + me + "]"); if (card) { card.classList.add("me"); var t = document.createElement("span"); t.className = "rec-tag"; t.textContent = "For your computer"; card.prepend(t); }
  var m = /github\.com\/([^\/]+\/[^\/]+)\/releases/.exec(links[0].href); if (!m) return;
  fetch("https://api.github.com/repos/" + m[1] + "/releases/latest").then(function (r) { return r.ok ? r.json() : null; }).then(function (rel) {
    var names = rel && rel.assets ? rel.assets.map(function (a) { return a.name; }) : [], missing = 0;
    links.forEach(function (a) { var f = a.href.split("/").pop(); if (names.indexOf(f) < 0) { missing++; a.classList.add("off"); a.setAttribute("aria-disabled", "true"); a.title = "Not published yet"; a.addEventListener("click", function (e) { e.preventDefault(); }); } });
    if (missing) { var n = document.getElementById("dl-note"); n.hidden = false; n.textContent = "The desktop app is not in a published release yet" + (rel && rel.tag_name ? " (the newest release is " + rel.tag_name + ")" : "") + ". It will appear here with the next release. Until then you can use Play in your browser."; }
  }).catch(function () {});
})();
</script>
<script>
/* a tab left open (or a cached page) loads the newest version by itself */
(function () { try { var me = document.querySelector("meta[name=hl-build]").content; if (!me || me.indexOf("%%") >= 0 || location.protocol === "file:" || window.hlDesktop) return;
  fetch(location.pathname + "?_=" + Date.now(), { cache: "no-store" }).then(function (r) { return r.text(); }).then(function (t) { var m = /name="hl-build" content="([0-9a-f]+)"/.exec(t); if (m && m[1] !== me && sessionStorage.getItem("hl-reloaded") !== m[1]) { sessionStorage.setItem("hl-reloaded", m[1]); location.reload(); } }).catch(function () {}); } catch (e) {} })();
</script>
<script src="play/play-core.js?v=%%BUILD%%"></script>
<script src="play/script.js?v=%%BUILD%%"></script>
<script type="module" src="play/play.js?v=%%BUILD%%"></script>
</head>
<body data-screen="gate">
<noscript><p style="padding:2rem;color:#fff">Play needs JavaScript. Please turn it on.</p></noscript>

<div id="gate">
 <header class="g-top">
  <a class="g-brand" href="index.html" id="g-brand" title="Back to the HumanLang website"><img src="play/play-icon.png" alt="" width="30" height="30"><span>Play</span><small>HumanLang</small></a>
  <span class="grow"></span>
  <a class="back" href="index.html">&larr; HumanLang website</a>
 </header>
 <div class="g-body">
  <aside class="g-side" aria-label="Start">
   <button class="btn primary g-new" id="b-new" type="button"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>New project</button>
   <button class="g-nav on" type="button" data-pane="recent"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>Home and recent projects</button>
   <button class="g-nav" type="button" id="b-open"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>Open a project file</button>
   <button class="g-nav" type="button" data-pane="app" id="g-app-nav"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12M7 10l5 5 5-5M4 20h16"/></svg>Get the desktop app</button>
   <div class="g-foot">Free. No sign-up. Your projects are saved in this browser, and you can also save them as a file.</div>
  </aside>
  <main class="g-main">
   <section id="pane-recent" class="gp-pane">
    <div class="hero">
     <img src="play/play-logo.png" alt="Play" width="110" height="110">
     <div><h1>Make 3D games and movies.</h1>
      <p>Build a world with your mouse, then play it, film it, or export it. No coding needed. Real-time lighting, soft shadows, reflections, physics and sound.</p>
      <button class="btn primary big" type="button" id="b-new2">Start a new project</button></div>
    </div>
    <div class="sec-h"><h2>Recent projects</h2><span>saved in this browser</span></div>
    <div id="recent" class="recent"></div>
    <div class="sec-h"><h2>How it works</h2></div>
    <div class="how">
     <div><b>1</b><h3>Pick Game or Movie</h3><p>A game you can walk around in, or a film with a camera and a timeline.</p></div>
     <div><b>2</b><h3>Build with the mouse</h3><p>Add shapes, characters, trees and lights from the <em>Add</em> menu. Drag to move them.</p></div>
     <div><b>3</b><h3>Play it or render it</h3><p>Press the green <em>Play</em> button, or render your movie to a video file.</p></div>
    </div>
   </section>
   <section id="pane-new" hidden>
    <div class="np">
     <nav class="np-cats" aria-label="What do you want to make?">
      <h3>I want to make</h3>
      <button class="kind game on" type="button"><b>Game</b><span>Walk, jump, collect</span></button>
      <button class="kind movie" type="button"><b>Movie</b><span>Camera and timeline</span></button>
     </nav>
     <div class="np-mid"><div id="np-sys" class="np-sys"></div><div class="np-tiles" id="np-tiles" role="listbox" aria-label="Starting points"></div></div>
     <aside class="np-prev" id="np-prev" aria-live="polite"></aside>
    </div>
    <footer class="np-foot"><label>Project name <input id="np-name" type="text" maxlength="60" value="My first game" aria-label="Project name"></label><button class="btn" type="button" id="np-cancel">Cancel</button><button class="btn primary big" type="button" id="np-create">Create project</button></footer>
   </section>
   <section class="dl" id="dl" aria-label="Download the desktop app" hidden>
    <h2>Get Play for your computer</h2>
    <p class="muted">The same Play as an app, with the top quality. Works without internet.</p>
    <div class="os-grid">
     <div class="os" data-card="windows"><svg viewBox="0 0 24 24"><path d="M3 5.5l7.5-1v7H3zM11.5 4.4L21 3v8.5h-9.5zM3 12.5h7.5v7L3 18.5zM11.5 12.5H21V21l-9.5-1.4z"/></svg><b>Windows</b><span class="muted small">Windows 10 or 11</span><a class="btn primary" data-os="windows" href="%%LATEST%%HumanLang-Play-windows.exe">Download</a></div>
     <div class="os" data-card="mac"><svg viewBox="0 0 24 24"><path d="M16.4 12.6c0-2.3 1.9-3.4 2-3.5-1.1-1.600-2.800-1.800-3.400-1.800-1.400-.1-2.800.9-3.500.9-.7 0-1.800-.8-3-.8-1.500 0-3 .9-3.800 2.300-1.600 2.800-.4 7 1.200 9.300.8 1.100 1.700 2.400 2.900 2.300 1.200 0 1.600-.8 3-.8s1.800.8 3 .7c1.300 0 2.100-1.100 2.800-2.300.9-1.300 1.300-2.600 1.300-2.600s-2.500-1-2.500-3.700zM14.100 5.700c.6-.8 1.100-1.900.9-3-.9 0-2.100.6-2.700 1.400-.6.700-1.100 1.800-1 2.900 1.100.1 2.200-.5 2.800-1.300z"/></svg><b>Mac</b><span class="muted small">macOS</span><a class="btn primary" data-os="mac" href="%%LATEST%%HumanLang-Play-mac.dmg">Download</a></div>
     <div class="os" data-card="linux"><svg viewBox="0 0 24 24"><path d="M12 2c-2.300 0-3.200 2-3.200 4.200 0 1.400-.3 2.300-1 3.500-1 1.700-2.800 3.700-2.800 6 0 1 .4 1.800 1.100 2.300-.2.800-.8 1.400-1.800 1.800 1.200.9 2.800.7 4-.2.6.2 1.200.3 1.700.3h4c.5 0 1.100-.1 1.700-.3 1.200.9 2.800 1.100 4 .2-1-.4-1.600-1-1.800-1.800.7-.5 1.100-1.300 1.100-2.300 0-2.300-1.800-4.300-2.800-6-.7-1.200-1-2.100-1-3.500C15.200 4 14.300 2 12 2zm-1.200 4.200a.9.9 0 1 1 0 1.800.9.9 0 0 1 0-1.800zm2.400 0a.9.9 0 1 1 0 1.800.9.9 0 0 1 0-1.800z"/></svg><b>Linux</b><span class="muted small">AppImage, 64-bit</span><a class="btn primary" data-os="linux" href="%%LATEST%%HumanLang-Play-linux.AppImage">Download</a></div>
    </div>
    <p class="muted small" id="dl-note" hidden></p>
    <div class="feat">
     <div><b>Ultra look</b><span class="muted">Ambient occlusion, film grade and live bounce light (global illumination).</span></div>
     <div><b>Cinematic mode</b><span class="muted">Path tracing: true reflections, glass, soft shadows, depth of field, pictures up to 8K.</span></div>
     <div><b>Live path tracing</b><span class="muted">Press T while you play to see your game path-traced (needs a strong graphics card).</span></div>
     <div><b>Works offline</b><span class="muted">Everything is inside the app. Your projects stay on your computer.</span></div>
    </div>
    <p class="muted small">The apps are free but not signed yet, so Windows and Mac may show a warning the first time. <a href="%%REPO%%/releases">All downloads</a></p>
    <p class="muted small">Not Unreal Engine: Play is great for games and short films, but it has no streamed photo-scanned worlds like Nanite, and its bounce light is soft light, not Lumen.</p>
   </section>
  </main>
 </div>
</div>

<div id="app" hidden>
 <header id="top"></header>
 <aside id="tools" aria-label="Tools"></aside>
 <section id="view"><div id="stage"></div><div id="hint" class="hint"></div></section>
 <aside id="side"></aside>
 <footer id="bottom"></footer>
 <footer id="status"></footer>
</div>
<div id="modal" hidden></div>
<div id="toast" role="status" aria-live="polite"></div>
</body>
</html>
