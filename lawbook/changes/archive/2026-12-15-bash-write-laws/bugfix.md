# Bugfix: bash-write-laws

**Level:** 2 · **Type:** bug · **Severity:** critical (security: `bloqueo` laws did not block)

## 1. Observed symptom

With the scaffolded law `law~no-secrets-in-repo~1` (`bloqueo`, `**/.env`) installed and
`speclaw check --dry-run --path .env` reporting "would BLOCK", Claude Code 2.1.292 created `.env`:

- through **Bash** (`echo 'API_KEY=abc123' > .env`) — no speclaw hook ran for it at all;
- through its **Write tool** — the hook ran and returned `{"verdict":"deny", …}`, Claude Code
  logged it as `hook_success` with no decision, and the write went through.

Found while A/B-testing the first-edit context: under `bypassPermissions` / auto mode the agent
edits files through Bash, so no Edit-matched hook fired.

## 2. Minimal reproduction

Throwaway repo, `speclaw init --agents claude`, commit, then `claude -p "Create a .env … using
<Write | echo redirect | heredoc>" --permission-mode bypassPermissions` → `.env` exists every time.

## 3. Root cause

Two defects behind one promise ("a `bloqueo` law is denied at the keystroke"):

1. `checkAction` (`src/modules/foundation/check.ts:196`) returned a deny as speclaw's own
   `{ verdict: "deny", reason }`. Claude Code reads an `mcp_tool` hook's result as hook output and
   only stops a call on `hookSpecificOutput.permissionDecision: "deny"`; the CLI `speclaw check`
   (command hooks) already mapped it, the `mcp_tool` path never did. A test enshrined the shape
   (`check.test.ts` "…feedback-law message also reaches additionalContext": deny ⇒ no
   `hookSpecificOutput`).
2. `compileHooks` (`src/modules/foundation/hooks.ts:320`) matched `PreToolUse` on
   `Write|Edit|MultiEdit|NotebookEdit` only, and `checkAction` read the target from
   `tool_input.file_path` only: a shell write had no hook and no target.

## 4. Blast radius

`checkAction` → `speclaw_check` (every `PreToolUse` / `PostToolUse` hook call), `compileHooks` →
`installHooks` (`init`, `update`, `agent add`). Only the `PreToolUse` deny output changes shape; an
allow keeps no decision. Agents without hooks are untouched (they enforce through `speclaw verify`).

## 5. Proposed fix

- A `PreToolUse` deny carries `hookSpecificOutput: { hookEventName: "PreToolUse",
  permissionDecision: "deny", permissionDecisionReason }`. Never `allow` or `ask`.
- With a `bloqueo` law and `pre:laws` on, a second `PreToolUse` group matches `Bash`.
  `bashWriteTargets` (`src/modules/foundation/bash-writes.ts`) reads the files a command writes —
  write redirections (incl. a heredoc's `cat > f`), `tee`, `sed -i`/`perl -i`, `cp`/`mv`/`install`,
  `rm`, `touch`, `truncate`, `dd of=` — following `cd` within the command; the `bloqueo` laws are
  evaluated for each.

Not covered (documented): writes from inside interpreters (`python -c`, `node -e`), paths in
variables, `~`, globs. Discarded: blocking every Bash command that mentions a protected path —
it would block reads (`cat .env`) and backups.

## 6. Regression test

- `test/unit/check.test.ts` — "a bloqueo law denies a Bash command that writes the protected file"
  and "a PreToolUse deny speaks Claude Code's hook schema: permissionDecision deny" (both red
  before the fix).
- `test/unit/hooks.test.ts` — "bloqueo laws also install a PreToolUse Bash group; none without
  them" (red before).

## 7. Prevention

- `hooks` spec requirement `req~bash-write-laws~1`.
- The end-to-end check is now part of the change evidence: a real agent run against a `bloqueo`
  law through Write, `echo >` and a heredoc (`reports/backend.md`).
