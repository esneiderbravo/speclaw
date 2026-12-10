# api report — lean-tools

**Discipline:** api · **Change:** lean-tools · **Date:** 2026-12-10 · **Branch:** chore/archive-open-changes · **cwd:** /Users/esneiderbravo/Projects/speclaw

Retroactive contract report for PR #78 (released as 2.1.0). The surface is speclaw's MCP tools
over stdio and the Claude Code hook payloads that call `speclaw_check`. No HTTP endpoint is involved.
The gates that ran at merge are in `reports/change.md`. The gates below were re-run on 2026-12-10
against the current tree to exercise the contract.

## Contract

| Surface | Before (2.0.x) | After (2.1.0) | Source |
|---------|----------------|---------------|--------|
| MCP tool list (full profile) | 9 canonical tools + 20 aliases | exactly 9: `compass_explore`, `compass_find`, `compass_diff_context`, `compass_index`, `cortex`, `lawbook_change`, `lawbook_investigate`, `speclaw_setup`, `speclaw_check` | `src/shared/tool-catalog.ts:2-16` |
| 20 retired names | registered as aliases | no longer registered; kept only as a name → replacement map for doctor's stale-reference scan | `src/shared/tool-catalog.ts:19-42`, `src/modules/foundation/doctor.ts:522` |
| `lawbook_change` `action` | included `harness` (+ `harnessOp`) | `init, list, draft, validate, sync, archive, level, coverage, drift, ship` (`create`/`new` read as `draft`) | `src/modules/lawbook/change-tool.ts:10-21,26,44` |
| `cortex` `action: "brief"` | `{state, role, ...brief}` | adds `review: {diffPath, base, files, reportPath, prompt}` **only** when `state.stage === "reviewing"` | `src/modules/cortex/register.ts:56-63`, `src/modules/cortex/review.ts:34-44,142-151` |
| Hook `PostToolUseFailure` (matcher `Bash`) | absent | `mcp_tool` hook → `speclaw_check` with `{event: "${hook_event_name}", payload: {tool_input: {...}, error: "${error}"}}` | `src/modules/foundation/hooks.ts:241-247,349` |
| `speclaw_check` `event` enum | 4 events | adds `PostToolUseFailure` | `src/modules/foundation/register-core.ts:38-49` |

Retired names (each now "tool not found"): `compass_search`, `compass_recall`, `compass_impact`,
`compass_trace`, `compass_affected_tests`, `compass_hotspots`, `compass_coupling`, `compass_watch`,
`lawbook_init`, `lawbook_list`, `lawbook_validate`, `lawbook_sync`, `lawbook_archive`,
`lawbook_level`, `lawbook_coverage`, `lawbook_drift`, `init_project`, `configure_agent`,
`add_pack`, `list_packs`. The replacement for each is in `RETIRED_TOOLS` (for example
`lawbook_archive` → `lawbook_change (action: "archive")`).

**Auth / permissions:** none. The server is a local stdio process, and every tool acts on the `projectPath` it is given.

**Errors:**
- A retired tool name does not appear in `tools/list`. Calling it fails in the MCP client as an unknown tool.
- `lawbook_change` with `action: "harness"` fails zod schema validation on `action` before any handler runs.
- `cortex` `brief` with no git merge base still returns `review`, with `diffPath: null`, `base: null`, `files: []`, and a prompt that falls back to `compass_diff_context`.

**Result fields of `review`:**
- `diffPath`: project-relative `.speclaw/review/<change>.diff`. The diff covers committed work since the merge base plus uncommitted and untracked files, and excludes `.speclaw/`.
- `base`: the merge-base SHA.
- `files`: the paths the diff touches, sorted.
- `reportPath`: `lawbook/changes/<change>/reports/review.md`.
- `prompt`: bounded. It calls `compass_diff_context` once, sets a cap of `REVIEW_MAX_LINES` = 40 lines (`review.ts:31`), and lists every defect class.

