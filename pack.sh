#!/usr/bin/env bash
# Builds the zip for extensions.gnome.org into dist/.
set -euo pipefail
cd "$(dirname "$0")"
# gnome-extensions pack crashes when the output directory is missing
mkdir -p dist
gnome-extensions pack --force --out-dir=dist --extra-source=../LICENSE \
    screen-dim-timer@adamusso
ls -l dist/
