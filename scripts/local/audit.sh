#!/usr/bin/env bash

source "$(dirname -- "${BASH_SOURCE[0]}")/common.sh"
[[ $# -ge 2 ]] || die "Uso: audit.sh COPIA_AISLADA COMANDO [argumentos...]"
copy=$(realpath -e -- "$1")
shift
[[ -f "$copy/package.json" && -d "$copy/node_modules" && ! -e "$copy/.git" && ! -L "$copy/.git" ]] ||
  die "Usá una copia de validación con dependencias y sin .git."
[[ "$copy" != / && "$copy/" != "$root/"* && "$root/" != "$copy/"* ]] ||
  die "La copia de validación debe estar separada del checkout."
use_node

exec bwrap --unshare-all --unshare-user --unshare-net --disable-userns \
  --die-with-parent --new-session --clearenv \
  --ro-bind /usr/bin /usr/bin --ro-bind /usr/lib /usr/lib --ro-bind /usr/lib64 /usr/lib64 \
  --symlink usr/bin /bin --symlink usr/lib /lib --symlink usr/lib64 /lib64 \
  --ro-bind "$node" /opt/node/bin/node --proc /proc --dev /dev --tmpfs /tmp \
  --dir /home/validation --setenv HOME /home/validation \
  --setenv PATH /opt/node/bin:/usr/bin --setenv LC_ALL C.UTF-8 --setenv HEXP_DEV_ONLINE 0 \
  --bind "$copy" /work --chdir /work -- "$@"
