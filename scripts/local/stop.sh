#!/usr/bin/env bash

source "$(dirname -- "${BASH_SOURCE[0]}")/common.sh"
[[ $# -le 1 ]] || die "Uso: stop.sh [solo|multiplayer]"
select_mode "${1:-solo}"
lock_state

if read_pid; then
  if process stop; then
    printf '%s: detenido (PID %s).\n' "$mode" "$pid"
  else
    case $? in
      1) printf '%s: sin proceso propio verificable (PID %s).\n' "$mode" "$pid" ;;
      2) die "$mode: el PID $pid sigue activo después de SIGTERM." ;;
      *) die "$mode: no se pudo verificar o detener el PID $pid." ;;
    esac
  fi
else
  printf '%s: detenido.\n' "$mode"
fi
rm -f -- "$state/$mode.pid"
