# backend report — stop-hook-cost (rework 1)

**Discipline:** backend · **Change:** stop-hook-cost · **Date:** 2026-12-10 · **Branch:** chore/archive-open-changes · **cwd:** /Users/esneiderbravo/Projects/speclaw

Rework of the retroactive review FAIL (`reports/review.md`): `scopedTestGate`
(`src/modules/lawbook/ship.ts`) fell back to the full affected selection — the e2e package
included — when the tests inside the test script had no subset command. It now returns the
project's own test script (`full(...)`) in that case.

## Gates and results

| Check | Command | Result |
|-------|---------|--------|
| Lint / format | `npm run check` | pass (exit 0) |
| Build | `npm run build` | pass (exit 0) |
| Ship + scope tests | `npm run pretest && node --test dist-test/test/integration/ship.test.js dist-test/test/unit/test-script-packages.test.js` | pass — 48/48, 0 failed |

The full suite runs at the stop and in CI.

## Red first

The regression test, run on the unfixed `scopedTestGate` (same branch, before the edit):

```text
✖ the test gate runs the test script, not the e2e package, when the in-script tests cannot be narrowed (674.074125ms)
ℹ tests 1
ℹ pass 0
ℹ fail 1
  AssertionError [ERR_ASSERTION]: [
      "command": "cd apps/e2e && npm test -- sum.spec.ts",
      ... boom ... npm error code 3
```

After the fix: the same test and the existing `the test gate never reaches a package the
project's test script does not run` pass (2/2).

## Tests added / updated

- Added `test/integration/ship.test.ts` — "the test gate runs the test script, not the e2e
  package, when the in-script tests cannot be narrowed" (`// Covers: req~test-gate-stays-in-test-script~1`).
  Throwaway `tmpRepo`; the e2e package's test script exits 3, so reaching it fails the gate.

## Spec-scenario coverage

| Scenario (`specs/ship/spec.md`) | Verified by |
|---|---|
| An e2e workspace the test script never runs | `ship.test.ts` — "the test gate never reaches a package the project's test script does not run" |
| In-script tests that no subset command fits (new) | `ship.test.ts` — "… when the in-script tests cannot be narrowed" (red → green above) |
| A script that names no package | `test/unit/test-script-packages.test.ts` |

## Pre-existing / unrelated failures

None.

## Pending manual steps

None.

## Verdict

PASS — the gate no longer reaches packages outside the test script on the no-subset path.
