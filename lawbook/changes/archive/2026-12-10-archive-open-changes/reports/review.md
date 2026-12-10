# Review: archive-open-changes
Verdict: PASS
Re-review after rework 1. The only blocking item from the first review (no discipline report under reports/, tasks 2.2/2.3 checked without evidence) is resolved.
## Blocking
- none
## Non-blocking
- reports/backend.md:9-50 — has the required structure: header, gates table (`npm run check` and `npm run build` exit 0, affected tests 402/402 with 0 failed or skipped), red-first cited at `lawbook/changes/archive/2026-12-10-stop-hook-cost/reports/backend.md`, the added test, a scenario-coverage table, pre-existing failures (none), manual steps (none) and a verdict. It now backs tasks.md:16-17 (2.2, 2.3).
- reports/backend.md:15 — says "30 test files". `compass_diff_context` selects 29 test files plus one helper that the test script never runs. Cosmetic.
- reports/backend.md:34 — maps "every other scenario" to the archived changes' reports instead of listing each scenario. Acceptable because this change adds only one new scenario and copies the rest from the archived changes.
- record.md:3-4 — now Level 2 / score 17, which matches change.json. record.md:33 — the evidence path now points at the archived stop-hook-cost report.
- src/modules/lawbook/ship.ts:222-224 — committed fix confirmed. With no narrower command available, `scopedTestGate` returns `full(...)` (the project's own test script) instead of the selection that reaches apps/e2e.
- test/integration/ship.test.ts:1015-1058 — the regression test runs in an isolated `tmpRepo` and carries its `Covers:` tag. It never touches the real checkout.
- lawbook/specs/ship/spec.md — main's 20 requirements are kept and 6 are added (26). This is the union of all four archived ship deltas. This change's delta has the same blob as the canonical spec (1509615), so syncing it again changes nothing.
- lawbook/specs/{compass,cortex-review,tool-surface}/spec.md — only additions or new files. tool-arguments:9,27 changes wording only: it drops the retired `lawbook_archive` alias and the `harness` action, which matches tool-surface. No requirement was lost.
- change.json:28 — `changeType: "feature"` for a chore/fix reconciliation. Harmless, because the bug's red-first evidence lives in stop-hook-cost.
- CHANGELOG.md:9-16, package.json:3, package-lock.json:3,9 — all agree on 2.1.4.
- No suppressed gates (no ts-ignore, no lint disables, no coverage floor changes). No api.md is owed: no endpoint or tool contract changed.
