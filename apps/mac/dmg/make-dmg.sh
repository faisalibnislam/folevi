#!/usr/bin/env bash
# Makes Folevi's designed disk image: the window art from render.swift (folevi.com's look), Folevi.app and an
# Applications link side by side, and Folevi's icon as the volume icon. The DMG comes out unsigned; publish.mjs
# signs, notarizes and staples it.
#
#   apps/mac/dmg/make-dmg.sh <Folevi.app> <out.dmg>
#
# Needs Swift (Xcode) and Python 3. dmgbuild (pinned) lives in a private venv in the cache folder; it writes the
# window layout itself, so no Finder scripting runs and nothing appears on screen.
set -euo pipefail

HERE=$(cd "$(dirname "$0")" && pwd)
REPO=$(cd "$HERE/../../.." && pwd)
APP=$1; OUT=$2
DMGBUILD_VERSION=1.6.5
VENV=${FOLEVI_DMGBUILD_VENV:-$HOME/Library/Caches/folevi-release/dmgbuild-venv}

if ! "$VENV/bin/dmgbuild" --help > /dev/null 2>&1; then
  python3 -m venv "$VENV" && "$VENV/bin/pip" install -q --disable-pip-version-check "dmgbuild==$DMGBUILD_VERSION"
fi

ART=$(mktemp -d)
trap 'rm -rf "$ART"' EXIT
swift "$HERE/render.swift" "$ART"
tiffutil -cathidpicheck "$ART/background.png" "$ART/background@2x.png" -out "$ART/background.tiff" 2> /dev/null

rm -f "$OUT"
"$VENV/bin/dmgbuild" -s "$HERE/settings.py" -D app="$APP" -D art="$ART" \
  -D icon="$REPO/packages/design-tokens/brand/app-icon/Folevi.icns" Folevi "$OUT" > /dev/null
echo "Designed disk image: $OUT"
