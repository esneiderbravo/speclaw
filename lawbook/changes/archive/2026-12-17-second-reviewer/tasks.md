# Tasks — second-reviewer

## 0. Branch

- [x] 0.1 Create the branch `feat/second-reviewer`

## 1. Implementation

- [x] 1.1 `second-review.ts`: config/env reading, prompt with inline diff, run with timeout, verdict parsing, report with round, gate blocker, brief hint
- [x] 1.2 Harness: refuse leaving reviewing with PASS while the gate is unmet
- [x] 1.3 `speclaw cortex second-review <change> [--json]`; brief (CLI + MCP) names the reviewer; help
- [x] 1.4 `review-second.md` is not a discipline report

## 2. Verification

- [x] 2.1 Tests: `second-review.test.ts` (integration), e2e `second-review.test.ts`
- [x] 2.2 Run the quality gates and verify they pass
- [x] 2.3 Manual: claude, codex, cursor agent and copilot on a fixture with a planted bug
- [x] 2.4 Docs: `docs/cortex.md`, Cortex skill dispatch loop, CHANGELOG, help
- [x] 2.5 Write the discipline reports under reports/
- [x] 2.6 Archive the change within the same PR
