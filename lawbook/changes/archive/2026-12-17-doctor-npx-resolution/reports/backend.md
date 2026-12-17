# backend report — doctor-npx-resolution

**Discipline:** backend · **Change:** doctor-npx-resolution · **Date:** 2026-12-17 · **Branch:** fix/doctor-npx-resolution · **cwd:** /Users/esneiderbravo/Projects/speclaw

## Gates and results

| Check | Command | Result |
|-------|---------|--------|
| Lint / format | `npm run check` | pass (exit 0) |
| Build | `npm run build` | pass (exit 0) |
| Affected tests | `speclaw affected-tests --file src/modules/foundation/doctor.ts` (+ `npx-resolve`, `doctor`) | pass — 57/57, 0 failed |

The full suite runs at the stop and in CI.

## Tests added / updated

- `test/unit/npx-resolve.test.ts` (new): `pinnedVersion` (pinned, unpinned, custom, none);
  `shadowingInstall` (none; another version above the project; the pinned version installed in
  the project wins).
- `test/integration/doctor.test.ts`: `cfg.mcp.resolve` with an injected `npxVersion` — ok when
  the pin runs; warn `pins <v>, npx runs 2.0.13` with a "possible cause" remedy naming the
  install; skip offline when npx cannot run the pin.

Other doctor tests now spawn the real `npx` (no seam passed): `doctor.test.ts` +
`doctor-report.test.ts` went from 0.6 s to 2.4 s. In CI the pinned version is the unpublished
build version, so offline npx prints nothing and the check is `skip` — never a failure.

## Rework 1 (review FAIL)

`api.md` was written in parallel with the review and is committed. Hardening folded in: the pin
must be a whole semver (`2.1.11garbage` rejected, `-rc` kept); a non-zero npx exit yields "could
not run" instead of a version; an install with no `version` is not a candidate; Windows spawns
`npx.cmd` (no shell). Tests added in `npx-resolve.test.ts`.

## Manual verification

- Before (observed 2026-12-17, maintainer's machine): with `~/node_modules/@esneiderbravo/speclaw`
  2.0.13 (a root-owned `~/package.json` from 2026-10-07), `npx -y @esneiderbravo/speclaw@2.1.11
  --version` printed **2.0.13** inside this repo and **2.1.11** in `/tmp`; the reconnected MCP server
  exposed the retired 2.0.x tool names; a `speclaw update` ran as 2.0.13 and re-pinned backwards
  (reverted).
- After the stray install was removed: `speclaw doctor --offline` here →
  `✓ mcp · runs pinned version  npx runs 2.1.11 as pinned`.
- Not reproduced: three `/tmp` set-ups (fake package with `.bin` link; real `npm i
  @esneiderbravo/speclaw@2.0.13` in the parent, with and without the dependency declared; project
  with and without its own `package.json`, named like speclaw or not) all resolved 2.1.11. Hence the
  check runs npx rather than predicting it, and names the parent install only as a possible cause.

## Spec-scenario coverage

| Scenario | Verified by |
|---|---|
| A stray older install wins | doctor integration (injected 2.0.13 + installed 2.0.13 → warn + possible cause); the observed machine state above |
| The pin runs | doctor integration (ok); manual doctor run |

## Pre-existing / unrelated failures

None.

## Pending manual steps

None.

## Verdict

PASS — doctor now shows which speclaw an agent really runs.
