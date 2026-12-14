# Review: first-edit-context
Verdict: FAIL
## Blocking
- lawbook/changes/first-edit-context/reports/ — `api.md` missing. `speclaw_check`'s response contract changes: on `PreToolUse` it now returns `hookSpecificOutput { hookEventName: "PreToolUse", additionalContext }` (src/modules/foundation/edit-context-hook.ts:563-567, register-core.ts:628-632), and Claude Code reads that output. Its safety depends on one property: no `permissionDecision` ever, because an explicit allow would auto-approve the edit. The spec-reports-disciplines rule section 2 makes `api.md` mandatory for a changed response contract, and `backend.md` does not substitute for it. Fix: add `reports/api.md` covering the tool and event, the result shape per path (allow on the first edit with context; allow on later edits, unindexed files or unreferenced files with no `hookSpecificOutput`; deny unchanged; `pre:edit-context` off; error fails silent), the guarantee that no `permissionDecision` is set, how it was exercised (the integration handler tests plus the real `claude -p` run), and how it stayed isolated (`tmpRepo`, throwaway repo).
## Non-blocking
- src/modules/foundation/check.ts:61-66 — the `hookSpecificOutput` docstring still says "for `PostToolUse` / `PostToolUseFailure` only". It is now also set on `PreToolUse` by `withFirstEditContext`. Update it in the same rework (documentation standard).
- src/modules/foundation/edit-context-hook.ts:562 — on a first edit, the `reason` from `PreToolUse` `feedback` laws is now added to `additionalContext`. Before this change it never reached the agent on `PreToolUse`. The same law citation can then reach the agent twice, here and again from `post:laws`. Harmless, but undocumented.
- src/modules/foundation/register-core.ts:629 — `hookEnabled` reads the hook settings a second time per `PreToolUse` call; `checkAction` already read them. The cost is small; it could reuse that read.
- src/modules/compass/edit-context.ts:455-456 — `FILE_NODE_KIND` and `SHOWN` are written into the SQL string. Both are constants, so there is no injection risk, but bound parameters would match the rest of the query.
- src/modules/foundation/edit-context-hook.ts:555 — `seen` is marked before the query, so a slow or failing query is never retried. A new or unindexed file is also marked, so it gets no context later in the session even after reindexing. This is by design ("once per file") but not stated in design.md.
- CHANGELOG.md:19-20 — "used fewer turns" comes from n=3 per arm, inside the spread. performance.md says so honestly ("cannot show a quality gain", time "inside the spread"); the CHANGELOG should carry the same caveat.
- test/integration/edit-context.test.ts — no test for `pre:laws` disabled with a `bloqueo` law and `pre:edit-context` on (expected: allow plus context, no deny). No unit test asserts that the `minimal` profile compiles no `PreToolUse` group without `bloqueo` + `pre:laws`. Reading the code, both behave correctly (check.ts `LAW_HOOK` gate, hooks.ts:602).
- Verified OK, no action needed:
  - No path sets `permissionDecision`; deny, error and off paths return `checkAction`'s result unchanged.
  - A path outside the project relativizes to `../…` and matches no indexed file, so the result is null. `toRelPosix` handles Windows separators.
  - The `seen` key includes `projectPath`, so one server can serve several projects.
  - The DB is closed in `finally` on every return path.
  - Symbols exclude the file node; tests are split by the configured `testGlobs`.
  - The `PreToolUse` early return skips nothing: `wantsDocHint` is `PostToolUse`-only.
  - compass does not import foundation.
  - The delta spec keeps all of the canonical hooks spec.
  - Tests use `tmpRepo` with the env cleared. The malformed-glob test change keeps its intent.
  - The only open task, 2.7 (archive), is legitimately open.
