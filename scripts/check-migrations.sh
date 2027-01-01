#!/usr/bin/env bash
# Fails if this branch adds a migration numbered at or below the highest one on the base branch.
# Supabase applies migrations in number order, so such a file blocks every deploy.
# Usage: bash scripts/check-migrations.sh [base ref, default origin/main]
set -euo pipefail

base="${1:-origin/main}"
dir=supabase/migrations

# Leading digits of a migration file name, as a decimal number.
number() { local n="${1##*/}"; n="${n%%_*}"; echo "$((10#$n))"; }

highest=0
while read -r file; do
  n=$(number "$file")
  if (( n > highest )); then highest=$n; fi
done < <(git ls-tree --name-only "$base" -- "$dir/")

# --no-renames: a renamed migration counts as a new one under its new number.
added=$(git diff --name-only --no-renames --diff-filter=A "$base...HEAD" -- "$dir/")

failed=0
for file in $added; do
  if (( $(number "$file") <= highest )); then
    echo "ERROR: $file is numbered at or below $highest, the highest on $base. Rename it to a higher number."
    failed=1
  fi
done

if (( failed == 0 )); then echo "Migration numbers OK (highest on $base: $highest)."; fi
exit "$failed"
