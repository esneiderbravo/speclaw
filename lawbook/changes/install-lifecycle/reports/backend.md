# backend report — install-lifecycle

**Discipline:** backend · **Change:** install-lifecycle · **Date:** 2026-12-17 · **Branch:** feat/install-lifecycle · **cwd:** /Users/esneiderbravo/Projects/speclaw

## Gates and results

| Check | Command | Result |
|-------|---------|--------|
| Lint / format | `npm run check` | pass (exit 0) |
| Build | `npm run build` | pass (exit 0) |
| Affected tests | `speclaw affected-tests --file src/shared/agents.ts` (+ uninstall, claude-scope, e2e uninstall, doctor) | pass — 477/477, 0 failed, 0 skipped |

The full suite runs at the stop and in CI.

## Tests added / updated

- `test/integration/uninstall.test.ts` (new): scaffold for Claude/Cursor/Codex over a project with
  the user's own `.gitignore` lines, Cursor MCP server, Codex `model`, Claude permissions and Stop
  hook → uninstall removes speclaw's wiring and local state, keeps every user setting byte-for-byte
  and the project content; a second plan is empty. A custom `speclaw` entry in `.mcp.json` stays;
  an agent folder left empty is removed.
- `test/unit/claude-scope.test.ts` (new): no file / other server / user scope / local scope;
  `removeTomlServer` removes only speclaw's table.
- `test/e2e/uninstall.test.ts` (new, built CLI): `--dry-run` prints the plan and changes nothing;
  without a TTY and `--yes` exits 1 and removes nothing; `--yes` removes; a second run has nothing.
- `test/integration/doctor.test.ts`: a user-scope `speclaw` makes `mcp · claude` warn with the
  `claude mcp remove speclaw -s user` remedy. The file now runs with a temp `HOME`, so a
  developer's own `~/.claude.json` cannot change what doctor reports in tests.

## Manual verification

- Temp repo with a user `.gitignore` (`node_modules/`, `dist/`) and a user Cursor MCP server;
  `speclaw init --agents claude,cursor,codex`; `uninstall --dry-run` listed 19 steps and the kept
  content; `uninstall` with no TTY → exit 1; `uninstall --yes` → removed; afterwards `.gitignore`
  was exactly `node_modules/\ndist/\n`, `.cursor/mcp.json` held only `mine`, `.claude/` and
  `.codex/` were gone, `LAWS.md`, `CLAUDE.md`, `AGENTS.md`, `docs/`, `lawbook/` stayed.
- `speclaw doctor --offline` in this checkout (read-only on the developer's `~/.claude.json`):
  `! mcp · claude  .mcp.json configured, but another speclaw server may run instead → … user-scope
  speclaw (npx -y @esneiderbravo/speclaw mcp) … claude mcp remove speclaw -s user`.

## Spec-scenario coverage

| Scenario (`specs/install/spec.md`) | Verified by |
|---|---|
| A project with the user's own config beside speclaw's | integration "uninstall removes speclaw's wiring and keeps…"; manual run |
| A look first | e2e (`--dry-run`); manual run |
| No terminal, no consent | e2e (exit 1, nothing removed); manual run |
| A custom speclaw entry | integration "uninstall leaves a custom speclaw entry alone…" |
| A user-scope speclaw | doctor integration test; manual doctor run |

## Pre-existing / unrelated failures

None.

## Pending manual steps

None.

## Verdict

PASS — speclaw comes out cleanly and leaves everything it did not write.
