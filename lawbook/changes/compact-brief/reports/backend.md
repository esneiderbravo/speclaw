# backend report — compact-brief

**Discipline:** backend · **Change:** compact-brief · **Date:** 2026-12-15 · **Branch:** feat/compact-brief · **cwd:** /Users/esneiderbravo/Projects/speclaw

## Gates and results

| Check | Command | Result |
|-------|---------|--------|
| Lint / format | `npm run check` | pass (exit 0) |
| Build | `npm run build` | pass (exit 0) |
| Affected tests | `speclaw affected-tests --file src/modules/foundation/hooks.ts` (+ `session-resume`, `hook-profile`) | pass — 397/397, 0 failed (after rework) |

The full suite runs at the stop and in CI.

## Tests added / updated

- `test/e2e/session-resume.test.ts` (new, built CLI in a `tmpRepo` git repo): silent with no
  active change; after `lawbook draft coupons --level 2` + `cortex start coupons` it prints the
  change, `exploring (explorer)`, the next `brief` call and the level-2 artifacts owed; silent
  with `session:resume-brief` disabled in config and under `SPECLAW_HOOK_PROFILE=minimal`.
- `test/unit/hooks.test.ts`, `test/integration/hooks.test.ts`: two speclaw `SessionStart` groups
  (index refresh `startup|resume|clear|compact`, resume brief `compact|resume` keeping stdout,
  guarded on `lawbook/`); merges stay idempotent.
- `test/integration/doctor.test.ts`: `12/12 hooks enabled`.

## Rework 1 (review FAIL)

`api.md` was written in parallel with the review and is committed. Also: an unmeasured change (no
`change.json`) is reported as "level: not measured yet" instead of `confirmedLevel`'s default of
3; a malformed `change.json` says so; new e2e test for the open-questions line and for a broken
`harness.json` (exit 0, no Cortex line); `performance.md` states the large-repo bound.

## Manual verification

Packed 2.1.10 build in a fresh git repo, `speclaw init --agents claude`, `lawbook draft coupons
--level 2`, `cortex start coupons`; Claude Code 2.1.292:

- `claude -p "Say OK."` then `claude -p --resume <id> "…quote any speclaw · resuming lines…"` —
  the agent quoted the four-line brief verbatim; transcript: `SessionStart:resume` hook stdout =
  the brief.
- `claude -p --resume <id> "/compact"` — transcript: `SessionStart:compact` hook stdout = the
  brief (`1m in stage`).

## Spec-scenario coverage

| Scenario (`specs/hooks/spec.md`) | Verified by |
|---|---|
| A compacted session mid-change | e2e "session-resume tells where the active change stands"; live `/compact` and `--resume` |
| Nothing in flight | e2e (first assertion: silent with no change) |

## Pre-existing / unrelated failures

None.

## Pending manual steps

None.

## Verdict

PASS — a compacted or resumed session is told where the change stands.
