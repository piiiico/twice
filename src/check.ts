// Run one quickstart exactly as written, twice, each time as a brand-new Linux user with an
// empty home (no caches, no keys, no history), then delete the user. Runs ON the elf Sprite.
// Verdict rules (the whole point — be strict, blame nobody on a coin flip):
//   NICE    both runs finished, or both got as far as the vendor asking for a key
//   NAUGHTY both runs broke BEFORE any key mattered, on the same step with the same first error
//   FLAKY   the two runs disagree
import { spawn } from "node:child_process";
import { mkdtempSync, writeFileSync, chmodSync } from "node:fs";
import { join } from "node:path";

export type Step = { run?: string; file?: string; content?: string; timeout_s?: number };
export type Quickstart = { vendor: string; url: string; title?: string; steps: Step[] };
export type Run = { user: string; ok: boolean; reached_key: boolean; failed_step?: number; cmd?: string; first_error?: string; secs: number };
export type Verdict = { vendor: string; url: string; verdict: "NICE" | "NAUGHTY" | "FLAKY"; why: string; runs: Run[]; repro?: string[] };

// The vendor asked for credentials = the docs got the stranger all the way to the API. That's a pass.
const KEY_WALL = /\b(401|403)\b|unauthori[sz]ed|forbidden|invalid[ _-]?(api[ _-]?)?key|api[ _-]?key.{0,40}(missing|not (set|found|provided)|required|invalid)|(missing|no) (api[ _-]?)?(key|token|credentials)|authenticat(ion|e) (failed|error)|permission denied for api|not authenticated|token.{0,20}(invalid|expired)/i;
const NOISE = /^\s*$|bind: warning: line editing not enabled|no job control in this shell|cannot set terminal process group|^(npm (notice|warn)|WARNING: |\[notice\]|  Downloading|  Using cached|Collecting |Requirement already|Installing collected|Successfully installed|added \d+ packages|\d+ packages are looking|run `npm fund`|found 0 vulnerabilities|Resolved |Prepared |Installed |Audited |\s+\+ )/;

// Assumption, stated in the README: the stranger has a Python venv active (every modern Python
// quickstart assumes one; Ubuntu refuses system-wide pip installs) and nothing else.
// Same for Node: a user-writable global prefix, as nvm/Homebrew users have, so `npm i -g` works.
const STRANGER = "{ [ -d ~/.venv ] || python3 -m venv ~/.venv; } && . ~/.venv/bin/activate && export NPM_CONFIG_PREFIX=~/.npm-global PATH=~/.npm-global/bin:$PATH";
// Errors that blame our sandbox, not the docs. Never NAUGHTY on these.
const OUR_FAULT = /^sudo: |EACCES|Permission denied|must be run as root|are you root|sudo: a password is required|No space left/i;

// A new Sprite user's PATH minus anything personal: /.sprite/bin holds the image's python/node shims.
const SPRITE_PATH = "/.sprite/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin";

// Async so run a and run b go side by side (the demo needs speed; they are separate users anyway).
function sh(argv: string[], timeoutS: number): Promise<{ code: number; out: string; secs: number }> {
  const t0 = Date.now();
  return new Promise((done) => {
    const p = spawn(argv[0], argv.slice(1), { stdio: ["ignore", "pipe", "pipe"] });
    let out = "", timedOut = false;
    p.stdout.on("data", (d) => { if (out.length < 32 << 20) out += d; });
    p.stderr.on("data", (d) => { if (out.length < 32 << 20) out += d; });
    const t = setTimeout(() => { timedOut = true; p.kill("SIGKILL"); }, timeoutS * 1000);
    p.on("close", (code) => { clearTimeout(t); done({ code: timedOut ? 124 : code ?? 1, out, secs: (Date.now() - t0) / 1000 }); });
    p.on("error", (e) => { clearTimeout(t); done({ code: 127, out: String(e), secs: (Date.now() - t0) / 1000 }); });
  });
}

export function firstError(out: string): string {
  const lines = out.split("\n").filter((l) => !NOISE.test(l));
  // Python tracebacks: the last line is the error; npm/node: first line naming an error.
  const py = lines.filter((l) => /^[\w.]*(Error|Exception)\b.*:/.test(l)).at(-1);
  const pipish = lines.find((l) => /^ERROR: /.test(l) && !/^ERROR: Ignored the following/.test(l));
  const any = py ?? pipish ?? lines.find((l) => /error|ERR!|not found|No such|cannot|could not|failed|denied|invalid/i.test(l)) ?? lines.at(-1) ?? "";
  return any.trim().slice(0, 240);
}

// The stranger did export their key (we skip those lines); a dummy lets the code reach the
// vendor's API, whose 401 then proves the docs got that far.
export function keyEnv(qs: Quickstart): string[] {
  const all = qs.steps.map((s) => s.content ?? s.run ?? "").join("\n");
  const names = new Set([...all.matchAll(/\b([A-Z][A-Z0-9_]*(?:KEY|TOKEN|SECRET)[A-Z0-9_]*)\b/g)].map((m) => m[1]));
  return [...names].map((n) => `${n}=twice-dummy-not-a-real-key`);
}

