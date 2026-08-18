#!/bin/sh
# 跑完全部測試。只需要 node，不需要 npm 或任何套件。
#   sh tests/run-all.sh
# 全部測試都吃 tests/fixtures/ 下的真實頁面快照，不連網。
cd "$(dirname "$0")" || exit 1
fail=0

for f in test-dji test-pchome test-momo test-state; do
  printf '%-16s ' "$f"
  out=$(node "$f.js" 2>&1)
  status=$?
  echo "$out" | tail -1
  if [ $status -ne 0 ]; then
    echo "$out" | grep '✗'
    fail=1
  fi
done

exit $fail
