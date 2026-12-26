import { expect, test } from "bun:test";
import { judge, firstError, keyEnv, type Quickstart, type Run } from "./check.ts";

const qs: Quickstart = { vendor: "v", url: "u", steps: [{ run: "pip install x" }, { file: "main.py", content: "import os\nk=os.environ['X_API_KEY']" }, { run: "python main.py" }] };
const run = (o: Partial<Run>): Run => ({ user: "twice-a-1", ok: false, reached_key: false, secs: 1, ...o });

test("same pre-key failure in both runs is NAUGHTY, with a repro", () => {
  const e = { failed_step: 0, first_error: "ERROR: No matching distribution found for x" };
  const v = judge(qs, [run(e), run({ ...e, user: "twice-b-2" })]);
  expect(v.verdict).toBe("NAUGHTY");
  expect(v.repro?.at(-1)).toContain("No matching distribution");
});
test("disagreeing runs blame nobody", () => {
  expect(judge(qs, [run({ failed_step: 0, first_error: "x" }), run({ ok: true })]).verdict).toBe("FLAKY");
  expect(judge(qs, [run({ failed_step: 0, first_error: "x" }), run({ failed_step: 2, first_error: "x" })]).verdict).toBe("FLAKY");
});
test("reaching the key wall twice is NICE", () => {
  expect(judge(qs, [run({ reached_key: true, failed_step: 2 }), run({ reached_key: true, failed_step: 2 })]).verdict).toBe("NICE");
});
test("firstError skips pip's 'Ignored versions' noise and takes the dotted exception", () => {
  expect(firstError("ERROR: Ignored the following versions\nERROR: Could not find a version that satisfies the requirement os")).toContain("satisfies the requirement os");
  expect(firstError("Traceback\n  raise x\nopenai.AuthenticationError: Error code: 401")).toStartWith("openai.AuthenticationError");
});
test("dummy key env for every KEY/TOKEN/SECRET name the docs read", () => {
  expect(keyEnv(qs)).toEqual(["X_API_KEY=twice-dummy-not-a-real-key"]);
});
test("sandbox permission errors are never NAUGHTY", () => {
  const e = { failed_step: 0, first_error: "npm error code EACCES" };
  expect(judge(qs, [run(e), run(e)]).verdict).toBe("FLAKY");
});
import { agree } from "./extract.ts";
test("extraction consensus: judge only when >=2 of 3 readings give the same steps", () => {
  const A = { steps: [{ run: "pip install x" }], dropped: [] }, B = { steps: [{ run: "pip  install x" }], dropped: [] }, C = { steps: [], dropped: [] };
  expect(agree([A, B, C]).pick).toBe(A); // whitespace-only difference = same reading
  expect(agree([A, C, new Error("x")]).why).toContain("couldn't agree");
  expect(agree([A, { steps: [{ run: "npm i x" }], dropped: [] }, C]).pick).toBeUndefined();
});
test("our own sudo breaking (seen 12-26 under parallel load) is never NAUGHTY", () => {
  const e = { failed_step: 0, first_error: "sudo: error initializing audit plugin sudoers_audit" };
  expect(judge(qs, [run(e), run(e)]).verdict).toBe("FLAKY");
});

test("model JSON in ```fences``` still parses (12-26 morning-list crash)", async () => {
  const { json } = await import("./extract.ts");
  expect(json('```json\n{"index": 2}\n```').index).toBe(2);
  expect(json('{"sdks":[]}').sdks).toEqual([]);
});
