# Review: stop-hook-cost (re-review after rework 1)
Verdict: PASS
## Blocking
- none. The finding from the previous review is resolved. src/modules/lawbook/ship.ts:222-224 now returns `full(\`no subset command fits ${where}\`)` when `outside > 0` and the kept plan has no command, so `at.command` is reached only when `outside === 0` (ship.ts:226). The new regression test is in test/integration/ship.test.ts:1016-1058. In it the api runner cannot take `src/sum.spec.ts` and the e2e package's script fails. The test asserts that the gates pass and that no gate command names `apps/e2e`. Red-first output is recorded in reports/backend.md:22-32 (`cd apps/e2e && npm test -- sum.spec.ts`, exit 3). The scenario was added at specs/ship/spec.md:250-253 and the task at tasks.md:11.
## Non-blocking
- test/integration/ship.test.ts — no test covers the branch where every affected test is outside (ship.ts:204-209). That branch runs no gate.
- lawbook/changes/stop-hook-cost/change.json:21 — `changeType` is `feature` but the original work fixed issues #81/#82. Red-first output exists only for the rework, not for the original fixes (tasks.md:7 says the tests failed before the fix but records no output).
- reports/backend.md:45-49 — the coverage table maps 3 of the ship scenarios. The cooldown scenarios (spec.md "Stop gates cool down when configured") and the compass test-flag scenarios are not mapped here, though they are tagged `Covers:` in tests.
- reports/backend.md:16 — the rework gate ran only the ship and test-script-packages files (48/48), not the full suite. The full suite runs at the stop and in CI.
- src/modules/compass/affected.ts:309 — the `(?:--workspace|-w)` pattern has no leading boundary. The unknown-name path returns null, so the impact is low.
- src/modules/compass/affected.ts:311 — a later `cd ../b` is not resolved against the previous `cd`, so that directory is dropped.
- src/modules/lawbook/ship.ts:107-113 — the `readShipConfig` docstring omits `tests` and `cooldownMinutes`.
- Rework edits are uncommitted on chore/archive-open-changes. Commit them before archive.
