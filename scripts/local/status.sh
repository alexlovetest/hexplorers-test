#!/usr/bin/env bash

source "$(dirname -- "${BASH_SOURCE[0]}")/common.sh"
[[ $# -le 1 ]] || die "Uso: status.sh [solo|multiplayer]"
select_mode "${1:-solo}"
lock_state
report_status
