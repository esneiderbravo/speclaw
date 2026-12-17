# api report — install-lifecycle

**Discipline:** api · **Change:** install-lifecycle · **Date:** 2026-12-17 · **Branch:** feat/install-lifecycle · **cwd:** /Users/esneiderbravo/Projects/speclaw

## Contract

**`speclaw uninstall [--dry-run] [--yes]`** (new CLI command; no MCP tool). **Auth:** none —
local process in the project directory; it touches only that project.

| Invocation | Effect | stdout | exit |
|---|---|---|---|
| nothing of speclaw's present | none | `nothing of speclaw's to remove here` | 0 |
| `--dry-run` | none | `speclaw uninstall would:` + one line per step (`remove`/`edit`, path, why) + the kept project content | 0 |
| no flag, TTY | asks `Remove these?` (default No); No → nothing removed | the plan | 0 |
| no flag, no TTY | none | the plan + error on stderr: pass `--yes` or `--dry-run` | 1 |
| `--yes` | applies the plan | the plan + `removed speclaw from <dir> (<n> step(s))` | 0 |

Removed: speclaw's hooks (by `isSpeclawHook` identity), stock `speclaw` MCP entries (JSON;
Codex TOML table), links into `ai-specs/`, agent `ownedPaths`, `ai-specs/`, `.speclaw/`,
`speclaw.lock`, `# speclaw` `.gitignore` blocks; files and agent folders left empty. Never removed:
any other hook, MCP server, settings key, ignore line, a custom `speclaw` entry, `LAWS.md`,
`CLAUDE.md`, `AGENTS.md`, `docs/standards/`, `docs/compass.md`, `docs/cortex.md`, `lawbook/`,
`.github/CODEOWNERS` (listed as kept).

**`speclaw doctor`** — `cfg.mcp.claude` / `cfg.mcp.agents` gain a `warn` with detail `.mcp.json
configured, but another speclaw server may run instead` and remedy `claude mcp remove speclaw -s
<user|local>` when `~/.claude.json` registers `speclaw` at that scope. Reads only.

## How it was exercised

| Check | How | Result |
|---|---|---|
| Plan/apply | `test/integration/uninstall.test.ts` in `tmpRepo` | user config byte-identical; project content kept; idempotent |
| CLI contract | `test/e2e/uninstall.test.ts` (built CLI) | dry run no-op; no-TTY exit 1; `--yes` removes; second run reports nothing |
| Doctor | `doctor.test.ts` with a temp `HOME` and a planted `~/.claude.json` | warn + remedy |
| Live | temp repo (manual run in `backend.md`); doctor on this machine | as documented |

**Isolation:** every test in `tmpRepo` / temp `HOME`; the live doctor run only read the developer's
`~/.claude.json`.

## Spec-scenario coverage

See `backend.md` — every scenario of `specs/install/spec.md` is mapped there.

## Verdict

PASS — a documented, consent-gated command; doctor's new warning is read-only.
