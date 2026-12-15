# performance report — bash-write-laws

**Discipline:** performance · **Change:** bash-write-laws · **Date:** 2026-12-15 · **Branch:** fix/bash-write-laws

`speclaw_check` `PreToolUse` `Bash` over the real MCP stdio transport (branch `dist/`, fixture with
the scaffolded `bloqueo` law), 20 warm-up then 200 sequential calls per command. First with a
scratch script, then with the committed `scripts/bench/hook-rtt.mjs` after rework (nested shells,
continuations): `PreToolUse Bash ×200: p50 0.18 ms · p95 0.38 ms · p99 0.60 ms` (heredoc write).

| Command | p50 | p95 | p99 |
|---|---|---|---|
| `npm test 2>&1 \| tail -20` (writes nothing) | 0.14 ms | 0.24 ms | 0.41 ms |
| `cat > notes.txt <<'EOF' … EOF` (writes an unprotected file) | 0.14 ms | 0.29 ms | 0.56 ms |

Every Bash call in a project with a `bloqueo` law now goes through this hook (the scaffold seeds
one). At ~0.14 ms against model turns of seconds, the added time is not measurable at the agent
level. Projects with no `bloqueo` law, or `pre:laws` off, install no `Bash` group and pay nothing.

Verdict: PASS — no measurable added time.
