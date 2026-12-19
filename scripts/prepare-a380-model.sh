#!/usr/bin/env bash
set -euo pipefail

ROOT="$(git rev-parse --show-toplevel)"
PART_DIR="$ROOT/assets/AirplaneModel"
WORK_DIR="${RUNNER_TEMP:-/tmp}/a380-import"
ARCHIVE="$WORK_DIR/A-380.rar"
EXTRACTED="$WORK_DIR/extracted"
OUTPUT="$ROOT/assets/aircraft/a380/a380.glb"

mkdir -p "$WORK_DIR" "$EXTRACTED" "$(dirname "$OUTPUT")"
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
find "$EXTRACTED" -maxdepth 5 -type f -printf '%p (%s bytes)\\n' | sort | head -100

# Some image maps in the source archive are damaged, but do not discard a
# usable aircraft mesh solely because a texture entry failed extraction.
mapfile -t FBX_FILES < <(find "$EXTRACTED" -type f -iname '*.fbx' -print | sort)
if [ "${#FBX_FILES[@]}" -ne 1 ]; then
  printf 'Expected exactly one FBX model in the archive; found %s\n' "${#FBX_FILES[@]}" >&2
  printf '%s\n' "${FBX_FILES[@]}" >&2
  exit 1
fi
FBX="${FBX_FILES[0]}"
echo "Source FBX: $FBX"
assimp info "$FBX" | tee "$WORK_DIR/assimp-info.txt"
assimp export "$FBX" "$OUTPUT" -f glb2
test -s "$OUTPUT"
echo "Converted A380 glTF binary:"
ls -lh "$OUTPUT"
file "$OUTPUT"

# Preserve the import report in CI logs for axis/scale verification.
cat "$WORK_DIR/assimp-info.txt"
