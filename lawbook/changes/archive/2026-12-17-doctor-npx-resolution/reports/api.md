# api report — doctor-npx-resolution

**Discipline:** api · **Change:** doctor-npx-resolution · **Date:** 2026-12-17 · **Branch:** fix/doctor-npx-resolution · **cwd:** /Users/esneiderbravo/Projects/speclaw

## Contract

`speclaw doctor` (CLI and `--json`) gains one check in the configuration section, after the
`mcp · <agent>` checks, when at least one configured agent has an MCP file:

| Situation | `id` | `status` | `detail` | `remedy` |
|---|---|---|---|---|
| No stock npx entry pins a version | `cfg.mcp.resolve` | `skip` | `no pinned npx entry` | — |
| npx prints every pinned version | `cfg.mcp.resolve` | `ok` | `npx runs <pins> as pinned` | — |
| npx prints another version | `cfg.mcp.resolve` | `warn` | `pins <v>, npx runs <got>` (`; `-joined per pin) | `possible cause: a speclaw <ver> installed in <dir>/node_modules — remove that install, or add @esneiderbravo/speclaw@<v> to this project, then restart the agent`, or, with no such install, `npx resolves another copy: run \`npx -y …@<v> --version\` here to see it` |
| npx prints nothing (offline and uncached, not installed, timeout) | `cfg.mcp.resolve` | `skip` | `could not run <pins>[ offline (not in the npx cache)]` | — |

A `warn` never fails `doctor`'s exit code beyond what other warnings already do. **Auth:** none.
**Side effect:** one `npx -y @esneiderbravo/speclaw@<pin> --version` per distinct pin, in the
project directory (30 s timeout, update notifier off; `--offline` sets `npm_config_offline`). The
spec is built from the package name and a version matched by `^\d+\.\d+\.\d+(?:-[\w.]+)?$`; npx is spawned
without a shell (through one on Windows, for the `npx.cmd` shim).

## How it was exercised

`test/integration/doctor.test.ts` with an injected `npxVersion` (ok / warn + possible cause /
offline skip); `test/unit/npx-resolve.test.ts`; `speclaw doctor --offline` on this checkout
(`npx runs 2.1.11 as pinned`). Isolation: `tmpRepo` projects and a temp `HOME`.

## Verdict

PASS — one new check id with documented statuses; its only side effect is the npx run above.
