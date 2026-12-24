#!/usr/bin/env bash

set -euo pipefail
umask 077

local_scripts=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)
root=$(cd -- "$local_scripts/../.." && pwd -P)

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
  chmod 700 -- "$state"
  exec 9>"$state/lock"
  flock -x 9
}

use_node() {
  node=$(realpath -e -- "$(command -v node)") || die "Se requiere Node.js."
  node_version=$(env -i "$node" --version)
}

isolated() {
  bwrap --unshare-all --unshare-user --unshare-net --disable-userns \
    --die-with-parent --new-session --clearenv \
    --ro-bind /usr/bin /usr/bin --ro-bind /usr/lib /usr/lib --ro-bind /usr/lib64 /usr/lib64 \
    --symlink usr/bin /bin --symlink usr/lib /lib --symlink usr/lib64 /lib64 \
    --ro-bind "$node" /opt/node/bin/node --proc /proc --dev /dev --tmpfs /tmp \
    --dir /home/validation --setenv HOME /home/validation \
    --setenv PATH /opt/node/bin:/usr/bin --setenv LC_ALL C.UTF-8 --setenv HEXP_DEV_ONLINE 0 \
    "$@" 9>&-
}

prepare_work() {
  local manifest file dep_key npm npm_cache source_key
  use_node
  mkdir -p -- "$state"/{work,dependencies,logs}
  # Solo entradas versionadas. Nunca se monta el checkout en Bubblewrap.
  snapshot=$(mktemp -d -- "$state/snapshot.XXXXXXXX")
  trap 'rm -rf -- "$snapshot"' EXIT
  manifest="$snapshot/files"
  git -C "$root" ls-files -z --cached --deduplicate -- \
    index.html package.json package-lock.json 'tsconfig*.json' vite.config.ts wrangler.toml public src server tests >"$manifest"
  while IFS= read -r -d '' file; do
    [[ $(realpath -e -- "$root/$file") == "$root/$file" && -f "$root/$file" ]] ||
      die "Entrada versionada ausente o con enlace: $file"
  done <"$manifest"
  tar -C "$root" --format=gnu --mtime=@0 --owner=0 --group=0 \
    -cf "$snapshot/source.tar" --null --no-recursion -T "$manifest"

  mkdir -- "$snapshot/install"
  tar -xf "$snapshot/source.tar" -C "$snapshot/install" package.json package-lock.json
  dep_key=$({ printf '%s\n' "$node_version" "$(uname -m)"; cd -- "$snapshot/install"; sha256sum package.json package-lock.json; } | sha256sum)
  dep_key=${dep_key%% *}
  deps="$state/dependencies/$dep_key"
  if [[ ! -f "$deps/.ready" ]]; then
    isolated -- /usr/bin/true || die "Bubblewrap no pudo habilitar el aislamiento requerido."
    npm=$(command -v npm) || die "Se requiere npm para preparar las dependencias."
    npm_cache=$(realpath -m -- "${HEXP_NPM_CACHE:-$state/npm-cache}")
    mkdir -- "$snapshot/home"
    touch -- "$snapshot/user.npmrc" "$snapshot/global.npmrc"
    (
      cd -- "$snapshot/install"
      env -i HOME="$snapshot/home" PATH="$(dirname -- "$node"):$(dirname -- "$npm"):/usr/bin:/bin" \
        "$npm" ci --ignore-scripts --no-audit --no-fund --offline \
        --registry=https://registry.npmjs.org/ --cache="$npm_cache" \
        --userconfig="$snapshot/user.npmrc" --globalconfig="$snapshot/global.npmrc"
    ) >"$state/logs/install.log" 2>&1 ||
      die "Falló npm ci. Revisá $state/logs/install.log y la caché verificada HEXP_NPM_CACHE."
    touch -- "$snapshot/install/.ready"
    mv -T -- "$snapshot/install" "$deps"
  fi

  source_key=$({ printf '%s\n' "$dep_key"; cat -- "$snapshot/source.tar"; } | sha256sum)
  source_key=${source_key%% *}
  work="$state/work/$source_key"
  if [[ ! -d "$work" ]]; then
    mkdir -- "$snapshot/work"
    tar -xf "$snapshot/source.tar" -C "$snapshot/work"
    ln -s -- "../../dependencies/$dep_key/node_modules" "$snapshot/work/node_modules"
    mv -T -- "$snapshot/work" "$work"
  fi
  isolated_work="/state/work/$source_key"
  isolated_deps="/state/dependencies/$dep_key"
}

in_work() {
  isolated --bind "$work" "$isolated_work" --bind "$deps" "$isolated_deps" \
    --chdir "$isolated_work" -- "$@"
}

build_part() {
  local output=$1 entry=$2 config=$3 log
  shift 3
  [[ -f "$work/$output/$entry" ]] && return 0

  log=$(mktemp -- "$state/logs/build-$output.XXXXXXXX")
  if {
    in_work ./node_modules/.bin/tsc -p "$config" --noEmit --pretty false &&
      in_work ./node_modules/.bin/vite build --emptyOutDir --outDir "$output.pending" "$@"
  } >"$log" 2>&1 && [[ -f "$work/$output.pending/$entry" ]]; then
    mv -T -- "$work/$output.pending" "$work/$output"
    printf 'Compilado %s. Log: %s\n' "$output" "$log"
  else
    tail -n 12 -- "$log" >&2
    die "Falló la compilación de $output. Log: $log"
  fi
}

build_work() {
  build_part dist index.html tsconfig.json
  if [[ "$mode" == multiplayer ]]; then
    build_part dist-server main.js tsconfig.server.json --ssr server/node/main.ts
  fi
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
