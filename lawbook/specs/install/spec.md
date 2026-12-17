# install

How speclaw leaves a project: what it takes back out, what it leaves to the team, and how it
reports a speclaw it did not install.

### Requirement: Uninstall removes speclaw's wiring and keeps the project's content `req~uninstall~1`

Needs: impl, utest

WHEN the user runs `speclaw uninstall`, the system SHALL remove speclaw's hooks and stock MCP entries from each agent's config, the agent links into `ai-specs/`, `ai-specs/`, `.speclaw/`, `speclaw.lock` and its `# speclaw` blocks in `.gitignore`, SHALL leave every hook, MCP entry, setting and ignore line it did not write, and SHALL keep and list `LAWS.md`, `CLAUDE.md`, `AGENTS.md`, `docs/standards/`, `lawbook/` and `CODEOWNERS`.

#### Scenario: A project with the user's own config beside speclaw's
- Given speclaw installed for Claude Code, Cursor and Codex, a user `Stop` hook and permissions in `.claude/settings.json`, a user MCP server in `.cursor/mcp.json`, a `model` in `.codex/config.toml`, and `node_modules/` in `.gitignore`
- When `speclaw uninstall --yes` runs
- Then speclaw's hooks, MCP entries, links and local state are gone, every user setting keeps its value (JSON files may be re-formatted; `.gitignore` and TOML keep their bytes), and `LAWS.md` and `docs/standards/` remain

#### Scenario: A look first
- Given speclaw installed
- When `speclaw uninstall --dry-run` runs
- Then the plan is printed and nothing changes

#### Scenario: No terminal, no consent
- Given speclaw installed and no TTY
- When `speclaw uninstall` runs without `--yes`
- Then it exits 1 and removes nothing

#### Scenario: A custom speclaw entry
- Given `.mcp.json` holds a `speclaw` server the user pointed at their own build
- When speclaw is uninstalled
- Then that entry stays

### Requirement: A speclaw outside the project is reported `req~claude-scope-shadow~1`

Needs: impl, utest

WHEN `speclaw doctor` checks a Claude Code project and Claude Code has a `speclaw` MCP server at user scope (`~/.claude.json` `mcpServers`) or local scope (`projects[<dir>].mcpServers`), the system SHALL warn that it may run instead of the project's pinned server and name the `claude mcp remove speclaw -s <scope>` command, reading that config only.

#### Scenario: A user-scope speclaw
- Given `~/.claude.json` registers `speclaw` as `npx -y @esneiderbravo/speclaw mcp`
- When `speclaw doctor` runs
- Then `mcp · claude` warns and names `claude mcp remove speclaw -s user`
