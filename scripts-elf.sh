#!/usr/bin/env bash
# Operator helper (runs on Pico's box, not the elf): push src+fixtures to the elf, run a command there.
#   ./scripts-elf.sh push        ./scripts-elf.sh exec '<cmd>'
set -euo pipefail
set -a; source /workspace/.secrets/sprites-hackmas.env; set +a
S=${SPRITE:-pico-twice-elf}; A="Authorization: Bearer $SPRITES_HACKMAS_TOKEN"; cd "$(dirname "$0")"
case "$1" in
  push) for f in src/*.ts fixtures/*.json lists/*.json proof/*.sh demo/*.sh; do [ -f "$f" ] || continue
          curl -sf -X PUT -H "$A" --data-binary @"$f" "$SPRITES_API/sprites/$S/fs/write?path=/home/sprite/twice/$f&mkdir=true" >/dev/null && echo "up $f"; done
        "$0" exec "sudo chown -R sprite:sprite /home/sprite/twice" >/dev/null ;;  # Sprites 2 fs/write lands as root
  exec) curl -sN -X POST -H "$A" "$SPRITES_API/sprites/$S/exec?cmd=bash&cmd=-lc&cmd=$(python3 -c 'import sys,urllib.parse;print(urllib.parse.quote(sys.argv[1]))' "$2")" | tr -d '\001\002' ;;
esac
