#!/usr/bin/env bash
# Build one version of the short: ./make_version.sh v3 22.2 7.2  (name, preview-clip start, preview-clip length)
set -euo pipefail
cd "$(dirname "$0")"
name=$1; cs=${2:-0}; cd_=${3:-6}
export NODE_PATH=${NODE_PATH:-/opt/node-tools/node_modules}
mkdir -p build/versions
node render.js --cues-only >/dev/null
python3 audio.py > build/audio.log 2>&1 &
apid=$!
node render.js --workers 4 > build/render.log 2>&1
wait $apid
ffmpeg -v error -y -i build/video_silent.mp4 -i build/mix.wav -c:v copy -c:a aac -b:a 192k -shortest -movflags +faststart "build/versions/angron_$name.mp4"
ffmpeg -v error -y -ss "$cs" -t "$cd_" -i "build/versions/angron_$name.mp4" -c:v libx264 -crf 20 -preset fast -c:a aac -b:a 160k -movflags +faststart "build/versions/angron_${name}_clip.mp4"
tail -1 build/render.log; cat build/audio.log
ls -la "build/versions/angron_$name.mp4" "build/versions/angron_${name}_clip.mp4"
