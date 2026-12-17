import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { tmpRepo, write } from "../helpers/env.js";
import { runCli, cliBuilt } from "../helpers/cli.js";

const skip = !cliBuilt() && "build the CLI first (npm run build)";

// Covers: req~laws-propose~1
test(
  "speclaw laws propose lists, --json prints, --write drafts a file and touches nothing else",
  { skip },
  (t) => {
    const root = tmpRepo(t);
    for (const n of ["a", "b"]) {
      write(
        root,
        `lawbook/changes/archive/2026-12-01-${n}/harness.json`,
        JSON.stringify({ history: [{ op: "rework", note: "Review FAIL: api.md owed" }] }),
      );
    }
    write(root, "docs/standards/base-standards.md", "# Base\n");
    const before = fs.readFileSync(path.join(root, "docs/standards/base-standards.md"), "utf8");

    const listed = runCli(["laws", "propose"], { cwd: root });
    assert.equal(listed.code, 0);
    assert.match(listed.stdout, /law~api-report~1/);
    assert.match(listed.stdout, /sent back 2: a, b/);

    const json = JSON.parse(runCli(["laws", "propose", "--json"], { cwd: root }).stdout);
    assert.equal(json[0].id, "law~api-report~1");

    const written = runCli(["laws", "propose", "--write"], { cwd: root });
    assert.equal(written.code, 0);
    const dir = path.join(root, "lawbook", "proposals");
    const [file] = fs.readdirSync(dir);
    assert.match(file!, /^laws-\d{4}-\d{2}-\d{2}\.md$/);
    assert.match(fs.readFileSync(path.join(dir, file!), "utf8"), /status: draft/);
    assert.equal(
      fs.readFileSync(path.join(root, "docs/standards/base-standards.md"), "utf8"),
      before,
      "the standards are never edited",
    );
    assert.equal(runCli(["laws", "propose", "--min-changes", "0"], { cwd: root }).code, 1);
    // The drafts may hold edits: a second --write refuses without --force.
    fs.appendFileSync(path.join(dir, file!), "\nmy note\n");
    assert.equal(runCli(["laws", "propose", "--write"], { cwd: root }).code, 1);
    assert.match(fs.readFileSync(path.join(dir, file!), "utf8"), /my note/);
    assert.equal(runCli(["laws", "propose", "--write", "--force"], { cwd: root }).code, 0);
  },
);
