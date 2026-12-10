# Review: lean-tools
Verdict: PASS
Re-review after rework 1. Scope: PR #78 (969bd01^1..969bd01) plus the new reports/api.md and the edits to tasks.md.
## Blocking
- none
  - First-review finding "reports/api.md missing": resolved. api.md:10-46 documents the contract,
    meeting spec-reports-disciplines §2: the nine-tool list, the 20 retired names, the removed
    `harness` action, the `cortex` brief `review` field, and the PostToolUseFailure hook with the
    new `speclaw_check` event. It also covers auth (none, local stdio), errors, and hook output
    and ordering. Its gates table has exact commands and counts (58/58 and 26/26). Isolation is
    covered: tmpRepo, InMemoryTransport, and a clean `git status`.
  - First-review finding "no spec-scenario coverage table": resolved. api.md:80-156 maps every
    scenario in the four delta specs; three rows are marked partial.
  - Spot-checked rows. Each named test exists at:
    - test/integration/tool-args.test.ts:121, :150, :167, :178
    - test/integration/ship.test.ts:398
    - test/unit/api-surface.test.ts:96
    - test/unit/package-entries.test.ts:23
    - test/unit/levels.test.ts:303
  - Spot-checked contract sources:
    - src/modules/foundation/hooks.ts:349
    - src/modules/foundation/register-core.ts:45
    - src/modules/foundation/check.ts:220
    - src/modules/foundation/test-nudge.ts:15 (1 h window)
  - tasks.md:12 now says the rate limit is persisted, which matches test/unit/test-nudge.test.ts:120.
    tasks.md:23 (task 2.5) is checked.
## Non-blocking
- api.md:59-60, 114: test/integration/ship.test.ts was not re-run, because a concurrent agent is
  editing it. The ship scenarios rest on the merge-time full suite in reports/change.md (1090/1090
  passed). Re-run that file once the concurrent edit lands.
- api.md:89, 126, 127: three scenarios are only partly covered:
  - "A stale skill": the test checks the scanner, not doctor's warning.
  - "A workspace root names no entry": no test checks that the Compass map omits `entry:`.
  - "Owed artifacts stop the gates": the test does not assert that proposal.md is owed at level 2.
  Each deserves a follow-up test, but none blocks the archive.
- reports/performance.md:96: a breaking removal shipped as minor version 2.1.0 (a semver note,
  already released).
- scripts/bench/cortex-flow.mjs: fakeAgent commits in process.cwd(). This is safe only because it
  always runs inside throwaway fixtures.
- tasks.md:24: task 2.6 (archive) is still open. Archive is now unblocked and syncs the delta specs.
