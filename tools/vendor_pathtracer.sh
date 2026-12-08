#!/bin/sh
# Rebuilds website/static/vendor/pathtracer/pathtracer.js (the GPU path tracer used by Play's Cinematic mode).
# Needs node + npm + internet. The versions are the ones that work with three.js r160.
set -e
W=$(mktemp -d); cd "$W"; npm init -y >/dev/null
npm i three-gpu-pathtracer@0.0.23 three-mesh-bvh@0.7.3 esbuild three@0.160.1 --no-audit --no-fund --legacy-peer-deps
echo 'export { WebGLPathTracer, PhysicalCamera, DenoiseMaterial, GradientEquirectTexture } from "three-gpu-pathtracer";' > entry.js
npx esbuild entry.js --bundle --format=esm --external:three --minify --outfile=pathtracer.js
OUT="$(cd "$OLDPWD" && pwd)/website/static/vendor/pathtracer"
cp pathtracer.js "$OUT/pathtracer.js"
cp node_modules/three-gpu-pathtracer/LICENSE "$OUT/LICENSE-three-gpu-pathtracer.txt"
cp node_modules/three-mesh-bvh/LICENSE "$OUT/LICENSE-three-mesh-bvh.txt"
echo "done: $OUT"
