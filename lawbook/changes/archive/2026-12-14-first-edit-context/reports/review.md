# Review: first-edit-context
Verdict: PASS
## Blocking
- none. The rework 1 blocker (missing `reports/api.md`) is fixed. lawbook/changes/first-edit-context/reports/api.md:5-45 now documents:
  - the tool, event and auth (local stdio);
  - one row per result path: first edit, repeat, unindexed or unreferenced, deny, `pre:laws` off, hook off, error;
  - the guarantee that no `permissionDecision` / `permissionDecisionReason` is ever set;
  - ordering and keying (once per file per server process, keyed by project path + file);
  - how it was exercised (handler, compile, live `claude -p`, A/B) and how it stayed isolated;
  - gates and scenario coverage.
## Non-blocking
- src/modules/foundation/register-core.ts:629 — `hookEnabled` reads the hook settings a second time per `PreToolUse` call; `checkAction` already read them. The cost is small; it could reuse that read.
- src/modules/compass/edit-context.ts:455-456 — `FILE_NODE_KIND` and `SHOWN` are written into the SQL string. Both are constants, so there is no injection risk; bound parameters would match the rest of the query.
## Verified after rework 1
- src/modules/foundation/edit-context-hook.ts:41-46 — `additionalContext` now carries only the graph facts. `reason` is left unchanged, so no feedback-law citation is repeated alongside `post:laws`. No `permissionDecision` is set on any path.
- src/modules/foundation/check.ts:61-67 — the `hookSpecificOutput` docstring now covers `PreToolUse` and repeats the no-`permissionDecision` guarantee.
- lawbook/changes/first-edit-context/design.md:25 — states that a file new or unindexed at its first edit gets no context for the rest of that session.
- CHANGELOG.md:19 — the A/B difference is now stated as within the spread.
- test/integration/edit-context.test.ts:137-171 — new test: with `pre:laws` off and a `bloqueo` law in scope, the edit is allowed, the context arrives, and the law id is not in it.
- test/unit/hooks.test.ts:810-813 — new test: the `minimal` profile with zero laws compiles no `PreToolUse` group.
- Earlier checks still hold:
  - Paths outside the project match no indexed file, so no context is added. Windows separators are converted to `/`.
  - The `seen` key includes the project path, and `seen` is marked before the query.
  - The DB is closed in `finally` on every path.
  - The file node is excluded from symbols, and tests are split by `testGlobs`.
  - compass does not import foundation.
  - The delta spec keeps all of the canonical hooks spec.
  - Tests are isolated (`tmpRepo`, env cleared).
  - Only task 2.7 (archive) is open.
