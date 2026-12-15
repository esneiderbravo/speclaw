import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { tmpRepo, write } from "../helpers/env.js";
import { runCli, cliBuilt } from "../helpers/cli.js";
import { specInit } from "../../src/modules/lawbook/engine.js";

const skip = !cliBuilt() && "build the CLI first (npm run build)";

function repo(t: Parameters<typeof tmpRepo>[0]): string {
  const root = tmpRepo(t);
  const g = (...args: string[]) => spawnSync("git", ["-C", root, ...args], { encoding: "utf8" });
  g("init", "-q", "-b", "main");
  g("config", "user.email", "t@t");
  g("config", "user.name", "t");
  specInit(root);
  write(root, "a.js", "export const a = 1;\n");
  g("add", "-A");
  g("commit", "-qm", "init");
  g("checkout", "-qb", "feat/coupons");
  return root;
}

// Covers: req~resume-brief~1
test("session-resume tells where the active change stands", { skip }, (t) => {
  const root = repo(t);
  assert.equal(runCli(["session-resume"], { cwd: root }).stdout, "", "no change yet: silent");

  assert.equal(runCli(["lawbook", "draft", "coupons", "--level", "2"], { cwd: root }).code, 0);
  assert.equal(runCli(["cortex", "start", "coupons"], { cwd: root }).code, 0);
  const out = runCli(["session-resume"], { cwd: root });
  assert.equal(out.code, 0);
  assert.match(out.stdout, /^speclaw · resuming the change `coupons` \(state from lawbook\/\):/);
  assert.match(out.stdout, /- Cortex: coupons · exploring \(explorer\)/);
  assert.match(out.stdout, /- next: `cortex` action `brief` \(change `coupons`\)/);
  assert.match(out.stdout, /- level 2: still owed — .*proposal\.md/);
});

// Covers: req~resume-brief~1
test("session-resume is silent when its hook is off", { skip }, (t) => {
  const root = repo(t);
  runCli(["lawbook", "draft", "coupons", "--level", "2"], { cwd: root });
  write(root, "lawbook/config.yaml", "hooks:\n  disabled: [session:resume-brief]\n");
  assert.equal(runCli(["session-resume"], { cwd: root }).stdout, "");
  assert.equal(
    runCli(["session-resume"], { cwd: root, env: { SPECLAW_HOOK_PROFILE: "minimal" } }).stdout,
    "",
  );
});

// Covers: req~resume-brief~1
test(
  "session-resume names the human's open questions, and stays silent on a broken harness",
  { skip },
  (t) => {
    const root = repo(t);
    runCli(["lawbook", "draft", "coupons", "--level", "2"], { cwd: root });
    runCli(["cortex", "start", "coupons"], { cwd: root });
    const harness = path.join(root, "lawbook", "changes", "coupons", "harness.json");
    const h = JSON.parse(fs.readFileSync(harness, "utf8")) as { openQuestions: string[] };
    h.openQuestions = ["Which currency?", "Stack with other coupons?"];
    fs.writeFileSync(harness, JSON.stringify(h));
    assert.match(
      runCli(["session-resume"], { cwd: root }).stdout,
      /- waiting on the human: Which currency\? · Stack with other coupons\?/,
    );

    fs.writeFileSync(harness, "{ not json");
    const broken = runCli(["session-resume"], { cwd: root });
    assert.equal(broken.code, 0);
    assert.equal(broken.stdout, "", "a broken harness makes the hook silent, never noisy");

    // An unmeasured change is not reported as level 3 owing everything.
    fs.rmSync(harness);
    fs.rmSync(path.join(root, "lawbook", "changes", "coupons", "change.json"));
    assert.match(
      runCli(["session-resume"], { cwd: root }).stdout,
      /- level: not measured yet \(the Stop hook measures it from the diff\)/,
    );
  },
);
