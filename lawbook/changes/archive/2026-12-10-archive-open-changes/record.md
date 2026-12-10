# archive-open-changes

**Level:** 2 (proposed: 2, confirmed by: measured)
**Why:** 3 file(s), 3 module(s), 30 affected test(s), 80 blast node(s), no public API, no global file, hotspot=1.00 → score 17 → level 2 (cuts 5/16/25)

## What changes

Four changes merged and released without archiving (`lean-tools`, `harness-stage-times`,
`ship-on-base-branch`, `stop-hook-cost`) get a retroactive scoped review and are archived.
The `stop-hook-cost` review found that the stop's test gate fell back to the full affected
selection — e2e packages included — when the in-script tests had no subset command; it now
runs the project's own test script there. That rework, its scenario and red-first test live
in `stop-hook-cost`; `lean-tools` gains its owed `api.md`.

## Design

Design omitted: the code change is one branch in `scopedTestGate`, and the spec work is a
reconciliation — `sync` copies each delta over the canonical spec, so the four `ship` deltas
(each copied from the canonical spec of its day) are merged into one union carried by the last
two changes archived, `stop-hook-cost` and this one.

## Steps

- [x] Retroactive review of each change's merged PR diff (`reports/review.md` in each)
- [x] Fix the `scopedTestGate` fallback with a red-first regression test
- [x] Write the reports the reviews found missing
- [x] Archive the four changes

## Evidence

- `reports/backend.md` — gates (402/402) and the regression test

- `lawbook/changes/archive/2026-12-10-stop-hook-cost/reports/backend.md` — red-first output for the rework
