# Review: bench-harness (re-review after rework 1)
Verdict: PASS
## Blocking
- none. Rework 1 fixed the earlier blocker: lawbook/changes/bench-harness/specs/bench/spec.md:47 now says the system SHALL extract the ref "with `git archive` into a throwaway directory, build it there without touching the checkout's worktrees or refs". This matches proposal.md:25, design.md:30 and scripts/bench/cortex-flow.mjs:925-942.
## Non-blocking
- scripts/bench/cortex-flow-fixtures.mjs:353 — a heading with body text under it is now treated as one finding. A report-title chunk (`# Review: …\nVerdict: FAIL`) can therefore join with the next plain paragraph. This is harmless for the planted patterns, but it widens the window. Keep an eye on false positives in the control runs.
- agents.mjs `sq` and the codex `-c` args (a JSON string used as a TOML basic string) still have no unit test. The same goes for `compassCalls`, `comparison` and `buildBaseline`, which only the dry-run self-check covers. Consider a unit test with a path that contains a quote or a space.
- specs/bench/spec.md — only the first requirement has a `req~` id and a `Needs: utest` line. The other three have no trace tag.
## Verified fixed (rework 1)
- scripts/bench/agent-discovery.mjs:156-160 — `sandbox` now sets HOME, CODEX_HOME and XDG_CONFIG_HOME under the temp home.
- scripts/bench/agent-discovery.mjs:177 and agents.mjs:180-181 — `cliVersion(bin, sandbox)` passes the env to spawnSync.
- scripts/bench/cortex-flow.mjs:938-941 — `buildBaseline` removes its dir when it fails. main() at :1035-1069 builds the baseline and the benches inside try/finally, so the finally removes the bench roots and `baseline.dir` unless `--keep`.
- scripts/bench/cortex-flow-fixtures.mjs:312-315 — the DETECT doc comment is now on `DETECT`, and the orphan in cortex-flow.mjs is gone.
- test/unit/bench-agents.test.ts:106-110 — a new test covers a heading with body text (caught) and a heading on its own (not caught). 7 tests in all.
## Checked earlier, still OK
- The test's `../../..` path, starting from dist-test/test/unit, resolves to the repo root. The test calls only pure functions and touches no real data. `trust()` writes only under the sandbox home. The probe exits 1 on missing/error. `BENCH_AGENT_*` env still overrides the preset. The `{baseline, head}` JSON appears only with `--baseline`. `selfCheck` calls the moved `detectDefects` correctly. reports/bench.md is present (it has a Rework 1 section), and no API surface changed.
