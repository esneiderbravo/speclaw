# Review: ship-on-base-branch
Verdict: PASS

Scope: PR #80 diff (30e1468^1..30e1468): src/modules/lawbook/ship.ts, src/cli/commands/ship-on-stop.ts,
src/modules/foundation/dialects/agentsmd.ts, test/integration/ship.test.ts, test/e2e/cli.test.ts, release bump, lawbook artifacts.

## Blocking
- none

## Non-blocking
- lawbook/changes/ship-on-base-branch/tasks.md:9 — "Manual verification: run the built ship-on-stop against a trunk repository" is checked, but no report records that run; the e2e test at test/e2e/cli.test.ts:430-465 drives the built CLI on a temp `main` repo and is the only evidence. Say so in a report, or reword the task.
- lawbook/changes/ship-on-base-branch/change.json:21 — `changeType: "feature"`, but the branch is `fix/` (tasks.md:3) and CHANGELOG.md lists it under "Fixed". Typing it as a feature skipped the red-first bug gate. The behavior is new rather than a regression, so this is acceptable, but the labels disagree.
- lawbook/changes/ship-on-base-branch/reports/change.md:1 — the only report is the one ship generated, named "change" instead of a discipline (`backend.md` for lawbook/CLI logic). That fits the lean ship lane. No api.md is owed: the Stop hook's stdout JSON keeps its shape (decision/reason/systemMessage) and only gains a new case.
- lawbook/changes/ship-on-base-branch/specs/ship/spec.md:242 — the delta spec is a full copy of the canonical `ship` spec, and only the last requirement ("The Stop hook is branch-agnostic") is new. That is harmless if sync replaces the spec, but it makes the delta harder to review.
- test/integration/ship.test.ts:237,259,271 — three of the new tests have no `// Covers:` tag, unlike their neighbors. They still exercise the new requirement's scenarios.
- src/modules/lawbook/ship.ts (shipOnStop) — `specList(projectPath).activeChanges` runs on every unrecorded base-branch stop. If a project has no lawbook and specList throws, the CLI's catch swallows it and the stop is silent again. The e2e test calls specInit first, so this path is not tested.
- test/integration/ship.test.ts:195 — the old base-branch skip assertion became `no-changes` on a clean `main`. That follows the intended behavior change and does not weaken the test.

Checked with no finding: tests run only in tmpRepo/gitFixture temp repos (no real checkout, data or network). No ts-ignore, lint disables or coverage changes. All four new spec scenarios have tests: unrecorded work blocks (integration + e2e), a named trunk change continues (integration), a commit closes it (integration), and no loop on `stop_hook_active` (e2e). Legacy markers without `head` are covered. Docs and rules no longer mention the base-branch skip. Generated AGENTS.md text is consistent with the new behavior. The release bump and CHANGELOG are present. Gates in reports/change.md passed (398/398 on the affected subset).
