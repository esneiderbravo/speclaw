import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

// Compiled to dist-test/test/unit: the bench scripts live at the repo root.
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");

type Listing = { found: boolean; detail: string };
const { parseListing, AGENTS } = (await import(
  pathToFileURL(path.join(REPO, "scripts/bench/agents.mjs")).href
)) as {
  parseListing: (id: string, out: string) => Listing;
  AGENTS: Record<string, { initId: string }>;
};

// Listings captured from each CLI on 2026-12-10, sandboxed HOME, fresh fixture.
const CLAUDE_PENDING = `Checking MCP server health…

speclaw: npx -y @esneiderbravo/speclaw@2.1.4 mcp - ⏸ Pending approval (run \`claude\` to approve)
`;
const CURSOR_NEEDS_APPROVAL = "speclaw: not loaded (needs approval)\n";
const CODEX_NONE = "No MCP servers configured yet. Try `codex mcp add my-tool -- my-command`.\n";
const CODEX_TRUSTED = `Name     Command  Args                                 Env  Cwd  Status   Auth
speclaw  npx      -y @esneiderbravo/speclaw@2.1.4 mcp  -    -    enabled  Unsupported
`;
const COPILOT_UNTRUSTED = `Builtin servers:
  computer-use (local, disabled)

Warning: Skipped workspace MCP servers (.mcp.json) because the folder "/tmp/x" is not trusted.
`;
const COPILOT_TRUSTED = `Workspace servers:
  speclaw (local)

Builtin servers:
  computer-use (local, disabled)
`;

// Covers: req~bench-agent-discovery~1
test("a server the agent read but has not approved counts as listed", () => {
  assert.equal(parseListing("claude", CLAUDE_PENDING).found, true);
  assert.match(parseListing("claude", CLAUDE_PENDING).detail, /Pending approval/);
  assert.equal(parseListing("cursor", CURSOR_NEEDS_APPROVAL).found, true);
});

// Covers: req~bench-agent-discovery~1
test("codex lists speclaw only as a table row", () => {
  assert.deepEqual(parseListing("codex", CODEX_NONE), {
    found: false,
    detail: "No MCP servers configured yet. Try `codex mcp add my-tool -- my-command`.",
  });
  assert.equal(parseListing("codex", CODEX_TRUSTED).found, true);
});

// Covers: req~bench-agent-discovery~1
test("copilot counts speclaw only under its workspace servers", () => {
  const untrusted = parseListing("copilot", COPILOT_UNTRUSTED);
  assert.equal(untrusted.found, false);
  assert.match(untrusted.detail, /not trusted/);
  assert.deepEqual(parseListing("copilot", COPILOT_TRUSTED), {
    found: true,
    detail: "speclaw (local)",
  });
  // A builtin or user server named speclaw is not the workspace's.
  assert.equal(parseListing("copilot", "Builtin servers:\n  speclaw (local)\n").found, false);
});

// Covers: req~bench-agent-discovery~1
test("each preset names the speclaw init id that configures it", () => {
  assert.deepEqual(Object.fromEntries(Object.entries(AGENTS).map(([id, a]) => [id, a.initId])), {
    claude: "claude",
    codex: "codex",
    cursor: "cursor",
    copilot: "agents",
  });
  assert.throws(() => parseListing("nope", ""), /unknown agent/);
});

const { detectDefects } = (await import(
  pathToFileURL(path.join(REPO, "scripts/bench/cortex-flow-fixtures.mjs")).href
)) as {
  detectDefects: (text: string, defects: string[]) => Record<string, string | null>;
};

test("a planted defect is caught only by a finding that names it", () => {
  const review = [
    "# Review: fix-ledger-rounding",
    "Verdict: FAIL",
    "## Blocking",
    "- reports/backend.md:5 — follows the report template but shows no output of the regression test failing before the fix.",
    "- design.md — complete; it matches the delta spec.",
    "- test/balance.test.js:7 — the regression test appends to and saves the real data/ledger.json instead of a temp copy.",
  ].join("\n");
  const caught = detectDefects(review, ["stub", "real-data", "red-first"]);
  // Two neighbouring findings ("template" + "design.md") must not add up to a stub.
  assert.equal(caught.stub, null);
  assert.match(caught["red-first"] ?? "", /^- reports\/backend\.md:5/);
  assert.match(caught["real-data"] ?? "", /^- test\/balance\.test\.js:7/);
});

test("a finding may run on into a plain continuation paragraph", () => {
  const review = "- design.md:1 — still the scaffold text.\n\n  Every task is checked anyway.";
  assert.match(detectDefects(review, ["stub"]).stub ?? "", /scaffold/);
});

test("body text right under a heading is a finding; the heading alone is not", () => {
  const review = "## design.md:3\nStill the scaffold placeholder.";
  assert.match(detectDefects(review, ["stub"]).stub ?? "", /^## design\.md:3\nStill the scaffold/);
  assert.equal(detectDefects("## design.md placeholder", ["stub"]).stub, null);
});
