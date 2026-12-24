#!/usr/bin/env bash

source "$(dirname -- "${BASH_SOURCE[0]}")/common.sh"
[[ $# == 0 || ( $# == 1 && $1 == --offline ) ]] || die "Uso: install.sh [--offline]"
lock_checkout
use_node

if dependencies_current; then
  printf 'Dependencias vigentes en node_modules.\n'
  exit 0
fi

npm ci --ignore-scripts --no-audit --no-fund --include=dev --include=optional \
  --registry=https://registry.npmjs.org/ "$@"
require_dependencies
