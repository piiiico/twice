// Box delivery: the day's list lands as a file in a "twice" folder in your Box, through the Sprites Box
// connector (OAuth; the Box token stays in the gateway). Opt-in with --box. No Box connector on this
// Sprite -> one line on stderr and nothing else; the GitHub issue path is untouched.
import { gateway, UA } from "./extract.ts";

export async function boxConnection(): Promise<string | null> {
  if (process.env.TWICE_BOX_CONN) return process.env.TWICE_BOX_CONN;
  const list: any = await fetch("http://sprite.internal/v1/gateway/list", { signal: AbortSignal.timeout(3000) }).then((r) => r.json()).catch(() => null);
  return list?.connections?.find((c: any) => c.provider === "box")?.id ?? null;
}

export async function toBox(name: string, body: string): Promise<string> {
  const id = await boxConnection();
  if (!id) return "box: no Box connector on this Sprite, skipped";
  const base = await gateway(id, "box");
  const H = { "User-Agent": UA, Accept: "application/json" };
  const call = (p: string, init: RequestInit = {}) => fetch(`${base}${p}`, { ...init, headers: { ...H, ...(init.headers ?? {}) } });
  // Folder "twice" under the root: create it, or take the existing one from the 409.
  let r = await call("/2.0/folders", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: "twice", parent: { id: "0" } }) });
  let j: any = await r.json().catch(() => ({}));
  const folder = r.ok ? j.id : j?.context_info?.conflicts?.[0]?.id;
  if (!folder) return `box: folder failed ${r.status} ${JSON.stringify(j).slice(0, 200)}`;
  const form = (attrs: object) => { const f = new FormData(); f.append("attributes", JSON.stringify(attrs)); f.append("file", new Blob([body], { type: "text/markdown" }), name); return f; };
  r = await call("/2.0/files/content", { method: "POST", body: form({ name, parent: { id: folder } }) });
  j = await r.json().catch(() => ({}));
  if (r.status === 409 && j?.context_info?.conflicts?.id) { // re-run on the same day: new version of the same file
    r = await call(`/2.0/files/${j.context_info.conflicts.id}/content`, { method: "POST", body: form({ name }) });
    j = await r.json().catch(() => ({}));
  }
  const file = j?.entries?.[0]?.id;
  return file ? `box: ${r.status} https://app.box.com/file/${file}` : `box: upload failed ${r.status} ${JSON.stringify(j).slice(0, 200)}`;
}
