# Draft laws from what keeps sending changes back (2.1.13)

## Why

Roadmap PR 6, from the ECC comparison: ECC learns "instincts" from session observations, kept
outside the repo with a confidence score. speclaw already records sharper signals in the repo —
every Cortex rework note and every blocking review finding stays in the archive — and its laws are
the reviewed, versioned, enforced form of a lesson. What was missing is the step from "the reviewer
caught this again" to "the team writes it down". In this repo alone the reviewer sent five changes
back for a missing `reports/api.md` in two weeks.

## What changes

`speclaw laws propose [--min-changes N] [--json] [--write]`:
- reads `lawbook/changes/archive/*/harness.json` rework notes and `reports/review.md` blocking
  findings (a re-review's "none. …fixed" is not a finding);
- classifies them with fixed patterns into seven defect classes (missing `api.md`, missing
  discipline report, red-first, spec drift, tests on real data, user-data loss, stub artifacts);
- proposes a law for each class that recurs in N or more distinct changes, with prose, a scope
  from the `src/` files those changes touched (from `reports/change.md`), and the evidence;
- `--write` drafts `lawbook/proposals/laws-<date>.md` with `status: draft` blocks. It never edits
  `docs/standards/` and never activates a law; a person moves a block into a standard.

On this repository it proposes three: `law~api-report~1` (5 changes), `law~spec-drift~1` (2),
`law~user-data-loss~1` (2).

## Impact

New `src/modules/lawbook/propose-laws.ts`; `laws propose` in `src/cli/commands/laws.ts` and help.
No MCP tool change (`lawbook_change` stays as is). No model, no network.
