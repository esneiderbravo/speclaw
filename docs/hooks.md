# Hooks

speclaw installs its hooks into agents that support them (Claude Code today) on `speclaw init`
and `speclaw update`. Each has a stable id; a **profile** picks a set of them, and you can turn
any one off.

| Id | Event | What it does | `minimal` |
|---|---|---|---|
| `pre:laws` | `PreToolUse` (edits, and Bash when a `bloqueo` law exists) | blocks an edit — or a shell command that writes the file — a `bloqueo` law forbids | ✓ |
| `pre:edit-context` | `PreToolUse` (edits) | before the first edit of a file in a session: its importers, called symbols and direct tests, from the index — never blocks | — |
| `post:laws` | `PostToolUse` (edits) | tells the agent which `feedback` laws an edit touched | ✓ |
| `post:compass-nudge` | `PostToolUse` (Read/Grep/Glob/Bash) | Compass-first and test-run nudges | — ¹ |
| `post:doc-hint` | `PostToolUse` (edits, Bash) | what the change's level owes, while the agent edits | — |
| `post:reindex` | `PostToolUse` (edits) | re-indexes the edited file in the background | ✓ |
| `failure:test-nudge` | `PostToolUseFailure` (Bash) | points a failing test run at `lawbook_investigate` | — |
| `stop:laws` | `Stop` | checks `gate` laws | ✓ |
| `stop:ship` | `Stop` | sizes the change, runs the gates, writes the report | ✓ |
| `instructions:coverage` | `InstructionsLoaded` | logs which laws reached the agent's context | — |
| `session:reindex` | `SessionStart` | refreshes the index when a session starts | ✓ |
| `session:resume-brief` | `SessionStart` (`compact`, `resume`) | where the active change stands: Cortex stage, open questions, what its level still owes | — |

¹ Off in `minimal`, its hook group stays installed but silent while `stop:ship` is on: it records
the agent's green test runs, which the stop reuses instead of running the tests again.

**Profiles:** `standard` (default) runs everything. `minimal` keeps enforcement and evidence —
laws, the stop's ship, the index — and drops every advisory message injected into the agent's
context.

## Choosing

In `lawbook/config.yaml`:

```yaml
hooks:
  profile: minimal
  disabled: [post:reindex]
```

Then `speclaw update`: a hook that is off is not installed at all, so it costs nothing.

`disabled:` may also be a block list (`- post:doc-hint`, one per line).

For one session, without `update`, the environment turns installed hooks off:

```sh
SPECLAW_HOOK_PROFILE=minimal claude
SPECLAW_DISABLED_HOOKS=post:doc-hint,post:compass-nudge claude
```

A hook the environment turned off is still installed, but returns at once. The environment never
changes what `init`/`update` install — an `update` run inside such a session writes the file's
settings — so it cannot bring back a hook the file left uninstalled: change the file and run
`speclaw update` for that.

`speclaw doctor` shows the active profile and where it came from, and warns on an unknown name
(ignored — a typo never turns your hooks off) or when `bloqueo` laws exist but `pre:laws` is off
(they then hold only in CI through `speclaw verify`).

## Cost

Reading the settings adds about 0.005 ms to each `speclaw_check` call (p50 0.006 → 0.011 ms on
`PreToolUse` with 50 laws; cached by the config file's mtime and size).

## Blocking laws and the shell

A `bloqueo` law is enforced on the agent's edit tools and on Bash commands that write the file:
write redirections (a heredoc's `cat > f` included), `tee`, `sed -i` / `perl -i`, `cp` / `mv` /
`install`, `rm`, `touch`, `truncate`, `dd of=`, `xargs <writer>` — following a `cd` earlier in the
same command, and inside `bash -c` / `sh -c` scripts. Reading (`cat`, `grep`) and copying the file
elsewhere are not blocked. Not seen: writes from inside an interpreter (`python -c`, `node -e`),
`eval`, process substitution, paths held in variables, `~` or globs, and less common writers
(`ln`, `curl -o`, `git checkout -- <file>`).

The deny reaches Claude Code as `permissionDecision: "deny"` with the law's citation. speclaw never
returns `allow` or `ask`: an allowed call stays under the agent's own permission flow.

