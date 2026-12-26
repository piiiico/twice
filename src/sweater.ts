// The report, knitted. Deliberately tacky (Ugliest Sweater is a prize category); the content is not.
const R = "\x1b[31m", G = "\x1b[32m", Y = "\x1b[33m", W = "\x1b[97m", D = "\x1b[2m", X = "\x1b[0m";
const knit = (n: number) => Array.from({ length: n }, (_, i) => (i % 2 ? `${R}❄${X}` : `${G}▲${X}`)).join("");

export function sweater(rows: { vendor: string; verdict: string; why: string; repro?: string[] }[]): string {
  const w = 34;
  const out = [knit(w), `${W}   ✦ THE LIST, CHECKED TWICE ✦   ${X}`, knit(w), ""];
  const order = ["NAUGHTY", "FLAKY", "UNREADABLE", "NICE"];
  for (const v of order) {
    const rs = rows.filter((r) => r.verdict === v);
    if (!rs.length) continue;
    const c = v === "NAUGHTY" ? R : v === "NICE" ? G : Y;
    out.push(`${c}${v === "NAUGHTY" ? "🎅 NAUGHTY" : v === "NICE" ? "🎁 NICE" : "🤷 " + v}${X} ${D}(${rs.length})${X}`);
    for (const r of rs) {
      out.push(`  ${c}●${X} ${W}${r.vendor}${X} ${D}— ${r.why}${X}`);
      for (const l of r.repro ?? []) out.push(`      ${D}${l}${X}`);
    }
    out.push("");
  }
  out.push(knit(w));
  return out.join("\n");
}
