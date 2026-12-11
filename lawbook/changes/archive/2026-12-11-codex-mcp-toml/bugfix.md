# Bugfix: codex-mcp-toml

**Level:** 2 · **Type:** bug · **Severity:** high

## 1. Observed symptom

In a throwaway repo after `speclaw init --agents codex`, Codex 0.171 (`codex exec`) answered
"Speclaw MCP tools called: none (`compass_explore` was unavailable)". `codex mcp list` showed
"No MCP servers configured yet." — while `speclaw doctor` reported `mcp · codex: reachable
(self-probe), 9 tools`. `scripts/bench/agent-discovery.mjs` reports Codex `missing`.

## 2. Minimal reproduction

`speclaw init --agents codex` in a git repo → `.codex/mcp.json` is written → `codex mcp list` in
that repo (even with the project trusted) lists no `speclaw`.

## 3. Root cause

`AGENTS` declares Codex with `mcpFile: ".codex/mcp.json"` (`src/shared/agents.ts:49`) and
`writeMcpConfig` (`src/shared/agents.ts:139`) only writes `mcpServers` JSON. Codex reads MCP
servers from TOML only — `[mcp_servers.<name>]` in `~/.codex/config.toml` or, for a trusted
project, `.codex/config.toml`. `doctor`'s `mcpCheckAsync` (`src/modules/foundation/doctor.ts:334`)
parsed the same JSON file and then probed speclaw's own server, so it could not see the agent
never reads that file.

## 4. Blast radius

`writeMcpConfig` → `configureAgent` → `init`, `agent add`, `update` (`refreshAgents`), and the
setup tool; `mcpCheckAsync` → `doctor`. 56 nodes, 9 modules; no MCP tool or public API change.
Other agents (`claude`, `cursor`, `windsurf`, `agents`) keep their JSON path unchanged.

## 5. Proposed fix

- `AgentDef.mcpFormat: "json" | "toml"`; Codex writes `.codex/config.toml` as TOML. The merge is
  textual and touches only `[mcp_servers.speclaw]` (`src/shared/mcp-toml.ts`): a missing table is
  appended, our stock table is re-pinned in place, any other shape (extra keys, a sub-table, an
  inline or dotted definition) is the user's and is kept. No TOML dependency.
- `AgentDef.legacyMcpFiles`: the `.codex/mcp.json` an older speclaw wrote is removed when it holds
  only speclaw's stock entry; anything else in it is the user's and stays.
- `doctor` reads the config through `readMcpConfig` (JSON or TOML) and warns when the agent will
  skip it: Codex until the project is trusted, GitHub Copilot CLI until the folder is in
  `trustedFolders` (`src/shared/agent-trust.ts`). Trust is only read — speclaw never writes the
  user's agent config.

Discarded: having `init` write trust into `~/.codex/config.toml` — that is the user's decision
and file. Discarded: a TOML parser dependency — speclaw edits one table it owns.

## 6. Regression test

- `test/unit/agents.test.ts` — "codex gets its MCP server as TOML in .codex/config.toml, the file
  Codex reads", "codex TOML merge keeps the user's settings and re-pins a stock entry", "a custom
  codex speclaw entry is left alone", "the stale .codex/mcp.json an older speclaw wrote is removed;
  a user's is kept" — all 4 failed before the fix.
- `test/integration/doctor.test.ts` — "doctor checks Codex's TOML entry and warns until the project
  is trusted" — failed before the fix (no `.codex/config.toml`).

## 7. Prevention

- New `agents` spec requirements (`req~codex-mcp-toml~1`, `req~agent-trust-read-only~1`).
- `scripts/bench/agent-discovery.mjs` (2.1.5) catches this class of bug for every installed agent
  CLI: it now reports Codex `needs-trust` and exits 0.
