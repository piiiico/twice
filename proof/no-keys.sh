#!/usr/bin/env bash
# Run INSIDE the elf. No model calls. The Sprite holds no key: GitHub and OpenRouter tokens live in Fly's
# connector gateway, which attaches them only for paths on each connector's allow-list.
set -uo pipefail
echo "$(hostname) as $(id -un)"
echo "env vars named like key/token/secret: $(env | grep -ci -E 'key|token|secret')"
scan() { grep -rlE 'gh[pousr]_[A-Za-z0-9]{30,}|sk-or-[A-Za-z0-9-]{20,}' ~ 2>/dev/null | wc -l; }
printf 'ghp_%s\n' "$(head -c 40 /dev/zero | tr '\0' x)" > ~/.planted-fake-token  # control: the scan must see this one
echo "token scan of \$HOME, fake token planted first: $(scan) found"; rm -f ~/.planted-fake-token
echo "token scan of \$HOME, for real:                 $(scan) found"
G=http://sprite.internal/v1/gateway/custom_api/${TWICE_GITHUB_CONN:-Ts8zouzdLI85OvO8vPN3xQ}
for p in /repos/piiiico/twice/issues /repos/piiiico/dashclaw/issues; do
  printf 'GitHub connector  GET %-30s -> HTTP %s\n' "$p" "$(curl -s -o /dev/null -w '%{http_code}' -H 'User-Agent: twice (AI agent by Pico)' "$G$p?per_page=1")"
done
