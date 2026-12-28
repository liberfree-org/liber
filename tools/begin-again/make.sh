#!/bin/sh
# Rebuild Begin Again from scratch: sh tools/begin-again/make.sh   (from the repo root; needs the network for the cover)
set -e
export LIBERQ_DIR=catalog/paths/anthologies
mkdir -p /tmp/liber-queue
python3 tools/begin-again/build.py
python3 tools/begin-again/layers.py
cp books/read/liber.js books/begin-again/
cp books/ghosts-by-the-fire/style.css books/begin-again/
python3 tools/queue/release.py new begin-again
python3 tools/begin-again/finish.py
python3 tools/liber-pack.py books/begin-again
node tools/libercheck/cli.mjs books/begin-again --ids catalog/ids/begin-again.ids.json
