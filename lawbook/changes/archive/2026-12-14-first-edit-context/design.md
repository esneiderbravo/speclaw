# Design — first-edit-context

## Give the facts, do not demand them

GateGuard's lever is that investigating changes what the agent writes. speclaw can skip the
investigation: the index already knows the importers. So the hook never denies and never asks
for anything; it adds `additionalContext` on `PreToolUse`. Verified first with a plain `command`
hook and then with speclaw's `mcp_tool` hook in a real Claude Code 2.1.292 run: the note reached
the agent and the edit went through the agent's normal permission flow. No `permissionDecision`
is ever set — an explicit `allow` would auto-approve the edit.

## Once per file per session

Claude Code starts one speclaw MCP server per session, so an in-memory set in that process is
"once per file per session" with no file I/O and no cleanup. A second edit costs a set lookup.

## Direct edges only

One query joins `edges → nodes → files` for the target file: importers (by reference count),
symbols by distinct calling files, and the importers that match the test globs. Measured 33–43 ms
including `openDb` on this repo; the transitive `affectedTests` took 0.8–1.3 s and is left out —
the note points at `speclaw affected-tests --file <path>` instead.

A file is marked as seen before the query, so a failing or slow query is not retried on every
edit — and so a file that is new or unindexed at its first edit gets no context later in that
session either. Accepted: its importers are, by construction, few or none yet.

## When it says nothing

A denied edit (the law's reason is what matters), a file not in the index (a new file), a file
nothing refers to, an error (fail silent: the edit is never delayed by a crash), or
`pre:edit-context` off — the hook is then not installed at all unless a `bloqueo` law needs the
`PreToolUse` group, in which case the runtime check skips the context.
