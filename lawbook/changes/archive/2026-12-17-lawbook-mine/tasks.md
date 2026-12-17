# Tasks — lawbook-mine

## 0. Branch

- [x] 0.1 Create the branch `feat/lawbook-mine`

## 1. Implementation

- [x] 1.1 `mine.ts`: contract symbols from the index (outside or test references), test titles by enclosing line, ranking and caps
- [x] 1.2 `renderMinedSpec`: placeholder marker, requirement per symbol with callers, scenario per test title
- [x] 1.3 `mineIntoChange` (refuses an existing capability) and `speclaw lawbook mine <path> [--capability C] [--change N] [--json]`, help

## 2. Verification

- [x] 2.1 Tests: `lawbook-mine.test.ts` (integration), e2e `lawbook-mine.test.ts`
- [x] 2.2 Run the quality gates and verify they pass
- [x] 2.3 Manual: mine this repo's modules (compass, shared, cli, one file); validate + sync refusal on a real draft
- [x] 2.4 Docs: CHANGELOG, help
- [x] 2.5 Write the discipline reports under reports/
- [x] 2.6 Archive the change within the same PR
