import { test } from "node:test";
import assert from "node:assert/strict";
import { tmpRepo, has } from "../helpers/env.js";
import { runCli, cliBuilt } from "../helpers/cli.js";
import { sampleProfile } from "../helpers/fixtures.js";
import { scaffold } from "../../src/modules/foundation/scaffold.js";

const skip = !cliBuilt() && "build the CLI first (npm run build)";

// Covers: req~uninstall~1
test(
  "speclaw uninstall: --dry-run changes nothing, no terminal refuses, --yes removes",
  { skip },
  (t) => {
    const root = tmpRepo(t);
    scaffold(root, sampleProfile(), [], ["claude"]);
    const dry = runCli(["uninstall", "--dry-run"], { cwd: root });
    assert.equal(dry.code, 0);
    assert.match(dry.stdout, /speclaw uninstall would:/);
    assert.match(dry.stdout, /remove ai-specs/);
    assert.match(dry.stdout, /kept — your project content/);
    assert.ok(has(root, "ai-specs"), "dry run touched nothing");

    const refused = runCli(["uninstall"], { cwd: root });
    assert.equal(refused.code, 1);
    assert.ok(has(root, "ai-specs"));

    assert.equal(runCli(["uninstall", "--yes"], { cwd: root }).code, 0);
    assert.equal(has(root, "ai-specs"), false);
    assert.equal(has(root, "LAWS.md"), true);
    assert.match(
      runCli(["uninstall", "--yes"], { cwd: root }).stdout,
      /nothing of speclaw's to remove/,
    );
  },
);
