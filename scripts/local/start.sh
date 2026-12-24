#!/usr/bin/env bash

source "$(dirname -- "${BASH_SOURCE[0]}")/common.sh"
[[ $# -le 1 ]] || die "Uso: start.sh [solo|multiplayer]"
select_mode "${1:-solo}"
lock_checkout
lock_state

if read_pid; then
  if process check; then
    report_status
    exit
  else
    [[ $? == 1 ]] || die "No se pudo verificar el PID existente de $mode."
  fi
fi
use_node
require_dependencies
check_dotenv production
fingerprint_build
if ! build_current dist index.html ||
  { [[ "$mode" == multiplayer ]] && ! build_current dist-server main.js; }; then
  die "Build ausente o desactualizado. Ejecutá scripts/local/build.sh $mode."
fi

mkdir -p -- "$state/logs"
mkdir -p -- "$state/home"
token=$(< /proc/sys/kernel/random/uuid)
env_args=(HOME="$state/home" PATH="$(dirname -- "$node"):/usr/bin:/bin" HEXP_LOCAL_RUN="$state/$mode:$token" HEXP_DEV_ONLINE=0)
if [[ "$mode" == multiplayer ]]; then
  mkdir -p -- "$state/data"
  [[ ! -L "$state/data" ]] || die "El directorio de datos debe ser directo: $state/data"
  env_args+=(PORT="$port" PUBLIC_URL="http://127.0.0.1:$port" HEXP_LOCAL_MULTIPLAYER=1 HEXP_LOCAL_DATA_DIR="$state/data")
  entry=(dist-server/main.js)
else
  entry=(node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port "$port" --strictPort)
fi

log=$(mktemp -- "$state/logs/start-$mode.XXXXXXXX")
pid_record=$(mktemp -- "$state/$mode.pid.XXXXXXXX")
nohup env -i "${env_args[@]}" "$node" "${entry[@]}" </dev/null >"$log" 2>&1 8>&- 9>&- &
pid=$!
printf '%s %s\n' "$pid" "$token" >"$pid_record"
mv -T -- "$pid_record" "$state/$mode.pid"
for ((attempt = 0; attempt < 50; attempt++)); do
  if process listening && report_status; then
    printf 'Log: %s\n' "$log"
    exit 0
  fi
  kill -0 "$pid" 2>/dev/null || break
  sleep 0.1
done

if process stop || ! kill -0 "$pid" 2>/dev/null; then
  rm -f -- "$state/$mode.pid"
fi
die "Falló el arranque en 127.0.0.1:$port. Log: $log"
