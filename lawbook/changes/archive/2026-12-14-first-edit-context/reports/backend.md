# backend report — first-edit-context

**Discipline:** backend · **Change:** first-edit-context · **Date:** 2026-12-14 · **Branch:** feat/first-edit-context · **cwd:** /Users/esneiderbravo/Projects/speclaw

## Gates and results

| Check | Command | Result |
|-------|---------|--------|
| Lint / format | `npm run check` | pass (exit 0) |
| Build | `npm run build` | pass (exit 0) |
| Affected tests | `speclaw affected-tests --file src/modules/foundation/hooks.ts` (+ `edit-context`, `hook-profile`, `check` tests) | pass — 387/387, 0 failed, 0 skipped |

The full suite runs at the stop and in CI.

## Tests added / updated

- `test/integration/edit-context.test.ts` (new, real index built in a `tmpRepo`): importers,
  called symbols with caller counts and direct tests for a shared module; `null` for an
  unreferenced and an unindexed file; through the `speclaw_check` handler — context on the first
  allowed edit only, no `permissionDecision`, nothing on the second edit, nothing for a denied edit,
  nothing with `pre:edit-context` disabled.
- `test/unit/hooks.test.ts`: zero-law compile and install now include the `PreToolUse` group;
  the malformed-glob test runs with `pre:edit-context` off.
- `test/integration/doctor.test.ts`: `11/11 hooks enabled`.

## Manual verification

Packed branch build in a throwaway repo, `speclaw init --agents claude`, real `claude -p`: on its
first edit of `src/pricing.js` the agent received
`speclaw · before editing src/pricing.js (Compass index): - imported by: src/cart.js - called from
other files: applyDiscount (1) - every covering test: …`; editing the test file added nothing.
A/B in `reports/performance.md`.

## Spec-scenario coverage

| Scenario (`specs/hooks/spec.md`) | Verified by |
|---|---|
| A shared module | integration "editContext lists a file's importers, called symbols and direct tests…"; "speclaw_check adds the context to the first allowed edit…"; manual run |
| The second edit of the same file | integration "…first allowed edit of a file only" (second call) |
| A denied edit | integration "a denied edit gets no context, and the hook can be turned off" |

## Pre-existing / unrelated failures

None. Found while measuring: edits made through Bash skip every Edit-matched hook (see
`performance.md`); out of this change's scope, recorded for the roadmap.

## Pending manual steps

None.

## Verdict

PASS — the first edit of a file carries its graph facts; nothing else changes.
