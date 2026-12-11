# backend report — hook-profiles

**Discipline:** backend · **Change:** hook-profiles · **Date:** 2026-12-11 · **Branch:** feat/hook-profiles · **cwd:** /Users/esneiderbravo/Projects/speclaw

## Gates and results

| Check | Command | Result |
|-------|---------|--------|
| Lint / format | `npm run check` | pass (exit 0) |
| Build | `npm run build` | pass (exit 0) |
| Affected tests | `speclaw affected-tests --file <hooks/check/hook-profile/doctor/laws>` (+ `hook-profile.test.ts`) | pass — 501/501, 0 failed, 0 skipped (rework 1 re-run, with verify and e2e) |

The full suite runs at the stop and in CI.

## Tests added / updated

- `test/unit/hook-profile.test.ts` (new): default standard; config profile + disabled + unknown
  id; env overrides; unknown profile keeps every hook on; block-list `disabled:`; installed hooks
  follow the file, never the session's environment.
- `test/unit/hooks.test.ts`: `compileHooks` installs only enabled hooks; the read-nudge group
  stays while `stop:ship` is on and goes when both are off.
- `test/unit/check.test.ts`: a disabled `pre:laws` allows a `bloqueo` edit; under `minimal` the
  read nudge is silent and a passing `npm test` is still recorded as a green run.
- `test/unit/laws.test.ts`: `unsafeRegex` flags nested quantifiers and overlong patterns, accepts
  ordinary ones; `regexError` still checks syntax only.
- `test/integration/verify.test.ts`: a law with `^(src/+)+x` is skipped alone as
  `unsafe-pattern`; the three other laws are evaluated.
- `test/integration/doctor.test.ts`: `cfg.hooks` ok `standard profile (default), 10/10 hooks`;
  warns with `pre:laws` off and `bloqueo` laws; warns on an unknown id.
- `test/e2e/cli.test.ts`: `ship-on-stop` with `SPECLAW_DISABLED_HOOKS=stop:ship` prints nothing;
  the same stop with the hook on reports.

All in `tmpRepo` dirs; env is passed explicitly or set per CLI child.

## Manual verification

Packed build in a throwaway repo, `speclaw init --agents claude` (sandboxed `HOME`): 9 hook
entries. `hooks:` / `  profile: minimal` appended to `lawbook/config.yaml` + `speclaw update`: 6, no `speclaw_hint` group;
`speclaw doctor`: `✓ hooks  minimal profile (config), 6/10 hooks` (now printed as `6/10 hooks enabled`). Back to `standard` + `update`:
9 again.

## Rework 1 (review FAIL)

The reviewed version put the nested-quantifier check inside `regexError`, which the manifest
schema runs: one unsafe `deps`/`graph` pattern dropped the whole manifest and every law failed
open. Now `regexError` checks syntax only, `speclaw verify` skips just that law
(`unsafe-pattern`), and an exact count (`{2}`) is not flagged. Red first — the new test on the
reviewed `laws.ts`/`verify.ts`:

```text
✖ a manifest with an unsafe deps pattern still loads and blocks by its path laws (2.2595ms)
ℹ tests 1
ℹ pass 0
ℹ fail 1
✖ failing tests:
✖ a manifest with an unsafe deps pattern still loads and blocks by its path laws (2.2595ms)
```

Also: `disabled:` block lists; install ignores the environment and fails open; tests clear
`SPECLAW_HOOK_PROFILE` / `SPECLAW_DISABLED_HOOKS` (and `runCli` unsets them); the doctor cache
test rewrites with a different size; doctor says "hooks enabled"; the `testFailure` docstring is
back on its function.

## Spec-scenario coverage

| Scenario (`specs/hooks/spec.md`) | Verified by |
|---|---|
| The minimal profile | unit "compileHooks installs only the enabled hooks"; manual install 9 → 6 |
| A hook turned off for one session | e2e "a disabled stop:ship hook does nothing, even while still installed" |
| Silencing the read nudge keeps the stop fast | unit "a silenced read nudge still records the green test run the stop reuses" |
| A typo in the settings | unit "an unknown profile name keeps every hook on…"; doctor "…warns on an unknown id" |
| A catastrophic pattern | integration "a law with a catastrophic pattern is skipped alone; the rest still run"; unit "unsafeRegex flags…" |

## Pre-existing / unrelated failures

None.

## Pending manual steps

None.

## Verdict

PASS — profiles and disabled hooks work at install and at runtime; enforcement fails open.
