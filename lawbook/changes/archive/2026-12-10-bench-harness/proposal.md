# Reproducible cross-agent benchmarks (2.1.5)

## Why

- **speclaw claims to be agent-agnostic, but nothing checks it.** Testing 2.1.4 by hand in
  throwaway repos showed Claude Code, Cursor and Copilot reach speclaw's MCP tools while Codex
  never does — speclaw writes `.codex/mcp.json`, Codex reads TOML `[mcp_servers]`. `doctor`
  said "reachable" because it only probes the server itself, not whether the agent reads the
  file. Copilot also skips `.mcp.json` until the folder is trusted.
- **The perf bar needs a real baseline.** Every improvement owes a main-vs-branch
  `performance.md`; `cortex-flow.mjs` can run another build (`--speclaw-dist`) but building `main`
  and comparing is manual, and it only knows Claude Code's flags and output.

## What changes

1. `scripts/bench/agents.mjs` — one preset per agent CLI (claude, codex, cursor, copilot): how to
   find the binary, the `speclaw init` agent id, the model-free MCP listing command, how to
   trust a folder in a sandboxed home, and the headless run command wired to a given speclaw build.
2. `scripts/bench/agent-discovery.mjs` — model-free probe: per installed agent, a throwaway repo,
   `speclaw init` from a packed build, then the CLI's own MCP listing with an empty sandboxed
   `HOME`: `listed`, `needs-trust` (listed only once the folder is trusted), `missing`, or
   `no-cli`. Exits non-zero when an installed agent is `missing`. Seconds, no tokens.
3. `cortex-flow.mjs --agent <id>` uses the preset (the `BENCH_AGENT_*` env overrides stay), and
   records Compass calls from the fixture's `.speclaw/compass-calls.jsonl` — the same for any agent.
4. `cortex-flow.mjs --baseline <git-ref>` extracts the ref with `git archive` into a throwaway dir, builds it, and runs every
   mode against both builds, printing the two side by side.
5. Fix the review probe's defect detector, found on the first real cross-agent run: it matched a
   defect across two neighbouring findings but kept only the first as the excerpt, so a heading or
   an unrelated finding was "evidence", and a red-first finding next to a `design.md` remark
   counted as a caught `stub`. A finding is now one list item or paragraph (plus a plain
   continuation), never a heading. The detector moves to `cortex-flow-fixtures.mjs` so it can be
   unit-tested.

## Impact

Bench scripts and their docs only (`scripts/bench/`, `docs/benchmarks/`), plus a unit test for the
listing parsers and the defect detector. No runtime code, tool or CLI change. First real results are recorded in
`docs/benchmarks/agents.md`.
