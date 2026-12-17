# Review: lawbook-mine
Verdict: PASS
## Blocking
- none
## Non-blocking
- src/modules/lawbook/mine.ts:79 — `f.path LIKE ? || '/%'` treats `_`/`%` in the target as wildcards, and SQLite LIKE ignores ASCII case. So `src/user_api` also matches `src/userXapi/...`, and `src/Billing` matches `src/billing/...`. Symbols from those sibling modules get into the draft, and `inTarget` (line 72) then counts their callers as "outside". Fix: `substr(f.path, 1, length(?) + 1) = ? || '/'` or `LIKE ... ESCAPE '\'` with the prefix escaped, plus a test with an underscore sibling.
- src/modules/lawbook/mine.ts:71 — target `.` (whole repo) keeps prefix `.` and fails with `nothing indexed under .`, which reads as "no index". An absolute path fails the same way. Normalize `.` to the root, or reject it with a clear message.
- src/modules/lawbook/mine.ts:222-225 — the derived capability is not trimmed. `.` gives `-` and `__init__.py` gives `-init-`. `scaffoldFeature` rejects these as non-kebab, but only after the mine has run. Strip leading/trailing dashes and fail early with "pass --capability".
- src/modules/lawbook/mine.ts:226 — the canonical-spec check runs on a user `--capability` before kebab validation, so `../x` probes a path outside `lawbook/specs`. It is read-only and `scaffoldFeature` rejects it next. Validate first.
- src/modules/lawbook/mine.ts:234-242 — `scaffoldFeature` writes the change and only then is the mined spec written. If that write fails, a change is left with the generic stub delta. Low risk; note only.
- src/modules/lawbook/mine.ts:36,54 — test-title mapping needs the title on the same line as `test(`/`it(`. It also gives a reference in a helper defined after a test to the test before it. This is a heuristic, so only the docs need to say so.
- lawbook/changes/lawbook-mine/tasks.md:20 — 2.6 "Archive" is checked while the change is still active. The archive gate forces this, but the box is ticked ahead of the work.
- lawbook/changes/lawbook-mine/reports/backend.md:45-47 — the manual trial wrote a change into the real checkout and then deleted it. That is the project tree, not user data, but a temp copy would be cleaner.

Checked and fine: lawbook imports only compass/db (same as drift/investigate), with no foundation import and no cycle. `api.md` lists every exit path in the code (`req` usage error, no index, nothing indexed, nothing used, canonical exists, change exists). All 4 scenarios map to tests. `Covers: req~lawbook-mine~1` is on the impl and both tests. Tests use `tmpRepo`. No suppressions. CHANGELOG and the 2.1.14 bump are present.
