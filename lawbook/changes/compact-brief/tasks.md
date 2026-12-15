# Tasks — compact-brief

## 0. Branch

- [x] 0.1 Create the branch `feat/compact-brief`

## 1. Implementation

- [x] 1.1 `lawbook/resume.ts`: the read-only brief for the active change
- [x] 1.2 `speclaw session-resume` command (help, dispatch, silent on error and when off)
- [x] 1.3 `session:resume-brief` hook id; `SessionStart` `compact|resume` group that keeps stdout
- [x] 1.4 Update the hook tests that expected one `SessionStart` group and 11 hooks

## 2. Verification

- [x] 2.1 Tests: `test/e2e/session-resume.test.ts`; hook compile/install tests
- [x] 2.2 Run the quality gates and verify they pass
- [x] 2.3 Manual verification: real Claude Code — resumed session and `/compact` both receive the brief
- [x] 2.4 Docs: `docs/hooks.md`, CHANGELOG
- [x] 2.5 Write the discipline reports under reports/
- [ ] 2.6 Archive the change within the same PR
