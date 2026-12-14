#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
project="spatic-test-$$"
compose() { docker compose -p "$project" -f compose.yaml -f compose.smoke.yaml "$@"; }
trap 'compose down --remove-orphans' EXIT
for flags in 00 10 01 11; do
  export SPATIC_INJECT_CSS=${flags:0:1} SPATIC_PREVIEW_HOME=${flags:1:1}
  compose up -d --wait --wait-timeout 60 || { compose logs; exit 1; }
  compose exec -T mock python -B /smoke.py "$SPATIC_INJECT_CSS" "$SPATIC_PREVIEW_HOME" /dist
done
