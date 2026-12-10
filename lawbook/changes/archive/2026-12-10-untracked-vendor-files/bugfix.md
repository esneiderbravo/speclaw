# Bugfix: untracked-vendor-files

**Level:** 1 · **Type:** bug · **Severity:** normal

## 1. Observed symptom

In a fresh project whose `.gitignore` does not list `node_modules/` yet, a one-line edit made
by Claude Code was sized by the `Stop` hook as level 3 (`filesTouched: 3771`, `apiSurface`
listing `node_modules/@modelcontextprotocol/...`), and the agent was sent back to write
`proposal.md`, `design.md` and `reports/api.md` for it. Seen while testing 2.1.4 in a throwaway
project with Claude Code.

## 2. Minimal reproduction

`git init`, commit `a.js`, `npm i` a dependency (no `.gitignore` entry for it), branch, edit
`a.js`, run `speclaw ship` → `files` lists every file under `node_modules/`.

## 3. Root cause

`untrackedFiles` (`src/modules/lawbook/ship.ts:362`) takes `git ls-files --others
--exclude-standard` as is: anything git does not ignore counts as the change's work, even paths
the Compass index itself ignores (`ignore` in `.speclaw/affected.json`: `node_modules/**`,
`dist/**`, `vendor/**`, …).

## 4. Blast radius

`untrackedFiles` feeds `branchFiles` and `workFingerprint` in `ship.ts`: the change's files, its
measured level, its owed artifacts, and the Stop hook's "unchanged since last ship" check
(`ship-on-stop`, `ship`, `lawbook_change` action `ship`). 42 nodes, 8 modules, no public API.

## 5. Proposed fix

Filter untracked files through the index's `ignore` globs (`loadAffectedConfig`). Tracked and
committed files are untouched: a vendored file someone commits is still real work. Discarded:
having `init` add `node_modules/` to `.gitignore` — it would not cover `dist/`, `vendor/` or a
project that ran `npm i` before `init`. Trade-off: a new hand-written file under an ignored path
(`src/generated/`, say) is left out until it is `git add`ed; once tracked it counts again.

## 6. Regression test

`test/integration/ship.test.ts` — "untracked installs under the index's ignore globs are not the
change's files". Failed before the fix (`files` held `dist/a.js` and two `node_modules/` paths).

## 7. Prevention

New requirement "Untracked files the index ignores are not the change's work" in the `ship` spec.
