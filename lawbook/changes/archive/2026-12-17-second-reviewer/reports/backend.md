# backend report — second-reviewer

**Discipline:** backend · **Change:** second-reviewer · **Date:** 2026-12-17 · **Branch:** feat/second-reviewer · **cwd:** /Users/esneiderbravo/Projects/speclaw

## Gates and results

| Check | Command | Result |
|-------|---------|--------|
| Lint / format | `npm run check` | pass (exit 0) |
| Build | `npm run build` | pass (exit 0) |
| Related tests | harness, review-handoff, second-review (integration + e2e), cli, help, cortex-*, levels, engine, compass-gate, registers, lawbook-mine (16 files) | pass — 221/221, 0 failed |

The full suite runs at the stop and in CI.

## Tests added

- `test/integration/second-review.test.ts`:
  - env wins over `cortex.secondReviewer`, `off` disables, the key outside the `cortex:` block is ignored, a bad timeout falls back to 600, and the brief hint is absent or present to match;
  - `parseVerdict` reads the last verdict, with or without emphasis;
  - a fake reviewer CLI gets the prompt on stdin (diff + checklist) plus the prompt file, and PASS is written with `round=0`; `review-second.md` is not a discipline report;
  - exit 3 → no verdict, with stderr in the report; a 1 s timeout → `timedOut`, no verdict;
  - no reviewer → error naming `SPECLAW_SECOND_REVIEWER`; an unknown change → error;
  - gate: refused with no review, refused with a round-0 PASS after a rework, and allowed after a round-1 PASS.
- `test/e2e/second-review.test.ts`: CLI exit codes and JSON (see `api.md`).

## Spec scenarios

| Scenario | Verified by |
|---|---|
| A reviewer that finds the bug | manual run with four real CLIs (`e2e.md`); e2e FAIL → exit 1 |
| Nothing configured | integration (hint undefined, throws) + e2e exit 1 |
| A reviewer that fails or hangs | integration (exit 3, timeout) |
| The gate counts rounds | integration gate test |

## Latency

Nothing runs from the Stop hook or on `advance`. The gate and the `reviewing` brief read
`lawbook/config.yaml` once, and that is the only cost when nothing is configured.

## Pre-existing failures

None.

## Pending manual steps

None. Antigravity has no headless CLI, so it can't be used as a command.

## Verdict

PASS.

## After review round 0 (folded in)

The Cortex reviewer returned FAIL and the Codex second review, run with this same feature, returned FAIL. The fixes:

- **Gate (Cortex reviewer, blocking):** the gate is read from the config alone. Neither `SPECLAW_SECOND_REVIEWER=off` nor a missing command lifts it. When no reviewer is configured, the refusal says to set one.
- **Edits during review (Codex, blocking):** the diff is hashed before and after the run. A reviewer that edits the change gets no verdict, and the report says so.
- **MCP brief (Codex, blocking):** the MCP `cortex` brief now has a test that runs through `registerCortex`. The hint also shows `source`.
- **`api.md` (Codex, blocking):** the report now has the full structure.
- **Verdict parsing:** the verdict must be the whole line, so an echoed `Verdict: PASS | FAIL` template counts as no verdict.
- **Timeout:** the reviewer runs in its own process group. The group is killed on timeout and after the reviewer exits. A test checks that a grandchild started with `&` does not outlive the timeout.
- **Docs and tests:** docs cover the inherited environment, the trust model and the advisory header. The e2e "nothing configured" case sets `off`.
- **Not changed:** Codex also flagged task 2.6 as checked before archiving. That is the convention here, because the archive gate refuses any unchecked task.

Re-run with real CLIs after the change, on the fixture with the planted bug: `claude -p` FAIL in 18.8 s and `agent -p --trust` FAIL in 29.1 s, with `treeChanged: false` for both.

Tests: the second-review integration suite is now 6 tests and the e2e is 1; all 7 pass.

## After review round 1 (folded in)

- **Blocking:** the Cortex reviewer and the voided Codex run both showed that a parallel `reports/review.md` write voided the second verdict. The hash now leaves out the change's `reports/` and `harness.json`. A new test checks that a reviewer writing both of those still keeps PASS.
- **Ctrl-C:** SIGINT and SIGTERM on speclaw now kill the reviewer's process group first.
- **Exit code:** it falls back to the `close` event's code.
- **Docs:** the CLI surface lists `second-review`.
- **Read-only commands:** Codex pointed out that ignored files are not covered by the edit check. The documented commands are now each CLI's read-only mode, all four re-tested (`e2e.md`).
- **Tests:** second-review integration + e2e: 7/7 pass.

## Review round 2

- **Cortex reviewer: PASS.**
- **Codex second review: FAIL** (`codex exec -s read-only`, 83 s). This time its verdict counted even though the Cortex reviewer wrote `review.md` in parallel, which confirms the round-1 fix in the real flow. Its two findings are decisions, not defects:
  - **Ignored files (`.env`) are outside the edit check.** The control for those is the reviewer's own read-only mode, which is now the documented command for all four CLIs. Running the reviewer in an isolated worktree would break Copilot's folder trust and Cursor's, and would add seconds on large repos. The gate is off by default, so the second review is advisory. `docs/cortex.md` and `design.md` state this limit.
  - **Task 2.6 is checked before archive.** That is the repo convention, because the archive gate refuses any unchecked task.

Non-blocking items from the Cortex reviewer, not acted on:
- Quoted paths: `review.ts` runs git with `core.quotePath=false`.
- Report edits are no longer hashed: this is by design, since the reviewers' own files are excluded.
- Signal re-raise: the CLI has no other SIGINT handler.
