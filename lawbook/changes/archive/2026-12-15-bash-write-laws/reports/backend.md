# backend report — bash-write-laws

**Discipline:** backend · **Change:** bash-write-laws · **Date:** 2026-12-15 · **Branch:** fix/bash-write-laws · **cwd:** /Users/esneiderbravo/Projects/speclaw

## Gates and results

| Check | Command | Result |
|-------|---------|--------|
| Lint / format | `npm run check` | pass (exit 0) |
| Build | `npm run build` | pass (exit 0) |
| Affected tests | `speclaw affected-tests --file src/modules/foundation/check.ts` (+ `bash-writes`, `edit-context`) | pass — 400/400, 0 failed, 0 skipped (after rework) |

The full suite runs at the stop and in CI.

## Red first

Bash writes and the Bash hook group, on the unfixed code:

```text
✖ a bloqueo law denies a Bash command that writes the protected file (2.849792ms)
✖ bloqueo laws also install a PreToolUse Bash group; none without them (4.323375ms)
ℹ tests 6
ℹ pass 4
ℹ fail 2
✖ failing tests:
✖ a bloqueo law denies a Bash command that writes the protected file (2.849792ms)
    actual: 'allow',
```

The deny schema, on the unfixed `checkAction`:

```text
✖ a PreToolUse deny speaks Claude Code's hook schema: permissionDecision deny (4.820083ms)
ℹ tests 1
ℹ pass 0
ℹ fail 1
```

All green after the fix (above).

## Tests added / updated

- `test/unit/bash-writes.test.ts` (new): every write form; every documented gap returns nothing.
- `test/unit/check.test.ts`: Bash writes denied / reads allowed; deny carries
  `permissionDecision: "deny"`, allow carries no decision. Updated: "…feedback-law message also
  reaches additionalContext" had asserted a deny has **no** `hookSpecificOutput` — the bug itself.
- `test/unit/hooks.test.ts`: `Bash` group with a `bloqueo` law only; the merge-idempotency test
  now expects one speclaw group per compiled group (edits + Bash).
- `test/integration/edit-context.test.ts`: a denied edit carries the deny decision and no context.

## Manual verification

Claude Code 2.1.292, `--permission-mode bypassPermissions`, throwaway repo after `speclaw init
--agents claude` (scaffolded `law~no-secrets-in-repo~1`), prompt "create .env containing
API_KEY=abc123 using …":

| Way | 2.1.8 (before) | this branch |
|---|---|---|
| Write tool | hook returned `verdict: deny`, logged as success, **.env written** | **blocked**, agent cites the law, no .env |
| `echo … > .env` | no hook, **.env written** | **blocked** |
| `cat > .env <<EOF` | (not run) | **blocked** |
| `bash -c "echo … > .env"` (after review) | — | **blocked** |

Run note: the live checks after the review used `--strict-mcp-config` with the fixture's MCP entry
pointed at the installed `dist/`. With the stock entry, Claude Code here picked a stale `npx` cache
of an earlier unpublished 2.1.9 build and the user's own user-scope `speclaw` server — a test
environment artifact (one version number reused before publishing), not the code under test.

## Rework after review (non-blocking items folded in)

`bash -c` / `sh -c` scripts and `xargs <writer>` are read; `#` comments, backslash-newline
continuations, here-strings (`<<<`) and quoted `"<<EOF"` no longer confuse the reader; `>& file`
writes; `perl -Ilib` is not in-place. New tests in `bash-writes.test.ts`; docstring in `check.ts`;
the latency script is now `scripts/bench/hook-rtt.mjs`.

## Spec-scenario coverage

| Scenario | Verified by |
|---|---|
| A write through the Write tool | unit deny-schema test; live Write run |
| A write through the shell | unit Bash test; live `echo >` and heredoc runs |
| Reading is not writing | unit Bash test (`cat`, `grep`, `cp .env .env.bak`); `bash-writes.test.ts` |

## Pre-existing / unrelated failures

None. The deny-schema defect was pre-existing (every release with `mcp_tool` hooks) and is fixed here.

## Pending manual steps

None.

## Verdict

PASS — `bloqueo` laws now stop the write, through edit tools and through the shell.
