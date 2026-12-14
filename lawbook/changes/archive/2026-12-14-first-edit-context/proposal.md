# Compass context before the first edit of a file (2.1.8)

## Why

Roadmap PR 3, from the ECC comparison. ECC's GateGuard denies an agent's first edit of each file
until it lists the file's importers, affected symbols and data shapes — an A/B they report at +2.25
quality points, paid for with an extra turn per file. speclaw already has those facts in the
Compass index, so it can hand them over instead of demanding them: no denial, no extra turn.

## What changes

1. New hook id `pre:edit-context` (in `standard`, not in `minimal`). The `PreToolUse` group for
   edits is installed when it is on, even with no `bloqueo` law; one `speclaw_check` call serves
   both the laws and the context.
2. On the first allowed edit of an indexed file in a session, `speclaw_check` adds
   `additionalContext` — with no permission decision — of at most five lines: the files that
   import it, the symbols other files call (with caller counts), the tests that import it
   directly, and where to get the full covering-test set (`speclaw affected-tests --file`).
3. Nothing for a later edit of the same file (one set per MCP server, i.e. per session), a denied
   edit, a new or unreferenced file, or when the hook is off.

Only direct edges are read (one query, ~40 ms including opening the index); the transitive test set
(`affectedTests`, ~1.2 s on this repo) is too slow to sit before an edit.

## Impact

`src/modules/compass/edit-context.ts` (new), `src/modules/foundation/edit-context-hook.ts` (new),
`hook-profile.ts`, `hooks.ts`, `check.ts` (`targetPath` exported), `register-core.ts`. Accepted only
with an A/B showing no added time and quality at least as good (`reports/performance.md`).
