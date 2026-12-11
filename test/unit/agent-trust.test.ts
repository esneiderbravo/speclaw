import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { tmpRepo, write } from "../helpers/env.js";
import { codexTrusted, copilotTrusted } from "../../src/shared/agent-trust.js";

// Covers: req~agent-trust-read-only~1
test("codexTrusted reads the project's trust_level from CODEX_HOME's config.toml", (t) => {
  const home = tmpRepo(t);
  const project = fs.realpathSync(tmpRepo(t));
  const env = { CODEX_HOME: home };
  assert.equal(codexTrusted(project, env), null, "no Codex config on this machine");

  write(
    home,
    "config.toml",
    'model = "gpt-5"\n\n[projects."/somewhere/else"]\ntrust_level = "trusted"\n',
  );
  assert.equal(codexTrusted(project, env), false);

  fs.appendFileSync(
    path.join(home, "config.toml"),
    `\n[projects.${JSON.stringify(project)}]\ntrust_level = "trusted"\n`,
  );
  assert.equal(codexTrusted(project, env), true);
});

// Covers: req~agent-trust-read-only~1
test("codexTrusted needs trusted, not any trust_level", (t) => {
  const home = tmpRepo(t);
  const project = fs.realpathSync(tmpRepo(t));
  write(home, "config.toml", `[projects.'${project}']\ntrust_level = "untrusted"\n`);
  assert.equal(codexTrusted(project, { CODEX_HOME: home }), false);
  write(home, "config.toml", `[projects.'${project}']\ntrust_level = 'trusted'\n`);
  assert.equal(codexTrusted(project, { CODEX_HOME: home }), true, "a TOML literal string");
});

// Covers: req~agent-trust-read-only~1
test("copilotTrusted accepts the folder or one above it in trustedFolders", (t) => {
  const home = tmpRepo(t);
  const project = fs.realpathSync(tmpRepo(t));
  const env = { HOME: home };
  assert.equal(copilotTrusted(project, env), null, "no Copilot config on this machine");

  write(home, ".copilot/config.json", JSON.stringify({ trustedFolders: ["/elsewhere"] }));
  assert.equal(copilotTrusted(project, env), false);

  write(home, ".copilot/config.json", JSON.stringify({ trustedFolders: [path.dirname(project)] }));
  assert.equal(copilotTrusted(project, env), true);

  // A sibling that merely shares a prefix is not an ancestor.
  write(home, ".copilot/config.json", JSON.stringify({ trustedFolders: [`${project}-other`] }));
  assert.equal(copilotTrusted(project, env), false);

  write(home, ".copilot/config.json", "{not json");
  assert.equal(copilotTrusted(project, env), null);
});
