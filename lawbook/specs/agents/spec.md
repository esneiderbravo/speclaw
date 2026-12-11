# agents

How speclaw wires each supported agent (Claude Code, Cursor, Codex, Windsurf, the generic
`AGENTS.md` agent) into a project: links into `ai-specs/`, and the speclaw MCP server in the
config file that agent actually reads.

### Requirement: Codex gets its MCP server as TOML `req~codex-mcp-toml~1`

Needs: impl, utest

WHEN speclaw configures Codex, the system SHALL register the speclaw MCP server as a `[mcp_servers.speclaw]` table in `.codex/config.toml`, keep every other line of that file unchanged, re-pin only a table it wrote itself, leave any other `speclaw` definition untouched, and remove a `.codex/mcp.json` that holds nothing but its own stock entry.

#### Scenario: A fresh Codex setup
- Given a project with no `.codex/config.toml`
- When `speclaw agent add codex` runs
- Then `.codex/config.toml` holds `[mcp_servers.speclaw]` with `command = "npx"` and the pinned `args`, and no `.codex/mcp.json` exists

#### Scenario: The user's Codex settings
- Given a `.codex/config.toml` with a `model`, another server and speclaw's table pinned to an older version
- When speclaw configures Codex
- Then the model and the other server are unchanged and speclaw's table is pinned to the running version

#### Scenario: A custom speclaw entry
- Given a `[mcp_servers.speclaw]` table with an `env` sub-table
- When speclaw configures Codex
- Then the file is unchanged and the report says the custom entry was kept

### Requirement: Agent trust is checked, never written `req~agent-trust-read-only~1`

Needs: impl, utest

WHEN `speclaw doctor` checks an agent that loads a project's MCP config only for trusted folders, the system SHALL read the user's own agent config and warn, with the step to take, when the project is not trusted, and SHALL NOT write that config.

#### Scenario: An untrusted Codex project
- Given Codex is configured and `$CODEX_HOME/config.toml` has no trusted entry for the project
- When `speclaw doctor` runs
- Then `mcp · codex` warns that the project is not trusted and says to run `codex` there and trust it

#### Scenario: A trusted Copilot folder
- Given a folder above the project is in `trustedFolders` of `~/.copilot/config.json`
- When the trust is checked
- Then the project counts as trusted
