import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { tmpRepo, write } from "../helpers/env.js";
import { runCli, cliBuilt } from "../helpers/cli.js";

const skip = !cliBuilt() && "build the CLI first (npm run build)";

// Covers: req~lawbook-mine~1
test(
  "speclaw lawbook mine drafts a change from the index, prints JSON, and fails clearly without one",
  { skip },
  (t) => {
    const root = tmpRepo(t);
    write(root, "src/pay/fee.ts", "export function fee(x: number): number {\n  return x + 1;\n}\n");
    write(
      root,
      "src/app.ts",
      'import { fee } from "./pay/fee.js";\nexport const run = () => fee(1);\n',
    );
    write(
      root,
      "test/fee.test.ts",
      'import { test } from "node:test";\nimport { fee } from "../src/pay/fee.js";\ntest("a fee adds one", () => {\n  fee(1);\n});\n',
    );

    const none = runCli(["lawbook", "mine", "src/pay"], { cwd: root });
    assert.notEqual(none.code, 0);
    assert.match(none.stdout + none.stderr, /no Compass index/);

    assert.equal(runCli(["lawbook", "init"], { cwd: root }).code, 0);
    assert.equal(runCli(["index"], { cwd: root }).code, 0);
    const out = runCli(["lawbook", "mine", "src/pay", "--json"], { cwd: root });
    assert.equal(out.code, 0, out.stderr);
    const r = JSON.parse(out.stdout);
    assert.deepEqual(r, {
      change: "mine-pay",
      capability: "pay",
      specPath: "lawbook/changes/mine-pay/specs/pay/spec.md",
      requirements: 1,
      scenarios: 1,
    });
    const spec = fs.readFileSync(path.join(root, r.specPath), "utf8");
    assert.match(spec, /### Requirement: fee/);
    assert.match(spec, /#### Scenario: a fee adds one/);

    const human = runCli(
      ["lawbook", "mine", "src/pay", "--capability", "fees", "--change", "fees"],
      {
        cwd: root,
      },
    );
    assert.equal(human.code, 0, human.stderr);
    assert.match(
      human.stdout,
      /mined src\/pay: 1 requirement\(s\), 1 scenario\(s\) → lawbook\/changes\/fees\/specs\/fees\/spec\.md/,
    );
  },
);
