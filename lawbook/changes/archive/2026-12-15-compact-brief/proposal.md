# Where the work stands, after a compaction or a resume (2.1.10)

## Why

Roadmap PR 4, from the ECC comparison (its `PreCompact` hook saves state before compaction). A long
session that compacts — or a resumed one — loses the thread: which change it was building, what
stage Cortex is in, what the human asked, what the change's level still owes. The doc hint that
told the agent what is owed fires once per change and level, so after a compaction it is not
said again.

## What changes

1. `speclaw session-resume` (new top-level command): prints, for the active change, the Cortex
   status line (stage, role, time in stage, tasks, rework, pending verdicts), the human's open
   questions, the next `cortex` `brief` call, and what its level still owes. Nothing with no
   active change. Read-only.
2. A `SessionStart` hook for `compact|resume` (hook id `session:resume-brief`, standard profile)
   runs it; its stdout enters the agent's context. Its own group: the existing index-refresh
   `SessionStart` hook stays silent.

No `PreCompact` hook: everything the brief says is already on disk (`harness.json`, `tasks.md`,
the artifacts), so there is nothing to save first — only something to say again after.

## Impact

`src/modules/lawbook/resume.ts`, `src/cli/commands/session-resume.ts` (new); `hooks.ts`,
`hook-profile.ts`, `cli/index.ts`, `cli/lib/help.ts`. Agents without hooks can run
`speclaw cortex status` themselves. Cost: ~75 ms, once per compaction or resume.
