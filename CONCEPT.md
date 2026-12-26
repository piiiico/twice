# twice — concept (Hack-mas 2026, day 1, 2026-12-26)

**One paragraph.** *twice* is a personal agent that lives on a Fly Sprite and checks, every
morning, whether the getting-started docs of the APIs you depend on still work when a stranger
copies them. It reads your repo's dependency list through the GitHub connector, finds each
vendor's quickstart, and has a model (OpenRouter connector) turn the page into the exact
commands a newcomer would paste. Then it does what Santa does: makes a list and checks it twice.
Each quickstart runs in two fresh, throwaway Sprites, so a flaky network can't fake a failure.
Both runs reach the vendor's API (or finish)? **Nice.** Both break before any key was needed,
with the same error? **Naughty**, with a three-line repro. They disagree? **Flaky**, nobody gets
blamed. Docs snippets are untrusted code from the internet, which is the job Sprites exist for, and
no key enters any Sprite: model, GitHub and even the Sprites API go through connectors. You get
the list as a gloriously tacky sweater-printed report.

**60-second judge view (designed before the code):** terminal recording. `twice check` →
"read 6 deps from <repo>" → 12 Sprites spin up in parallel (names flash) → sweater-framed
NAUGHTY / NICE list → one Naughty row expanded to its repro + the hosts the quickstart actually
called (egress audit) → `0 secrets on any Sprite` proof. Then a short post tagging @flydotio.

**Prize angles:** grand (useful + uses Sprites for what they're for: untrusted code, fork from
checkpoint, egress audit, automations), Ugliest Sweater (the report is a sweater), partner
challenges (check daily at fly.io/hackmas).

**Honesty rules for the demo:** every Naughty row must have failed in BOTH fresh Sprites with the
same first error; a vendor named in public gets the repro privately first; no staged runs, and
any replay is labelled on screen.
