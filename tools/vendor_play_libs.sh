#!/bin/sh
# Rebuilds the physics (Rapier, MIT/Apache-2.0) and mesh-simplifier (meshoptimizer, MIT) files used by Play.
# Needs node + npm + internet.  Writes website/static/vendor/{rapier,meshopt}/
set -e
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
W=$(mktemp -d); cd "$W"; npm init -y >/dev/null
npm i @dimforge/rapier3d-compat@0.14.0 meshoptimizer@0.22.0 esbuild three@0.160.1 --no-audit --no-fund --legacy-peer-deps
mkdir -p "$ROOT/website/static/vendor/rapier" "$ROOT/website/static/vendor/meshopt"
echo 'export * from "@dimforge/rapier3d-compat"; export { default } from "@dimforge/rapier3d-compat";' > r.js
npx esbuild r.js --bundle --format=esm --minify --outfile="$ROOT/website/static/vendor/rapier/rapier.js"
cp node_modules/@dimforge/rapier3d-compat/LICENSE "$ROOT/website/static/vendor/rapier/LICENSE.txt" 2>/dev/null || true
echo 'export { MeshoptSimplifier } from "meshoptimizer/meshopt_simplifier.module.js";' > m.js
npx esbuild m.js --bundle --format=esm --minify --outfile="$ROOT/website/static/vendor/meshopt/meshopt_simplifier.js"
cp node_modules/meshoptimizer/LICENSE.md "$ROOT/website/static/vendor/meshopt/LICENSE.md"
J=node_modules/three/examples/jsm
cp $J/utils/SkeletonUtils.js "$ROOT/website/static/vendor/three/addons/utils/SkeletonUtils.js"
mkdir -p "$ROOT/website/static/vendor/three/addons/libs"
cp $J/libs/meshopt_decoder.module.js "$ROOT/website/static/vendor/three/addons/libs/meshopt_decoder.module.js"
echo done