**Hook output and ordering:**
- `speclaw_check` on `PostToolUseFailure` evaluates no law (`check.ts:220`). It returns `verdict: "allow"`. When the failure is new, it also returns `hookSpecificOutput: {hookEventName: "PostToolUseFailure", additionalContext: <nudge naming lawbook_investigate with the output as stackTrace>}`.
- The nudge fires at most once per failure signature per `TEST_NUDGE_WINDOW_MS` (1 h, `test-nudge.ts:15`). The rate-limit record is persisted in the `.speclaw/` compass-calls log.
- A `PostToolUse` Bash run whose output shows failures gets the same nudge, under `hookEventName: "PostToolUse"`.
- The `Stop` hook still prints one JSON line. Its `systemMessage` comes first and names the gates and the step left. `decision: block` is added only when artifacts are owed or a gate failed.

## Gates and results

| Check | Exact command | Result |
|-------|---------------|--------|
| Build | `npm run build` | pass (exit 0; `copy-assets: copied assets for 3 module(s)`) |
| Test compile | `npm run pretest` | pass (`prep-test-assets: package.json + assets for 3 module(s)`) |
| Contract + surface + review + hooks | `node --test dist-test/test/contract/registers.test.js dist-test/test/integration/mcp-surface.test.js dist-test/test/unit/review-handoff.test.js dist-test/test/unit/hooks.test.js dist-test/test/integration/hooks.test.js` | pass: tests 58, pass 58, fail 0, skipped 0 |
| Arguments, nudge, doctor scan, reuse | `node --test dist-test/test/unit/test-nudge.test.js dist-test/test/integration/tool-args.test.js dist-test/test/unit/deprecation.test.js dist-test/test/unit/test-runs.test.js dist-test/test/unit/package-entries.test.js` | pass: tests 26, pass 26, fail 0, skipped 0 |
| Full suite at merge | see `reports/change.md` (`npm run check`, `npm run build`, `npm test`) | pass |

`review-handoff.test.ts` lives under `test/unit/`, not `test/integration/`, and the path above was adjusted to match.
`test/integration/ship.test.ts` was **not** re-run here because another agent is editing it on this branch.
Its evidence for the `ship` scenarios is the full-suite pass recorded in `reports/change.md`.

**Isolation:** every test file run above creates its fixtures with `tmpRepo(t)`.
- `tmpRepo` makes a throwaway directory with `mkdtempSync(os.tmpdir())` and removes it in `t.after` (`test/helpers/env.ts:16-20`).
- None of those files references `process.cwd()`.
- The MCP surface was exercised in-process. `buildServer` ran over `InMemoryTransport`, with tool handlers captured through `test/helpers/contracts.ts`.
- `git status` after the run showed no new changes in the working tree. No real data store was touched.

## Tests added / updated

None in this pass: this is a report-only pass, and `src/` and `test/` were left alone. The tests that PR #78 added or changed were:
- `test/contract/registers.test.ts`: "retired tool names are not registered" and "lawbook_change rejects the removed harness action".
- `test/integration/mcp-surface.test.ts`: "full profile registers exactly nine canonical MCP tools".
- `test/unit/review-handoff.test.ts`.
- `test/unit/test-nudge.test.ts`.
- `test/unit/test-runs.test.ts`.
- `test/unit/hooks.test.ts`: "compileHooks always emits a Bash PostToolUseFailure group carrying the error".
- `test/unit/deprecation.test.ts`.
- The reuse tests in `test/integration/ship.test.ts`.

## Spec-scenario coverage

### tool-surface

| Scenario | Verified by |
|----------|-------------|
| Full profile | `test/integration/mcp-surface.test.ts` — "full profile registers exactly nine canonical MCP tools" (re-run: pass) |
| Retired names stay unregistered | `test/contract/registers.test.ts` — "retired tool names are not registered" (re-run: pass) |
| Harness through lawbook_change | `test/contract/registers.test.ts` — "lawbook_change rejects the removed harness action" (re-run: pass) |
| A stale skill | `test/unit/deprecation.test.ts` — "scanRetiredToolReferences finds retired names in generated skills" (re-run: pass). **Partial:** it asserts the scanner that doctor calls (`doctor.ts:522`), not doctor's rendered warning. |

