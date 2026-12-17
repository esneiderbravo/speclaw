import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { tmpRepo, write, read } from "../helpers/env.js";
import { commit, gitInit } from "../helpers/git.js";
import { handleHarness } from "../../src/modules/cortex/harness.js";
import {
  parseVerdict,
  readSecondReviewer,
  runSecondReview,
  secondReviewHint,
  type SecondReviewer,
} from "../../src/modules/cortex/second-review.js";
import { hasDisciplineReport } from "../../src/modules/lawbook/levels.js";
import { specInit } from "../../src/modules/lawbook/engine.js";
import { registerCortex } from "../../src/modules/cortex/register.js";
import { captureTools, type McpTextResult } from "../helpers/contracts.js";

// A developer's own reviewer must not change what these tests see.
delete process.env.SPECLAW_SECOND_REVIEWER;

/** A fake reviewer CLI: PASS when the prompt on stdin carries the diff, else FAIL. */
function fakeReviewer(t: Parameters<typeof tmpRepo>[0], body?: string): string {
  const dir = tmpRepo(t, "speclaw-fake-reviewer-");
  const file = path.join(dir, "review.mjs");
  fs.writeFileSync(
    file,
    body ??
      [
        'import fs from "node:fs";',
        'let s = "";',
        'process.stdin.on("data", (d) => (s += d));',
        'process.stdin.on("end", () => {',
        "  const ok =",
        '    s.includes("+export const a = 2;") &&',
        '    s.includes("Stub artifacts") &&',
        "    fs.existsSync(process.env.SPECLAW_REVIEW_PROMPT_FILE);",
        '  const v = ok ? "PASS" : "FAIL";',
        "  console.log(`# Review: ${process.env.SPECLAW_CHANGE}\\n**Verdict:** ${v}\\n## Blocking\\n- none`);",
        "});",
      ].join("\n"),
  );
  return `node ${JSON.stringify(file)}`;
}

/** A repo on a feature branch with one uncommitted change and an active level-2 change. */
function repo(t: Parameters<typeof tmpRepo>[0]): string {
  const root = tmpRepo(t);
  gitInit(root);
  spawnSync("git", ["-C", root, "checkout", "-q", "-b", "main"]);
  commit(root, "base", [{ path: "src/a.ts", content: "export const a = 1;\n" }]);
  spawnSync("git", ["-C", root, "checkout", "-q", "-b", "feat/x"]);
  specInit(root);
  write(root, "lawbook/changes/feat/proposal.md", "# p\n");
  write(root, "lawbook/changes/feat/tasks.md", "- [x] do it\n");
  write(
    root,
    "lawbook/changes/feat/change.json",
    JSON.stringify({
      confirmedLevel: 2,
      confirmedBy: "human",
      level: 2,
      score: 0,
      signals: {},
      rationale: "t",
      degraded: [],
      promotions: [],
    }),
  );
  write(root, "src/a.ts", "export const a = 2;\n");
  return root;
}

const reviewer = (command: string): SecondReviewer => ({
  command,
  timeoutSeconds: 60,
  gate: false,
  source: "env",
});

// Covers: req~second-reviewer~1
test("the second reviewer comes from the environment first, then cortex.secondReviewer", (t) => {
  const root = tmpRepo(t);
  assert.equal(readSecondReviewer(root, {}), null);
  assert.equal(
    secondReviewHint(root, "feat"),
    undefined,
    "no brief mentions an unconfigured reviewer",
  );
  write(
    root,
    "lawbook/config.yaml",
    'cortex:\n  statusIntervalMinutes: 5\n  secondReviewer: "codex exec -" # another model\n  secondReviewerTimeoutSeconds: 90\n  secondReviewerGate: true\nother: 1\n',
  );
  assert.deepEqual(readSecondReviewer(root, {}), {
    command: "codex exec -",
    timeoutSeconds: 90,
    gate: true,
    source: "config",
  });
  assert.deepEqual(secondReviewHint(root, "feat"), {
    run: "speclaw cortex second-review feat",
    command: "codex exec -",
    source: "config",
    gate: true,
  });
  assert.equal(
    readSecondReviewer(root, { SPECLAW_SECOND_REVIEWER: "claude -p" })?.command,
    "claude -p",
  );
  assert.equal(readSecondReviewer(root, { SPECLAW_SECOND_REVIEWER: "off" }), null);
  write(
    root,
    "lawbook/config.yaml",
    "cortex:\n  secondReviewerTimeoutSeconds: soon\nsecondReviewer: x\n",
  );
  assert.equal(readSecondReviewer(root, {}), null, "only inside the cortex block");
  assert.equal(readSecondReviewer(root, { SPECLAW_SECOND_REVIEWER: "x" })?.timeoutSeconds, 600);
});

