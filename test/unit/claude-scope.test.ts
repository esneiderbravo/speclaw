import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { tmpRepo, write } from "../helpers/env.js";
import { claudeShadowingSpeclaw } from "../../src/shared/claude-scope.js";
import { removeTomlServer } from "../../src/shared/mcp-toml.js";

// Covers: req~claude-scope-shadow~1
test("claudeShadowingSpeclaw finds a user- or local-scope speclaw server", (t) => {
  const home = tmpRepo(t);
  const project = fs.realpathSync(tmpRepo(t));
  const env = { HOME: home };
  assert.equal(claudeShadowingSpeclaw(project, env), null, "no ~/.claude.json");
  write(home, ".claude.json", JSON.stringify({ mcpServers: { other: { command: "x" } } }));
  assert.equal(claudeShadowingSpeclaw(project, env), null);
  write(
    home,
    ".claude.json",
    JSON.stringify({
      mcpServers: { speclaw: { command: "npx", args: ["-y", "@esneiderbravo/speclaw", "mcp"] } },
    }),
  );
  assert.deepEqual(claudeShadowingSpeclaw(project, env), {
    scope: "user",
    command: "npx",
    args: ["-y", "@esneiderbravo/speclaw", "mcp"],
  });
  write(
    home,
    ".claude.json",
    JSON.stringify({
      projects: { [project]: { mcpServers: { speclaw: { command: "node", args: ["x"] } } } },
    }),
  );
  assert.equal(claudeShadowingSpeclaw(project, env)?.scope, "local");
});

// Covers: req~uninstall~1
test("removeTomlServer takes out only speclaw's table", () => {
  const text =
    'model = "gpt-5"\n\n[mcp_servers.speclaw]\ncommand = "npx"\nargs = ["-y", "x", "mcp"]\n\n[mcp_servers.other]\ncommand = "o"\n';
  assert.equal(removeTomlServer(text), 'model = "gpt-5"\n\n[mcp_servers.other]\ncommand = "o"\n');
  assert.equal(removeTomlServer('model = "x"\n'), 'model = "x"\n');
});
