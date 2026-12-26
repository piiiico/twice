// Your repo -> the hosted APIs you depend on -> each vendor's quickstart URL.
// Manifests are read from public raw.githubusercontent.com (no key needed); only writing the
// report goes through the GitHub connector.
import { chat, UA } from "./extract.ts";

const H = { "User-Agent": UA };

export async function manifestDeps(repo: string, branch = "main"): Promise<{ eco: "npm" | "pypi"; name: string }[]> {
  const raw = (p: string) => fetch(`https://raw.githubusercontent.com/${repo}/${branch}/${p}`, { headers: H }).then((r) => (r.ok ? r.text() : ""));
  const out: { eco: "npm" | "pypi"; name: string }[] = [];
  const pkg = await raw("package.json");
  if (pkg) { const j = JSON.parse(pkg); for (const n of Object.keys({ ...j.dependencies, ...j.devDependencies })) out.push({ eco: "npm", name: n }); }
  const req = await raw("requirements.txt");
  for (const l of req.split("\n")) { const n = l.trim().match(/^([A-Za-z0-9_.-]+)/)?.[1]; if (n && !l.trim().startsWith("#")) out.push({ eco: "pypi", name: n }); }
  const py = await raw("pyproject.toml");
  for (const m of py.matchAll(/^\s*"([A-Za-z0-9_.-]+)[^"]*",?\s*$/gm)) out.push({ eco: "pypi", name: m[1] });
  return out;
}

async function homepage(d: { eco: string; name: string }): Promise<string> {
  if (d.eco === "npm") { const j: any = await (await fetch(`https://registry.npmjs.org/${d.name}/latest`, { headers: H })).json().catch(() => ({})); return j.homepage ?? ""; }
  const j: any = await (await fetch(`https://pypi.org/pypi/${d.name}/json`, { headers: H })).json().catch(() => ({}));
  const u = j.info?.project_urls ?? {};
  return u.Documentation ?? u.Homepage ?? j.info?.home_page ?? "";
}

// Ask the model which deps are SDKs for a hosted API (Pinecone yes, lodash no), then find each one's
// quickstart in the vendor's llms.txt. No llms.txt or no quickstart in it -> skipped, and said so.
export async function vendorsFor(repo: string): Promise<{ vendor: string; url: string; lang: string }[]> {
  const deps = await manifestDeps(repo);
  const pick = JSON.parse(await chat(JSON.stringify(deps), `From this dependency list, return ONLY packages that are the official SDK/client of a hosted commercial API or SaaS (e.g. stripe, openai, @pinecone-database/pinecone, deepgram-sdk). Not frameworks, utilities, test tools, cloud-agnostic libs. JSON: {"sdks":[{"name":"...","eco":"npm|pypi","vendor":"Vendor name","docs_host":"the vendor's developer docs host, e.g. docs.stripe.com"}]}`)).sdks ?? [];
  const out: { vendor: string; url: string; lang: string }[] = [];
  for (const s of pick) {
    const hp = await homepage(s);
    const hosts = new Set<string>(s.docs_host ? [s.docs_host] : []);
    try { const h = new URL(hp).host.replace(/^www\./, ""); const apex = h.split(".").slice(-2).join("."); if (apex !== "github.com") for (const x of [h, `docs.${apex}`, `developers.${apex}`, apex]) hosts.add(x); } catch {}
    let url = "";
    for (const h of hosts) {
      const t = await fetch(`https://${h}/llms.txt`, { headers: H }).then((r) => (r.ok ? r.text() : "")).catch(() => "");
      if (!t || /^\s*</.test(t)) continue;
      const cands = [...new Set([...t.matchAll(/\((https?:\/\/[^)\s]+)\)/g)].map((m) => m[1]).filter((u) => /quick-?start|get(ting)?-started/i.test(u)))].slice(0, 40);
      if (cands.length > 1) {
        const lang = s.eco === "npm" ? "Node.js/TypeScript" : "Python";
        const i = JSON.parse(await chat(JSON.stringify(cands), `Pick the ONE url that is the main getting-started page for using ${s.vendor}'s API from ${lang} (the ${s.name} package). JSON: {"index": <0-based>}`)).index;
        url = cands[i] ?? cands[0];
      } else url = cands[0] ?? "";
      if (url) break;
    }
    console.error(`${url ? "found  " : "skipped"} ${s.vendor} (${s.name}) ${url || "no quickstart in llms.txt"}`);
    if (url) out.push({ vendor: s.vendor, url: url.replace(/[?#].*$/, "").replace(/\.md$/, ""), lang: s.eco === "npm" ? "JavaScript/TypeScript (Node.js)" : "Python" });
  }
  return out;
}

if (import.meta.main) console.log(JSON.stringify(await vendorsFor(process.argv[2]), null, 2));
