#!/bin/bash
set -euo pipefail
list="$(cd "$(dirname "$0")" && pwd)/assets.sha256"
mkdir -p "${1:?asset directory}"
cd "$1"
# Keep the same snapshot across both builds. Detect upstream drift on reruns.
while read -r hash file; do
  if [[ ! -s "$file" ]]; then printf '%s\n' "$file"; fi
done < "$list" | xargs -P 8 -n 1 bash -ec '
  file=$1
  test -n "$file" || exit 0
  mkdir -p "$(dirname "$file")"
  curl -fsSL --retry 2 "https://cdn02.moecube.com:444/${file#./}" -o "$file.part"
  mv "$file.part" "$file"
' _
shasum -a 256 -c "$list"
