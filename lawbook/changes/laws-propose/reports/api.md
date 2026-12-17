# api report — laws-propose

**Discipline:** api · **Change:** laws-propose · **Date:** 2026-12-17 · **Branch:** feat/laws-propose · **cwd:** /Users/esneiderbravo/Projects/speclaw

## Contract

**`speclaw laws propose [--min-changes N] [--json] [--write]`** — new CLI subcommand; no MCP tool.
**Auth:** none, local, read-only except `--write`.

| Invocation | stdout | Writes | exit |
|---|---|---|---|
| (default) | heading, then per proposal `<id>  <title>`, `sent back <n>: <changes>`, `scope: <globs>`; or `no defect class sent back <N> or more archived changes` | nothing | 0 |
| `--json` | `LawProposal[]`: `{ id, title, prose, changes[], evidence[{change, source: "rework"\|"review", text}], scope[] }` | nothing | 0 |
| `--write` | `<n> draft law(s) → lawbook/proposals/laws-<date>.md (review them; nothing is active)` | that file (overwritten for the same date) | 0 |
| `--min-changes` < 1 or not a whole number | error | nothing | 1 |

The written file: a heading, how to adopt, then per proposal a `## <title>`, a `speclaw:law` block
(`severity: warn`, `enforcement: feedback`, `verification: path`, `status: draft`, `scope`), the
prose, and `### Evidence`. Guarantees: never edits `docs/standards/` or any law source; never
activates a law (drafts do not block, gate, or reach hooks); deterministic for a given archive.

## How it was exercised

Integration and e2e tests (`backend.md`) in `tmpRepo` fixtures; a run on this repo's archive
(read-only) and `--write` in a temp copy of `lawbook/`.

## Verdict

PASS — a read-only report plus one draft file, both documented.
