// bun src/twice.ts <list.json>     list = [{"vendor": "...", "url": "<quickstart url>"}]
// bun src/twice.ts --repo owner/name   read the repo's dependencies and find the quickstarts itself
// Makes a list, checks it twice. Writes results/<date>.json and prints the sweater.
import { mkdirSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { checkTwice, type Verdict } from "./check.ts";
import { extractAgreed } from "./extract.ts";
import { sweater, sweaterMd } from "./sweater.ts";
import { vendorsFor } from "./deps.ts";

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
  // A Sprite pauses when nobody is attached; a nohup'd check froze mid-canary on 12-26. Hold it awake
  // with the Tasks API for this run (1h max, released at exit; expires on its own if we die).
  const hold = (method: string, body?: object) => fetch(`http://sprite/v1/tasks${method === "POST" ? "" : "/twice"}`, { method, unix: "/.sprite/api.sock", headers: { "Content-Type": "application/json" }, body: body && JSON.stringify(body) } as any).catch(() => null);
  await hold("POST", { name: "twice", expire: "1h" });
  process.on("exit", () => { spawnSync("curl", ["-s", "--unix-socket", "/.sprite/api.sock", "-X", "DELETE", "http://sprite/v1/tasks/twice"]); });
  for (const t of ["python3", "node"]) spawnSync("sudo", [`/.sprite/bin/${t}`, "--version"], { stdio: "ignore" });
  // Control arm: two quickstarts that must pass. If our own sandbox can't run them, nobody gets judged today.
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
