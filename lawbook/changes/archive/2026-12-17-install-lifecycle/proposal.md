# Install lifecycle: uninstall, and the speclaw you did not install (2.1.11)

## Why

Roadmap PR 5, from the ECC comparison (its installer has dry-run, an ownership manifest,
doctor/repair/uninstall). speclaw wires itself into a project in many places — agent links, MCP
entries in four config formats, hooks merged into the user's settings, `.gitignore` blocks,
local state — and offered no way to take it back out. Removing it by hand risks deleting the
user's own hooks or MCP servers, or the team's standards and specs.

Testing 2.1.9 also showed a speclaw the user did not install for the project winning over it: a
user-scope `speclaw` in Claude Code ran instead of the project's pinned server, so the hooks came
from another version. Nothing told the user.

## What changes

1. `speclaw uninstall [--dry-run] [--yes]`: computes a plan, then removes speclaw's hooks and
   stock MCP entries (JSON and Codex TOML), the agent links, `ai-specs/`, `.speclaw/`,
   `speclaw.lock` and its `.gitignore` blocks. A user's hooks, servers, settings and ignore lines,
   and a custom `speclaw` entry, are never touched; files left empty and agent folders left empty
   are removed. The project's content — `LAWS.md`, `CLAUDE.md`, `AGENTS.md`, `docs/standards/`,
   `lawbook/`, `CODEOWNERS` — is kept and listed. `--dry-run` prints the plan; without `--yes` it
   asks, and refuses when it cannot ask.
2. `speclaw doctor` warns when Claude Code has a user- or local-scope `speclaw` that may run
   instead of the project's pinned one, with the exact `claude mcp remove` command. Read only.

Out of scope, for a later change: `init`/`update --dry-run` (it touches every scaffold step) and
holding back repo-authored rules until trusted (`speclaw.lock` already guards rule-file drift; it
needs its own analysis).

## Impact

New: `src/modules/foundation/uninstall.ts`, `src/cli/commands/uninstall.ts`,
`src/shared/claude-scope.ts`. Changed: `mcp-toml.ts` (`removeTomlServer`), `agents.ts`
(`isStockMcpEntry` exported), `doctor.ts`, CLI dispatch and help.
