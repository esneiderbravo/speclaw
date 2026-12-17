# Design — second-reviewer

## A command, not an integration

Agent CLIs differ in flags, auth and trust prompts, and change often. speclaw runs one shell
command the developer chose, prompt on stdin (and in a file, for CLIs that take it as an
argument). Documented in each CLI's read-only mode — `claude -p --permission-mode plan`,
`codex exec -s read-only -`, `agent -p --trust --mode ask "$(cat)"`,
`copilot -s --deny-tool write -p "$(cat)"` — because the edit check below sees only the change's
diff, not ignored files. Antigravity has no headless CLI.

## The prompt carries the diff

The external CLI may not have the speclaw MCP server, so Compass is not assumed: the prompt holds
the Cortex checklist, a correctness line, `tasks.md`, and the diff (inline up to 200 KB, then a
pointer to `.speclaw/review/<change>.diff`). The review is printed, not written: speclaw writes
the report, so a reviewer never needs write access and cannot edit the tree to pass.

## Verdict and round

The verdict is the last `Verdict: PASS|FAIL` line (markdown emphasis allowed). A non-zero exit or
a timeout means no verdict, whatever was printed. The report header records
`round=<reworks so far>`, so the gate tells a current PASS from one given before a rework.

## Env over config

Which CLIs exist is per machine, so `SPECLAW_SECOND_REVIEWER` wins over the repo's
`cortex.secondReviewer`; `off` disables the command locally. The gate is a team decision and lives
only in the config: it is read on its own, so `off` or a missing command never lifts it (first
review caught that it did). Config keys are line-scanned inside the `cortex:` block (Cortex does not
import lawbook), like `statusIntervalMinutes`.

## Not on the stop path

Nothing runs from the Stop hook or `advance`; the gate only reads the report. A project without
the keys pays one small config read when a `reviewing` brief is built.

## A reviewer must not change what it reviews

The diff is hashed before and after the run; a change voids the verdict (the report says so).
The change's own `reports/` and `harness.json` are left out of the hash: the Cortex reviewer and
the coordinator write them while the second review runs (round 1 of the review caught a parallel
`review.md` voiding a Codex verdict).
Edits to ignored files are not seen — the check catches a reviewer that "fixes" the change, not
a hostile one.

## Kill the whole reviewer

Agent CLIs spawn children. The command runs in its own process group (POSIX); on timeout, and once
it exits, the group is killed, and stdout gets 2 s to drain, so nothing outlives the review or
holds the pipe open.

## Trust

The command is repo config the coordinator runs — the same trust as `npm test`. The brief shows
its `source`; the report header is a convention, not a signature: the gate keeps agents in step,
it is not tamper-proof.
