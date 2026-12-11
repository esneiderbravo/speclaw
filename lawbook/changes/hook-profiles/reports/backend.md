# backend report — hook-profiles

**Discipline:** backend · **Change:** hook-profiles · **Date:** 2026-12-11 · **Branch:** feat/hook-profiles · **cwd:** /Users/esneiderbravo/Projects/speclaw

## Gates and results

| Check | Command | Result |
|-------|---------|--------|
| Lint / format | `npm run check` | pass (exit 0) |
| Build | `npm run build` | pass (exit 0) |
| Affected tests | `speclaw affected-tests --file <hooks/check/hook-profile/doctor/laws>` (+ `hook-profile.test.ts`) | pass — 497/497, 0 failed, 0 skipped |

The full suite runs at the stop and in CI.

## Tests added / updated

- `test/unit/hook-profile.test.ts` (new): default standard; config profile + disabled + unknown
  id; env overrides; unknown profile keeps every hook on.
- `test/unit/hooks.test.ts`: `compileHooks` installs only enabled hooks; the read-nudge group
  stays while `stop:ship` is on and goes when both are off.
- `test/unit/check.test.ts`: a disabled `pre:laws` allows a `bloqueo` edit; under `minimal` the
  read nudge is silent and a passing `npm test` is still recorded as a green run.
- `test/unit/laws.test.ts`: `regexError` rejects nested quantifiers and overlong patterns, accepts
  ordinary ones.
- `test/integration/doctor.test.ts`: `cfg.hooks` ok `standard profile (default), 10/10 hooks`;
  warns with `pre:laws` off and `bloqueo` laws; warns on an unknown id.
- `test/e2e/cli.test.ts`: `ship-on-stop` with `SPECLAW_DISABLED_HOOKS=stop:ship` prints nothing;
  the same stop with the hook on reports.

All in `tmpRepo` dirs; env is passed explicitly or set per CLI child.

## Manual verification

Packed build in a throwaway repo, `speclaw init --agents claude` (sandboxed `HOME`): 9 hook
entries. `hooks: { profile: minimal }` + `speclaw update`: 6, no `speclaw_hint` group;
`speclaw doctor`: `✓ hooks  minimal profile (config), 6/10 hooks`. Back to `standard` + `update`:
9 again.

## Spec-scenario coverage

| Scenario (`specs/hooks/spec.md`) | Verified by |
|---|---|
| The minimal profile | unit "compileHooks installs only the enabled hooks"; manual install 9 → 6 |
| A hook turned off for one session | e2e "a disabled stop:ship hook does nothing, even while still installed" |
| Silencing the read nudge keeps the stop fast | unit "a silenced read nudge still records the green test run the stop reuses" |
| A typo in the settings | unit "an unknown profile name keeps every hook on…"; doctor "…warns on an unknown id" |
| A catastrophic pattern | unit "regexError refuses nested quantifiers and overlong patterns" |

## Pre-existing / unrelated failures

None.

## Pending manual steps

None.

## Verdict

PASS — profiles and disabled hooks work at install and at runtime; enforcement fails open.
