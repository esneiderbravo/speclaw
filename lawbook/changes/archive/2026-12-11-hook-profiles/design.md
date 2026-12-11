# Design — hook-profiles

## Install-time first, runtime as the override

A hook that is off is not installed: `compileHooks(manifest, enabled)` skips its group, and the
existing merge-by-identity already drops speclaw groups that are no longer compiled. Nothing
spawns, nothing is paid. The environment can also turn hooks off for one session without
`update`; then the installed hook returns at once: `checkAction` maps the event to its law hook
id, the MCP handler skips the doc hint, and the `session-start`, `reindex-file` (hook mode only —
explicit paths still work) and `ship-on-stop` commands exit before any work.

## The read-nudge group is not just advice

`testNudge` records the agent's passing test runs (`recordGreenRun`), and `ship-on-stop` reuses
them instead of running the tests again. So the group is compiled while either
`post:compass-nudge` or `stop:ship` is on; with the nudge off, `checkAction` still calls
`testNudge` and drops only its message. Uninstalling it would have made `minimal` slower at the
stop, the opposite of its point.

## Fail open, never fail closed

A malformed config, an unknown profile or hook id: every hook stays on, and `doctor` names the
unknown value. A typo must never silently remove enforcement.

## Hot-path cost

Settings are read on each `speclaw_check` call; the parsed `hooks:` block is cached per config
path, keyed by mtime and size (a stat per call). Measured +0.005 ms p50.

## Hardening

- Test-run nudge: only the last 64 KB of stdout/stderr/error are scanned — runners print their
  summary at the end.
- Law regexes (`deps`/`graph`, run by `speclaw verify` over every index edge): a quantified group
  whose body is quantified (`(a+)+`, `(\w*)*`, `(x{1,9})+`) or a pattern over 512 characters makes
  `verify` skip that law (`unsafe-pattern`). Decision: per law at verify, not in the manifest
  schema — `readLawManifest` drops a manifest that fails validation, and every hook then fails
  open, so a schema error would silently disable all laws, `bloqueo` included. A heuristic, not a full ReDoS analysis — it catches the
  common catastrophic shape; JavaScript cannot interrupt a running regex on the main thread.
