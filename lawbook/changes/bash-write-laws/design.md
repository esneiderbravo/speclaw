# Design — bash-write-laws

## Speak the agent's hook schema

Claude Code treats an `mcp_tool` hook's result like a command hook's stdout. It stops a
`PreToolUse` call only on `hookSpecificOutput.permissionDecision: "deny"`. speclaw's own fields
(`verdict`, `evaluated`, `reason`) stay — the CLI and tests read them, and Claude Code ignores
unknown keys — and a deny adds the decision. An allow adds none: an explicit `allow` would
auto-approve the call and bypass the agent's own permission flow.

## Read the command, never run it

`bashWriteTargets` tokenizes the command (quotes, escapes, `;` `&&` `||` `|` `&`, newlines,
parentheses), drops heredoc bodies, and collects write redirections (`>`, `>>`, `>|`, `&>`, `n>`;
`>&n` fd copies are not files). Per simple command (after `VAR=x`, `sudo`, `env` …) it knows the
writers agents use: `tee`, `sed -i` / `perl -i` (the first operand is the script unless `-e`/`-f`),
`cp` / `mv` / `install` (destination; `mv` also removes its sources; `<dest>/<name>` only when the
destination is an existing directory or ends in `/`), `rm`, `touch`, `truncate` (option values
skipped), `dd of=`. A `cd` moves the base for what follows.

It leaves out what it cannot read honestly — a path with `$`, `` ` ``, `~` or a glob, `/dev/*`,
anything outside the project, and writes made inside an interpreter (`python -c`, `node -e`) — rather
than guess and block reads. Those remain a documented gap; `speclaw verify` in CI still covers the
graph laws.

## Cost only where a law needs it

The `Bash` group is compiled only with a `bloqueo` law and `pre:laws` on. The scaffold seeds one
(`law~no-secrets-in-repo~1`), so most projects run it on every Bash call: measured 0.14 ms p50 per
call over the MCP stdio round trip.
