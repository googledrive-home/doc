#!/usr/bin/env bash
set -euo pipefail

ROOT="$(git rev-parse --show-toplevel)"
PART_DIR="$ROOT/assets/AirplaneModel"
WORK_DIR="${RUNNER_TEMP:-/tmp}/a380-import"
ARCHIVE="$WORK_DIR/A-380.rar"
EXTRACTED="$WORK_DIR/extracted"
RAW="$WORK_DIR/a380-source.glb"
WELDED="$WORK_DIR/a380-welded.glb"
SIMPLIFIED="$WORK_DIR/a380-simplified.glb"
OUTPUT="$ROOT/assets/aircraft/a380/a380.glb"
ASSET_DIR="$ROOT/assets/aircraft/a380"
mkdir -p "$WORK_DIR" "$EXTRACTED" "$ASSET_DIR"

for part in "$PART_DIR/A-380.rar.part1" "$PART_DIR/A-380.rar.part2" "$PART_DIR/A-380.rar.part3"; do
  test -s "$part" || { echo "Missing or empty archive part: $part" >&2; exit 1; }
done

# The three GitHub uploads are consecutive byte ranges of one RAR5 archive.
cat "$PART_DIR/A-380.rar.part1" "$PART_DIR/A-380.rar.part2" "$PART_DIR/A-380.rar.part3" > "$ARCHIVE"
file "$ARCHIVE"
echo "RAR archive index:"
unar -list "$ARCHIVE" || true
set +e
unar -quiet -force-overwrite -output-directory "$EXTRACTED" "$ARCHIVE"
EXTRACT_STATUS=$?
set -e
echo "Archive extraction exit code: $EXTRACT_STATUS"
find "$EXTRACTED" -maxdepth 5 -type f -printf '%p (%s bytes)\n' | sort | head -100

# Several source texture entries are truncated, but the FBX itself is intact.
mapfile -t FBX_FILES < <(find "$EXTRACTED" -type f -iname '*.fbx' -print | sort)
if [ "${#FBX_FILES[@]}" -ne 1 ]; then
  printf 'Expected exactly one FBX model in the archive; found %s\n' "${#FBX_FILES[@]}" >&2
  printf '%s\n' "${FBX_FILES[@]}" >&2
  exit 1
fi
FBX="${FBX_FILES[0]}"
echo "Source FBX: $FBX"
file "$FBX"
assimp info "$FBX" | tee "$WORK_DIR/assimp-info.txt"
assimp export "$FBX" "$RAW" -f glb2
test -s "$RAW"

# Reuse the recoverable high-resolution source maps for runtime material
# assignment. Texture loading is deferred until this aircraft is selected.
copy_texture() {
  local pattern="$1" destination="$2" source
  source="$(find "$EXTRACTED" -type f -iname "$pattern" -print -quit)"
  if [ -n "$source" ]; then
    cp "$source" "$ASSET_DIR/$destination"
    echo "Recovered texture $destination: $(stat -c '%s' "$source") bytes"
  else
    echo "Source texture missing: $pattern" >&2
  fi
}
copy_texture '*Fuselage - Copy.jpg' 'a380-fuselage.jpg'
copy_texture '*engine*antennae engine. cone.jpg' 'a380-engine.jpg'
copy_texture '*Flaos inflight.jpg' 'a380-flaps.jpg'
copy_texture '*Doors Inflight Doors open.jpg' 'a380-doors.jpg'

# Lossless vertex welding followed by controlled mesh simplification keeps
# the named parts available for procedural control-surface and gear animation.
gltf-transform weld "$RAW" "$WELDED"
gltf-transform simplify "$WELDED" "$SIMPLIFIED" --ratio 0.62 --error 0.001
gltf-transform meshopt "$SIMPLIFIED" "$OUTPUT" --level medium
gltf-transform inspect "$OUTPUT" | tee "$WORK_DIR/optimized-inspect.txt"
test -s "$OUTPUT"
echo "Optimized A380 glTF binary:"
ls -lh "$OUTPUT"
file "$OUTPUT"

cat > "$ASSET_DIR/aircraft.json" <<'JSON'
{
  "name": "Airbus A380",
  "source": "assets/AirplaneModel/A-380.rar.part1 + part2 + part3",
  "sourceFormat": "FBX",
  "runtimeFormat": "glTF 2.0 binary",
  "dimensionsMetres": {
    "wingspan": 79.75,
    "height": 24.09,
    "length": 72.72
  },
  "sourceBoundsUnits": {
    "min": [-8707.25, -1597.247925, 216.26709],
    "max": [8707.249023, 3838.172607, 15112.986328]
  },
  "sourceHasAnimationTracks": false,
  "sourceHasEmbeddedTextures": false,
  "runtimeAnimations": "Procedural gear, flap, control-surface and engine-fan animation"
}
JSON

