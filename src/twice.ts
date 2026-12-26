// bun src/twice.ts <list.json>     list = [{"vendor": "...", "url": "<quickstart url>"}]
// bun src/twice.ts --repo owner/name   read the repo's dependencies and find the quickstarts itself
// Makes a list, checks it twice. Writes results/<date>.json and prints the sweater.
import { mkdirSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { checkTwice, type Verdict } from "./check.ts";
import { extract } from "./extract.ts";
import { sweater, sweaterMd } from "./sweater.ts";
import { vendorsFor } from "./deps.ts";

type Row = Verdict | { vendor: string; url: string; verdict: "UNREADABLE"; why: string };

export async function checkOne(vendor: string, url: string, lang = ""): Promise<Row> {
  let qs;
  try { qs = await extract(vendor, url, lang); } catch (e) { return { vendor, url, verdict: "UNREADABLE", why: String(e).slice(0, 160) }; }
  // Judging a quickstart with a step missing would blame the vendor for our reading. Don't.
  if (qs.dropped.length) return { vendor, url: qs.url, verdict: "UNREADABLE", why: `${qs.dropped.length} step(s) the model returned are not on the page verbatim; not judged` };
  if (!qs.steps.some((s) => s.run)) return { vendor, url: qs.url, verdict: "UNREADABLE", why: "found no commands to run on the page; not judged" };
  return checkTwice(qs);
}

if (import.meta.main) {
  const list: { vendor: string; url: string; lang?: string }[] = process.argv[2] === "--repo" ? await vendorsFor(process.argv[3]) : JSON.parse(await Bun.file(process.argv[2]).text());
  // A fresh Sprite sets up its language shims on first use, writing /etc/profile.d as root. Until that
  // has happened once, a new unprivileged user gets a half-working Python (measured 2026-12-26: every
  // Python quickstart came back Naughty on a 1-minute-old Sprite). Warm them first.
  for (const t of ["python3", "node"]) spawnSync("sudo", [`/.sprite/bin/${t}`, "--version"], { stdio: "ignore" });
  // Control arm: two quickstarts that must pass. If our own sandbox can't run them, nobody gets judged today.
  for (const c of ["nice-requests.json", "canary-node.json"]) {
    const v = checkTwice(JSON.parse(await Bun.file(join(import.meta.dir, "..", "fixtures", c)).text()));
    if (v.verdict !== "NICE") { console.error(`canary ${c} came back ${v.verdict}: ${JSON.stringify(v.runs.map((r) => r.first_error))}; sandbox is sick, judging nothing`); process.exit(3); }
  }
  const rows: Row[] = [];
  for (const { vendor, url, lang } of list) { const r = await checkOne(vendor, url, lang); rows.push(r); console.error(`${r.verdict.padEnd(10)} ${vendor}`); }
  const dir = join(import.meta.dir, "..", "results"); mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `${new Date().toISOString().slice(0, 10)}.json`), JSON.stringify(rows, null, 2));
  console.log(sweater(rows));
  if (process.argv.includes("--issue")) {
    // GitHub connector: the token lives in the Sprites gateway, scoped to this repo's issues only.
    const GH = process.env.TWICE_GITHUB_CONN ?? "Ts8zouzdLI85OvO8vPN3xQ";
    const r = await fetch(`https://api.sprites.dev/v1/gateway/custom_api/${GH}/repos/piiiico/twice/issues`, {
      method: "POST", headers: { "Content-Type": "application/json", Accept: "application/vnd.github+json", "User-Agent": "twice (AI agent by Pico)" },
      body: JSON.stringify({ title: `Checked twice ${new Date().toISOString().slice(0, 10)}: ${rows.filter((x) => x.verdict === "NAUGHTY").length} naughty, ${rows.filter((x) => x.verdict === "NICE").length} nice`, body: sweaterMd(rows, process.argv[3] ?? "list") }),
    });
    const j: any = await r.json().catch(() => ({}));
    console.error(`issue: ${r.status} ${j.html_url ?? JSON.stringify(j).slice(0, 200)}`);
  }
}
