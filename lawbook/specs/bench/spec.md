# bench

Benchmarks and probes that check speclaw against real agent CLIs. They run in throwaway
directories, never in the checkout, and never write the user's own agent configuration.

### Requirement: Discovery probe per agent `req~bench-agent-discovery~1`

Needs: utest

WHEN the discovery probe runs, the system SHALL, for each supported agent CLI found on the machine, install the build under test into a fresh throwaway repo, run `speclaw init` for that agent, and list the agent's MCP servers with its own command under an empty sandboxed home, reporting `listed`, `needs-trust`, `missing` or `no-cli`.

#### Scenario: An agent that reads speclaw's config
- Given Cursor is installed
- When the probe runs
- Then Cursor's own listing names `speclaw` and the probe reports `listed`

#### Scenario: An agent that needs the folder trusted
- Given Copilot skips the workspace `.mcp.json` of an untrusted folder
- When the probe lists again with the folder trusted in the sandboxed home only
- Then the probe reports `needs-trust`

#### Scenario: An agent that never sees speclaw
- Given an agent whose listing lacks `speclaw` even with the folder trusted
- When the probe runs
- Then it reports `missing` and exits non-zero

### Requirement: The probe never touches the user's agent config

WHILE the discovery probe lists or trusts, the system SHALL run every agent CLI with `HOME` (and `CODEX_HOME`) set to a temp directory, so neither the user's global MCP servers nor their trust settings affect or receive the result.

#### Scenario: A user-scope speclaw server
- Given the user has `speclaw` registered at user scope in Claude Code
- When the probe lists Claude's servers for a fixture
- Then only the fixture's project config is seen

### Requirement: Benchmarks run any supported agent

WHEN `cortex-flow.mjs` runs with `--agent <id>`, the system SHALL use that agent's headless command, wire its MCP to the build under test, and count Compass calls from the fixture's `.speclaw/compass-calls.jsonl`; `BENCH_AGENT_*` variables still override the preset.

#### Scenario: Codex under the benchmark
- Given `--agent codex`
- When a Cortex mode runs
- Then Codex reaches the build under test through `-c mcp_servers.speclaw.*` and the run records its Compass calls

### Requirement: Main versus branch in one run

WHEN `cortex-flow.mjs` runs with `--baseline <ref>`, the system SHALL extract that ref with `git archive` into a throwaway directory, build it there without touching the checkout's worktrees or refs, run each mode against both builds in alternating order, and report both medians and their ratio.

#### Scenario: A performance report for a change
- Given `--baseline main --runs 3`
- When the benchmark finishes
- Then the summary shows main and the branch side by side for every mode
