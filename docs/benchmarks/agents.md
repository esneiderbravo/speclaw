# Agent discovery probe

**Script:** `scripts/bench/agent-discovery.mjs` (presets in `scripts/bench/agents.mjs`) ·
**Cost:** no model call, ~20 s for four agents.

speclaw says it works with any agent. This probe checks that claim the way a user meets it: does
each agent CLI installed here actually see speclaw's MCP server after `speclaw init`?
`speclaw doctor` cannot answer that — it starts the server itself, so it proves the server runs,
not that the agent reads the file `init` wrote.

## What it does

For each supported agent CLI found on the machine (Claude Code, Codex, Cursor, GitHub Copilot CLI):

1. A throwaway git repo gets the build under test installed as a user gets it: `npm i -D
   <tarball>` (the checkout, packed), then `speclaw init --agents <id>` and a commit.
2. The agent's own listing — `claude mcp list`, `codex mcp list`, `agent mcp list`,
   `copilot mcp list` — runs with `HOME` (and `CODEX_HOME`) pointed at an empty temp dir. The
   user's global servers and trust settings neither leak in nor get written.
3. When `speclaw` is not listed, the folder is trusted inside that sandbox only and the listing
   runs again.

| Status | Meaning |
|---|---|
| `listed` | The agent reads speclaw's config as `init` leaves it (approval prompts still count: the agent read the file). |
| `needs-trust` | Listed only once the folder is trusted — a step the user owes the agent. |
| `missing` | Not listed even trusted: speclaw does not wire this agent. The probe exits 1. |
| `no-cli` | The agent is not installed here. |

## Running it

```sh
npm run build
node scripts/bench/agent-discovery.mjs                       # every agent found
node scripts/bench/agent-discovery.mjs --agents codex,cursor # a subset
node scripts/bench/agent-discovery.mjs --speclaw-version 2.1.3   # a published build
```

Options: `--agents <ids>`, `--speclaw-tarball <file>` or `--speclaw-version <v>`, `--json`,
`--md`, `--keep`. The Codex CLI is found on `PATH` or inside `Codex.app`; `BENCH_<AGENT>_BIN`
overrides any of them.

## Results

### 2026-12-11 — speclaw 2.1.6 (checkout, Codex TOML fix)

| Agent | CLI version | init id | MCP config written | Status | Listing |
|---|---|---|---|---|---|
| Claude Code | 2.1.292 | `claude` | `.mcp.json` | **listed** | `speclaw: … - ⏸ Pending approval` |
| Codex | 0.171.0-alpha.13.2 | `codex` | `.codex/config.toml` | **needs-trust** | `speclaw npx -y @esneiderbravo/speclaw@… mcp … enabled` once trusted |
| Cursor | 2026.12.10 | `cursor` | `.cursor/mcp.json` | **listed** | `speclaw: not loaded (needs approval)` |
| GitHub Copilot CLI | 1.0.124 | `agents` | `.mcp.json` | **needs-trust** | `speclaw (local)` once trusted |

Exit 0. End to end, Codex with the `init`-generated `.codex/config.toml` and the project trusted
called `compass_explore`, `compass_find` and `compass_diff_context`. `speclaw doctor` now warns
while a Codex project or a Copilot folder is not trusted.

### 2026-12-10 — speclaw 2.1.4 (checkout), macOS 25.5, node 24.17

| Agent | CLI version | init id | MCP config written | Status | Listing |
|---|---|---|---|---|---|
| Claude Code | 2.1.292 | `claude` | `.mcp.json` | **listed** | `speclaw: … - ⏸ Pending approval` |
| Codex | 0.171.0-alpha.13.2 | `codex` | `.codex/mcp.json` | **missing** | `No MCP servers configured yet.` |
| Cursor | 2026.12.10 | `cursor` | `.cursor/mcp.json` | **listed** | `speclaw: not loaded (needs approval)` |
| GitHub Copilot CLI | 1.0.124 | `agents` | `.mcp.json` | **needs-trust** | `speclaw (local)` once trusted |

- **Codex** reads TOML `[mcp_servers.<name>]` (`~/.codex/config.toml`, or a trusted project's
  `.codex/config.toml`), never `.codex/mcp.json`. Given the server as TOML it calls
  `compass_explore` and `compass_diff_context`.
- **Copilot** skips a workspace `.mcp.json` until the folder is in `trustedFolders`
  (`~/.copilot/config.json`); `--allow-all-tools` trusts it for one run.
- **Antigravity** has no headless CLI, so the probe cannot list it; check it by hand.
