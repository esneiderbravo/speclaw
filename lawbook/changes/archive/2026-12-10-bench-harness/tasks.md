# Tasks — bench-harness

## 0. Branch

- [x] 0.1 Create the branch `feat/bench-harness`

## 1. Implementation

- [x] 1.1 `scripts/bench/agents.mjs`: presets for claude, codex, cursor, copilot and the listing parsers
- [x] 1.2 `scripts/bench/agent-discovery.mjs`: packed build, per-agent fixture, sandboxed listing, trust retry, table + JSON, exit code
- [x] 1.3 `cortex-flow.mjs --agent <id>`, Compass calls from the fixture log
- [x] 1.4 `cortex-flow.mjs --baseline <ref>`: `git archive` build, alternating runs, side-by-side summary
- [x] 1.5 Fix the defect detector's two-chunk window (false `stub`, misattributed excerpts); move it to the fixtures module

## 2. Verification

- [x] 2.1 Unit tests for the listing parsers (real outputs captured from each CLI) and the detector
- [x] 2.2 `cortex-flow.mjs --dry-run` still passes, with and without `--baseline main`
- [x] 2.3 Run `agent-discovery.mjs` for real with every installed agent; record it in `docs/benchmarks/agents.md`
- [x] 2.4 Run the gates and verify they pass
- [x] 2.5 Write the discipline reports under reports/
- [x] 2.6 Archive the change within the same PR
