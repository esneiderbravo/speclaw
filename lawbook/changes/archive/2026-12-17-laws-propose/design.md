# Design — laws-propose

## The signals that already exist

Archived harnesses keep every `rework` with its note ("Review FAIL: api.md owed for …"); archived
reviews keep their `## Blocking` list. Re-reviews overwrite review.md, so the rework note is the
durable signal; review findings add detail when they survive. Non-blocking findings are ignored:
a draft law should come from what actually stopped a change.

## Fixed classes, not a model

Seven patterns, each with the prose a team would write. Deterministic — the same history always
proposes the same laws — and reviewable in one file. A new recurring class is a code change with
a test, like any law engine change. Counting is by distinct change, so one review that names the
same gap five times proposes nothing alone.

## Scope from the work, not a guess

For each class, the `src/` files the affected changes touched (their ship report's `Files changed`)
are reduced to the deepest directories shared by at least two of them, at most three globs. The
proposal is a starting point the person tightens before adopting it.

## Drafts the parser already understands

The output is `speclaw:law` blocks with `status: draft`: `laws compile`, `verify` and the hooks
already treat drafts as inactive. Each law's evidence sits under its own `### Evidence` heading,
because a law's prose runs to the next heading — without it the evidence would become the law.
