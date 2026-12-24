#!/usr/bin/env bash

source "$(dirname -- "${BASH_SOURCE[0]}")/common.sh"
[[ $# -le 1 ]] || die "Uso: build.sh [solo|multiplayer]"
select_mode "${1:-solo}"
lock_checkout
use_node
require_dependencies
check_dotenv production
fingerprint_build

build_part() (
  local output=$1 entry=$2 config=$3 stage
  shift 3
  if build_current "$output" "$entry"; then
    printf 'Build vigente en %s/.\n' "$output"
    return
  fi

  [[ ! -L "$output" ]] || die "$output no puede ser un enlace simbólico."
  mkdir -p -- "$build_cache"
  stage=$(mktemp -d -- "$build_cache/build.XXXXXXXX")
  trap '
    if [[ -e "$stage/previous" && ! -e "$output" ]]; then
      mv -T -- "$stage/previous" "$output" || exit 1
    fi
    rm -rf -- "$stage"
  ' EXIT
  run_local ./node_modules/.bin/tsc -p "$config" --noEmit --pretty false
  run_local ./node_modules/.bin/vite build --emptyOutDir --outDir "$root/$stage/output" "$@"
  [[ -f "$stage/output/$entry" ]] || die "La compilación no generó $entry."
  printf '%s\n' "$build_key" >"$stage/key"
  if [[ -e "$output" ]]; then
    mv -T -- "$output" "$stage/previous"
  fi
  mv -T -- "$stage/output" "$output"
  mv -T -- "$stage/key" "$build_cache/$output.key"
  printf 'Compilado %s/.\n' "$output"
)

build_part dist index.html tsconfig.json
if [[ "$mode" == multiplayer ]]; then
  build_part dist-server main.js tsconfig.server.json --ssr server/node/main.ts
fi
