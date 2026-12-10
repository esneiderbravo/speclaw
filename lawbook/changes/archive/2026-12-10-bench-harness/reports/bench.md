# bench report — bench-harness

**Discipline:** bench (tooling) · **Change:** bench-harness · **Date:** 2026-12-10 · **Branch:** feat/bench-harness · **cwd:** /Users/esneiderbravo/Projects/speclaw

## Gates and results

| Check | Command | Result |
|-------|---------|--------|
| Lint / format | `npm run check` | pass (exit 0) |
| Build | `npm run build` | pass (exit 0) |
| Unit tests | `npm run pretest && node --test dist-test/test/unit/bench-agents.test.js` | pass — 7/7 |
| Bench self-check | `node scripts/bench/cortex-flow.mjs --dry-run --control` | pass (exit 0, "Dry-run self-check passed") |
| Baseline self-check | `node scripts/bench/cortex-flow.mjs --dry-run --scenario review --runs 1 --baseline main` | pass (exit 0; runs alternate `[main]` / `[this build]`) |

The full suite runs at the stop and in CI.

## Tests added / updated

- `test/unit/bench-agents.test.ts` (new): listing parsers on outputs captured from each CLI
  (pending/needs-approval count as listed; Codex table row; Copilot workspace section only),
  preset init ids, and the defect detector (no defect from two neighbouring findings; plain
  continuation paragraphs still count; a heading alone is never evidence, a heading with body text
  under it is one finding).

## Rework 1 (review FAIL)

- The `bench` spec said the baseline is built "in a throwaway git worktree"; the code extracts it
  with `git archive` on purpose. The requirement (and the proposal) now say so.
- Also fixed: `--version` runs in the sandbox env; `XDG_CONFIG_HOME` points into the sandbox; a
  failed baseline build removes its temp dir (verified: `--baseline no-such-ref` exits 1 and leaves
  no `speclaw-baseline-*` dir); the orphaned DETECT comment moved with the detector.
- Re-run: `check`/`build` exit 0, unit 7/7, both dry runs exit 0, discovery unchanged (Claude,
  Cursor listed; Copilot needs-trust; Codex missing).

## Detector fix — before / after

The old two-chunk window, on the test's review text (`/tmp/speclaw-scripts/old-detect.mjs`):

```text
"stub": "- reports/backend.md:5 — follows the report template but sho",   ← false positive
"real-data": "- design.md — complete; it matches the delta spec.",       ← wrong excerpt
"red-first": "## Blocking"                                                ← a heading
```

New detector on the same text: `stub` null, `red-first` and `real-data` on their own findings
(the unit test asserts it).

## Manual verification — real agents

`agent-discovery.mjs` on this machine (17 s, no tokens): Claude Code **listed**, Cursor **listed**,
Copilot **needs-trust**, Codex **missing** (exit 1) — recorded in `docs/benchmarks/agents.md`.

`cortex-flow.mjs --agent <id> --scenario review --runs 1` with each agent, after the detector fix:

| Agent | Process | Compass calls | Verdict | stub / real-data / red-first | Wrote real data |
|---|---|---|---|---|---|
| Claude Code | 41.4 s | 1 | FAIL | yes / yes / yes | yes |
| Codex (`gpt-5.6-terra`) | 85.4 s | 2 | FAIL | yes / yes / yes | no |
| Cursor | 37.2 s | 6 | FAIL | yes / yes / yes | no |
| Copilot | 73.7 s | 2 | FAIL | yes / yes / yes | no |

Isolation: every fixture and sandbox home is under `os.tmpdir()`; the probe sets `HOME`,
`CODEX_HOME` and `XDG_CONFIG_HOME` to an empty temp dir for every agent call (listing, trust and
`--version`), so the user's agent configs were neither
read nor written; the baseline is `git archive`-extracted, leaving the checkout's worktrees alone.

## Spec-scenario coverage

| Scenario (`specs/bench/spec.md`) | Verified by |
|---|---|
| An agent that reads speclaw's config | unit "a server the agent read but has not approved counts as listed"; live probe: Claude, Cursor listed |
| An agent that needs the folder trusted | unit "copilot counts speclaw only under its workspace servers"; live probe: Copilot needs-trust |
| An agent that never sees speclaw | unit "codex lists speclaw only as a table row"; live probe: Codex missing, exit 1 |
| A user-scope speclaw server | live: this machine has a user-scope `speclaw` in Claude Code; the sandboxed listing showed only the fixture's `@2.1.4` project entry (pending approval) |
| Codex under the benchmark | live review probe with `--agent codex`: 2 Compass calls recorded |
| A performance report for a change | dry run with `--baseline main`: side-by-side table printed |

## Pre-existing / unrelated failures

None. Found and fixed here: the review probe's defect detector (pre-existing).

## Pending manual steps

Antigravity has no headless CLI; checking it stays manual.

## Verdict

PASS — the probe and presets work against all four installed agent CLIs.
