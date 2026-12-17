# api report — lawbook-mine

**Discipline:** api · **Change:** lawbook-mine · **Date:** 2026-12-17 · **Branch:** feat/lawbook-mine · **cwd:** /Users/esneiderbravo/Projects/speclaw

## Contract

**`speclaw lawbook mine <path> [--capability C] [--change N] [--json]`** — new CLI subcommand; no MCP tool.
**Auth:** none, local. Reads `.speclaw/` (Compass index) and the test files it names; writes only the new change under `lawbook/changes/`.

| Invocation | stdout | Writes | exit |
|---|---|---|---|
| `mine <path>` | `✓ mined <path>: <n> requirement(s), <m> scenario(s) → lawbook/changes/<change>/specs/<cap>/spec.md`, then a hint to write the SHALLs and drop the marker | level-2 change `mine-<cap>` (proposal/design/tasks scaffold + mined spec) | 0 |
| `--json` | `{ change, capability, specPath, requirements, scenarios }` | same | 0 |
| `--capability C` / `--change N` | as above with those names (default capability: the path's last segment, extension dropped, kebab-cased) | same | 0 |
| no `<path>` | usage error | nothing | 1 |
| no index | `no Compass index — run \`speclaw index\` first` | nothing | 1 |
| nothing indexed under path | `nothing indexed under <path>` | nothing | 1 |
| nothing used from outside / by tests | `nothing under <path> is used from outside it or by a test` | nothing | 1 |
| capability not kebab-case (e.g. target `.`, `--capability ../x`) | `capability "<c>" is not kebab-case — pass --capability <name>` | nothing | 1 |
| capability has a canonical spec | `lawbook/specs/<cap>/spec.md exists — … pass --capability <new name>` | nothing | 1 |
| change name already exists | `scaffoldFeature`'s existing-change error | nothing | 1 |

The spec: `# <cap>`, `<!-- speclaw:placeholder-delta -->`, a how-to comment, then per symbol
`### Requirement: <humanized name>`, `<!-- \`sym\` (kind) at file:line — used by … -->`, a
`WHEN … the system SHALL …` line, and per test `#### Scenario: <title>` + `<!-- file:line -->` +
Given/When/Then placeholders. `<path>` is an exact, case-sensitive path prefix; `.` is the whole project. Guarantees: deterministic for a given index; at most 25
requirements, 5 scenarios each; `lawbook sync` refuses the draft while the marker is present.

## How it was exercised

e2e (`test/e2e/lawbook-mine.test.ts`, built CLI in a `tmpRepo`): no index → exit≠0 naming
`speclaw index`; `--json` shape exact; human line with `--capability/--change`. Integration tests
cover the existing-capability refusal and `sync` refusal. Manually on this repo: a real draft for
`src/modules/lawbook/propose-laws.ts` validated (one advisory placeholder warning) and `sync`
refused it; the trial change was then deleted. No real data store involved.

## Verdict

PASS — every status of the new command is documented and exercised.
