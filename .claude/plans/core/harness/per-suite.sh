#!/bin/bash
# Times `npm test -- <suite>` for each suite in SUITES, sequentially.
cd "$(git rev-parse --show-toplevel)" || exit 1
S="${1:-$(mktemp -d)}"; mkdir -p "$S"; echo "logs: $S"
suites=$(sed -n '/const SUITES = \[/p' tests/unit/run.mjs | grep -o "'[^']*'" | tr -d "'")
: > $S/per-suite.tsv
for s in $suites; do
  /usr/bin/time -p npm test -- "$s" > $S/suite-$s.log 2>&1
  code=$?
  real=$(grep '^real' $S/suite-$s.log | awk '{print $2}')
  printf "%s\t%s\t%s\n" "$s" "$real" "$code" >> $S/per-suite.tsv
done
