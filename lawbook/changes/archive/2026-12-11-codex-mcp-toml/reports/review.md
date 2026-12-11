# Review: codex-mcp-toml
Verdict: PASS
## Blocking
- none. The blocker from review 1 is fixed. `upsertTomlServer` (src/shared/mcp-toml.ts:147-158) now rewrites only the `command =` and `args =` lines in our table, up to `keysEnd` (:61, the last non-comment line). The header, comments between and after the keys, blank lines and the EOL (:138) are kept. The test is test/unit/agents.test.ts:267, which covers CRLF, a comment on the header line, a comment between the keys and a comment above the next table. Its red-first output is in reports/backend.md under "Rework 1".
## Non-blocking
- src/shared/mcp-toml.ts:27 — `headerPath` treats any line that is only a bracketed value as a table header. An example is the last element `  [1, 2]` of a multi-line array of arrays in another table. When that happens, the keys after it are attributed to the wrong table until the next real header. This is rare, and it fails safe or simply misses a definition. It is not a write hazard to our table.
- src/shared/mcp-toml.ts:27 — the same regex cannot read a quoted key that contains `]` (for example `[projects."/a]b"]`), so that header is not recognised. The effect is the same as above and just as rare.
- src/shared/mcp-toml.ts:138 — a file with mixed line endings is rewritten with a single EOL (CRLF if any line uses it). This is acceptable.
- src/shared/mcp-toml.ts:71 — the root `mcp_servers = {...}` check looks for the word `speclaw` anywhere on that line. A server whose args merely mention `speclaw` therefore counts as custom. This fails safe.
- test/unit/agents.test.ts:316 — the new test has no `// Covers: req~codex-mcp-toml~1` tag, unlike its neighbours.
- src/shared/agents.ts:153-158 — `.codex/config.toml` is added to `.gitignore`. The trade-off is now documented in design.md, which I accept.
- src/shared/agent-trust.ts:59 — the `trustedFolders` key was verified live: Copilot's own warning text names it, and Copilot listed the workspace server once the probe's sandbox trusted the folder. My review-1 note is withdrawn.
- Checked and fine:
  - The scan classifies each spelling correctly (test/unit/agents.test.ts:296-322):
    - Custom (kept, never a second table): quoted `[mcp_servers."speclaw"]`, root inline `mcp_servers = {...}`, `speclaw = {...}` under `[mcp_servers]`, and dotted root `mcp_servers.speclaw.x`.
    - Not a definition: a `speclaw` key inside `[profiles.work]`.
  - A value with a trailing comment, or a multi-line `args`, still reads as custom (:94-103). Neither is ever rewritten.
  - `trust_level = 'trusted'` is accepted (agent-trust.ts:49), and the `"untrusted"` assertion is still there (agent-trust.test.ts:33-34).
  - The doctor `detail` now names Codex or GitHub Copilot CLI (doctor.ts:382).
  - tasks.md includes Step 0, gates, manual verification, docs and archive.
  - No test reads the real `~/.codex` or `~/.copilot`, and no gates are suppressed.
