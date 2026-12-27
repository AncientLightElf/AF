#!/usr/bin/env bash
# Downloads the raw source art used by the bake scripts. Only needed to re-bake; the game ships baked assets.
set -euo pipefail
dest="$(cd "$(dirname "$0")/../.." && pwd)/assets-src"
fetch() {
  mkdir -p "$dest/$2"
  local tarball
  tarball="$(cd "$dest" && npm pack "$1" | tail -1)"
  tar xzf "$dest/$tarball" -C "$dest/$2"
  rm "$dest/$tarball"
}
fetch aframe-enviropacks@0.10.0 aframe-enviropacks
fetch @dgreenheck/ez-tree@1.1.0 _dgreenheck_ez-tree
fetch ara3d-data@1.4.0 ara3d-data
