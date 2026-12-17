# api report — second-reviewer

**Discipline:** api · **Change:** second-reviewer · **Date:** 2026-12-17 · **Branch:** feat/second-reviewer · **cwd:** /Users/esneiderbravo/Projects/speclaw

## Contracts

**CLI `speclaw cortex second-review <change> [--json]`** (also `--change <name>`). No auth, local.

| Case | stdout / stderr | Writes | exit |
|---|---|---|---|
| PASS | stderr `second reviewer (<env\|config>): <cmd> — up to <n> s`; stdout `✓ second review PASS in <s> s → <report>` | `reports/review-second.md`, `.speclaw/review/<change>.diff`, `.speclaw/review/<change>.second-prompt.md` | 0 |
| FAIL | `! second review FAIL in …` | same | 1 |
| no verdict: non-zero exit, timeout, no line that is only `Verdict: PASS\|FAIL` (the echoed template `Verdict: PASS \| FAIL` is none), or the reviewer changed the change's diff | `✗ second review gave no verdict (it changed the working tree \| timed out \| exit N) → <report>` | same; the report keeps the last 10 stderr lines, and says when the tree changed | 1 |
| `--json` | `{ verdict: "PASS"\|"FAIL"\|null, command, exitCode, timedOut, treeChanged, durationMs, round, reportPath }` | same | 0 on PASS, else 1 |
| not configured (or `SPECLAW_SECOND_REVIEWER=off`) | `no second reviewer — set SPECLAW_SECOND_REVIEWER … or cortex.secondReviewer …` | nothing | 1 |
| no active change | `no active change "<name>"` | nothing | 1 |

**What the command receives and how it runs.**
- **stdin:** the prompt.
- **Environment:** the caller's environment (agent CLIs need their auth), plus `SPECLAW_CHANGE`, `SPECLAW_REVIEW_PROMPT_FILE`, and `SPECLAW_REVIEW_DIFF_FILE` when a git base exists.
- **Working directory:** the project root.
- **Process group:** the command gets its own (POSIX), killed on timeout and once it exits; stdout gets 2 s to drain.

**Report format.**
- Line 1: `<!-- speclaw:second-review round=<n> verdict=<PASS|FAIL|none> -->`.
- Line 2: the command, its exit code and its duration.
- Then the reviewer's stdout.

**Config (`lawbook/config.yaml`, `cortex:` block).**
- `secondReviewer`: a string.
- `secondReviewerTimeoutSeconds`: a positive integer; the default is 600.
- `secondReviewerGate`: `true`; any other value is false.

`SPECLAW_SECOND_REVIEWER` takes precedence over `secondReviewer`. Setting it to `off` disables the command, but it never lifts the gate: the gate is read from the config alone.

**Harness (CLI `cortex advance`, MCP `cortex` action `advance`).**
- With the gate on, leaving `reviewing` with PASS throws `harness advance from reviewing refused: <reason>`.
- The reason is one of: there is no second review, the review is from another round, or it did not PASS.
- When no reviewer is configured, the reason says to set `SPECLAW_SECOND_REVIEWER` (or `cortex.secondReviewer`).
- `harness.json` is left untouched, and the CLI exits 1.

**Brief (CLI `cortex brief`, MCP `cortex` action `brief`) at `reviewing`.**
- When a reviewer is configured, the brief adds `review.secondReviewer: { run, command, source: "env"|"config", gate }`.
- Otherwise the field is omitted.
- The existing fields are unchanged.

## Gates and results

| Check | Command | Result |
|---|---|---|
| Lint / format | `npm run check` | pass (the same run as backend.md) |
| Contract tests | `node --test dist-test/test/integration/second-review.test.js dist-test/test/e2e/second-review.test.js` | pass — 7/7 |

## Spec scenarios

| Scenario | Contract evidence |
|---|---|
| A reviewer that finds the bug | e2e: FAIL → exit 1 and the exact JSON; four real CLIs (`e2e.md`) |
| Nothing configured | e2e: `off` → exit 1 with the message; the MCP brief omits `secondReviewer` |
| A reviewer that fails or hangs | integration: exit 3; a timeout that kills the grandchildren; an edited tree → `verdict: null` |
| The gate counts rounds | integration: a stale round, `off`, and no command are each refused |

## How it was exercised

- The e2e test runs the built CLI in a `tmpRepo` with fake reviewers.
- Integration tests cover the gate, the MCP brief (through `registerCortex`), and the tree check.
- Real CLIs were run in `/tmp` fixtures (`e2e.md`).
- No real data store was involved.

## Pre-existing failures

None.

## Pending manual steps

None.

## Verdict

PASS.
