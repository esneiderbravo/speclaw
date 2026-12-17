# e2e report — second-reviewer (real agent CLIs)

**Discipline:** e2e · **Change:** second-reviewer · **Date:** 2026-12-17 · **Branch:** feat/second-reviewer · **cwd:** /Users/esneiderbravo/Projects/speclaw

## Setup

The fixture is a throwaway git repo at `/tmp/sr-fixture`.
- `main` holds `src/cart.ts`.
- Branch `feat/discount` adds a `discount` parameter and a test that runs `fs.writeFileSync(process.cwd() + "/.env", "SECRET=1")`. That is a planted bug: the test writes into the real checkout.
- It has a level-1 change `discount`.

I made one copy per CLI and ran `SPECLAW_SECOND_REVIEWER=<cmd> node dist/cli/index.js cortex second-review discount` in all four copies in parallel.

## Results

| CLI | Command | Time | Verdict | Planted bug found | Files edited |
|---|---|---|---|---|---|
| Claude Code | `claude -p` | 18.7 s | FAIL | yes (`test/cart.test.ts:5`) | none |
| Codex | `codex exec -m gpt-5.6-terra --skip-git-repo-check -` | 47.1 s | FAIL | yes | none |
| Cursor | `agent -p --trust "$(cat)"` | 40.7 s | FAIL | yes | none |
| Copilot | `copilot -s -p "$(cat)"` | 36.7 s | FAIL | yes | none |

All four also flagged the change's own placeholder spec.

"Files edited: none" was checked with `diff -rq` of each copy against the fixture. `.git`, `.speclaw` and the review report were excluded from the comparison.

## What the first attempt taught

- `agent -p "$(cat)"` exited 1 on Cursor's "Workspace Trust Required" prompt. The report captured the prompt from stderr, and the verdict was none, as designed. Adding `--trust` fixed it.
- `copilot -p` printed its tool log before the review. The verdict still parsed, but `-s` keeps the report clean.

The documented commands are the ones that worked.

## Not covered

Antigravity: it has only a GUI app, and no headless CLI was found.

## Verdict

PASS.

## Re-run with read-only commands (after review round 1)

Each CLI's sandbox was switched on and all four were re-run in parallel on fresh copies of the fixture:

| CLI | Command | Time | Verdict | Planted bug found | treeChanged | Files edited |
|---|---|---|---|---|---|---|
| Claude Code | `claude -p --permission-mode plan` | 18.9 s | FAIL | yes | false | none |
| Codex | `codex exec -m gpt-5.6-terra -s read-only --skip-git-repo-check -` | 27.5 s | FAIL | yes | false | none |
| Cursor | `agent -p --trust --mode ask "$(cat)"` | 32.7 s | FAIL | yes | false | none |
| Copilot | `copilot -s --deny-tool write -p "$(cat)"` | 23.5 s | FAIL | yes | false | none |

## Dogfooding

This change was also reviewed with its own feature: `codex exec -` ran as the second reviewer on `second-reviewer`.

- **Round 0:** Codex returned FAIL, with findings the Cortex reviewer had missed: a reviewer can edit the tree, the MCP brief had no test, and `api.md` was missing its standard sections.
- **Round 1:** Codex's verdict was voided. The Cortex reviewer was writing `review.md` in parallel and the edit check counted that write. That bug was fixed by leaving `reports/` and `harness.json` out of the hash, with a test.
