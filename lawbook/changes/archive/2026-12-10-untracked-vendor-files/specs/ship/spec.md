# ship

The fast path for finished work: `speclaw ship <change>` and the Claude Code
`Stop` hook (`speclaw ship-on-stop`).

### Requirement: Diff-measured ceremony level

WHEN ship creates a change, the system SHALL propose its ceremony level from the branch's changed files and record it as confirmed by `measured`.

#### Scenario: A multi-module diff is not level 0
- Given a branch that changes files in five modules
- When ship runs for a new change
- Then the change's `change.json` records `confirmedBy` `measured` and a level of 1 or more

#### Scenario: A release bump does not raise the level
- Given a branch whose only change is the `version` field of `package.json`
- When ship runs
- Then the change is confirmed at level 0

### Requirement: Measured level follows the diff

WHEN the branch diff measures above a change's `measured` level, the system SHALL raise the change to the measured level.

#### Scenario: A human-set level stands
- Given a change whose level a human confirmed
- When the branch diff measures higher
- Then the level is unchanged

### Requirement: Outgrown archive reopens

WHEN a `measured` change archived on the branch is outgrown by the diff and its archive is absent at the merge base, the system SHALL move the change back under `lawbook/changes/` before raising its level.

#### Scenario: An outgrown level-0 archive reopens
- Given a change archived at level 0 on this branch
- When the branch grows to five modules and the hook runs
- Then the change is back under `lawbook/changes/` at level 1 or more and its finished harness is removed

#### Scenario: A merged archive stays sealed
- Given a change archive that exists at the merge base
- When a later branch reuses the change name with a larger diff
- Then the archive stays in place and only its report is refreshed

### Requirement: An API change owes its contract report

WHEN a change at level 1 or more adds, changes or removes an HTTP route declaration, a DTO's code, or a contract file (OpenAPI, proto, GraphQL) — tests aside — and its `reports/api.md` is missing, the system SHALL list `reports/api.md` among the owed artifacts, naming the files, and SHALL count the change as touching a public API.

#### Scenario: A new endpoint owes the API report
- Given a branch that adds a NestJS controller with a `@Get` route
- When ship runs
- Then the change is level 1 or more and the owed artifacts include `reports/api.md` naming the controller

#### Scenario: A mention is not a route
- Given a changed line that holds a decorator inside a string or regex, or a comment in a DTO
- When the API surface is read
- Then the file is not an API change

#### Scenario: Ship never writes the API report
- Given the agent wrote `reports/api.md`
- When the gates pass
- Then the report is left as written and is not owed

### Requirement: Public entry points come from package.json

The system SHALL take a project's published entry points from the `main` and `bin` fields of its root `package.json`, mapped back to their source file when one exists, for both the level's public-API signal and the Compass map's `entry:` line, and SHALL name no entry when the package declares none.

#### Scenario: A workspace root names no entry
- Given a root `package.json` with only `workspaces`
- When the Compass map is generated
- Then it has no `entry:` line

### Requirement: Artifacts before gates

WHEN a change at level 1 or more lacks an artifact its level requires or holds a scaffold stub, the system SHALL return the list of owed artifacts instead of running any gate.

#### Scenario: Owed artifacts stop the gates
- Given a new level-2 change with scaffold stubs
- When ship runs with a failing gate configured
- Then no gate runs, no report is written, and the result lists `proposal.md`, `tasks.md` and the delta spec

#### Scenario: Written artifacts let the gates run once
- Given the owed artifacts are written
- When ship runs again
- Then the gates run once and a level 1+ change waits for review on the PR

### Requirement: Documentation named while editing

WHEN an edit or a Bash call changes the branch's file set and its measurement shows level 1 or more, the system SHALL create the change and return the artifacts its level owes as additional context, once per change, level and kind of artifact owed.

#### Scenario: The hint arrives before the stop
- Given a branch whose edits grow to five modules and whose diff was measured
- When the `PostToolUse` hook runs after the edit
- Then the agent receives the level and the owed `tasks.md`, and a second edit of the same files adds no hint