export async function runOnce(qs: Quickstart, tag: string): Promise<Run> {
  const user = `twice-${tag}-${Math.random().toString(36).slice(2, 7)}`;
  await sh(["sudo", "useradd", "-m", "-s", "/bin/bash", user], 30);
  const home = `/home/${user}`;
  const t0 = Date.now();
  let res: Run = { user, ok: true, reached_key: false, secs: 0 };
  const written = new Map<string, string>(); // docs often build one file across several blocks: append, in order
  try {
    for (const [i, s] of qs.steps.entries()) {
      if (s.file) {
        const body = (written.has(s.file) ? written.get(s.file) + "\n" : "") + (s.content ?? "");
        written.set(s.file, body);
        const tmp = mkdtempSync("/tmp/twice-"); const p = join(tmp, "f"); writeFileSync(p, body); chmodSync(p, 0o644);
        await sh(["sudo", "install", "-D", "-o", user, "-g", user, "-m", "644", p, join(home, s.file)], 30);
        continue;
      }
      if (!s.run) continue;
      // env -i: nothing from the elf leaks in. -i -l = a new terminal tab: .bashrc runs, so an installer
      // that says "restart your shell" gets what a real stranger's next tab would get.
      const r = await sh(["sudo", "-u", user, "env", "-i", `HOME=${home}`, `USER=${user}`, `PATH=${SPRITE_PATH}`, "TERM=dumb", ...keyEnv(qs), "bash", "-ilc", `cd ~ && ${STRANGER} && ${s.run}`], s.timeout_s ?? 300);
      // Docs that wrap the call in try/except print the error and exit 0. Read the output, not the exit code.
      const swallowed = r.code === 0 && !/^(pip|npm|pnpm|yarn|uv|bun) (install|add)/.test(s.run) && /Traceback|Exception:|\b\w*Error: |ERR!/.test(r.out);
      if (r.code !== 0 || swallowed) {
        const err = r.code === 124 ? `timed out after ${s.timeout_s ?? 300}s` : firstError(r.out);
        res = { user, ok: false, reached_key: KEY_WALL.test(r.out), failed_step: i, cmd: s.run, first_error: err, secs: 0 };
        break;
      }
    }
  } finally {
    await sh(["sudo", "pkill", "-KILL", "-u", user], 10);
    await sh(["sudo", "userdel", "-r", "-f", user], 30);
  }
  res.secs = Math.round((Date.now() - t0) / 100) / 10;
  // One line per stranger, so a watcher sees the two fresh runs happen (stderr; the report stays on stdout).
  const how = res.ok ? "\x1b[32mran clean\x1b[0m" : res.reached_key ? "\x1b[32mreached the key wall\x1b[0m" : `\x1b[31mbroke at step ${res.failed_step! + 1}\x1b[0m`;
  console.error(`  \x1b[2m${qs.vendor} · new user ${user}, empty HOME, no keys →\x1b[0m ${how} \x1b[2m(${res.secs}s)\x1b[0m`);
  return res;
}

const norm = (e = "") => e.replace(/\/home\/twice-[\w-]+/g, "~").replace(/0x[0-9a-f]+|\d+(\.\d+)?s\b/g, "#");

export function judge(qs: Quickstart, runs: Run[]): Verdict {
  const [a, b] = runs;
  const pass = (r: Run) => r.ok || r.reached_key;
  const base = { vendor: qs.vendor, url: qs.url, runs };
  if (pass(a) && pass(b)) return { ...base, verdict: "NICE", why: a.ok && b.ok ? "ran clean, twice" : "got all the way to asking for a key, twice" };
  if (OUR_FAULT.test(a.first_error ?? "") || OUR_FAULT.test(b.first_error ?? "")) return { ...base, verdict: "FLAKY", why: "failed on our sandbox's permissions, not on their docs; not judged" };
  if (!pass(a) && !pass(b) && a.failed_step === b.failed_step && norm(a.first_error) === norm(b.first_error)) {
    const shown = qs.steps.slice(0, a.failed_step! + 1).map((s) => (s.file ? `# write ${s.file} as shown in the docs` : `$ ${s.run}`));
    return { ...base, verdict: "NAUGHTY", why: `step ${a.failed_step! + 1} breaks before any key is needed`, repro: [...shown, `→ ${a.first_error}`] };
  }
  return { ...base, verdict: "FLAKY", why: "the two fresh runs disagree, so nobody gets blamed" };
}

export async function checkTwice(qs: Quickstart): Promise<Verdict> {
  return judge(qs, await Promise.all([runOnce(qs, "a"), runOnce(qs, "b")]));
}

if (import.meta.main) {
  const qs: Quickstart = JSON.parse(await Bun.file(process.argv[2]).text());
  console.log(JSON.stringify(await checkTwice(qs), null, 2));
}
