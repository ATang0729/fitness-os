#!/usr/bin/env bash
# fitness-os CLI wrapper — locate the real CLI and forward every argument.
#
#   ./scripts/fit.sh plan --date 2026-12-10 --exercise "Lat Pulldown 35kgx10x3"
#
# FIT_ROOT overrides the repo root when the data lives somewhere else.
set -euo pipefail

SELF_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
FIT_ROOT="${FIT_ROOT:-$(cd "$SELF_DIR/.." && pwd)}"

if [ ! -f "$FIT_ROOT/bin/fit.js" ]; then
  echo "fitness-os not found at: $FIT_ROOT" >&2
  echo "Set FIT_ROOT to the fitness-os directory and retry." >&2
  exit 1
fi

exec node "$FIT_ROOT/bin/fit.js" "$@"
