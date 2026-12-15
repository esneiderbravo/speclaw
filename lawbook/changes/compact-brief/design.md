# Design — compact-brief

## Say again, do not save

ECC saves session state before compaction. speclaw's state already lives on disk, durable by
design: the harness (`harness.json`: stage, verdicts, rework, open questions), the tasks, the
artifacts a level owes. So the hook runs after, not before: `SessionStart` with matcher
`compact|resume` reads `lawbook/` and prints. No file to write, nothing to clean up, nothing stale
if the compaction never comes.

## One brief, assembled from what exists

`resumeBrief` (lawbook module — it already depends on cortex; the reverse would be a cycle):
`resolveActiveChange` → `readHarness` + `buildStatusSummary` (the same line `cortex status`
prints) → open questions → `confirmedLevel` + `pendingArtifacts` (paths only). Read-only — unlike
the doc hint, it never scaffolds, measures or records "told".

## Its own hook group

The index-refresh `SessionStart` hook discards stdout by design (it must never speak). The brief
must speak, so it is a separate group whose command keeps stdout — the same shape as the Stop
ship hook, guarded on `lawbook/` and resolving `node_modules/.bin/speclaw` first. Errors print
nothing; the session starts regardless.
