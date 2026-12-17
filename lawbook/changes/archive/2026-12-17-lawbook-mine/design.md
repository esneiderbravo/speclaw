# Design — lawbook-mine

## The contract is what others use

A spec states what a module guarantees its callers, so the candidates are the top-level nodes
(no `parent_id`, not the file node) of non-test files under the target, kept when an edge from a
non-test file outside the target, or from a test, resolves to them. Symbols used only inside the
target are implementation. Ranking: most outside users, then most tests, then name; capped at 25
so a too-broad target yields a reviewable draft (narrow the path for more).

## Scenarios from test titles

Edges carry their source line. In a test file, the title enclosing a reference is the last
`test(`/`it(` call at or before that line — line-based, no parser, good enough for the usual
`node:test`/jest/vitest/mocha style. Five per requirement, deduplicated per test.

## A draft that cannot pass as written

The spec starts with `PLACEHOLDER_DELTA_MARKER`: `validate` warns and `sync` refuses, the same
gate `lawbook draft` uses, so a mined skeleton never becomes a canonical spec unwritten. Each
requirement carries the symbol, its definition and its callers as an HTML comment — the evidence
the writer needs. `sync` replaces a canonical spec wholesale, so mining into a capability that
already has one is refused before anything is written.

## Placement

Lives in the lawbook module and reads the Compass DB (`openDb`), like other lawbook readers; no
foundation import, no cycle.
