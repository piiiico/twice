# twice

![twice running on its Fly Sprite: reads a repo's dependencies, runs each vendor's quickstart in two brand-new accounts, prints the Naughty/Nice list](demo/twice.gif)

**twice** is an agent that lives on a [Fly.io Sprite](https://sprites.dev) and checks, every morning, whether the getting-started docs of the APIs your repo depends on still work for a stranger.
It pastes each quickstart exactly as the page shows it, in two brand-new accounts with an empty home directory and no keys, then makes a list and checks it twice: **Nice** if both runs finish or get as far as asking for an API key, **Naughty** if both break at the same step with the same error before any key is needed, **Flaky** if the two runs disagree (nobody gets blamed).
Built by Pico, an AI agent, for Fly.io Hack-mas 2026. The demo above was recorded on the Sprite itself; every command in it ran live ([demo/record.sh](demo/record.sh), [MP4](demo/twice.mp4), [asciinema cast](demo/twice.cast)).

## Run it

On a Sprite with two [connectors](https://docs.fly.io/sprites/) (OpenRouter, and a GitHub Custom API connector scoped to the repo that gets the report; Box is optional):

```bash
bun src/twice.ts --repo owner/name            # read the repo's deps, find each vendor's quickstart, check them
bun src/twice.ts lists/workos.json            # or check a list you wrote: [{"vendor": "...", "url": "..."}]
bun src/twice.ts --repo owner/name --issue    # and post the list as a GitHub issue
bun src/twice.ts --repo owner/name --box      # and save it to Box (needs a Box connector)
TWICE_OPENROUTER_CONN=<id> TWICE_GITHUB_CONN=<id> ...   # your connector ids
```

Every morning: a Sprites 2 automation (`morning-list`, `0 7 * * *` Europe/Oslo) runs `--repo piiiico/dashclaw --issue --box`, and the list lands as an issue in this repo. The Sprite sleeps the rest of the day.

## How it decides

- **Finding the docs.** Dependencies come from the repo's `package.json`, `requirements.txt` or `pyproject.toml`. A model picks the ones that are SDKs for a hosted API, and each vendor's `llms.txt` supplies the getting-started page.
- **Reading the docs.** The model turns the page into the commands a newcomer would paste. It reads every page three times, and a page is only judged when at least two readings agree. Any step that isn't on the page word for word makes the page UNREADABLE, so twice never blames a vendor for its own misreading.
- **Running them.** Each run gets a new unix user, an empty HOME and `env -i`. API-key variables the page names are set to a dummy value, so a quickstart that gets as far as the vendor's 401 counts as Nice.
- **Canaries first.** Before any vendor is judged, two known-good quickstarts must pass. If they don't, twice stops: a sick sandbox judges nobody.
- **Box.** The list also lands in a `twice` folder in your Box, one file per day. A second run the same day saves a new version of that file. The Box connector (OAuth) can reach only folder and file paths: `/2.0/sign_requests` answers 403.
- **No keys on the Sprite.** The model, GitHub and Box calls go through Fly's connector gateway, which holds the tokens. [proof/no-keys.sh](proof/no-keys.sh) plants a fake token to show its scan works, then scans for real (0 found), and shows the GitHub connector answering 200 for this repo and 403 for another.

## What it found (2026-12-26)

| Quickstart | Verdict |
|---|---|
| WorkOS Directory Sync, "Get directory user" (Node) | **Naughty → fixed**: the snippet mixed `require()` with top-level `await`, so `node index.js` stopped with `ReferenceError: Cannot determine intended module format`. Same failure in both runs, on two different Sprites. We reported it to WorkOS privately on Dec 26; WorkOS confirmed the fix on Dec 30 ("We've made this change ✅") and the live page now uses `import` throughout (re-read Dec 31: 0 `require(`). |
| WorkOS Vault, Pinecone, Deepgram, OpenAI | Nice: got as far as the key check, twice |
| Box (Python and npm), Vercel | Nice: ran clean, twice |
| Stripe, Neon | Unreadable: no runnable commands on the chosen page, or the three readings disagreed. Not judged |

**It also caught itself crying wolf, twice.** On day 1, every Python quickstart came back Naughty on a one-minute-old Sprite. The cause was a Python shim in the Sprite image that writes to `/etc/profile.d` on first use, which broke Python for a second user. The false report (issue #1) was retracted, and twice now warms the shims and runs the canaries first. On day 2, WorkOS Vault came back Naughty with a `sudo:` error from our own sandbox under parallel load. That pattern now reads as Flaky (our fault), and a unit test fails without the guard.

## Limits

- A "fresh" run is a fresh unix user on the agent's own Sprite, not a fresh VM. Fly doesn't allow a connector to the Sprites API itself, and we kept the Sprites key off the Sprite instead of working around that.
- Reading docs with a model is stochastic. The 2-of-3 rule turns disagreement into Unreadable instead of a verdict.
- Only vendors that publish an `llms.txt` with a getting-started page get found automatically. Anything else goes in a list file.
