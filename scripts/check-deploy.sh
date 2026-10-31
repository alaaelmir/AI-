#!/usr/bin/env bash
# Shows drift between this checkout and the linked Supabase project (read-only).
#   ./scripts/check-deploy.sh
# - Migrations present locally but not on the remote database.
# - Edge Functions never deployed, or whose code (or _shared/) changed in git after the last deploy.
# Needs `supabase login` and `supabase link`. Exit code 1 means there is drift to deploy.
set -uo pipefail
cd "$(dirname "$0")/.."

command -v supabase >/dev/null || { echo "supabase CLI not found"; exit 2; }
drift=0

echo "== Migrations =="
if ! list="$(supabase migration list 2>/dev/null)"; then
  echo "could not list migrations (run: supabase login, supabase link)"; exit 2
fi
# Rows look like "   0005  |        | 0005": local | remote | time. An empty remote means pending.
pending="$(echo "$list" | awk -F'|' 'NF>=3 { gsub(/ /,"",$1); gsub(/ /,"",$2); if ($1 ~ /^[0-9]+$/ && $2 == "") print $1 }')"
if [ -n "$pending" ]; then
  echo "NOT APPLIED: $(echo $pending | tr '\n' ' ')  -> supabase db push --yes"; drift=1
else
  echo "all local migrations are applied"
fi

echo "== Edge Functions =="
if ! fns="$(supabase functions list 2>/dev/null)"; then
  echo "could not list functions"; exit 2
fi
for dir in supabase/functions/*/; do
  name="$(basename "$dir")"
  [ "$name" = "_shared" ] && continue
  row="$(echo "$fns" | awk -F'|' -v n="$name" '{ f=$2; gsub(/ /,"",f); if (f==n) print $0 }')"
  if [ -z "$row" ]; then
    echo "NOT DEPLOYED: $name  -> supabase functions deploy $name"; drift=1; continue
  fi
  deployed="$(echo "$row" | awk -F'|' '{ gsub(/^ +| +$/,"",$6); print $6 }')"
  deployed_ts="$(date -u -d "$deployed" +%s 2>/dev/null || echo 0)"
  # Only the _shared files this function imports count toward staleness.
  shared="$(grep -ho "_shared/[A-Za-z0-9_.-]*\.ts" "$dir"*.ts 2>/dev/null | sort -u | sed 's#^#supabase/functions/#')"
  changed_ts="$(git log -1 --format=%ct -- "$dir" $shared 2>/dev/null || echo 0)"
  if [ "${changed_ts:-0}" -gt "$deployed_ts" ]; then
    echo "STALE: $name (deployed $deployed UTC, code changed later)  -> supabase functions deploy $name"; drift=1
  else
    echo "up to date: $name"
  fi
done

[ "$drift" -eq 0 ] && echo "no drift" || echo "drift found"
exit "$drift"
