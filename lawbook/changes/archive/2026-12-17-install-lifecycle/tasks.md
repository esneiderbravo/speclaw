# Tasks — install-lifecycle

## 0. Branch

- [x] 0.1 Create the branch `feat/install-lifecycle`

## 1. Implementation

- [x] 1.1 `uninstall.ts`: plan (hooks, MCP JSON/TOML, links, owned paths, local state, `.gitignore` blocks) and apply
- [x] 1.2 `removeTomlServer`; export `isStockMcpEntry`
- [x] 1.3 `speclaw uninstall [--dry-run] [--yes]` (refuses without a TTY), help, dispatch
- [x] 1.4 `claude-scope.ts` + `doctor` warning for a user/local-scope `speclaw`

## 2. Verification

- [x] 2.1 Tests: `uninstall.test.ts` (integration), `claude-scope.test.ts`, e2e `uninstall.test.ts`, doctor shadow test; doctor tests use a temp `HOME`
- [x] 2.2 Run the quality gates and verify they pass
- [x] 2.3 Manual verification: init for claude/cursor/codex in a temp repo, dry run, refused without TTY, `--yes`; doctor on this machine
- [x] 2.4 Docs: README, CHANGELOG
- [x] 2.5 Write the discipline reports under reports/
- [x] 2.6 Archive the change within the same PR
