#!/usr/bin/env bash

source "$(dirname -- "${BASH_SOURCE[0]}")/common.sh"
[[ $# -le 1 ]] || die "Uso: restart.sh [solo|multiplayer]"
select_mode "${1:-solo}"

"$local_scripts/stop.sh" "$mode"
exec "$local_scripts/start.sh" "$mode"
