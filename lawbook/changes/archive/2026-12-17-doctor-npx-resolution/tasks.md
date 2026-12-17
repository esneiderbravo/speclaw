# Tasks — doctor-npx-resolution

- [x] Step 0: branch `fix/doctor-npx-resolution` from `main`
- [x] `src/shared/npx-resolve.ts`: `pinnedVersion`, `shadowingInstall`, `npxVersion` (spawn, 30 s timeout, offline honoured, never throws)
- [x] `doctor`: `cfg.mcp.resolve` once per distinct pin; warn / ok / skip; `npxVersion` test seam
- [x] Tests: `npx-resolve.test.ts`; doctor test with injected resolver (ok, warn + possible cause, offline skip)
- [x] Manual: doctor here after the stray install was removed → `npx runs 2.1.11 as pinned`; repro attempts in `/tmp` recorded
- [x] Run the quality gates and verify they pass
- [x] Discipline report under reports/
- [x] Archive the change within the same PR
