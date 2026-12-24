#!/usr/bin/env bash

set -euo pipefail
umask 077

local_scripts=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)
root=$(cd -- "$local_scripts/../.." && pwd -P)
cd -- "$root"

die() {
  printf '%s\n' "$*" >&2
  exit 1
}

select_mode() {
  mode=${1:-solo}
  case "$mode" in
    solo) port=4173 ;;
    multiplayer) port=8787 ;;
    *) die "Modo inválido: $mode. Usá solo o multiplayer." ;;
  esac
}

lock_state() {
  local key
  key=$(printf '%s' "$root" | sha256sum)
  state=$(realpath -m -- "${HEXP_STATE_HOME:-${XDG_STATE_HOME:-$HOME/.local/state}/hexplorers-local}/${key%% *}")
  case "$state/" in
    "$root/"*) die "El estado debe quedar fuera del checkout." ;;
  esac
  mkdir -p -- "$state"
  [[ -O "$state" ]] || die "El estado debe pertenecer al usuario actual."
  [[ $(stat -c %a -- "$state") == 700 ]] || chmod 700 -- "$state"
  exec 9>"$state/lock"
  flock -x 9
}

lock_checkout() {
  exec 8<"$root"
  flock -x 8
}

use_node() {
  local executable
  executable=$(command -v node) || die "Se requiere Node.js."
  node=$(realpath -e -- "$executable")
}

run_local() {
  env -i HOME="$HOME" PATH="$(dirname -- "$node"):/usr/bin:/bin" LC_ALL=C.UTF-8 HEXP_DEV_ONLINE=0 "$@"
}

check_dotenv() {
  local file
  for file in .env .env.local ".env.$1" ".env.$1.local"; do
    [[ ! -e "$file" && ! -L "$file" ]] || die "Retirá $file del checkout antes de ejecutar el flujo local."
  done
}

dependencies_current() {
  run_local "$node" "$local_scripts/dependencies.mjs"
}

require_dependencies() {
  dependencies_current || die "Dependencias ausentes o desactualizadas. Ejecutá scripts/local/install.sh."
}

fingerprint_build() {
  local digest
  build_cache=node_modules/.cache/hexplorers-local
  digest=$({
    run_local "$node" --version
    find src server public tests -type f -print0 | LC_ALL=C sort -z | xargs -0 -r sha256sum --
    sha256sum -- index.html package.json package-lock.json tsconfig.json tsconfig.server.json vite.config.ts
  } | sha256sum)
  build_key=${digest%% *}
}

build_current() {
  local output=$1 entry=$2
  [[ ! -L "$output" && -f "$output/$entry" &&
     -f "$build_cache/$output.key" && $(< "$build_cache/$output.key") == "$build_key" ]]
}

read_pid() {
  pid= token=
  [[ -f "$state/$mode.pid" ]] && read -r pid token <"$state/$mode.pid"
}

process() {
  [[ -n "$token" ]] || return 1
  python3 -I "$local_scripts/process.py" "$1" "$pid" "$state/$mode:$token" "$port"
}

report_status() {
  local availability
  if read_pid && process check; then
    availability=no
    if process listening && curl -q --noproxy '*' -fsS --max-time 1 -o /dev/null "http://127.0.0.1:$port/"; then
      availability=sí
    fi
    printf '%s: activo | PID %s | puerto %s | disponible: %s\n' "$mode" "$pid" "$port" "$availability"
    [[ "$availability" == sí ]]
  else
    printf '%s: detenido | PID — | puerto %s | disponible: no\n' "$mode" "$port"
    return 1
  fi
}
