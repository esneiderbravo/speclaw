# Tasks — first-edit-context

## 0. Branch

- [x] 0.1 Create the branch `feat/first-edit-context`

## 1. Implementation

- [x] 1.1 Probe: `PreToolUse` `additionalContext` reaches Claude Code without a permission decision (command hook, then `mcp_tool`)
- [x] 1.2 `compass/edit-context.ts`: importers, called symbols, direct tests from one indexed query; the note's format
- [x] 1.3 `pre:edit-context` hook id (standard only); `PreToolUse` group compiled for it; once-per-file set and handler wiring
- [x] 1.4 Update the hook tests that assumed no `PreToolUse` without `bloqueo` laws, and 11 hook ids

## 2. Verification

- [x] 2.1 Tests: `test/integration/edit-context.test.ts` (query, first edit only, deny, hook off)
- [x] 2.2 A/B with Claude Code: context on vs off, hidden acceptance tests, time and tokens
- [x] 2.3 Run the quality gates and verify they pass
- [x] 2.4 Manual verification: real Claude Code run receives the note on its first edit of `src/pricing.js`
- [x] 2.5 Docs: `docs/hooks.md`, CHANGELOG
- [x] 2.6 Write the discipline reports under reports/
- [ ] 2.7 Archive the change within the same PR
