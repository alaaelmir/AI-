#!/usr/bin/env bash
# Fails if a new migration is numbered at or below the highest one on the base branch:
# `supabase db push` refuses such a file, which blocks every deploy (#195).
# Usage: scripts/check-migrations.sh [base-ref]   (default origin/main)
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
base="${1:-origin/main}"
dir=supabase/migrations

listed=$(git ls-tree -r --name-only "$base" -- "$dir")
added=$(git diff --name-only --diff-filter=AR "$base...HEAD" -- "$dir")

max=0
while IFS= read -r f; do
  n=${f##*/}; n=${n%%_*}
  [[ $n =~ ^[0-9]+$ ]] && ((10#$n > max)) && max=$((10#$n))
done <<<"$listed"

bad=0
while IFS= read -r f; do
  [[ -z $f ]] && continue
  n=${f##*/}; n=${n%%_*}
  if [[ ! $n =~ ^[0-9]+$ ]] || ((10#$n <= max)); then
    echo "ERROR: $f must be numbered above $max, the highest migration on $base."
    bad=1
  fi
done <<<"$added"

((bad)) && exit 1
echo "Migration numbers are fine (highest on $base: $max)."
