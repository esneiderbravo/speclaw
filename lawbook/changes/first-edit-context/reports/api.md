# api report — first-edit-context

**Discipline:** api · **Change:** first-edit-context · **Date:** 2026-12-14 · **Branch:** feat/first-edit-context · **cwd:** /Users/esneiderbravo/Projects/speclaw

## Contract

**Surface:** MCP tool `speclaw_check`, called by speclaw's `mcp_tool` hook on Claude Code
`PreToolUse` for `Write|Edit|MultiEdit|NotebookEdit`. Input unchanged
(`projectPath`, `event`, `toolName`, `payload.tool_input.file_path`, …). **Auth:** none — local
stdio MCP server started by the agent; no network.

**Result** (JSON text): `{ verdict, evaluated, reason?, elapsedMs, diagnostic?, hookSpecificOutput? }`.
The change adds `hookSpecificOutput` on `PreToolUse` in one case:

| Path | `verdict` | `hookSpecificOutput` |
|---|---|---|
| First allowed edit of an indexed file something refers to, `pre:edit-context` on | `allow` | `{ hookEventName: "PreToolUse", additionalContext: "speclaw · before editing <file> (Compass index): …" }` — graph facts only, no law citation |
| Same file again in this session | `allow` | absent |
| New / unindexed file, or nothing refers to it | `allow` | absent |
| A `bloqueo` law matches (`pre:laws` on) | `deny`, `reason` cites the law — unchanged | absent |
| `pre:laws` off, `bloqueo` law in scope | `allow` | context as in row 1 when it applies |
| `pre:edit-context` off (config or `SPECLAW_DISABLED_HOOKS`) | as before this change | absent |
| Any error computing the context | `allow` (or the law verdict) | absent — fails silent |

**Guarantee:** `hookSpecificOutput` never carries `permissionDecision` or
`permissionDecisionReason` on any path — an explicit `allow` would auto-approve the edit and
bypass the agent's own permission flow. Claude Code reads `additionalContext` from a `PreToolUse`
hook without a decision (probed with a `command` hook, then with speclaw's `mcp_tool` hook).

**Ordering / consistency:** at most one context per file per MCP server process (one process per
agent session); keyed by project path + file, so one server serving several projects keeps them
apart. A file is marked before its query, so a failing query is never retried within the session.

## How it was exercised

| Check | How | Result |
|---|---|---|
| Handler contract | `test/integration/edit-context.test.ts` calls the registered `speclaw_check` handler (`captureTools(registerFoundation)`) | first edit: `allow` + `PreToolUse` `additionalContext`, `permissionDecision` undefined; second edit: none; unreferenced file: none; `bloqueo` law: `deny`, none; hook disabled: none; `pre:laws` off: `allow` + context without the law id — 4/4 tests pass |
| Compile | `test/unit/hooks.test.ts` | zero laws → `PreToolUse` group installed; `minimal` profile → none |
| Live agent | packed build, throwaway repo, `speclaw init --agents claude`, `claude -p` (2.1.292) | the agent quoted the note it received on its first edit of `src/pricing.js`; the edit went through its normal permission flow |
| A/B | 3 runs per arm, `reports/performance.md` | context on: 4 notes per run; off: 0 |

**Isolation:** the handler tests build a real index in a `tmpRepo` (deleted after each test) and
clear `SPECLAW_HOOK_PROFILE` / `SPECLAW_DISABLED_HOOKS`; the live runs used throwaway repos under
`/tmp`. No real data store is involved — the tool reads only the project's local `.speclaw/index.db`.

## Gates

| Check | Command | Result |
|---|---|---|
| Lint / format | `npm run check` | pass (exit 0) |
| Build | `npm run build` | pass (exit 0) |
| Contract tests | `node --test dist-test/test/integration/edit-context.test.js dist-test/test/unit/hooks.test.js dist-test/test/unit/check.test.js` | pass — 72/72 |

## Spec-scenario coverage

| Scenario (`specs/hooks/spec.md`) | Verified by |
|---|---|
| A shared module | handler test "…first allowed edit of a file only"; live `claude -p` run |
| The second edit of the same file | same test, second call |
| A denied edit | "a denied edit gets no context, and the hook can be turned off" |

## Pre-existing / unrelated failures

None.

## Pending manual steps

None.

## Verdict

PASS — the `PreToolUse` result gains context on first edits only and never a permission decision.
