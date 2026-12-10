# Review: untracked-vendor-files
Verdict: PASS
## Blocking
- none
## Non-blocking
- src/modules/lawbook/ship.ts:363 — the default `ignore` includes `**/generated/**`, `dist/**` and `vendor/**`, so a new untracked hand-written file under e.g. `src/generated/` is left out of `files` and the fingerprint until it is `git add`ed. Once tracked it counts again (spec: tracked files are kept whatever their path), so this is acceptable. A one-line note in bugfix.md §5 would help.
- src/modules/lawbook/ship.ts:363 — `loadAffectedConfig` throws on a malformed `.speclaw/affected.json`, and `untrackedFiles` now inherits that throw. This adds no new failure mode, because ship already calls it in `smallFix` (ship.ts:610) and `gatherSignals` (levels.ts:382).
- src/modules/lawbook/ship.ts:363 — the config is re-read on every `untrackedFiles` call (both `branchFiles` and `workFingerprint`). The cost is negligible, but it could be loaded once per ship.
- test/integration/ship.test.ts:1060 — the test asserts `files` and `pending`, not `workFingerprint`. Adding a check that editing `node_modules/dep/index.js` after a ship leaves the fingerprint unchanged would cover the Stop-hook half of the blast radius named in bugfix.md §4.
## Checked
- Fix filters untracked files only (`git ls-files --others --exclude-standard`). Tracked and committed paths are unaffected, which is the right boundary.
- Red-first: reports/backend.md:22-31 shows the failing assertion (`dist/a.js`, `node_modules/dep/*` in actual). The test runs in a throwaway `gitFixture` with no real checkout or network. It is tagged `req~untracked-vendor-not-work~1`.
- bugfix.md: real sections. Root cause cites ship.ts:362, and §7 matches the new requirement in specs/ship/spec.md:345-352.
- Delta spec has the same requirements and scenarios as canonical lawbook/specs/ship/spec.md, plus only the new requirement and scenario (75 vs 73 headings). This was compared by heading counts and the new block, not a full text diff.
- CHANGELOG.md:16-20 has the 2.1.4 Fixed entry. tasks.md is all checked, and each task matches the code or artifacts.
- No ts-ignore, lint disables or lowered gates in the diff. The docstring states the constraint, per the documentation standard.
