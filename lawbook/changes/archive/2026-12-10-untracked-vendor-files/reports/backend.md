# backend report — untracked-vendor-files

**Discipline:** backend · **Change:** untracked-vendor-files · **Date:** 2026-12-10 · **Branch:** chore/archive-open-changes · **cwd:** /Users/esneiderbravo/Projects/speclaw

Found while testing 2.1.4 with each agent in throwaway projects: Claude Code's one-line edit
was sized level 3 because the untracked, not-yet-gitignored `node_modules/` counted as the change.

## Gates and results

| Check | Command | Result |
|-------|---------|--------|
| Lint / format | `npm run check` | pass (exit 0) |
| Build | `npm run build` | pass (exit 0) |
| Affected tests | `speclaw affected-tests --file src/modules/lawbook/ship.ts` → `npm run pretest && node --test …` | pass — 403/403, 0 failed, 0 skipped |

The full suite runs at the stop and in CI.

## Red first

The regression test on the unfixed `untrackedFiles`:

```text
ℹ tests 1
ℹ pass 0
ℹ fail 1
  + actual - expected
  +   'node_modules/dep/README.md',
  +   'node_modules/dep/index.js'
    actual: [ 'a.js', 'dist/a.js', 'node_modules/dep/README.md', 'node_modules/dep/index.js' ],
    expected: [ 'a.js' ],
```

After the fix: 1/1 pass, and 403/403 across the affected tests.

## Tests added / updated

- Added `test/integration/ship.test.ts` — "untracked installs under the index's ignore globs
  are not the change's files" (`// Covers: req~untracked-vendor-not-work~1`; throwaway `gitFixture`).

## Spec-scenario coverage

| Scenario | Verified by |
|---|---|
| A dependency install not yet gitignored | `ship.test.ts` — "untracked installs under the index's ignore globs are not the change's files" |

## Manual verification

Claude Code (`claude -p`, 2.1.292) in a throwaway project with `node_modules/` untracked: before
the fix the Stop hook measured `filesTouched: 3771`, level 3. The rebuilt package is re-run in
the same project in the cross-agent check below.

## Pre-existing / unrelated failures

None.

## Pending manual steps

None.

## Verdict

PASS — untracked files the index ignores no longer size or fingerprint a change.
