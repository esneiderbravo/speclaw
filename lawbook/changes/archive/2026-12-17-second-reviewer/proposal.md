# An optional second reviewer from another agent CLI (2.1.15)

## Why

Roadmap PR 8, the last from the ECC comparison: ECC asks a second model to review. In speclaw the
Cortex reviewer is the same agent (and model) that coordinated the work, so it shares its blind
spots. Every developer already has other agent CLIs — Codex, Cursor, Copilot, Claude — that can
read a diff. Using one as an independent reviewer costs nothing to build into speclaw beyond the
handoff, and must cost nothing to a project that does not want it.

## What changes

- `speclaw cortex second-review <change> [--json]` runs a shell command with the review prompt
  (the Cortex checklist, `tasks.md`, the diff inline) on stdin and in
  `$SPECLAW_REVIEW_PROMPT_FILE`, writes its stdout to `reports/review-second.md` with a header
  carrying the review round and the parsed verdict; exit 0 on PASS, 1 otherwise.
- The command comes from `SPECLAW_SECOND_REVIEWER` (per developer; `off` disables), else
  `cortex.secondReviewer` in `lawbook/config.yaml`; `secondReviewerTimeoutSeconds` (600).
- `cortex.secondReviewerGate: true` makes `advance` from reviewing with PASS refuse until the
  second review passed for the current round (reworks so far).
- The `reviewing` brief (CLI and MCP) carries `review.secondReviewer` when one is configured; the
  Cortex skill tells the coordinator to run it.
- `review-second.md` is not a discipline report.

## Impact

New `src/modules/cortex/second-review.ts`; `harness.ts` (gate), `cortex` CLI op and brief,
`register.ts` brief, `levels.ts` report count, help, docs, skill. Nothing runs unless configured
and called — no latency for anyone else.
