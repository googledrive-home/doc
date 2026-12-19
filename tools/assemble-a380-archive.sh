#!/usr/bin/env bash
# Join the three repository chunks into the original RAR5 archive and extract
# it locally. Run from any directory: bash tools/assemble-a380-archive.sh
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ASSET_DIR="$ROOT/assets/AirplaneModel"
ARCHIVE="$ASSET_DIR/A-380.rar"
TEMP_ARCHIVE="$ARCHIVE.tmp"
EXTRACT_DIR="$ASSET_DIR/extracted"

parts=(
  "$ASSET_DIR/A-380.rar.part1"
  "$ASSET_DIR/A-380.rar.part2"
  "$ASSET_DIR/A-380.rar.part3"
)

for part in "${parts[@]}"; do
  if [[ ! -s "$part" ]]; then
    echo "Missing or empty archive segment: $part" >&2
    exit 1
  fi
done

cat "${parts[@]}" > "$TEMP_ARCHIVE"
mv "$TEMP_ARCHIVE" "$ARCHIVE"
echo "Joined archive: $ARCHIVE"

if command -v 7z >/dev/null 2>&1; then
  7z t "$ARCHIVE"
  mkdir -p "$EXTRACT_DIR"
  7z x "$ARCHIVE" "-o$EXTRACT_DIR" -y
elif command -v unrar >/dev/null 2>&1; then
  unrar t "$ARCHIVE"
  mkdir -p "$EXTRACT_DIR"
  unrar x -o+ "$ARCHIVE" "$EXTRACT_DIR/"
else
  echo "Archive joined, but extraction was skipped: install 7-Zip (7z) or unrar." >&2
  exit 2
fi

echo
echo "Extracted model files:"
find "$EXTRACT_DIR" -type f \( \
  -iname '*.glb' -o -iname '*.gltf' -o -iname '*.fbx' -o \
  -iname '*.obj' -o -iname '*.blend' -o -iname '*.dae' -o -iname '*.3ds' \
\) -print
