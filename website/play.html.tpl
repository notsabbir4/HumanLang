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
<link rel="stylesheet" href="play/play.css">
<script type="importmap">{"imports":{"three":"./vendor/three/three.module.min.js","three/addons/":"./vendor/three/addons/","three/examples/jsm/":"./vendor/three/addons/","rapier":"./vendor/rapier/rapier.js","meshopt-simplifier":"./vendor/meshopt/meshopt_simplifier.js"}}</script>
<script>
/* download buttons: only work when the newest release really has the app file; otherwise say so instead of a 404 */
(function () {
  var links = [].slice.call(document.querySelectorAll("#dl a[data-os]")); if (!links.length) return;
  var m = /github\.com\/([^\/]+\/[^\/]+)\/releases/.exec(links[0].href); if (!m) return;
  fetch("https://api.github.com/repos/" + m[1] + "/releases/latest").then(function (r) { return r.ok ? r.json() : null; }).then(function (rel) {
    var names = rel && rel.assets ? rel.assets.map(function (a) { return a.name; }) : [], missing = 0;
    links.forEach(function (a) { var f = a.href.split("/").pop(); if (names.indexOf(f) < 0) { missing++; a.classList.add("off"); a.setAttribute("aria-disabled", "true"); a.title = "Not published yet"; a.addEventListener("click", function (e) { e.preventDefault(); }); } });
    if (missing) { var n = document.getElementById("dl-note"); n.hidden = false; n.textContent = "The desktop app is not in a published release yet" + (rel && rel.tag_name ? " (the newest release is " + rel.tag_name + ")" : "") + ". It will appear here with the next release. Until then you can use Play in your browser."; }
  }).catch(function () {});
})();
</script>
<script src="play/play-core.js"></script>
<script type="module" src="play/play.js"></script>
</head>
<body data-screen="gate">
<noscript><p style="padding:2rem;color:#fff">Play needs JavaScript. Please turn it on.</p></noscript>

<div id="gate">
 <div class="gate-in">
  <a class="back" href="index.html">&larr; HumanLang website</a>
  <img class="hero-logo" src="play/play-logo.png" alt="Play" width="200" height="198">
  <h1>Make 3D games and movies.</h1>
  <p class="lead">Build a world with your mouse, then play it, film it, or export it. Everything is drawn with real-time lighting, soft shadows, reflections and glow.</p>
  <div class="row center"><button class="btn primary big" id="b-new" type="button">New project</button><button class="btn big" id="b-open" type="button">Open project file</button></div>
  <h2>Recent projects</h2>
  <div id="recent" class="recent"></div>
  <div class="steps">
   <div><b>1</b><span>Make a <em>project file</em></span></div>
   <div><b>2</b><span>Choose <em>Game</em> or <em>Movie</em></span></div>
   <div><b>3</b><span>Build, then play or render</span></div>
  </div>
  <section class="dl" id="dl" aria-label="Download the desktop app">
   <h2>Get Play for your computer</h2>
   <p class="muted">The same Play as an app, with the top quality: <b>Ultra</b> real-time look with live bounce light and <b>Cinematic</b> path tracing (real bouncing light, true reflections, depth of field, pictures up to 8K), and live path tracing while you play. Works without internet.</p>
   <div class="row center">
    <a class="btn" data-os="windows" href="%%LATEST%%HumanLang-Play-windows.exe">Windows</a>
    <a class="btn" data-os="mac" href="%%LATEST%%HumanLang-Play-mac.dmg">Mac</a>
    <a class="btn" data-os="linux" href="%%LATEST%%HumanLang-Play-linux.AppImage">Linux</a>
   </div>
   <p class="muted small" id="dl-note" hidden></p>
   <p class="muted small">The apps are free but not signed yet, so Windows and Mac may show a warning the first time. <a href="%%REPO%%/releases">All downloads</a></p>
  </section>
  <p class="muted small">Not Unreal Engine: Play is great for games and short films, and the desktop app renders film-quality pictures, but it has no streamed photo-scanned worlds like Nanite, and its bounce light is soft light, not Lumen.</p>
 </div>
</div>

<div id="app" hidden>
 <header id="top"></header>
 <aside id="tools" aria-label="Tools"></aside>
 <section id="view"><div id="stage"></div><div id="hint" class="hint"></div></section>
 <aside id="side"></aside>
 <footer id="bottom"></footer>
</div>
<div id="modal" hidden></div>
<div id="toast" role="status" aria-live="polite"></div>
</body>
</html>
