import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { tmpRepo, write, read, has } from "../helpers/env.js";
import { sampleProfile } from "../helpers/fixtures.js";
import { scaffold } from "../../src/modules/foundation/scaffold.js";
import { applyUninstall, planUninstall } from "../../src/modules/foundation/uninstall.js";

// Covers: req~uninstall~1
test("uninstall removes speclaw's wiring and keeps the project's content and the user's config", (t) => {
  const root = tmpRepo(t);
  write(root, ".gitignore", "node_modules/\ndist/\n");
  write(root, ".cursor/mcp.json", JSON.stringify({ mcpServers: { mine: { command: "m" } } }));
  write(root, ".codex/config.toml", 'model = "gpt-5"\n');
  write(
    root,
    ".claude/settings.json",
    JSON.stringify({
      permissions: { allow: ["Bash(ls)"] },
      hooks: { Stop: [{ hooks: [{ type: "command", command: "echo mine" }] }] },
    }),
  );
  scaffold(root, sampleProfile(), [], ["claude", "cursor", "codex"]);
  assert.ok(has(root, "ai-specs") && has(root, ".claude/skills"));

  const plan = planUninstall(root);
  assert.ok(plan.kept.includes("LAWS.md") && plan.kept.includes("docs/standards"));
  applyUninstall(root, plan);

  for (const gone of [
    "ai-specs",
    ".speclaw",
    "speclaw.lock",
    ".mcp.json",
    ".claude/skills",
    ".cursor/skills",
    ".codex/skills",
  ])
    assert.equal(has(root, gone), false, `${gone} removed`);
  for (const kept of ["LAWS.md", "CLAUDE.md", "AGENTS.md", "docs/standards"])
    assert.equal(has(root, kept), true, `${kept} kept`);

  // The user's own config survives, speclaw's parts are gone.
  assert.equal(read(root, ".gitignore"), "node_modules/\ndist/\n");
  assert.deepEqual(JSON.parse(read(root, ".cursor/mcp.json")), {
    mcpServers: { mine: { command: "m" } },
  });
  assert.equal(read(root, ".codex/config.toml"), 'model = "gpt-5"\n');
  const settings = JSON.parse(read(root, ".claude/settings.json"));
  assert.deepEqual(settings.permissions, { allow: ["Bash(ls)"] });
  assert.deepEqual(settings.hooks, {
    Stop: [{ hooks: [{ type: "command", command: "echo mine" }] }],
  });

  assert.deepEqual(planUninstall(root).actions, [], "a second run has nothing to do");
});

// Covers: req~uninstall~1
test("uninstall leaves a custom speclaw entry alone and removes empty agent folders", (t) => {
  const root = tmpRepo(t);
  scaffold(root, sampleProfile(), [], ["claude"]);
  const custom = {
    mcpServers: { speclaw: { command: "node", args: ["/opt/speclaw/cli.js", "mcp"] } },
  };
  fs.writeFileSync(path.join(root, ".mcp.json"), JSON.stringify(custom));
  const plan = planUninstall(root);
  assert.ok(!plan.actions.some((a) => a.path === ".mcp.json"));
  applyUninstall(root, plan);
  assert.deepEqual(JSON.parse(read(root, ".mcp.json")), custom);
  assert.equal(has(root, ".claude"), false, "an agent folder speclaw emptied is removed");
});

// Covers: req~uninstall~1
test("a line the user added inside a speclaw .gitignore block stays", (t) => {
  const root = tmpRepo(t);
  write(root, ".gitignore", "node_modules/\n");
  scaffold(root, sampleProfile(), [], ["claude"]);
  // The user appends their own entry right under speclaw's last block.
  fs.appendFileSync(path.join(root, ".gitignore"), "secrets.local\n");
  applyUninstall(root, planUninstall(root));
  const gi = read(root, ".gitignore");
  assert.match(gi, /^secrets\.local$/m);
  assert.doesNotMatch(gi, /speclaw|ai-specs|\.mcp\.json/);
});

// Covers: req~uninstall~1
test("the plan names ai-specs files edited by hand before removing them", (t) => {
  const root = tmpRepo(t);
  scaffold(root, sampleProfile(), [], ["claude"]);
  const skill = fs
    .readdirSync(path.join(root, "ai-specs", "skills"), { recursive: true })
    .map(String)
    .find((f) => f.endsWith(".md"))!;
  const rel = `ai-specs/skills/${skill}`;
  fs.appendFileSync(path.join(root, rel), "\nmy local note\n");
  assert.deepEqual(planUninstall(root).edited, [rel]);
});
