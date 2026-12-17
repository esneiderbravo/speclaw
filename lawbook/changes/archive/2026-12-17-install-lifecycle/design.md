# Design — install-lifecycle

## Plan, then apply

`planUninstall` reads the project and returns every step (`remove` a path, or `edit` a shared file
with its new content) plus the project content it keeps. It writes nothing, so `--dry-run` is the
same code path minus `applyUninstall`. A second plan after an uninstall is empty.

## Only what speclaw can prove is its own

- Hooks: `mergeHooks(existing, {})` — the same identity rules `update` uses (`isSpeclawHook`) —
  keeps every foreign group; other settings keys stay.
- MCP: the `speclaw` entry is removed only when `isStockMcpEntry` says speclaw wrote it (the npx
  launcher, pinned or not); Codex TOML through `readTomlServer` / `removeTomlServer`, which touch
  only speclaw's table. A file left with nothing is removed.
- Links: symlinks that point into `ai-specs/`, plus each agent's `ownedPaths`. Agent folders and
  `.claude/rules/` are removed only when left empty.
- `.gitignore`: blocks whose comment starts `# speclaw ` (the shape `ensureGitignore` writes) and
  the blank line before them.

No ownership manifest of every write was needed: each kind of write already carries an identity
(hook marker, stock launcher, link target, comment prefix). The project content is not deleted —
it is personalized and committed, and speclaw cannot tell an edited `LAWS.md` from its template.

## The speclaw you did not install

Claude Code reads MCP servers from user scope (`~/.claude.json` `mcpServers`), local scope
(`projects[<dir>].mcpServers`) and the project's `.mcp.json`; a user/local `speclaw` can win over
the project's pinned one. `claudeShadowingSpeclaw` reads that file (path and realpath keys) and
`doctor` warns on the `claude` and generic `agents` MCP checks. It never edits the user's config.
