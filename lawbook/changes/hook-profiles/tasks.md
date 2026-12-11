# Tasks — hook-profiles

## 0. Branch

- [x] 0.1 Create the branch `feat/hook-profiles`

## 1. Implementation

- [x] 1.1 `hook-profile.ts`: hook ids, `standard`/`minimal` profiles, settings from `lawbook/config.yaml` + env, fail-open `hookEnabled`, mtime/size cache
- [x] 1.2 `compileHooks` installs only enabled hooks; the read-nudge group stays while `stop:ship` needs its green-run records
- [x] 1.3 Runtime gates: `checkAction` (law events, nudges, failure nudge), doc hint in the MCP handler, `session-start` / `reindex-file` (hook mode) / `ship-on-stop` commands
- [x] 1.4 `doctor`: `cfg.hooks` shows profile, source, disabled ids; warns on unknown names and on `bloqueo` laws without `pre:laws`
- [x] 1.5 Hardening: test-run nudge reads the last 64 KB; `speclaw verify` skips a law whose pattern has a nested quantifier or is over 512 characters (`unsafe-pattern`), the manifest stays valid

## 2. Verification

- [x] 2.1 Tests: `hook-profile.test.ts` (new), `hooks.test.ts`, `check.test.ts`, `laws.test.ts`, `doctor.test.ts`, e2e `ship-on-stop` disabled
- [x] 2.2 Run the quality gates and verify they pass
- [x] 2.3 Manual verification: `speclaw init` in a throwaway repo with `profile: minimal`, inspect `.claude/settings.json`; `doctor`
- [x] 2.4 Performance: `checkAction` main vs branch (`reports/performance.md`)
- [x] 2.5 Docs: `docs/hooks.md`, README, CHANGELOG
- [x] 2.6 Write the discipline reports under reports/
- [ ] 2.7 Archive the change within the same PR