### Requirement: The edit hook never waits on a measurement

WHEN the branch's file set has no cached measurement, the system SHALL start `speclaw measure-diff` as a detached background process, unless one started within the grace period is still running, and return without waiting on it.

#### Scenario: A slow diff does not stall the hook
- Given a feature branch whose new file set was never measured
- When the documentation hook runs
- Then it returns at once without a hint, and the background job writes `.speclaw/level-cache.json`

#### Scenario: The hint follows the measurement
- Given the background job finished measuring the file set
- When the next hook call runs
- Then it returns the hint for the measured level

### Requirement: A grown diff is told from its last measurement

WHEN the branch's file set has no measurement of its own but contains every file of the last measured set, the system SHALL tell the hint from that measurement's level, since a measured level only rises.

#### Scenario: An agent that keeps adding files is told at once
- Given a branch measured at level 1 or more
- When the agent adds one more file and the documentation hook runs before any new measurement
- Then the hook creates the change and returns its hint

### Requirement: One measurement per file set

WHEN the cached measurement matches the branch's current file set, the system SHALL reuse it instead of measuring again.

#### Scenario: The stop reuses the edit hook's measurement
- Given the level cache holds a measurement of the current file set
- When ship runs at the stop
- Then the change takes the cached level without a new measurement

### Requirement: A level counts as told only when its hint is returned

WHEN the documentation hook returns no hint, the system SHALL leave the told change and level unchanged.

#### Scenario: A queued measurement tells nothing
- Given the hook started a background measurement and returned no hint
- When the measurement finishes and the next call runs
- Then that call still returns the hint

#### Scenario: Written in the same turn, the stop is not blocked
- Given the agent wrote what the hint named
- When the `Stop` hook ships
- Then nothing is pending and the gates run once

### Requirement: Level 0 never waits

WHEN a change is level 0, the system SHALL fill its record from the branch's commit bodies without trailers, or from the changed-file list when there are none, without waiting on any owed artifact.

#### Scenario: Commit bodies are the why
- Given a branch commit with a body and a `Co-Authored-By` trailer
- When the hook ships the level-0 change
- Then the archived record contains the subject and body and no trailer

### Requirement: Hotspots need churn

WHEN measuring hotspot pressure, the system SHALL count only files with 3 or more commits in the hotspot window.

#### Scenario: A young repo has no hotspot
- Given a repository with a single commit
- When the level is measured for one of its files
- Then the hotspot score is 0

### Requirement: A regenerated Compass map is not work

WHEN `docs/compass.md` differs from the merge base only inside its generated map block, the system SHALL leave it out of the branch's changed files and of the work fingerprint.

#### Scenario: A session start on a fresh branch ships nothing
- Given a fresh feature branch where a re-index rewrote only the map block of `docs/compass.md`
- When the Stop hook runs
- Then it skips with `no-changes` and creates no change

#### Scenario: A re-index on a branch with work does not reship
- Given a branch whose work was shipped
- When a re-index rewrites only the map block
- Then the Stop hook skips with `unchanged-since-last-ship`

#### Scenario: An edit outside the block is work
- Given an edit to `docs/compass.md` outside the map block
- When the Stop hook runs
- Then it ships the change

### Requirement: A small fix stays level 0

WHEN the branch diff changes at most one source file by at most ten lines (test and doc files aside) and touches no public API or global file, the system SHALL measure it at level 0 whatever its blast radius.

#### Scenario: A one-line fix in a central function
- Given a function called from twelve modules and four tests
- When a branch changes one line of it and adds a regression test
- Then ship confirms level 0 and archives the change after passing gates

#### Scenario: The same file past the small-fix size
- Given the same central file
- When a branch changes fifteen lines of it
- Then ship measures level 1 or more

### Requirement: The stop runs the tests the diff reaches

WHEN ship runs the project's whole-suite test gate (`npm test`, `npm run test`, or the pnpm/yarn equivalent), the system SHALL run only the test files the diff reaches and record that scope in the report, unless `ship.tests` is `full`.

