import { test } from "node:test";
import assert from "node:assert/strict";
import { tmpRepo, write } from "../helpers/env.js";
import { proposeLaws, renderProposals } from "../../src/modules/lawbook/propose-laws.js";
import { parseLawsFromMarkdown } from "../../src/modules/foundation/laws-parse.js";

/** An archived change with a rework note, a review's blocking list and its changed files. */
function archived(
  root: string,
  name: string,
  opts: { rework?: string; blocking?: string[]; files?: string[] },
): void {
  const dir = `lawbook/changes/archive/2026-12-01-${name}`;
  write(
    root,
    `${dir}/harness.json`,
    JSON.stringify({
      history: [
        { op: "advance", note: "implemented" },
        ...(opts.rework ? [{ op: "rework", note: opts.rework }] : []),
      ],
    }),
  );
  write(
    root,
    `${dir}/reports/review.md`,
    `# Review: ${name}\nVerdict: PASS\n## Blocking\n${(opts.blocking ?? ["- none"]).join("\n")}\n## Non-blocking\n- api.md could say more\n`,
  );
  write(
    root,
    `${dir}/reports/change.md`,
    `# change report\n\n## Files changed\n\n${(opts.files ?? []).map((f) => `- \`${f}\``).join("\n")}\n\n## Gate output\n`,
  );
}

// Covers: req~laws-propose~1
test("a defect class that sent two changes back becomes a draft law; one change does not", (t) => {
  const root = tmpRepo(t);
  archived(root, "hook-output", {
    rework: "Review FAIL: api.md owed for the PreToolUse result contract",
    files: ["src/modules/foundation/hooks.ts", "src/cli/commands/check.ts"],
  });
  archived(root, "new-command", {
    // A capital Z once ended the section early: the finding must survive whole.
    blocking: ["- Zod schema fine, but reports/api.md is missing: the CLI contract changed"],
    files: ["src/modules/foundation/uninstall.ts", "src/cli/commands/uninstall.ts"],
  });
  archived(root, "lonely-drift", {
    rework: "Review FAIL: spec says worktree, code uses git archive",
    files: ["scripts/bench/x.mjs"],
  });
  // A re-review that only reports a fixed blocker is no finding.
  archived(root, "fixed-later", {
    blocking: ["- none. The api.md blocker from review 1 is fixed."],
    files: ["src/shared/agents.ts"],
  });

  const proposals = proposeLaws(root);
  assert.deepEqual(
    proposals.map((p) => [p.id, p.changes]),
    [["law~api-report~1", ["hook-output", "new-command"]]],
  );
  assert.deepEqual(proposals[0]!.scope, ["src/cli/commands/**", "src/modules/foundation/**"]);
  assert.equal(proposals[0]!.evidence.length, 2, "non-blocking findings are not evidence");
  assert.equal(proposeLaws(root, 3).length, 0, "--min-changes 3");
});

// Covers: req~laws-propose~1
test("the proposals file holds draft laws whose prose stops before the evidence", (t) => {
  const root = tmpRepo(t);
  archived(root, "a", {
    rework: "Review FAIL: re-pin deleted user comment lines",
    files: ["src/shared/x.ts"],
  });
  archived(root, "b", {
    rework: "Review FAIL: the merge dropped every user hook",
    files: ["src/shared/y.ts"],
  });
  const md = renderProposals(proposeLaws(root), "2026-12-17");
  const laws = parseLawsFromMarkdown("lawbook/proposals/laws-2026-12-17.md", md);
  assert.equal(laws.length, 1);
  assert.equal(laws[0]!.id, "law~user-data-loss~1");
  assert.equal(laws[0]!.status, "draft", "a proposal never gates or blocks");
  assert.equal(laws[0]!.enforcement, "feedback");
  assert.deepEqual(laws[0]!.scope, ["src/shared/**"]);
  assert.doesNotMatch(laws[0]!.prose, /Sent back|Review FAIL/);
  assert.match(md, /### Evidence\n\nSent back 2 change\(s\): `a`, `b`\./);
});

test("no archive, no proposals", (t) => {
  assert.deepEqual(proposeLaws(tmpRepo(t)), []);
});

// Covers: req~laws-propose~1
test("ordinary review language does not make a law", (t) => {
  const root = tmpRepo(t);
  for (const n of ["a", "b"])
    archived(root, n, {
      blocking: [
        "- x.ts:12 — dropped the null check; see line 14",
        "- the dropdown loses focus on the user-facing page",
        "- doctor.ts:40 uses process.cwd() instead of projectPath",
        "- a stub of the HTTP client hides the timeout",
      ],
      files: ["src/a/x.ts"],
    });
  assert.deepEqual(proposeLaws(root), []);
});

// Covers: req~laws-propose~1
test("one finding counts for one class, and an adopted law is not proposed again", (t) => {
  const root = tmpRepo(t);
  for (const n of ["a", "b"])
    archived(root, n, {
      rework: "Review FAIL: the spec requires api.md for this contract",
      files: ["src/a/x.ts"],
    });
  assert.deepEqual(
    proposeLaws(root).map((p) => p.id),
    ["law~api-report~1"],
    "not also spec drift",
  );
  assert.deepEqual(proposeLaws(root, 2, new Set(["law~api-report~1"])), []);
});
