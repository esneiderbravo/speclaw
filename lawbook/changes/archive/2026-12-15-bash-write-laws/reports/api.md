# api report — bash-write-laws

**Discipline:** api · **Change:** bash-write-laws · **Date:** 2026-12-15 · **Branch:** fix/bash-write-laws · **cwd:** /Users/esneiderbravo/Projects/speclaw

## Contract

**Surface:** MCP tool `speclaw_check`, called by speclaw's `mcp_tool` hooks on Claude Code
`PreToolUse` — now for `Write|Edit|MultiEdit|NotebookEdit` **and `Bash`** (the latter only when a
`bloqueo` law exists and `pre:laws` is on). **Auth:** none — local stdio server started by the
agent.

| Call | Before | After |
|---|---|---|
| Edit/Write on a file a `bloqueo` law covers | `{ verdict: "deny", reason }` — Claude Code ignored it | same + `hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: reason }` |
| Bash that writes such a file | no hook | `deny` as above; reason `Blocked by <law> — this command writes \`<file>\`` |
| Bash that writes nothing protected, or only reads | no hook | `{ verdict: "allow", evaluated: [] }`, no `hookSpecificOutput` |
| Any allowed `PreToolUse` | no decision | no decision (first-edit context, when it applies, as `additionalContext` only) |
| `PostToolUse` / `Stop` / `InstructionsLoaded` | unchanged | unchanged |

**Guarantee:** the only permission decision speclaw ever returns is `deny`, and only on
`PreToolUse` for a `bloqueo` law. Never `allow`, never `ask`.

## How it was exercised

| Check | How | Result |
|---|---|---|
| Deny schema | `check.test.ts` "…speaks Claude Code's hook schema" — Write and Bash denies carry exactly `{ hookEventName, permissionDecision: "deny", permissionDecisionReason }`; an allow carries none | pass |
| Bash targets | `check.test.ts` — 10 writing commands denied, 6 reading/unrelated allowed; `bash-writes.test.ts` — every form and every documented gap | pass |
| Install | `hooks.test.ts` — `Bash` group with a `bloqueo` law, none without or with `pre:laws` off | pass |
| Live agent | Claude Code 2.1.292, `--permission-mode bypassPermissions`, throwaway repo, scaffolded `no-secrets-in-repo` law: create `.env` via Write / `echo >` / heredoc | **before:** `.env` written each time · **after:** all three blocked, the agent cites the law, `.env` absent |
| Server | `speclaw_check` over MCP stdio (`/tmp/speclaw-scripts/mcp-rtt.mjs`) | deny returned for `echo … > .env` |

**Isolation:** unit tests use `tmpRepo` (deleted after each test); live runs in throwaway repos under
`/tmp`; the `.env` files were fixture content, never real secrets.

## Gates

| Check | Command | Result |
|---|---|---|
| Lint / format | `npm run check` | see backend.md |
| Build | `npm run build` | see backend.md |

## Spec-scenario coverage

| Scenario | Verified by |
|---|---|
| A write through the Write tool | `check.test.ts` deny-schema test; live Write run blocked |
| A write through the shell | `check.test.ts` Bash test (redirect, heredoc, `cd … && sed -i`); live `echo >` and heredoc blocked |
| Reading is not writing | `check.test.ts` (`cat`, `grep`, `cp .env .env.bak` allowed); `bash-writes.test.ts` |

## Verdict

PASS — a `bloqueo` deny now actually stops the call, through edit tools and through the shell.
