# doctor-npx-resolution

**Level:** 1 (confirmed by: human)

## What changes

`speclaw doctor` gains `mcp · runs pinned version`: for each distinct version pinned in an agent's
stock npx MCP entry it runs `npx -y @esneiderbravo/speclaw@<v> --version` in the project and warns
when another version runs, naming an installed speclaw of another version above the project as a
possible cause. Why: on the maintainer's machine a stray `sudo npm i` in the home directory left
speclaw 2.0.13 in `~/node_modules`; projects under home ran 2.0.13 (retired MCP tools, no 2.1.9
security fix) while `.mcp.json` pinned 2.1.11 — for two months, with nothing to show it.

The exact npx mechanism was not reproduced in `/tmp` (three set-ups with a real parent install
resolved the pin), so the check does not guess: it runs npx and compares; the parent install is
only "possible cause".
