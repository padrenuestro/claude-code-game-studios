#!/usr/bin/env bash
# Turns the Blender output into the files the game ships. Usage: bash tools/art/pack.sh <work_dir>
set -euo pipefail
W=$1; R=$(cd "$(dirname "$0")/../.." && pwd); cd "$R"; mkdir -p assets/models assets/textures
for c in kael taro; do
  npx gltfpack -i "$W/$c/$c.glb" -o "$W/$c/$c.pack.glb" -cc -kn -km -si 0.62 -sa -tr -vp 15 -vtf 2>/dev/null
  /opt/bl/bin/python tools/art/strip_textures.py "$W/$c/$c.pack.glb" "assets/models/char_$c.glb"
  convert "$W/$c/${c}_color.png" -quality 88 "assets/textures/char_${c}_color.webp"
  convert "$W/$c/${c}_normal.png" -resize 1024x1024 -quality 90 "assets/textures/char_${c}_normal.webp"
  convert "$W/$c/${c}_orm.png" -resize 1024x1024 -quality 86 "assets/textures/char_${c}_orm.webp"
done
npx gltfpack -i "$W/stage/stage.glb" -o assets/models/env_terrace.glb -cc -kn -km -kv -vpf -vtf 2>/dev/null
for t in floor_color floor_nr moon sky mist blossom petal noise; do cp "$W/stage/$t.webp" "assets/textures/env_$t.webp"; done
for l in far mid near; do convert "$W/stage/layer_$l.png" -quality 88 "assets/textures/env_layer_$l.webp"; done
ls -la assets/models assets/textures
