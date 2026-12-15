# performance report — compact-brief

**Discipline:** performance · **Change:** compact-brief · **Date:** 2026-12-15 · **Branch:** feat/compact-brief

`node_modules/.bin/speclaw session-resume` in the fixture (level-2 change with a harness), 6 runs,
wall-clock including Node start-up: **73–81 ms** (median 74.5 ms).

It runs only on `SessionStart` with source `compact` or `resume` — once per compaction or resume,
never per tool call — and adds four lines (~120 tokens) to the context. No other hook changes;
a `startup` or `clear` session pays nothing new.

Verdict: PASS — no per-turn cost.
