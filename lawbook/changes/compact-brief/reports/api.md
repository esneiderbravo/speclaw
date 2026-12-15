# api report — compact-brief

**Discipline:** api · **Change:** compact-brief · **Date:** 2026-12-15 · **Branch:** feat/compact-brief · **cwd:** /Users/esneiderbravo/Projects/speclaw

## Contract

**Surface:** new CLI command `speclaw session-resume` and the Claude Code `SessionStart` hook that
runs it (matcher `compact|resume`, `type: "command"`, `timeout: 10`, hook id
`session:resume-brief`). No MCP tool changes. **Auth:** none — a local process the agent starts in
the project directory.

| Input | stdout (enters the agent's context) | exit |
|---|---|---|
| Active change with a Cortex harness | `speclaw · resuming the change \`<c>\` (state from lawbook/):` then `- Cortex: <status line>`, `- waiting on the human: …` (only with open questions), `- next: \`cortex\` action \`brief\` (change \`<c>\`) …`, `- level <n>: still owed — <paths>` or `nothing owed yet` | 0 |
| Active change without a harness | the first line and the `- level …` line | 0 |
| Active change not measured yet (no `change.json`) | the level line reads `- level: not measured yet (the Stop hook measures it from the diff)` | 0 |
| Malformed `change.json` | the level line reads `- level: unreadable change.json` | 0 |
| No `lawbook/`, no active change, or several with none matching the branch | nothing | 0 |
| `session:resume-brief` off (config or `SPECLAW_HOOK_PROFILE` / `SPECLAW_DISABLED_HOOKS`) | nothing | 0 |
| Any error | nothing | 0 |

**Guarantees:** read-only (no file is written); never a non-zero exit (a session must start); no
header, update notice or other text on stdout (excluded in `cli/index.ts` like the other hook
commands). The hook command guards on `[ -d lawbook ]` and resolves `node_modules/.bin/speclaw`,
then `PATH`, then offline `npx --no-install`; its merge identity is the `speclaw session-resume`
marker, so `update` replaces it in place.

## How it was exercised

| Check | How | Result |
|---|---|---|
| Command contract | `test/e2e/session-resume.test.ts` (built CLI, `tmpRepo` git repo) | silent with no change; full brief for a level-2 change with a harness; silent with the hook disabled in config and under `minimal` |
| Hook shape | `test/unit/hooks.test.ts`, `test/integration/hooks.test.ts` | `compact|resume` group, stdout kept, guarded on `lawbook/`; merges idempotent |
| Live agent | Claude Code 2.1.292, packed 2.1.10 in a fresh repo | `--resume`: the agent quoted the brief verbatim; `/compact`: `SessionStart:compact` stdout = the brief |

**Isolation:** e2e tests in `tmpRepo` dirs; live runs in a throwaway `/tmp` repo. No data store.

## Gates

See `backend.md` (check, build exit 0; affected tests green).

## Spec-scenario coverage

| Scenario | Verified by |
|---|---|
| A compacted session mid-change | e2e full-brief test; live `/compact` and `--resume` |
| Nothing in flight | e2e silent-with-no-change assertion |

## Verdict

PASS — the command prints the brief or nothing, exits 0, writes nothing.
