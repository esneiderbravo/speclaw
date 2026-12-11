# Design — codex-mcp-toml

## One table, edited as text

speclaw owns exactly one TOML table, `[mcp_servers.speclaw]`, with two keys it writes
(`command`, `args`). `readTomlServer` finds that header, takes the lines up to the next table
header, and accepts it as ours only when every non-comment line is `command = "<str>"` or
`args = [<str>, …]` (basic TOML strings and arrays of them are valid JSON, so `JSON.parse` reads
them). Anything else — another key, a `[mcp_servers.speclaw.env]` sub-table, an inline
`speclaw = { … }` or dotted `mcp_servers.speclaw.command = …` elsewhere — is `custom` and never
touched. `upsertTomlServer` replaces our table in place (keeping the blank lines before the next
table) or appends it after a blank line. Every other byte of the file is the user's.

Decision: no TOML library. A full parser and serializer would re-format the user's file on write;
a textual edit of a table we own cannot.

Rework 1: a re-pin rewrites only the `command =` and `args =` lines in place — header, comments
(between or after the keys), blank lines and the file's line ending (`\r\n` kept) are untouched.
Quoted (`[mcp_servers."speclaw"]`), inline (`mcp_servers = { speclaw = … }`, `speclaw = {…}`
under `[mcp_servers]`) and dotted root keys are the user's: speclaw never adds a second table
beside them. A `speclaw` key inside an unrelated table is not a definition.

## Same rules as JSON

Missing → write pinned; stock npx launcher pinned elsewhere or unpinned → re-pin; same pin → skip;
custom → keep. `isStockMcpEntry` is shared between both formats.

## `.gitignore`

`.codex/config.toml` is added to `.gitignore` like every agent MCP file speclaw writes (per-developer
wiring, re-pinned by `update`). A team that commits its own `.codex/config.toml` keeps it tracked —
`.gitignore` does not untrack a file — and speclaw's table then lands in that committed file; such a
team can keep a custom `speclaw` entry, which speclaw leaves alone.

## Trust is read, never written

Codex loads a project's `.codex/config.toml` only for a trusted project
(`[projects."<dir>"] trust_level = "trusted"` in `$CODEX_HOME/config.toml`); Copilot reads a
workspace `.mcp.json` only for a folder in `trustedFolders` (`~/.copilot/config.json`). `doctor`
checks both — the path and its realpath, Copilot ancestors included — and warns with the step the
user owes. `null` (no config for that agent on this machine) is not a warning: the agent will ask
on first run.
