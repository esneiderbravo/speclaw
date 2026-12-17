# Review: second-reviewer
Verdict: PASS
## Blocking
- none
## Non-blocking
- src/modules/cortex/second-review.ts:278-281 — the fingerprint filter parses `diff --git a/… b/…` and `+++ b/…` headers unquoted. Git C-quotes paths that contain spaces or non-ASCII (`"a/…"`), so such files under the change's `reports/` would still count toward the hash. The failure mode is a spurious "void", never a false PASS. Strip the quotes, or run git with `-c core.quotePath=false`, when it matters.
- src/modules/cortex/second-review.ts:274-281 — because `reports/` is now outside the hash, a reviewer that writes into the change's `reports/` (e.g. overwrites `review.md`) is no longer detected. This is mitigated by the documented read-only modes (docs/cortex.md:115-123) and is acceptable for an advisory check.
- src/modules/cortex/second-review.ts:324-329 — the signal forwarder re-raises the signal on itself after killing the group. That is correct only while no other SIGINT/SIGTERM listener exists in the CLI. Worth a comment if one is ever added.
- Earlier rounds, verified fixed:
  - The fingerprint leaves out `reports/` and `harness.json`, with a test (integration:192-201).
  - SIGINT/SIGTERM are forwarded to the reviewer group, and the listeners are removed in `finish` (:328-335).
  - `close` supplies the exit code as a fallback (:353-355).
  - The gate is read from config alone.
  - `parseVerdict` needs the whole line.
  - The process group is killed on timeout and after exit, with a grandchild test.
  - The brief carries `source`, and the MCP brief is tested.
  - Docs list `second-review` and each CLI's read-only command; e2e.md has the re-run with all four CLIs.
- lawbook/changes/second-reviewer/tasks.md:21 — 2.6 is checked before archive. Accepted by convention.