#### Scenario: A central fix runs its affected tests
- Given an indexed project whose test gate is `npm test`
- When ship runs for a one-line fix
- Then the test gate runs a command naming the affected test files and the report says the full suite runs in CI

#### Scenario: The project asks for the full suite
- Given `ship.tests: full` in `lawbook/config.yaml`
- When ship runs
- Then the test gate runs `npm test`

### Requirement: One report per discipline at level 2 or more

WHEN a change at level 2 or more runs a test gate whose affected tests span several packages, the system SHALL run each package's tests as its own gate and write one report per discipline — named for the package directory (`backend`, `frontend`, `e2e`, `mobile`, else the directory name, never `api`) — carrying the repo-wide gates, its own test gate and the files under its package, and SHALL remove reports an earlier ship generated that it no longer writes.

#### Scenario: A backend and a web package
- Given a level-2 change whose diff reaches tests in `apps/backend` and `apps/web`
- When the gates pass
- Then `reports/backend.md` and `reports/frontend.md` are written, each with its own files, and an earlier generated `reports/change.md` is removed

### Requirement: The stop tells the user what it did

WHEN the `Stop` hook ships, the system SHALL print one JSON line on stdout and exit 0: its `systemMessage` names the gates with their times and the result, the archive or what is left (open the PR, owed artifacts, a failing gate), and when the agent owes artifacts or a gate failed on a first stop it also carries `decision: block` with the reason the agent acts on; a skipped stop prints nothing.

#### Scenario: Passing gates at level 3
- Given a level-3 change whose gates pass
- When the Stop hook ships
- Then the user sees `speclaw: gates PASS (…)` followed by the step left: open the PR and archive after approval

### Requirement: The full suite when the selection cannot be trusted

WHEN there is no Compass index, a global file changed, or no test reaches changed code, the system SHALL run the whole-suite test gate.

#### Scenario: No index
- Given a project without a Compass index
- When ship runs its `npm test` gate
- Then the gate runs `npm test` and the report names why

### Requirement: The lawbook's own output is not work

The system SHALL exclude `lawbook/changes/`, `lawbook/specs/`, `lawbook/anchors/` and `.speclaw/` from the files a ship measures and from the fingerprint that decides whether the Stop hook ships again.

#### Scenario: Archive output after a ship
- Given a branch whose work was shipped by the Stop hook
- When an archive promotes a canonical spec under `lawbook/specs/` and seals an anchor under `lawbook/anchors/`
- Then the next Stop hook skips with `unchanged-since-last-ship`

### Requirement: The test gate stays inside the test script

WHEN the test gate runs an affected-test selection in place of the project's `test` script and the root `scripts.test` names the packages it runs (`--workspace`, `-w`, `--prefix`, `cd <dir> &&`), the system SHALL leave out of the gate every selected test outside those packages, and SHALL apply no restriction when the script names no package, runs every workspace, or names one it cannot place.

#### Scenario: An e2e workspace the test script never runs
- Given a root `scripts.test` of `npm test --workspace api` and a change reached by tests in `apps/api` and `apps/e2e`
- When the test gate runs
- Then only the `apps/api` tests run and the gate's scope reports the `apps/e2e` test as outside the test script's packages

#### Scenario: In-script tests that no subset command fits
- Given a root `scripts.test` of `npm test --workspace api`, an `apps/api` runner whose test glob does not take the affected `apps/api` test, and an affected test in `apps/e2e`
- When the test gate runs
- Then the gate runs the project's own test script and no command reaches `apps/e2e`

#### Scenario: A script that names no package
- Given a root `scripts.test` of `vitest run`
- When the test gate runs
- Then every affected test is selected, as before

### Requirement: Stop gates cool down when configured

WHERE `ship.cooldownMinutes` is above 0, WHEN a stop finds changed work on the branch whose last passing ship is within that many minutes, the system SHALL skip the ship as `cooling-down`, and SHALL ship at the first stop past the window.

#### Scenario: Work within the window waits for a later stop
- Given `ship.cooldownMinutes: 30` and a passing ship on the branch a moment ago
- When the work changes and the agent stops
- Then the stop is skipped as `cooling-down`