test("parseVerdict reads the last verdict, with or without emphasis", () => {
  assert.equal(parseVerdict("# Review\nVerdict: PASS\n"), "PASS");
  assert.equal(parseVerdict("**Verdict:** fail"), "FAIL");
  assert.equal(parseVerdict("Verdict: PASS | FAIL\n...\nVerdict: FAIL"), "FAIL");
  assert.equal(
    parseVerdict("# Review: x\nVerdict: PASS | FAIL\n## Blocking"),
    null,
    "the echoed template",
  );
  assert.equal(parseVerdict("**Verdict: PASS**."), "PASS");
  assert.equal(parseVerdict("looks fine to me"), null);
});

// Covers: req~second-reviewer~1
test("runSecondReview pipes the diff-carrying prompt to the command and writes its review", async (t) => {
  const root = repo(t);
  const r = await runSecondReview(root, "feat", { reviewer: reviewer(fakeReviewer(t)), round: 0 });
  assert.equal(r.verdict, "PASS");
  assert.equal(r.exitCode, 0);
  assert.equal(r.reportPath, "lawbook/changes/feat/reports/review-second.md");
  const report = read(root, r.reportPath);
  assert.match(report, /^<!-- speclaw:second-review round=0 verdict=PASS -->/);
  assert.match(report, /# Review: feat/);
  assert.ok(
    !hasDisciplineReport(path.join(root, "lawbook/changes/feat")),
    "a verdict is not a discipline report",
  );

  const failing = await runSecondReview(root, "feat", {
    reviewer: reviewer(
      fakeReviewer(
        t,
        'console.log("Verdict: PASS"); console.error("model quota"); process.exit(3);',
      ),
    ),
  });
  assert.equal(failing.verdict, null, "a reviewer that exits non-zero gives no verdict");
  assert.match(read(root, failing.reportPath), /verdict=none[\s\S]*model quota/);

  const slow = await runSecondReview(root, "feat", {
    reviewer: { ...reviewer(fakeReviewer(t, "setTimeout(() => {}, 5000);")), timeoutSeconds: 1 },
  });
  assert.equal(slow.timedOut, true);
  assert.equal(slow.verdict, null);

  // The timeout kills the reviewer's own children too: none is left to write later.
  const marker = path.join(tmpRepo(t, "speclaw-orphan-"), "late");
  const orphaning = await runSecondReview(root, "feat", {
    reviewer: {
      ...reviewer(`(sleep 3 && touch ${JSON.stringify(marker)}) & sleep 30`),
      timeoutSeconds: 1,
    },
  });
  assert.equal(orphaning.timedOut, true);
  await new Promise((r) => setTimeout(r, 3500));
  assert.ok(!fs.existsSync(marker), "a grandchild outlived the timeout");

  const editing = await runSecondReview(root, "feat", {
    reviewer: reviewer(
      fakeReviewer(
        t,
        `import fs from "node:fs"; fs.writeFileSync("src/a.ts", "export const a = 3;\\n"); console.log("Verdict: PASS");`,
      ),
    ),
  });
  assert.equal(editing.treeChanged, true);
  assert.equal(editing.verdict, null, "a reviewer that edits what it reviews has no verdict");
  assert.match(read(root, editing.reportPath), /changed the working tree/);

  // The Cortex reviewer and the coordinator write reports/ and harness.json meanwhile: not an edit.
  write(root, "src/a.ts", "export const a = 2;\n");
  const alongside = await runSecondReview(root, "feat", {
    reviewer: reviewer(
      fakeReviewer(
        t,
        [
          'import fs from "node:fs";',
          'fs.writeFileSync("lawbook/changes/feat/reports/review.md", "# Review\\nVerdict: PASS\\n");',
          'fs.writeFileSync("lawbook/changes/feat/harness.json", "{}");',
          'console.log("Verdict: PASS");',
        ].join("\n"),
      ),
    ),
  });
  assert.equal(alongside.treeChanged, false);
  assert.equal(alongside.verdict, "PASS");

  await assert.rejects(
    runSecondReview(root, "feat", { reviewer: null }),
    /SPECLAW_SECOND_REVIEWER/,
  );
  await assert.rejects(
    runSecondReview(root, "nope", { reviewer: reviewer("true") }),
    /no active change/,
  );
});

// Covers: req~second-reviewer~1
test("with secondReviewerGate, leaving reviewing needs a PASS from this round", async (t) => {
  const root = repo(t);
  write(
    root,
    "lawbook/config.yaml",
    `cortex:\n  secondReviewer: '${fakeReviewer(t)}'\n  secondReviewerGate: true\n`,
  );
  const op = (harnessOp: "start" | "advance" | "rework", verdict?: "PASS" | "FAIL") =>
    handleHarness({ projectPath: root, change: "feat", harnessOp, verdict: verdict ?? null });
  op("start");
  for (let i = 0; i < 3; i++) op("advance");
  assert.throws(
    () => op("advance", "PASS"),
    /no second review — run `speclaw cortex second-review feat`/,
  );

  assert.equal((await runSecondReview(root, "feat", { round: 0 })).verdict, "PASS");
  op("rework", "FAIL");
  op("advance"); // implementing → reviewing, round 1
  assert.throws(() => op("advance", "PASS"), /from review round 0, this is round 1/);

  assert.equal((await runSecondReview(root, "feat", { round: 1 })).verdict, "PASS");
  assert.equal((op("advance", "PASS") as { stage: string }).stage, "testing");
});

// Covers: req~second-reviewer~1
test("the gate holds when the developer turns the reviewer off or none is configured", (t) => {
  const root = repo(t);
  write(root, "lawbook/config.yaml", "cortex:\n  secondReviewerGate: true\n");
  const op = (harnessOp: "start" | "advance", verdict?: "PASS") =>
    handleHarness({ projectPath: root, change: "feat", harnessOp, verdict: verdict ?? null });
  op("start");
  for (let i = 0; i < 3; i++) op("advance");
  assert.throws(
    () => op("advance", "PASS"),
    /set SPECLAW_SECOND_REVIEWER \(or cortex\.secondReviewer\)/,
  );
  process.env.SPECLAW_SECOND_REVIEWER = "off";
  t.after(() => delete process.env.SPECLAW_SECOND_REVIEWER);
  assert.throws(() => op("advance", "PASS"), /no second review/);
});

// Covers: req~second-reviewer~1
test("the MCP cortex brief at reviewing names the configured second reviewer", async (t) => {
  const root = repo(t);
  const brief = async () => {
    const out = (await captureTools(registerCortex)
      .get("cortex")!
      .handler({ projectPath: root, change: "feat", action: "brief" })) as McpTextResult;
    return JSON.parse(out.content[0]!.text) as { review?: { secondReviewer?: unknown } };
  };
  handleHarness({ projectPath: root, change: "feat", harnessOp: "start" });
  for (let i = 0; i < 3; i++)
    handleHarness({ projectPath: root, change: "feat", harnessOp: "advance" });
  assert.equal((await brief()).review!.secondReviewer, undefined);
  write(root, "lawbook/config.yaml", "cortex:\n  secondReviewer: claude -p\n");
  assert.deepEqual((await brief()).review!.secondReviewer, {
    run: "speclaw cortex second-review feat",
    command: "claude -p",
    source: "config",
    gate: false,
  });
});
