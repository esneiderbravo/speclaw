# Design — bench-harness

## Discovery is model-free and sandboxed

Each CLI lists its MCP servers without a model call: `claude mcp list`, `codex mcp list`,
`agent mcp list` (Cursor), `copilot mcp list`. They run with `HOME` (and `CODEX_HOME`) pointed at an
empty temp dir, so the user's own global servers — a user-scope `speclaw`, say — cannot make a
project config look discovered. A first-time user's state is what is measured: "pending approval"
(Claude) and "needs approval" (Cursor) count as listed, since the agent did read the file.

`needs-trust` is detected by a second listing after trusting the folder in the sandbox only:
Codex `[projects."<dir>"] trust_level = "trusted"` in the sandbox `config.toml`, Copilot
`trustedFolders` in the sandbox `.copilot/config.json`. The user's real config is never written.

The build under test is installed the way a user gets it: `npm pack` once, `npm i -D <tarball>` in
each fixture, then `speclaw init --agents <id>`. The generated config (`npx -y
@esneiderbravo/speclaw@<version> mcp`) resolves to the local install, so an unpublished version
works. `--speclaw-tarball` and `--speclaw-version` (registry) select another build.

## Presets, not a second runner

`agents.mjs` exports data plus pure parsers (`parseListing(id, stdout)` → `listed` / `absent` /
`needs-trust`). `cortex-flow.mjs` keeps its runner; `--agent` only fills the command, args and MCP
wiring it already took from `BENCH_AGENT_*`. Codex gets the build through `-c
mcp_servers.speclaw.*` overrides and Copilot through `--additional-mcp-config`, so a run measures
the agent with speclaw even where `init` does not wire it yet — discovery reports that separately.

## Baseline

`--baseline <ref>`: `git archive <ref>` extracted into a temp dir (the checkout's worktrees and refs
stay untouched), `npm ci && npm run build` there,
then each mode runs once per build in alternating order (ref, branch, ref, …) so drift in the
model service hits both. The summary prints both medians and the ratio. The extracted build is
removed at the end unless `--keep`.

Decision: alternate rather than run all-baseline-then-all-branch — a slow hour at the provider
would otherwise land on one side only.
