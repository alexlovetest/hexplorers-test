#!/usr/bin/env bash

source "$(dirname -- "${BASH_SOURCE[0]}")/common.sh"
[[ $# -le 1 ]] || die "Uso: build.sh [solo|multiplayer]"
select_mode "${1:-solo}"
lock_state
prepare_work
build_work
printf 'Build %s listo en %s\n' "$mode" "$work"
