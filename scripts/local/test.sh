#!/usr/bin/env bash

source "$(dirname -- "${BASH_SOURCE[0]}")/common.sh"
if [[ ${1:-} == --all ]]; then
  [[ $# == 1 ]] || die "Uso: test.sh [--all | filtro ...]"
  shift
fi
workers=6
if (( $# )); then
  workers=2
  for filter in "$@"; do
    [[ -n "$filter" && "$filter" != -* ]] || die "Uso: test.sh [--all | filtro ...]"
  done
fi

lock_checkout
use_node
require_dependencies
check_dotenv test
lock_state
mkdir -p -- "$state/logs"
log=$(mktemp -- "$state/logs/test.XXXXXXXX")
result=0
run_local ./node_modules/.bin/vitest run --maxWorkers="$workers" --no-color --reporter=dot "$@" >"$log" 2>&1 || result=$?
grep -E '^[[:blank:]]*(Test Files|Tests|Duration)[[:blank:]]+' -- "$log" || true
if (( result )); then
  tail -n 12 -- "$log" >&2
fi
printf 'Log: %s\n' "$log"
exit "$result"
