# Tasks — laws-propose

## 0. Branch

- [x] 0.1 Create the branch `feat/laws-propose`

## 1. Implementation

- [x] 1.1 `propose-laws.ts`: signals (rework notes, blocking findings; "none…" ignored), seven classes, distinct-change counting, scope from changed source, evidence
- [x] 1.2 `renderProposals`: draft `speclaw:law` blocks, evidence under its own heading
- [x] 1.3 `speclaw laws propose [--min-changes N] [--json] [--write]`, help

## 2. Verification

- [x] 2.1 Tests: `propose-laws.test.ts` (integration), e2e `laws-propose.test.ts`
- [x] 2.2 Run the quality gates and verify they pass
- [x] 2.3 Manual: run on this repo's archive (3 proposals); `--write` in a temp copy parses as 3 draft laws with clean prose
- [x] 2.4 Docs: CHANGELOG, help
- [x] 2.5 Write the discipline reports under reports/
- [ ] 2.6 Archive the change within the same PR
