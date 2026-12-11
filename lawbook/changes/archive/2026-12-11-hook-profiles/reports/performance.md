# performance report — hook-profiles

**Discipline:** performance · **Change:** hook-profiles · **Date:** 2026-12-11 · **Branch:** feat/hook-profiles · **cwd:** /Users/esneiderbravo/Projects/speclaw

## What was measured

`checkAction` (the `speclaw_check` hot path), 50 `path` laws, a `lawbook/config.yaml` with a
`hooks:` block, 200 warm-up then 3000 calls per event, built `dist/` of `main` (from `git archive`)
and of this branch, run alternately twice (`/tmp/speclaw-scripts/bench-check.mjs`).

| Event | main p50 / p99 | branch p50 / p99 (first cut, config read per call) | branch p50 / p99 (mtime+size cache) |
|---|---|---|---|
| `PreToolUse` | 0.006 / 0.018–0.023 ms | 0.028 / 0.058–0.070 ms | 0.011 / 0.031–0.040 ms |
| `PostToolUse` Edit | 0.006 / 0.014–0.019 ms | 0.027 / 0.050–0.061 ms | 0.010–0.011 / 0.023–0.029 ms |
| `PostToolUse` Read | 0.053 / 0.116–0.123 ms | 0.076 / 0.154–0.158 ms | 0.059–0.060 / 0.126–0.133 ms |

The first cut added ~0.02 ms per call; the cache brings it to ~0.005 ms — against a 15 ms budget
and model turns of seconds. No new process spawns: hooks that are off are not installed.

## Installed hooks (throwaway repo, `speclaw init --agents claude`, no laws)

| Profile | Hook entries in `.claude/settings.json` |
|---|---|
| `standard` | 9 (`PreToolUse` 1, `PostToolUse` 3, `PostToolUseFailure` 1, `Stop` 2, `InstructionsLoaded` 1, `SessionStart` 1) |
| `minimal` | 6 (`PreToolUse` 1, `PostToolUse` 2, `Stop` 2, `SessionStart` 1) |

`minimal` removes three `speclaw_check` calls' worth of context injection (doc hint per edit,
failure nudge, coverage audit) and silences the read nudges; the stop keeps reusing green runs.

## Verdict

PASS — default behaviour unchanged, +0.005 ms per hook call, fewer hooks under `minimal`.
