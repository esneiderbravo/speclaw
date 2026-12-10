# Tasks — archive-open-changes

## 0. Branch

- [x] 0.1 Create the branch `chore/archive-open-changes`

## 1. Implementation

- [x] 1.1 Open the missing harnesses and run a scoped review of each merged PR diff (#78, #79, #80, #84)
- [x] 1.2 Fix `scopedTestGate` so the gate never falls back to the out-of-script selection (stop-hook-cost rework 1)
- [x] 1.3 Write `lean-tools/reports/api.md` with the scenario coverage table

## 2. Verification

- [x] 2.1 Regression test `the test gate runs the test script, not the e2e package, …` — red before the fix, green after
- [x] 2.2 Run the quality gates and verify they pass
- [x] 2.3 Write the discipline reports under reports/
- [x] 2.4 Archive the changes within the same PR
