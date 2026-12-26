// bun src/twice.ts <list.json>     list = [{"vendor": "...", "url": "<quickstart url>"}]
// bun src/twice.ts --repo owner/name   read the repo's dependencies and find the quickstarts itself
// Makes a list, checks it twice. Writes results/<date>.json and prints the sweater.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { checkTwice, type Verdict } from "./check.ts";
import { extract } from "./extract.ts";
import { sweater } from "./sweater.ts";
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
  const rows: Row[] = [];
  for (const { vendor, url, lang } of list) { const r = await checkOne(vendor, url, lang); rows.push(r); console.error(`${r.verdict.padEnd(10)} ${vendor}`); }
  const dir = join(import.meta.dir, "..", "results"); mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `${new Date().toISOString().slice(0, 10)}.json`), JSON.stringify(rows, null, 2));
  console.log(sweater(rows));
}
