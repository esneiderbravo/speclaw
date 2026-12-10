# Review: harness-stage-times
Verdict: PASS

Scope: PR #79 diff (`df7087d^1..df7087d`, exported to `.speclaw/review/harness-stage-times.merged.diff`).
Note: `compass_diff_context` for that rev returned "no changed files in scope", so the hunks were checked against current main directly.

## Blocking
- none

## Non-blocking
- src/modules/lawbook/ship.ts:974 — at level 1+, the `planning` stamp comes from `confirmedAt`, but no test asserts it. The level-0 timing test skips planning, and the level 1+ test (test/integration/ship.test.ts:76) only checks the stage and the empty review verdict. Add an assertion on the planning `at` at level 1+.
- src/modules/lawbook/ship.ts:916 — the reflog fallback in `branchStartMs` (expired reflog falls back to the oldest commit) has no test.
- src/modules/cortex/harness.ts — the new optional `at` is covered only through ship. No unit test in test/unit/harness.test.ts covers `at` alone or the fallback to now.
- src/modules/lawbook/ship.ts:1186 — the empty catch around the level 1+ backfill is intended and commented, but it hides harness write errors without a trace. A debug log would help.
- lawbook/changes/harness-stage-times/record.md:3 — says Level 1 (score 12), but change.json confirms level 2 (score 16) after the promotion. The generated record is out of date.
- lawbook/changes/harness-stage-times/reports/change.md — the single generated report is acceptable: one package, no API surface. The `at` arg is not exposed by the MCP tool (src/modules/cortex/register.ts:64) or the CLI (src/cli/commands/cortex.ts:45), so `api.md` is not owed.
- lawbook/changes/harness-stage-times/tasks.md:18 — 2.4 (archive) is still unchecked. This is expected: the archive is what this review unblocks.

## Checked, no finding
- Stub artifacts: proposal, tasks and the delta spec are real content. The new requirement "Ship times the harness stages from their evidence" has two scenarios. Every checked task matches code in the diff.
- Test isolation: the new test runs in `gitFixture(t)`. `recordCompassCall` writes under the temp root. No real checkout, store or network is touched.
- Weakened tests: the level 1+ assertion changed from `harness === null` to `stage === implementing` with a null review verdict. That matches the new spec and is not a weakening.
- Suppressed gates: none. No ts-ignore, no lint disables, no coverage change.
- Module cycles: the only new imports are cortex/types and shared/compass-calls. lawbook already imported cortex/harness, so no new module edge appears.
- Bug red-first: `changeType` is `feature`, so no red-first evidence is owed.
