# Hook profiles and hook hardening (2.1.7)

## Why

- **No way to turn a hook off.** speclaw installs up to ten hooks into Claude Code — law checks,
  Compass-first and test-run nudges, the documentation hint, background reindexing, the stop's
  ship, the context-coverage audit. A user who finds one noisy has two options today: edit the
  agent's settings by hand (undone by the next `update`) or uninstall speclaw. Adoption is the
  risk named in the roadmap: make the quiet path a setting, not a removal.
- **Hardening.** `speclaw_check` scanned a Bash call's whole output (a multi-megabyte log on
  every call), and a `deps`/`graph` law could carry a regex that backtracks catastrophically
  (`(a+)+`) against every edge of the index — JavaScript cannot time a regex out on the main
  thread.

## What changes

1. Every hook speclaw installs has a stable id (`docs/hooks.md`). Profiles: `standard` (default,
   everything) and `minimal` (laws, the stop's ship, the index — no advisory context).
2. `lawbook/config.yaml` (`hooks:` → `profile:`, `disabled:` list) decides what `init`/`update`
   install: a hook that is off is not installed. `SPECLAW_HOOK_PROFILE` and
   `SPECLAW_DISABLED_HOOKS` turn installed hooks off per session, at runtime, without `update`;
   they never change what is installed.
3. The read-nudge group stays installed but silent while `stop:ship` is on, because it records
   the green test runs the stop reuses (dropping it would make the stop slower).
4. `doctor` shows the profile and its source; warns on unknown names (ignored, never fatal) and
   when `bloqueo` laws exist with `pre:laws` off.
5. The test-run nudge reads only the last 64 KB of a tool's output. A law regex with a nested
   quantifier, or longer than 512 characters, is skipped by `speclaw verify` with reason
   `unsafe-pattern`; the other laws still run. (Not a manifest-schema error: a manifest that
   fails validation is dropped whole and the hot path fails open — one bad pattern would turn
   every law off.)

`strict` is left out: there is nothing concrete to make stricter yet, and an empty name is worse
than none.

## Impact

`src/modules/foundation/` (new `hook-profile.ts`; `hooks.ts`, `check.ts`, `register-core.ts`,
`doctor.ts`, `laws.ts`, `test-nudge.ts`) and the three hook commands in `src/cli/commands/`.
No MCP tool or CLI flag changes; default behaviour is unchanged. Cost: +0.005 ms per
`speclaw_check` call (measured, `reports/performance.md`).
