#!/usr/bin/env bash
# Add the geotagged photos and videos of your folders to the photo map.
#
#   ./add-photos.sh                                  (the folders in .env: PHOTOS_DIR and VIDEOS_DIR)
#   ./add-photos.sh ~/Pictures/Holiday\ 2025         (only this folder)
#   ./add-photos.sh --no-video                       (skip making playable video copies)
#
# Folders are searched with their subfolders. Photos already on the map are skipped, also
# when the same photo sits in another folder. Originals are only read. Favourites, captions
# and everything already on the map stay. The running server shows the new photos after a
# page reload; no restart needed.
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"

usage() {
	sed -n '2,11p' "$0" | sed 's/^# \{0,1\}//'
	exit "${1:-0}"
}

# A value from .env, without running the file as a script. A variable set in the shell wins.
env_value() {
	local name="$1" line
	if [ -n "${!name+set}" ]; then printf '%s' "${!name}"; return; fi
	[ -f "$HERE/.env" ] || return 0
	line="$(grep -E "^[[:space:]]*${name}[[:space:]]*=" "$HERE/.env" | tail -n 1 || true)"
	line="${line#*=}"
	line="$(printf '%s' "$line" | sed -e 's/^[[:space:]]*//' -e 's/[[:space:]]*$//' -e 's/^"\(.*\)"$/\1/' -e "s/^'\(.*\)'$/\1/")"
	printf '%s' "$line"
}

video=(--with-video)
dirs=()
for arg in "$@"; do
	case "$arg" in
		-h|--help) usage 0 ;;
		--no-video) video=() ;;
		-*) echo "Unknown option: $arg" >&2; usage 1 ;;
		*) dirs+=("$arg") ;;
	esac
done

# No folder given: use PHOTOS_DIR and VIDEOS_DIR (comma-separated, ~ allowed).
if [ ${#dirs[@]} -eq 0 ]; then
	for name in PHOTOS_DIR VIDEOS_DIR; do
		IFS=',' read -r -a parts <<< "$(env_value "$name")"
		for part in ${parts[@]+"${parts[@]}"}; do
			part="$(printf '%s' "$part" | sed -e 's/^[[:space:]]*//' -e 's/[[:space:]]*$//')"
			[ -n "$part" ] || continue
			case "$part" in "~") part="$HOME" ;; "~/"*) part="$HOME/${part#\~/}" ;; esac
			dirs+=("$part")
		done
	done
	if [ ${#dirs[@]} -eq 0 ]; then
		echo "Which folder? Set PHOTOS_DIR and VIDEOS_DIR in .env (cp .env.example .env), or give a folder." >&2
		usage 1
	fi
fi

# Node: from PATH, or the Homebrew installs.
node_bin="$(command -v node || true)"
for candidate in /opt/homebrew/opt/node@24/bin/node /opt/homebrew/bin/node /usr/local/bin/node; do
	[ -n "$node_bin" ] && break
	[ -x "$candidate" ] && node_bin="$candidate"
done
[ -n "$node_bin" ] || { echo "Node.js not found. Install it with: brew install node" >&2; exit 1; }

export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
command -v exiftool >/dev/null || { echo "exiftool not found. Install it with: brew install exiftool" >&2; exit 1; }
command -v ffmpeg >/dev/null || echo "Note: ffmpeg not found, videos will be skipped (brew install ffmpeg)." >&2

for dir in "${dirs[@]}"; do
	if [ ! -d "$dir" ]; then
		echo "Not a folder (or not connected): $dir" >&2
		exit 1
	fi
done

for dir in "${dirs[@]}"; do
	echo "==> $dir"
	"$node_bin" "$HERE/tools/build-photo-map.mjs" --add --scan "$dir" ${video[@]+"${video[@]}"}
done

echo
echo "Reload the photo map in your browser to see them."
