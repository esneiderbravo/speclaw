# Draft a spec for code that has none, from the Compass index (2.1.14)

## Why

Roadmap PR 7, from the ECC comparison. Adopting speclaw on an existing repository starts with no
specs: every capability has to be written from scratch before the coverage gate, the drift check
and the delta workflow mean anything. Compass already knows what each module offers the rest of
the code (who calls what) and which tests exercise it — the skeleton of a spec.

## What changes

`speclaw lawbook mine <path> [--capability C] [--change N] [--json]`:
- takes the top-level symbols under `<path>` that non-test code outside it references, or that a
  test references — the module's contract — most used first, at most 25;
- for each, the tests that exercise it: the `test(…)`/`it(…)` title enclosing each test reference,
  at most five;
- scaffolds a level-2 change (`mine-<capability>` by default) whose delta spec has one
  `### Requirement:` per symbol (definition and callers as a comment, a SHALL to write) and one
  `#### Scenario:` per test title (an untested symbol gets one to write);
- the draft carries the placeholder marker, so `lawbook sync` refuses it until a person or agent
  writes the requirements; a capability that already has a canonical spec is refused.

No model: the same index always mines the same draft.

## Impact

New `src/modules/lawbook/mine.ts`; `lawbook mine` in `src/cli/commands/lawbook.ts` and help.
No MCP tool change. Read-only on the index; writes only the new change.
