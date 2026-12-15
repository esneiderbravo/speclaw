import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { tmpRepo } from "../helpers/env.js";
import { bashWriteTargets } from "../../src/modules/foundation/bash-writes.js";

// Covers: req~bash-write-laws~1
test("bashWriteTargets reads the files a command writes", (t) => {
  const root = tmpRepo(t);
  fs.mkdirSync(path.join(root, "src"));
  const w = (c: string) => bashWriteTargets(c, root).sort();
  assert.deepEqual(w("echo x > a.txt"), ["a.txt"]);
  assert.deepEqual(w("echo x >> a.txt 2> err.log"), ["a.txt", "err.log"]);
  assert.deepEqual(w("make &> build.log"), ["build.log"]);
  assert.deepEqual(w("cat > a.txt <<'EOF'\nline\n> not-a-file\nEOF"), ["a.txt"]);
  assert.deepEqual(w("echo x | tee -a a.txt b.txt"), ["a.txt", "b.txt"]);
  assert.deepEqual(w("sed -i '' 's/a/b/' a.txt"), ["a.txt"]);
  assert.deepEqual(w("sed -i.bak -e s/a/b/ a.txt"), ["a.txt"]);
  assert.deepEqual(w("perl -pi -e 's/a/b/' a.txt"), ["a.txt"]);
  assert.deepEqual(w("cp a.txt b.txt"), ["b.txt"]);
  assert.deepEqual(w("cp a.txt src"), ["src", "src/a.txt"], "into an existing directory");
  assert.deepEqual(w("mv a.txt b.txt"), ["a.txt", "b.txt"]);
  assert.deepEqual(w("rm -rf a.txt build"), ["a.txt", "build"]);
  assert.deepEqual(w("touch a.txt && truncate -s 0 b.txt"), ["a.txt", "b.txt"]);
  assert.deepEqual(w("dd if=/dev/zero of=disk.img bs=1"), ["disk.img"]);
  assert.deepEqual(w("cd src && echo x > a.txt; cd .. && echo y > b.txt"), ["b.txt", "src/a.txt"]);
  assert.deepEqual(w('FOO=1 sudo tee "my file.txt" < in'), ["my file.txt"]);
});

// Covers: req~bash-write-laws~1
test("bashWriteTargets leaves out what it cannot read honestly, and reads", (t) => {
  const root = tmpRepo(t);
  const w = (c: string) => bashWriteTargets(c, root);
  for (const c of [
    "cat a.txt",
    "grep -r KEY .",
    "npm test 2>&1 | tail -5",
    "echo x > /dev/null",
    "echo x > $OUT",
    "echo x > ~/notes.txt",
    "rm *.log",
    "cd $DIR && echo x > a.txt",
    "python -c \"open('a.txt','w')\"",
    "sed 's/a/b/' a.txt",
    "echo x > ../outside.txt",
    "echo x > /etc/hosts",
  ])
    assert.deepEqual(w(c), [], c);
});
