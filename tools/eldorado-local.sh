#!/bin/zsh
# Install atomically as better-jobs/eldorado-local.sh; launchd keeps its existing schedule.
set -euo pipefail
export PATH="$HOME/Movies/Claude code/better-jobs/py312/bin:$HOME/.local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
J="$HOME/Movies/Claude code/better-jobs"
W="$J/eldorado-worktree"
PY="$J/py312/bin/python"
exec >>"$J/eldorado-local.log" 2>&1
READ=$(mktemp -d "$J/eldorado-read.XXXXXX")
echo "== $(date '+%F %T') incremental Eldorado; evidence $READ"
[ -d "$W/.git" ] || [ -f "$W/.git" ] || { echo 'Existing Eldorado worktree missing'; exit 1; }
cd "$W"
git diff --binary > "$READ/preexisting.patch"
if [ -n "$(git ls-files --others --exclude-standard)" ]; then
  git ls-files --others --exclude-standard -z | tar --null -T - -czf "$READ/preexisting-untracked.tgz"
fi
for name in eldorado.json eldorado-refresh-report.json prices.json history.json; do
  [ ! -f "data/$name" ] || cp "data/$name" "$READ/original-$name"
done
preserve_exit() {
  local job_result=$?
  for name in eldorado.json eldorado-refresh-report.json; do
    [ ! -f "data/$name" ] || cp "data/$name" "$READ/latest-$name" || true
  done
  [ "$job_result" -eq 0 ] || echo "Eldorado failed; verified progress retained in $READ"
  return "$job_result"
}
trap preserve_exit EXIT
[ -d node_modules/esbuild ] || npm ci --silent --no-audit --no-fund
printf '[]\n' > "$READ/skipped.json"

merge_evidence() {
  node --input-type=module - "$READ/eldorado.json" <<'JS'
import fs from 'node:fs';
import {mergeEldoradoEvidence} from './tools/eldorado-offers.mjs';
const file='data/eldorado.json', incoming=JSON.parse(fs.readFileSync(process.argv[2]));
const current=JSON.parse(fs.readFileSync(file));
fs.writeFileSync(file,JSON.stringify(mergeEldoradoEvidence(current,incoming),null,2)+'\n');
JS
}
publish_read() {
  cp data/eldorado.json "$READ/eldorado.json"
  cp data/eldorado-refresh-report.json "$READ/report.json"
  for attempt in $(seq 1 30); do
    git fetch -q origin main
    # The complete reader inputs and original edits are saved above before resetting this job's checkout.
    git checkout -q --force --detach origin/main
    merge_evidence
    cp "$READ/report.json" data/eldorado-refresh-report.json
    cp data/prices.json "$READ/baseline-prices.json"
    node scrape.mjs eldorado --fresh
    cp data/prices.json "$READ/produced-prices.json"
    # Keep other shops and the crawl's history; only merge this producer's Eldorado rows.
    git diff --name-only | grep -vE '^data/eldorado(-refresh-report)?\.json$' | xargs git checkout -q -- 2>/dev/null || true
    node "$J/merge-shop-offers.mjs" "$READ/produced-prices.json" data/prices.json eldorado
    if git diff --quiet -- data/eldorado.json data/eldorado-refresh-report.json data/prices.json; then return 0; fi
    git add data/eldorado.json data/eldorado-refresh-report.json data/prices.json
    git commit -q -m "Eldorado: verified price batch $(date +%F)"
    node build.mjs && npm test && node scrape.mjs --selftest || { echo 'Checks failed; not pushing'; return 1; }
    if git push -q origin HEAD:main; then echo 'Eldorado verified batch pushed'; return 0; fi
    sleep 300
  done
  echo "Push blocked; read preserved in $READ"
  return 1
}

# Recover an interrupted read without overwriting newer checks already on main.
git fetch -q origin main
git checkout -q --force --detach origin/main
if [ -f "$READ/original-eldorado.json" ]; then
  cp "$READ/original-eldorado.json" "$READ/eldorado.json"
  merge_evidence
fi
for batch in $(seq 1 20); do
  "$PY" tools/eldorado-fetch.py --offers-only --limit 200 --recheck-hours 12 --skip-urls "$READ/skipped.json"
  checked=$("$PY" -c 'import json;print(len(json.load(open("data/eldorado-refresh-report.json"))["checked"]))')
  [ "$checked" -gt 0 ] || break
  "$PY" - "$READ/skipped.json" <<'PY'
import json,sys
path=sys.argv[1]
urls=set(json.load(open(path)))
urls.update(r['url'] for r in json.load(open('data/eldorado-refresh-report.json'))['failed'])
with open(path,'w') as stream: json.dump(sorted(urls),stream)
PY
  publish_read
  echo "Eldorado batch $batch: $checked exact pages verified"
done
[ "$batch" -lt 20 ] || { echo "Batch limit reached; verified progress published, remaining checks deferred"; exit 1; }
# New-product discovery remains daily, but cannot delay the already-verified price batches.
"$PY" tools/eldorado-fetch.py --discovery-only
publish_read
echo "Eldorado cycle complete; unresolved URLs retain their old dates (see $READ/skipped.json)"
