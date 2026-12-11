# Review: hook-profiles
Verdict: PASS
## Blocking
- none
## Non-blocking
- src/modules/foundation/hook-profile.ts:103-127 `parseHooksBlock`: an inline flow mapping (`hooks: { profile: minimal }`) is still not parsed. It is silently ignored and doctor reports `standard profile (default)`. That fails open (safe), and the docs and CHANGELOG no longer show this form. Consider having doctor warn on a `hooks:` line it cannot parse.
- src/modules/foundation/verify.ts:86-89: a law skipped as `unsafe-pattern` is reported but does not fail `speclaw verify`, so CI can go green without checking that law. This is intended per spec `req~law-regex-safe~1`. Consider making `--strict` treat `unsafe-pattern` skips as errors.
- src/modules/foundation/laws.ts:235 `NESTED_QUANTIFIER` misses `(a+b?)+`, lazy `(a+?)+` and nested `((a+))+`. This is acceptable for a documented heuristic.
- lawbook/changes/hook-profiles/reports/backend.md:39: the manual-verification line still quotes the old doctor text `6/10 hooks`. The output is now `6/10 hooks enabled` (doctor.test.ts:137).
## Rework 1 verified
- Blocking 1 is fixed:
  - laws.ts:286-293: `regexError` checks syntax only again, so the manifest schema no longer rejects unsafe patterns.
  - laws.ts:245-277: `unsafeRegex` and `lawUnsafePattern` are separate functions.
  - verify.ts:86-89 skips only the unsafe law, with reason `unsafe-pattern` (verify-model.ts:32).
  - An exact count `{n}` is no longer flagged (laws.ts:235, where the quantifier needs a comma; laws.test.ts:248).
  - Red-first output is in reports/backend.md:50-57. Tests: check.test.ts:591-607 (the manifest still loads and the `bloqueo` law denies), verify.test.ts:165 (the unsafe law is skipped alone), laws.test.ts:236-251.
- Blocking 2 is fixed: spec.md:36-41 (skip in verify, the manifest stays valid), proposal item 5, design "Hardening", CHANGELOG and tasks 1.5 all match now.
- Earlier non-blocking items are fixed:
  - Block lists for `disabled:` are parsed (hook-profile.ts:114-120, tested at hook-profile.test.ts:74).
  - Install ignores the environment and fails open to all hooks: `installedHookIds` (hook-profile.ts:199-205), used at hooks.ts:509 and tested at hook-profile.test.ts:91.
  - Tests clear `SPECLAW_*` (check.test.ts:23-24, doctor.test.ts:12-13), and `runCli` unsets them (test/helpers/cli.ts:47-48).
  - The doctor cache test now rewrites config.yaml with a different size (doctor.test.ts:161).
  - The `testFailure` docstring is restored.
- Checked again, still correct:
  - The fail-open paths still hold. `enabledHooks` and `hookEnabled` catch errors and turn every hook on, and unknown names are ignored.
  - The `LAW_HOOK` event mapping and the failure-nudge gating are unchanged.
  - The green run is recorded even when the nudge is silenced.
- Reports and gates: backend.md and performance.md are present. No MCP or CLI contract changed, so api.md is not owed. No suppressed gates were found. Task 2.7 (archive) is correctly left open until the review and test verdicts.
