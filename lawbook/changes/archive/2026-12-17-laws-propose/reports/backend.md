# backend report — laws-propose

**Discipline:** backend · **Change:** laws-propose · **Date:** 2026-12-17 · **Branch:** feat/laws-propose · **cwd:** /Users/esneiderbravo/Projects/speclaw

## Gates and results

| Check | Command | Result |
|-------|---------|--------|
| Lint / format | `npm run check` | pass (exit 0) — it first caught `\Z` in two lookaheads (a literal "Z" in JS, which cut a section at the first capital Z); fixed and pinned by a test finding that starts with "Zod" |
| Build | `npm run build` | pass (exit 0) |
| Affected tests | `speclaw affected-tests --file src/cli/commands/laws.ts` (+ propose-laws, e2e) | pass — 47/47, 0 failed (after review) |

The full suite runs at the stop and in CI.

## Tests added

- `test/integration/propose-laws.test.ts`: a class in two changes is proposed with both, one change
  is not; a re-review's "none. …fixed" is ignored; non-blocking findings are not evidence; scope
  `src/cli/commands/**`, `src/modules/foundation/**` from the changed files; `--min-changes 3`
  proposes nothing; the rendered file parses as one `status: draft`, `feedback` law whose prose
  stops before its evidence; no archive → none.
- `test/e2e/laws-propose.test.ts` (built CLI): list, `--json`, `--write` file named
  `laws-<date>.md` with `status: draft`, `docs/standards/` unchanged, `--min-changes 0` exits 1.

## Manual verification

On this repository's 27 archived changes (10 with reworks):

| Proposal | Changes | Scope |
|---|---|---|
| `law~api-report~1` A changed contract owes reports/api.md | ship-measures-level, lean-tools, first-edit-context, compact-brief, doctor-npx-resolution | `src/cli/commands/**`, `src/modules/compass/**`, `src/shared/**` |
| `law~spec-drift~1` Specs say what the code does | bench-harness, hook-profiles | `src/**` (bench-harness touched only scripts/) |
| `law~user-data-loss~1` Never lose what the user wrote | codex-mcp-toml, hook-profiles | `src/modules/foundation/**` |

A first cut also counted re-review lines ("- none. The blocker from review 1 is fixed…") and
proposed a red-first law for two changes that never lacked red-first evidence; fixed by ignoring
findings that start with "none". `--write` in a temp copy of `lawbook/` parsed back as 3 draft
laws with clean prose.

## After review (folded in)

- Patterns narrowed: user-data-loss needs the loss verb within 40 characters of a user object
  (`dropped the null check; see line 14`, `dropdown … user-facing` no longer match);
  real-data-tests needs a test word; stub needs an artifact noun. A finding counts for one class
  (first in order), so "the spec requires api.md" is an api-report only. New test: ordinary review
  language proposes nothing.
- `--write` refuses an existing same-day file without `--force` (the drafts may hold edits).
- A law id already in `docs/standards` is not proposed again (`laws.ts` passes the known ids;
  the lawbook module does not import foundation).
- `propose` is listed in the unknown-subcommand hint and the help.

On this repository it now proposes two: `law~api-report~1` (5 changes) and `law~spec-drift~1`
(bench-harness, hook-profiles). `law~user-data-loss~1` dropped to one change (codex-mcp-toml):
hook-profiles' note ("…could drop all laws; spec said reject manifest") now counts as spec drift
only.

## Spec-scenario coverage

| Scenario | Verified by |
|---|---|
| A defect class that recurs | integration "a defect class that sent two changes back…" |
| A fixed blocker in a re-review | same test ("fixed-later" change) |
| Drafts only | integration "the proposals file holds draft laws…"; e2e (standards unchanged) |

## Pre-existing / unrelated failures

None.

## Pending manual steps

None — adopting a proposal is the team's decision, by design.

## Verdict

PASS — recurring review failures become reviewable draft laws.
