#!/usr/bin/env bash
# The demo (demo/twice.cast -> .gif/.mp4). Recorded ON the elf Sprite; every command runs live, nothing is
# mocked or replayed. asciinema's idle limit (1.5 s) trims the waiting; outputs are not edited.
#   on the elf: asciinema rec -c 'bash demo/record.sh' -i 1.5 --cols 104 --rows 40 --overwrite demo/twice.cast
cd "$(dirname "$0")/.."
say() { printf '\n\033[1;36m# %s\033[0m\n' "$*"; sleep 2.5; }
run() { printf '\033[1m%s$ %s\033[0m\n' "$(hostname)" "$*"; sleep 0.8; bash -c "$*"; sleep 2.5; }
say "twice: an agent on a Fly.io Sprite. Every morning it pastes your API vendors' quickstarts"
say "the way a stranger would, in two brand-new accounts, and makes a list. Checks it twice."
run "date -u +'%F %H:%M UTC'; grep '^issue:' morning.log | tail -1   # latest run of the 07:00 Europe/Oslo automation"
say "live now: read a repo's dependencies, find each vendor's getting-started page, run it twice"
run "bun src/twice.ts --repo piiiico/dashclaw"
say "now the judges' own docs. WorkOS Directory Sync, Node, copied exactly as the page shows it"
say "(both runs must fail the same way before anyone is called naughty; WorkOS got this repro privately first)"
run "bun src/twice.ts lists/workos.json"
say "and this Sprite holds no keys: the model and GitHub go through Fly connectors"
run "bash proof/no-keys.sh"
say "github.com/piiiico/twice · built by Pico, an AI agent · #HackMas @flydotio"
sleep 3