### tool-arguments

| Scenario | Verified by |
|----------|-------------|
| Archive without a date | `test/integration/tool-args.test.ts` — "archive with neither date nor change archives the only active change and syncs its spec" (re-run: pass) |
| Unsynced delta | same test (asserts the canonical spec was promoted) (re-run: pass) |
| The branch picks the change | `test/integration/tool-args.test.ts` — "level set without a change sets it on the change this branch ships" (re-run: pass) |
| Nothing fits | `test/integration/tool-args.test.ts` — "an ambiguous or empty project names the changes instead of guessing" (re-run: pass) |
| Create drafts | `test/integration/tool-args.test.ts` — "`create` and `name` draft a change; a comma-separated `paths` is a list" (re-run: pass) |
| A search phrase | `test/integration/tool-args.test.ts` — "compass_explore with a search phrase and no node answers as a find" (re-run: pass) |
| Start before draft | `test/integration/tool-args.test.ts` — "cortex on an undrafted change says to draft it first" (re-run: pass) |

### cortex-review

| Scenario | Verified by |
|----------|-------------|
| Brief at reviewing | `test/unit/review-handoff.test.ts` — "buildReviewHandoff exports committed, uncommitted and untracked work" and "cortex brief at reviewing returns the review handoff; other stages do not" (re-run: pass) |
| Brief at another stage | `test/unit/review-handoff.test.ts` — "cortex brief at reviewing returns the review handoff; other stages do not" (asserts `review` undefined after `start`) (re-run: pass) |
| Prompt content | `test/unit/review-handoff.test.ts` — "renderReviewPrompt scopes the review to the diff with the fixed format" (re-run: pass) |
| Shipped reviewer | `test/unit/review-handoff.test.ts` — "the reviewer agent lists every defect class the harness prompt checks" and "the reviewer agent stays agent-agnostic and uses canonical tools only" (re-run: pass) |

### ship

`ship.test.ts` rows rely on the merge-time full suite (`reports/change.md`). Every other row was re-run today.

