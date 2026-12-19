#!/usr/bin/env bash
set -euo pipefail

ROOT="$(git rev-parse --show-toplevel)"
PART_DIR="$ROOT/assets/AirplaneModel"
WORK_DIR="${RUNNER_TEMP:-/tmp}/a380-import"
ARCHIVE="$WORK_DIR/A-380.rar"
EXTRACTED="$WORK_DIR/extracted"
RAW="$WORK_DIR/a380-source.glb"
CLEAN="$WORK_DIR/a380-clean.glb"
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

# Recover source diffuse maps and convert them to bounded, metadata-stripped
# WebP. The full-resolution JPEGs are not needed in the runtime directory.
rm -f "$ASSET_DIR"/a380-*.jpg
copy_texture() {
  local pattern="$1" destination="$2" source
  source="$(find "$EXTRACTED" -type f -iname "$pattern" -print -quit)"
  if [ -n "$source" ]; then
    convert "$source" -auto-orient -resize '2048x2048>' -strip -define webp:method=6 -quality 78 "$ASSET_DIR/$destination"
    test -s "$ASSET_DIR/$destination"
    echo "Optimized texture $destination: $(stat -c '%s' "$source") → $(stat -c '%s' "$ASSET_DIR/$destination") bytes"
  else
    echo "Source texture missing: $pattern" >&2
  fi
}
copy_texture '*Fuselage - Copy.jpg' 'a380-fuselage.webp'
copy_texture '*engine*antennae engine normal.jpg' 'a380-engine.webp'
copy_texture '*Flaos inflight.jpg' 'a380-flaps.webp'
copy_texture '*Doors Inflight Doors open.jpg' 'a380-doors.webp'

# The FBX references Windows-only and partially missing external texture paths.
# Remove unresolved texture bindings from the intermediate GLB while retaining
# all mesh data and material colours; recovered diffuse textures are applied
# selectively by the runtime loader.
python3 - "$RAW" "$CLEAN" <<'PY'
import json, struct, sys
source, target = sys.argv[1:3]
data = open(source, "rb").read()
magic, version, total = struct.unpack_from("<III", data, 0)
if magic != 0x46546C67 or version != 2 or total != len(data):
    raise SystemExit("Invalid source GLB header")
offset = 12
chunks = []
while offset < len(data):
    length, kind = struct.unpack_from("<II", data, offset)
    chunk = data[offset + 8:offset + 8 + length]
    if len(chunk) != length:
        raise SystemExit("Truncated GLB chunk")
    chunks.append((kind, chunk))
    offset += 8 + length
json_chunk = next((chunk for kind, chunk in chunks if kind == 0x4E4F534A), None)
if json_chunk is None:
    raise SystemExit("GLB JSON chunk missing")
document = json.loads(json_chunk.decode("utf-8").rstrip(" \x00"))
document.pop("images", None)
document.pop("textures", None)
for material in document.get("materials", []):
    pbr = material.get("pbrMetallicRoughness", {})
    for key in ("baseColorTexture", "metallicRoughnessTexture"):
        pbr.pop(key, None)
    material.pop("normalTexture", None)
    material.pop("occlusionTexture", None)
    material.pop("emissiveTexture", None)
    def remove_texture_refs(value):
        if isinstance(value, dict):
            for key in list(value):
                if key.lower().endswith("texture"):
                    value.pop(key, None)
                else:
                    remove_texture_refs(value[key])
        elif isinstance(value, list):
            for item in value:
                remove_texture_refs(item)
    remove_texture_refs(material.get("extensions", {}))
document.pop("extensionsUsed", None)
document.pop("extensionsRequired", None)
encoded = json.dumps(document, separators=(",", ":")).encode("utf-8")
encoded += b" " * ((4 - len(encoded) % 4) % 4)
output = bytearray(struct.pack("<III", magic, version, 12 + 8 + len(encoded)))
output += struct.pack("<II", len(encoded), 0x4E4F534A) + encoded
for kind, chunk in chunks:
    if kind == 0x4E4F534A:
        continue
    output += struct.pack("<II", len(chunk), kind) + chunk
struct.pack_into("<I", output, 8, len(output))
open(target, "wb").write(output)
print("Removed broken external texture references; retained source meshes/material colours.")
PY

# Lossless vertex welding followed by stronger controlled simplification keeps
# named parts available for procedural controls while reducing raster load.
gltf-transform weld "$CLEAN" "$WELDED"
gltf-transform simplify "$WELDED" "$SIMPLIFIED" --ratio 0.16 --error 0.001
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

