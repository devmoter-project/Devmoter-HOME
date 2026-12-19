#!/usr/bin/env bash
# Fetch a bundled module from its standalone repository at the commit pinned
# in modules/SOURCES.tsv (manifest-style; module copies are not tracked here).
# Usage: bash scripts/fetch-module.sh MODULE...
# A module already present at the pinned commit is left alone. A checkout with
# local changes is never overwritten.
set -Euo pipefail

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)"
SOURCES="$REPO/modules/SOURCES.tsv"

fetch_one() {
  local name="$1" url ref commit dest current
  read -r url ref commit < <(awk -F '\t' -v m="$name" '$1 == m { print $2, $3, $4 }' "$SOURCES")
  if [ -z "${url:-}" ] || [ -z "${commit:-}" ]; then
    echo "fetch-module: $name is not in modules/SOURCES.tsv" >&2
    return 1
  fi
  dest="$REPO/modules/$name"
  if [ -d "$dest/.git" ]; then
    current="$(git -C "$dest" rev-parse HEAD 2>/dev/null || true)"
    if [ "$current" = "$commit" ]; then return 0; fi
    if [ -n "$(git -C "$dest" status --porcelain 2>/dev/null)" ]; then
      echo "fetch-module: $dest has local changes; not updating to $commit" >&2
      return 1
    fi
    git -C "$dest" fetch --depth 1 origin "$commit" >&2 || return 1
    git -C "$dest" checkout --detach "$commit" >&2 || return 1
    return 0
  fi
  if [ -e "$dest" ] && [ -n "$(find "$dest" -mindepth 1 -maxdepth 1 -print -quit 2>/dev/null)" ]; then
    echo "fetch-module: $dest exists and is not a git checkout; not overwriting" >&2
    return 1
  fi
  mkdir -p "$REPO/modules"
  git clone --depth 1 --no-checkout "$url" "$dest" >&2 || return 1
  git -C "$dest" fetch --depth 1 origin "$commit" >&2 || return 1
  git -C "$dest" checkout --detach "$commit" >&2 || return 1
}

rc=0
for module in "$@"; do
  fetch_one "$module" || rc=1
done
exit "$rc"
