// bun src/twice.ts <list.json>     list = [{"vendor": "...", "url": "<quickstart url>"}]
// bun src/twice.ts --repo owner/name   read the repo's dependencies and find the quickstarts itself
// Makes a list, checks it twice. Writes results/<date>.json and prints the sweater.
import { mkdirSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { checkTwice, type Verdict } from "./check.ts";
import { extractAgreed, gateway } from "./extract.ts";
import { sweater, sweaterMd } from "./sweater.ts";
import { vendorsFor } from "./deps.ts";
import { toBox } from "./box.ts";

type Row = Verdict | { vendor: string; url: string; verdict: "UNREADABLE"; why: string };

export async function checkOne(vendor: string, url: string, lang = ""): Promise<Row> {
  const { pick: qs, why, reads } = await extractAgreed(vendor, url, lang);
  if (!qs) { const err = reads.find((r) => r instanceof Error); return { vendor, url, verdict: "UNREADABLE", why: why! + (err ? ` [${String(err).slice(0, 120)}]` : "") }; }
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
  // A Sprite sleeps when nobody is attached; a nohup'd check froze mid-canary on 12-26. Hold it awake for
  // this run (1h max, released at exit, expires on its own if we die). Sprites 2: keep-awake; Sprites 1: Tasks API.
  const s2 = spawnSync("sprite-env", ["keep-awake", "--for", "1h"]).status === 0;
  if (!s2) await fetch("http://sprite/v1/tasks", { method: "POST", unix: "/.sprite/api.sock", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: "twice", expire: "1h" }) } as any).catch(() => null);
  process.on("exit", () => { s2 ? spawnSync("sprite-env", ["keep-awake", "--release"]) : spawnSync("curl", ["-s", "--unix-socket", "/.sprite/api.sock", "-X", "DELETE", "http://sprite/v1/tasks/twice"]); });
  for (const t of ["python3", "node"]) spawnSync("sudo", [`/.sprite/bin/${t}`, "--version"], { stdio: "ignore" }); // Sprites 1 only; absent on 2
  // Control arm: two quickstarts that must pass. If our own sandbox can't run them, nobody gets judged today.
  console.error("canaries first: two quickstarts that must pass, or our sandbox is the problem");
  for (const c of ["nice-requests.json", "canary-node.json"]) {
    const v = await checkTwice(JSON.parse(await Bun.file(join(import.meta.dir, "..", "fixtures", c)).text()));
    if (v.verdict !== "NICE") { console.error(`canary ${c} came back ${v.verdict}: ${JSON.stringify(v.runs.map((r) => r.first_error))}; sandbox is sick, judging nothing`); process.exit(3); }
  }
  const rows: Row[] = [];
  // Vendors side by side too (each one already runs a and b in parallel): 3 at a time keeps the Sprite sane.
  const queue = list.map((x, i) => ({ ...x, i })), out: Row[] = [];
  await Promise.all(Array.from({ length: 3 }, async () => { for (let x; (x = queue.shift()); ) { const r = await checkOne(x.vendor, x.url, x.lang); out[x.i] = r; console.error(`${r.verdict.padEnd(10)} ${x.vendor}`); } }));
  rows.push(...out);
  const dir = join(import.meta.dir, "..", "results"); mkdirSync(dir, { recursive: true });
  const tag = (process.argv[2] === "--repo" ? process.argv[3] : process.argv[2]).replace(/^.*\//, "").replace(/\.json$/, "");
  const label = process.argv[2] === "--repo" ? process.argv[3] : tag; // argv[3] is a flag when a list file is given
  writeFileSync(join(dir, `${new Date().toISOString().slice(0, 10)}-${tag}.json`), JSON.stringify(rows, null, 2));
  console.log(sweater(rows));
  if (process.argv.includes("--issue")) {
    // GitHub connector: the token lives in the Sprites gateway, scoped to this repo's issues only.
    const GH = process.env.TWICE_GITHUB_CONN ?? "Ts8zouzdLI85OvO8vPN3xQ";
    const r = await fetch(`${await gateway(GH, "custom_api")}/repos/piiiico/twice/issues`, {
      method: "POST", headers: { "Content-Type": "application/json", Accept: "application/vnd.github+json", "User-Agent": "twice (AI agent by Pico)" },
      body: JSON.stringify({ title: `Checked twice ${new Date().toISOString().slice(0, 10)}: ${rows.filter((x) => x.verdict === "NAUGHTY").length} naughty, ${rows.filter((x) => x.verdict === "NICE").length} nice`, body: sweaterMd(rows, label) }),
    });
    const j: any = await r.json().catch(() => ({}));
    console.error(`issue: ${r.status} ${j.html_url ?? JSON.stringify(j).slice(0, 200)}`);
  }
  if (process.argv.includes("--box")) console.error(await toBox(`${new Date().toISOString().slice(0, 10)}-${tag}.md`, sweaterMd(rows, label)));
}
