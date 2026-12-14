# performance report — first-edit-context

**Discipline:** performance · **Change:** first-edit-context · **Date:** 2026-12-14 · **Branch:** feat/first-edit-context · **cwd:** /Users/esneiderbravo/Projects/speclaw

## A/B with Claude Code (2.1.292)

Throwaway repo per run (`/tmp/speclaw-scripts/ab-fixture.sh`): `applyDiscount(subtotal, code)` in
`src/pricing.js` used by `cart.js`, `orders.js`, `invoice.js` (through an `export *` barrel) and
`checkout.js` (namespace import `pricing.applyDiscount`). Task: make it take `{ subtotal, code }`
and update every use. Hidden acceptance test (5 cases) copied in after the agent exits. Branch
build packed and installed, `speclaw init --agents claude`, committed. Arms alternate; both have
the hook installed — **off** sets `SPECLAW_DISABLED_HOOKS=pre:edit-context` for the session.
`claude -p --permission-mode acceptEdits --allowedTools "Read,Edit,Write,MultiEdit,Glob,Grep,
Bash(npm:*),Bash(node:*),Bash(git:*),mcp__speclaw" --output-format json`.

| Arm | Run | Process | Agent | Turns | Edits | Reads/greps | Tokens | Cost | Hidden tests | Notes received |
|---|---|---|---|---|---|---|---|---|---|---|
| on | 1 | 47 s | 44.8 s | 20 | 8 | 7 | 454,402 | $0.565 | 5/5 | 4 |
| off | 1 | 46 s | 45.2 s | 21 | 8 | 6 | 500,003 | $0.480 | 5/5 | 0 |
| on | 2 | 43 s | 41.5 s | 22 | 9 | 7 | 502,766 | $0.487 | 5/5 | 4 |
| off | 2 | 69 s | 66.9 s | 24 | 10 | 6 | 657,704 | $0.532 | 5/5 | 0 |
| on | 3 | 58 s | 55.0 s | 23 | 8 | 9 | 513,992 | $0.495 | 5/5 | 4 |
| off | 3 | 50 s | 47.6 s | 24 | 9 | 11 | 508,046 | $0.488 | 5/5 | 0 |

**Medians — on vs off:** agent time 44.8 s vs 47.6 s · turns 22 vs 24 · edits 8 vs 9 ·
tokens 502,766 vs 508,046 · cost $0.495 vs $0.488 · hidden tests 5/5 vs 5/5.

Reading: no added time (on is 2.8 s faster at the median, inside the spread); one edit and two
turns fewer; quality equal — both arms solve this task every time, so it cannot show a quality
gain. The acceptance bar (no added time, quality not worse) is met.

### A first, invalid run

The first A/B (`--permission-mode bypassPermissions`) showed no note in either arm: in that mode
the agent edited every file through Bash (6 Bash calls, no Edit), so no `PreToolUse` edit hook
fired. Discarded. This is also a finding beyond this change: shell writes bypass every
Edit-matched hook, `bloqueo` laws included (recorded for the roadmap).

## Hook cost

- First edit of a file: one indexed query, 33–43 ms including `openDb` (measured on this repo for
  `ship.ts`, `agents.ts`, `hook-profile.ts`, `mcp-toml.ts`). The transitive `affectedTests`
  (0.8–1.3 s) was measured and left out.
- Later edits of the same file: a set lookup.
- `PreToolUse` now runs in every hooked project, not only those with `bloqueo` laws:
  `checkAction` on `PreToolUse` is 0.011 ms p50 (hook-profiles report).

## Verdict

PASS — no added time, equal quality, fewer turns and edits on the A/B.
