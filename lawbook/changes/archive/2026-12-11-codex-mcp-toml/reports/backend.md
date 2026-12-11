# backend report — codex-mcp-toml

**Discipline:** backend · **Change:** codex-mcp-toml · **Date:** 2026-12-11 · **Branch:** fix/codex-mcp-toml · **cwd:** /Users/esneiderbravo/Projects/speclaw

## Gates and results

| Check | Command | Result |
|-------|---------|--------|
| Lint / format | `npm run check` | pass (exit 0) |
| Build | `npm run build` | pass (exit 0) |
| Affected tests | `speclaw affected-tests --file src/shared/agents.ts …` (+ `test/unit/agent-trust.test.ts`) | pass — 454/454, 0 failed, 0 skipped |
| Discovery probe | `node scripts/bench/agent-discovery.mjs` | exit 0 — Claude listed, Cursor listed, Codex **needs-trust** (was **missing**), Copilot needs-trust |

The full suite runs at the stop and in CI.

## Red first

`test/unit/agents.test.ts` on the unfixed code:

```text
✖ codex gets its MCP server as TOML in .codex/config.toml, the file Codex reads (2.637125ms)
✖ codex TOML merge keeps the user's settings and re-pins a stock entry (2.6845ms)
✖ a custom codex speclaw entry is left alone (7.24475ms)
✖ the stale .codex/mcp.json an older speclaw wrote is removed; a user's is kept (2.59525ms)
ℹ tests 20
ℹ pass 16
ℹ fail 4
```

`test/integration/doctor.test.ts` — "doctor checks Codex's TOML entry and warns until the project is
trusted", with `src/shared/agents.ts` and `doctor.ts` stashed:

```text
ℹ tests 1
ℹ pass 0
ℹ fail 1
  AssertionError [ERR_ASSERTION]: The expression evaluated to a falsy value:
    actual: false,      ← .codex/config.toml was never written
```

After the fix: all green (above).

### Rework 1 (review FAIL: a re-pin deleted the user's comment lines)

The three new tests on the reviewed `mcp-toml.ts` (committed version), then green with the rework:

```text
✖ re-pinning the codex table keeps comments, blank lines and CRLF line endings (5.818625ms)
✖ speclaw spelled another way in codex TOML is the user's, never a second table (3.379875ms)
✖ a speclaw key inside another table does not block registering the codex server (3.089875ms)
ℹ tests 3
ℹ pass 0
ℹ fail 3
```

## Tests added / updated

- `test/unit/agents.test.ts` — 7 Codex tests (rework 1: comments/blank lines/CRLF survive a re-pin; quoted, inline and dotted `speclaw` are the user's; a `speclaw` key in another table does not block) (TOML written, merge keeps the user's file and
  re-pins, custom entry kept, legacy `.codex/mcp.json` removed only when it is speclaw's alone).
- `test/unit/agent-trust.test.ts` (new) — Codex `trust_level` (quoted/literal keys, realpath,
  "untrusted" ≠ trusted), Copilot `trustedFolders` (ancestor yes, prefix sibling no, bad JSON → null).
- `test/integration/doctor.test.ts` — Codex warn while untrusted, ok once trusted (temp `CODEX_HOME`).

All run in `tmpRepo` dirs; trust tests pass an explicit env, the doctor test points `CODEX_HOME` at
a temp dir and restores it.

## Manual verification

Codex 0.171 (`gpt-5.6-terra`) in a throwaway repo after `speclaw init --agents codex` (packed 2.1.5
branch build): `.codex/config.toml` holds the pinned table. Untrusted, Codex warns "Untrusted
project-local configuration is disabled" and uses no speclaw tool. With the project trusted in a
temporary `CODEX_HOME` (auth symlinked, removed after; the user's `~/.codex/config.toml` untouched),
it called `compass_explore`, `compass_find`, `compass_diff_context`; `npm test` 2/2.

## Spec-scenario coverage

| Scenario (`specs/agents/spec.md`) | Verified by |
|---|---|
| A fresh Codex setup | unit "codex gets its MCP server as TOML in .codex/config.toml, the file Codex reads" |
| The user's Codex settings | unit "codex TOML merge keeps the user's settings and re-pins a stock entry" |
| A custom speclaw entry | unit "a custom codex speclaw entry is left alone" |
| An untrusted Codex project | integration "doctor checks Codex's TOML entry and warns until the project is trusted" |
| A trusted Copilot folder | unit "copilotTrusted accepts the folder or one above it in trustedFolders" |

## Pre-existing / unrelated failures

None.

## Pending manual steps

None.

## Verdict

PASS — Codex reads speclaw's server from `.codex/config.toml`; doctor names the trust step.
