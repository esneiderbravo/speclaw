# Archive the open changes (2.1.4)

## Why

Four changes shipped in 2.1.0–2.1.3 (`lean-tools`, `harness-stage-times`,
`ship-on-base-branch`, `stop-hook-cost`) were merged without being archived: no review
verdict, two without a harness, and their delta specs never synced. Any later ship on the
same tree inherited them, and the canonical `ship` spec lagged the code.

## What changes

- A retroactive scoped review of each merged PR diff, recorded in each change's
  `reports/review.md` and harness.
- The `stop-hook-cost` review found a real defect: `scopedTestGate` fell back to the full
  affected selection — e2e packages included — when the in-script tests had no subset
  command. The gate now runs the project's own test script there (new scenario in the
  `ship` delta, red-first regression test).
- `lean-tools` gains the `api.md` its MCP contract change owed.
- All four are synced and archived, then this change.

## Impact

`src/modules/lawbook/ship.ts` (`scopedTestGate`, one branch) and `test/integration/ship.test.ts`.
Released as 2.1.4. No API or tool surface change.
