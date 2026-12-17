import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { tmpRepo, write } from "../helpers/env.js";
import { commit, gitInit } from "../helpers/git.js";
import { runCli, cliBuilt } from "../helpers/cli.js";

const skip = !cliBuilt() && "build the CLI first (npm run build)";

// Covers: req~second-reviewer~1
test(
  "speclaw cortex second-review exits 0 on PASS, 1 on FAIL or when none is configured",
  { skip },
  (t) => {
    const root = tmpRepo(t);
    gitInit(root);
    spawnSync("git", ["-C", root, "checkout", "-q", "-b", "main"]);
    commit(root, "base", [{ path: "src/a.ts", content: "export const a = 1;\n" }]);
    assert.equal(runCli(["lawbook", "init"], { cwd: root }).code, 0);
    assert.equal(runCli(["lawbook", "draft", "feat", "--level", "1"], { cwd: root }).code, 0);
    write(root, "src/a.ts", "export const a = 2;\n");
    const bin = tmpRepo(t, "speclaw-fake-reviewer-");
    const say = (verdict: string) => {
      const f = path.join(bin, `${verdict}.mjs`);
      fs.writeFileSync(
        f,
        `process.stdin.resume(); process.stdin.on("end", () => console.log("# Review\\nVerdict: ${verdict}"));`,
      );
      return `node ${JSON.stringify(f)}`;
    };
    const run = (cmd: string, ...extra: string[]) =>
      runCli(["cortex", "second-review", "feat", ...extra], {
        cwd: root,
        env: { SPECLAW_SECOND_REVIEWER: cmd },
      });

    const none = run("off");
    assert.equal(none.code, 1);
    assert.match(none.stderr + none.stdout, /no second reviewer — set SPECLAW_SECOND_REVIEWER/);

    const pass = run(say("PASS"));
    assert.equal(pass.code, 0, pass.stderr);
    assert.match(
      pass.stdout,
      /second review PASS in [\d.]+ s → lawbook\/changes\/feat\/reports\/review-second\.md/,
    );
    assert.match(pass.stderr, /second reviewer \(env\): node /);

    const fail = run(say("FAIL"), "--json");
    assert.equal(fail.code, 1);
    const json = JSON.parse(fail.stdout);
    assert.equal(json.verdict, "FAIL");
    assert.equal(json.round, 0);
    assert.equal(json.reportPath, "lawbook/changes/feat/reports/review-second.md");
  },
);
