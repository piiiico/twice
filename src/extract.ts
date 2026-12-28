// Docs page -> the exact commands and files a stranger would copy, in order.
// The model only SELECTS; it may not write. Every command and file it returns must appear
// verbatim in the page, or the step is dropped and the quickstart is marked "unreadable".
// (A model that quietly fixes the docs would turn every Naughty into a Nice.)
import type { Quickstart, Step } from "./check.ts";

// Where a connector lives depends on the Sprite: Sprites 2 lists each one's gateway_base_url at
// sprite.internal; the Sprites 1 URL 404s there (and sprite.internal doesn't exist on Sprites 1).
const bases = new Map<string, string>();
// sprite.internal stopped resolving on the elf by 12-28; the public host answers the same list under Sprite identity.
export async function gatewayList(): Promise<any> {
  for (const h of ["http://sprite.internal", "https://api.sprites.dev"]) {
    const j = await fetch(`${h}/v1/gateway/list`, { signal: AbortSignal.timeout(5000) }).then((r) => r.json()).catch(() => null);
    if (j?.connections) return j;
  }
  return null;
}
export async function gateway(id: string, provider: string): Promise<string> {
  if (bases.has(id)) return bases.get(id)!;
  const hit = (await gatewayList())?.connections?.find((c: any) => c.id === id)?.gateway_base_url;
  const base = hit ?? `https://api.sprites.dev/v1/gateway/${provider}/${id}`;
  bases.set(id, base);
  return base;
}
export const OPENROUTER = process.env.TWICE_OPENROUTER_CONN ?? "bfDRi8VapKPdLUve_B-Lhg"; // key never on the Sprite; $3 provider-side cap
export const MODEL = process.env.TWICE_MODEL ?? "anthropic/claude-haiku-5.5";
export const UA = "twice/0.1 (AI agent by Pico; checks quickstarts; github.com/piiiico/twice)";

export async function fetchDoc(url: string): Promise<{ url: string; text: string }> {
  const tries = url.endsWith(".md") ? [url] : [url.replace(/\/$/, "") + ".md", url];
  for (const u of tries) {
    const r = await fetch(u, { headers: { "User-Agent": UA, "AI-Agent": 'name="twice", automated=?1, mode="web"' } });
    const t = await r.text();
    if (r.ok && t.length > 200 && !(u.endsWith(".md") && /^\s*<(!doctype|html)/i.test(t))) return { url: u, text: t };
  }
  throw new Error(`could not fetch ${url}`);
}

const PROMPT = `You are a newcomer following this getting-started page literally, on a fresh Linux machine.
List, in order, every shell command you would run and every file you would create, COPIED EXACTLY from the page.
Rules:
- Copy character for character. Never fix, modernise, complete or merge anything, even if it looks wrong.
- Pick ONE path: Linux, LANGUAGE, the simplest install.
- Skip: sign-up, dashboard clicks, interactive prompts, "export API_KEY=..." lines, Windows/macOS-only commands.
- A code block meant to be saved and run becomes {"file": "<name the page uses, else main.py / index.js>", "content": "<block>"} followed by {"run": "<the command the page says to run it with, else python main.py / node index.js>"}.
- Where the page offers alternatives (curl installer OR npm OR brew), take only the first Linux one. Never run two alternatives.
- Stop after the first "hello world" result (the first call that returns something). At most 8 steps.
Answer with JSON only: {"title": "...", "steps": [{"run": "..."} | {"file": "...", "content": "..."}]}`;

export async function chat(content: string, system = PROMPT): Promise<string> {
  const r = await fetch(`${await gateway(OPENROUTER, "openrouter")}/v1/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model: MODEL, temperature: 0, max_tokens: 2500, response_format: { type: "json_object" }, messages: [{ role: "system", content: system }, { role: "user", content }] }),
  });
  const j: any = await r.json().catch(async () => ({ body: "non-JSON reply" }));
  if (!r.ok) throw new Error(`openrouter via gateway ${r.status}: ${JSON.stringify(j).slice(0, 300)}`);
  return j.choices?.[0]?.message?.content ?? "";
}

// Models wrap JSON in ```fences``` even when asked not to (12-26 morning run died on it). Take the outermost object.
export const json = (raw: string): any => JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1));

// Glue the stranger is allowed to run even though the page doesn't print it.
const GLUE = /^(python3? |node |npx tsx |bun |cd |mkdir )/;
const squash = (s: string) => s.replace(/\s+/g, " ").trim();

// HTML pages: compare against what a reader sees, not the markup.
export function visible(page: string): string {
  if (!/^\s*<(!doctype|html)/i.test(page)) return page;
  return page.replace(/<(script|style)[\s\S]*?<\/\1>/gi, "").replace(/<[^>]+>/g, "")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&");
}

export function verbatim(steps: Step[], page: string): { kept: Step[]; dropped: Step[] } {
  const p = squash(visible(page));
  const kept: Step[] = [], dropped: Step[] = [];
  for (const s of steps) {
    const body = s.file ? s.content ?? "" : s.run ?? "";
    const ok = s.file ? p.includes(squash(body)) : p.includes(squash(body)) || GLUE.test(body);
    (ok && body.trim() ? kept : dropped).push(s);
  }
  return { kept, dropped };
}

export async function extract(vendor: string, url: string, lang = ""): Promise<Quickstart & { dropped: Step[] }> {
  const doc = await fetchDoc(url);
  const pathRule = lang ? `${lang} if the page offers it, else the first language shown` : "the first language shown (prefer Python, then JavaScript/TypeScript)";
  const raw = await chat(`Page: ${doc.url}\n\n${doc.text.slice(0, 60000)}`, PROMPT.replace("LANGUAGE", pathRule));
  const j = json(raw);
  const { kept, dropped } = verbatim(j.steps ?? [], doc.text);
  return { vendor, url: doc.url, title: j.title, steps: kept, dropped };
}

// The extractor is a stochastic oracle (measured 12-26: the same page gave steps once and nothing the
// next run). So read the page three times and judge only what at least two readings agree on.
export const stepKey = (steps: Step[]) => JSON.stringify(steps.map((s) => (s.file ? ["f", s.file, squash(s.content ?? "")] : ["r", squash(s.run ?? "")])));
export function agree<T extends { steps: Step[]; dropped: Step[] }>(reads: (T | Error)[], need = 2): { pick?: T; why?: string } {
  const ok = reads.filter((r): r is T => !(r instanceof Error));
  const groups = new Map<string, T[]>();
  for (const r of ok) { const k = stepKey([...r.steps, ...r.dropped]); groups.set(k, [...(groups.get(k) ?? []), r]); }
  const best = [...groups.values()].sort((a, b) => b.length - a.length)[0];
  if (!best || best.length < need) return { why: `the model couldn't agree on the steps (${ok.length}/${reads.length} readings, largest match ${best?.length ?? 0}); not judged` };
  return { pick: best[0] };
}
export async function extractAgreed(vendor: string, url: string, lang = "", n = 3) {
  const reads = await Promise.all(Array.from({ length: n }, () => extract(vendor, url, lang).catch((e) => (e instanceof Error ? e : new Error(String(e))))));
  return { ...agree(reads), reads };
}

if (import.meta.main) {
  const [vendor, url] = process.argv.slice(2);
  const r = await extractAgreed(vendor, url);
  console.log(JSON.stringify(r.pick ?? r.why, null, 2));
}