#### Scenario: No cooldown by default
- Given no `ship.cooldownMinutes`
- When the work changes after a passing ship and the agent stops
- Then the change ships

### Requirement: The stop reuses the agent's green test run

WHEN the agent ran a test command that passed after the last edit to any changed file, with every setup step the planned test command runs and no filter that runs part of a file, the stop SHALL NOT run again the planned test files that command ran, and the report SHALL cite that run and its output.

#### Scenario: Whole suite already green
- Given a change whose agent ran `npm test` green after its last edit
- When the stop runs its `npm test` gate
- Then no test command runs and the gate's scope cites the agent's run

#### Scenario: Edited after the run
- Given a green run recorded before the last edit
- When the stop runs its test gate
- Then the planned tests run

#### Scenario: Filtered run
- Given a green run that used `--test-name-pattern`
- When the stop runs its test gate
- Then the planned tests run

### Requirement: A failing test run points at lawbook_investigate

WHEN a Bash test command fails (a `PostToolUseFailure`, or a `PostToolUse` whose output shows failures), the hook SHALL suggest `lawbook_investigate` with the failing output as `stackTrace`, at most once per failure signature per hour; a passing run SHALL get no hint.

#### Scenario: Failing run
- Given an indexed project
- When `npm test` fails with `not ok 1`
- Then the hook context names `lawbook_investigate`

#### Scenario: Passing run
- Given an indexed project
- When `npx vitest run` passes
- Then the hook returns no hint and records the run

### Requirement: Ship times the harness stages from their evidence

WHEN ship writes or advances a change's harness, each history entry SHALL carry the time its evidence shows — exploring at the first Compass lookup or edit since the branch was created, implementing at the first edit (oldest branch commit or uncommitted change), planning when the level was confirmed, testing at the gates' start, and archiving or reviewing at their end — never earlier than the entry before it. At level 1+ ship SHALL record the work only up to `implementing` and SHALL NOT record a review verdict.

#### Scenario: Level 0 stop
- Given a branch with a Compass lookup and a commit hours before the stop
- When ship archives the change
- Then exploring and implementing carry those times and testing carries the gates' start

#### Scenario: Level 1+ stop
- Given a documented level 1 change and passing gates
- When ship runs
- Then the harness stops at `implementing` with no review verdict

### Requirement: The Stop hook is branch-agnostic

WHEN the `Stop` hook runs on the base branch (`main` or `master`) with work outside the lawbook's own output, the system SHALL ship the change last shipped on that branch while no commit has landed since, and otherwise SHALL block the stop once with how to record the work and SHALL tell the user.

#### Scenario: Unrecorded trunk work is never skipped in silence
- Given a repository on `main` with an uncommitted change and no ship marker
- When the Stop hook runs
- Then it returns `decision: block` with a reason naming `speclaw ship <change> --summary` and a system message for the user

#### Scenario: A change named on trunk keeps its work until the commit
- Given a change shipped by name on `main`
- When more work is made before any commit and the Stop hook runs
- Then the hook ships the same change

#### Scenario: The commit closes a trunk change
- Given a change shipped by name on `main` and then committed
- When new work is made and the Stop hook runs
- Then the work is reported as unrecorded, listing the open changes it may continue

#### Scenario: The block never loops
- Given a stop the hook already blocked (`stop_hook_active`)
- When the Stop hook runs again on the same unrecorded work
- Then it does not block and the user is told the work was left unrecorded

### Requirement: Untracked files the index ignores are not the change's work `req~untracked-vendor-not-work~1`

Needs: impl, itest

WHEN ship lists the change's files, the system SHALL leave out every untracked file that matches the index's `ignore` globs (`node_modules/**`, `dist/**`, `vendor/**`, … from `.speclaw/affected.json`), and SHALL keep tracked files whatever their path.

#### Scenario: A dependency install not yet gitignored
- Given a branch that edits `a.js` and an untracked `node_modules/` and `dist/` that `.gitignore` does not list
- When ship measures the change
- Then its files are only `a.js` and it owes no level 2+ artifact
