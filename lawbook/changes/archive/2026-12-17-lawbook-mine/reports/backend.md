# backend report — lawbook-mine

**Discipline:** backend · **Change:** lawbook-mine · **Date:** 2026-12-17 · **Branch:** feat/lawbook-mine · **cwd:** /Users/esneiderbravo/Projects/speclaw

## Gates and results

| Check | Command | Result |
|-------|---------|--------|
| Lint / format | `npm run check` | pass (exit 0) |
| Build | `npm run build` | pass (exit 0) |
| Affected + new tests | `speclaw affected-tests --file src/modules/lawbook/mine.ts --file src/cli/commands/lawbook.ts --file src/cli/lib/help.ts` (cli, help, reindex-file-cli) + both `lawbook-mine` tests | pass — 121/121, 0 failed |

The full suite runs at the stop and in CI.

## Tests added

- `test/integration/lawbook-mine.test.ts`: `discount` (used by `src/cart.ts`, tested) is mined
  first with its caller and both test titles (an escaped quote in a title is unescaped); `round`
  (used only inside the target) is not; an unindexed path throws; `mineIntoChange` writes
  `mine-billing` with the marker, the caller comment and scenario lines, and `specSync` refuses it;
  an existing canonical spec is refused and no change is written; an untested symbol gets one
  scenario to write.
- `test/e2e/lawbook-mine.test.ts`: the CLI contract (see `api.md`).

## Spec scenarios

| Scenario | Verified by |
|---|---|
| A module with outside callers and tests | integration test 1 + 2 |
| The draft cannot be synced unwritten | integration test 2 (`specSync` throws), manual sync on this repo |
| An existing capability is not overwritten | integration test 2 |
| No index | e2e |

## Manual verification

`mineRequirements` on this repository (read-only), ~0.1 s each:

| Target | Requirements | Scenarios | Top (outside users / tests) |
|---|---|---|---|
| `src/modules/compass` | 25 (cap) | 67 | openDb (7/5), indexExists (7/2), affectedTests (4/5), buildIndex (3/5) |
| `src/shared` | 25 (cap) | 56 | pkgVersion (9/5), isGitRepo (7/1), RegisterOpts (7/0) |
| `src/cli` | 22 | 44 | list (2/3), parseFlags (0/5), runLock (0/5) |
| `src/modules/lawbook/resume.ts` | 1 | 0 | resumeBrief (1/0) — its tests run the CLI, so it gets one scenario to write |

`lawbook mine src/modules/lawbook/propose-laws.ts` wrote 2 requirements / 6 scenarios whose
titles are the real test names; `lawbook validate` passed with the placeholder warning and
`lawbook sync` refused it. The trial change was deleted.

## Pre-existing failures

None.

## Pending manual steps

None.

## Verdict

PASS.

## After review (folded in)

- The target matches as an exact, case-sensitive path prefix (`substr(…) = ? || '/'`), not
  `LIKE`: `src/user_api` no longer pulls in `src/userXapi`, nor `src/USER_API` match `src/user_api`.
- `.` mines the whole project instead of reporting "nothing indexed under .".
- The capability is kebab-checked (dashes trimmed) before it reaches a path or any mining runs:
  `.` or `../x` fail with `not kebab-case — pass --capability <name>`.
- New integration test for all three; affected + new tests 116/116 pass, `npm run check` clean.