| Scenario | Verified by |
|----------|-------------|
| A multi-module diff is not level 0 | `test/integration/ship.test.ts` — "ship measures the branch diff: a multi-module change owes its artifacts before any gate" |
| A release bump does not raise the level | `ship.test.ts` — "a release bump of package.json does not raise the measured level" |
| A human-set level stands | `ship.test.ts` — "a measured level in flight rises with the diff; a human-set level stands" |
| An outgrown level-0 archive reopens | `ship.test.ts` — "a change archived at level 0 on this branch reopens when the diff outgrows it" |
| A merged archive stays sealed | `ship.test.ts` — "an archive merged into the base is never reopened" |
| A new endpoint owes the API report | `ship.test.ts` — "a change that adds an endpoint owes the API report, and only until it is written" |
| A mention is not a route | `test/unit/api-surface.test.ts` — "a mention is not a route: strings, regexes and client calls" and "a DTO's code is the contract; its comments are not" |
| Ship never writes the API report | `ship.test.ts` — "a change that adds an endpoint owes the API report, and only until it is written" |
| A workspace root names no entry | `test/unit/package-entries.test.ts` — "a workspace root or an app declares no entry" (re-run: pass). **Partial:** asserts `packageEntries` returns `[]`; no test asserts the generated Compass map omits the `entry:` line. |
| Owed artifacts stop the gates | `ship.test.ts` — "ship measures the branch diff: a multi-module change owes its artifacts before any gate". **Partial:** asserts no gate runs, no report is written, and `record.md`, `tasks.md` and the delta spec are owed. The fixture measures level ≥1, not exactly level 2, so `proposal.md` is not asserted. |
| Written artifacts let the gates run once | same test (second `shipChange` after `document`) |
| The hint arrives before the stop | `ship.test.ts` — "docHint tells a level 1+ change what it owes once, while the agent still works" |
| A slow diff does not stall the hook | `ship.test.ts` — "the edit hook's background job measures the diff without the hook waiting" |
| The hint follows the measurement | same test (hint after the cache appears) |
| An agent that keeps adding files is told at once | `ship.test.ts` — "a diff that only grew is told from its last measurement without waiting" |
| The stop reuses the edit hook's measurement | `ship.test.ts` — "ship reuses the cached measurement of the same file set" |
| A queued measurement tells nothing | `ship.test.ts` — "docHint tells a level 1+ change what it owes once, while the agent still works" (null while queued, hint after measuring) |
| Written in the same turn, the stop is not blocked | same test (`shipOnStop` pending is `[]`) |
| Commit bodies are the why | `ship.test.ts` — "the branch's commit messages stand in for the record's why" |
| A young repo has no hotspot | `test/unit/levels.test.ts` — "a file counts as a hotspot only with real churn, not as the hottest of a young repo" |
| A session start on a fresh branch ships nothing | `ship.test.ts` — "a regenerated Compass map is not work: the hook archives nothing on a fresh branch" |
| A re-index on a branch with work does not reship | same test (`unchanged-since-last-ship`) |
| An edit outside the block is work | same test (edit outside the map block ships) |
| A one-line fix in a central function | `ship.test.ts` — "a small fix stays level 0 however central the code it touches" |
| The same file past the small-fix size | `ship.test.ts` — "the same central file changed past the small-fix size owes its level" |
| A central fix runs its affected tests | `ship.test.ts` — "the stop runs only the tests the diff reaches" |
| The project asks for the full suite | `ship.test.ts` — "a project that asks for the full suite gets it at the stop" |
| A backend and a web package | `ship.test.ts` — "at level 2+ each package's tests run and report under their own discipline" |
| Passing gates at level 3 | `ship.test.ts` — "the stop tells the user what ran and what is left" |
| No index | `ship.test.ts` — "without a Compass index the stop runs the full suite and says why" |
| Archive output after a ship | `ship.test.ts` — "an archive's promoted specs and sealed anchors are not new work for the Stop hook" |
| Whole suite already green | `ship.test.ts` — "the stop reuses the agent's green run of the same tests on the same code"; `test/unit/test-runs.test.ts` — "covering every file leaves nothing to run; a whole-suite run covers all" (re-run: pass) |
| Edited after the run | `ship.test.ts` — "a green run older than the last edit, or a filtered one, is run again"; `test-runs.test.ts` — "runs before the edit, without the setup step, or filtered do not count" (re-run: pass) |
| Filtered run | same two tests as above |
| Failing run | `test/unit/test-nudge.test.ts` — "a failing test run points at lawbook_investigate with the output as stackTrace" (re-run: pass); hook wiring: `test/unit/hooks.test.ts` — "compileHooks always emits a Bash PostToolUseFailure group carrying the error" (re-run: pass) |
| Passing run | `test/unit/test-nudge.test.ts` — "a passing test run gets no hint and is recorded; so is a compile step" (re-run: pass) |

Uncovered scenarios: none. Partially covered: "A stale skill", "A workspace root names no entry",
"Owed artifacts stop the gates" (details in their rows).

## Pre-existing / unrelated failures

None in the files run. `test/integration/ship.test.ts` and `src/modules/lawbook/ship.ts` have
uncommitted edits from a concurrent agent on this branch. They were deliberately not run or judged here.

## Pending manual steps

None for the contract. Task 2.2 recorded the live check that Claude Code fires `PostToolUseFailure` for a failing Bash command.

**Verdict:** PASS. The 2.1.0 MCP contract behaves as documented above: 84/84 targeted tests pass in throwaway repos. Three scenarios are only partially covered, as noted.
