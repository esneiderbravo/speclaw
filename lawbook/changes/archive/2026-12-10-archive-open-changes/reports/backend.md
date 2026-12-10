# backend report — archive-open-changes

**Discipline:** backend · **Change:** archive-open-changes · **Date:** 2026-12-10 · **Branch:** chore/archive-open-changes · **cwd:** /Users/esneiderbravo/Projects/speclaw

Covers the one code change on this branch — `scopedTestGate` (`src/modules/lawbook/ship.ts`)
returns the project's own test script when the in-script tests have no subset command — and
the reconciliation of the canonical specs while archiving four changes.

## Gates and results

| Check | Command | Result |
|-------|---------|--------|
| Lint / format | `npm run check` | pass (exit 0) |
| Build | `npm run build` | pass (exit 0) |
| Affected tests | `speclaw affected-tests --file src/modules/lawbook/ship.ts` → `npm run pretest && node --test …` (30 test files) | pass — 402/402, 0 failed, 0 skipped |

The full suite runs at the stop and in CI.

## Red first

The regression test failed on the unfixed code — the gate ran `cd apps/e2e && npm test -- sum.spec.ts`
(exit 3), 0/1 passing. Full output: `lawbook/changes/archive/2026-12-10-stop-hook-cost/reports/backend.md`.

## Tests added / updated

- Added `test/integration/ship.test.ts` — "the test gate runs the test script, not the e2e
  package, when the in-script tests cannot be narrowed" (throwaway `tmpRepo`; never the checkout).

## Spec-scenario coverage

| Scenario (`specs/ship/spec.md`) | Verified by |
|---|---|
| In-script tests that no subset command fits (new) | `ship.test.ts` — "… when the in-script tests cannot be narrowed" |
| Every other scenario | unchanged; its tests are in the 402 above, mapped in each archived change's reports |

Spec reconciliation: `lawbook/specs/ship/spec.md` keeps main's 20 requirements and adds the 6
from the four changes (26); no requirement of `compass`, `tool-arguments`, `tool-surface` or
`cortex-review` was lost (`reports/review.md`).

## Pre-existing / unrelated failures

None.

## Pending manual steps

None.

## Verdict

PASS — gates green; the gate stays inside the test script on the no-subset path.
