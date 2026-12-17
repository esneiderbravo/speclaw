# Review: doctor-npx-resolution
Verdict: PASS
## Blocking
- none (rework 1 fixed the earlier blocker: reports/api.md now covers the new `cfg.mcp.resolve` check with every status and its detail/remedy text, the npx side effect online vs `--offline`, the 30 s timeout, the no-shell spawn, how it was exercised, and isolation)
## Non-blocking
- src/shared/npx-resolve.ts:67-68 — `npx.cmd` without `shell` probably does not work on Windows. Node >=18.20.2/20.12.2 refuses to spawn .bat/.cmd files without a shell (CVE-2024-27980) and throws EINVAL. The `catch` at :73 turns that into null, so the check still always skips on Windows. It is harmless but does not do what the comment says. Fix: `shell: true` with a fixed argument list (the spec is a validated semver), or document that Windows skips.
- lawbook/changes/doctor-npx-resolution/reports/api.md:20 — quotes the pin regex as `^\d+\.\d+\.\d+`, but the code now anchors the full pattern (npx-resolve.ts:16). Update the text.
- lawbook/changes/doctor-npx-resolution/reports/api.md:31 — the verdict calls the check "read-only", which contradicts the side effect described at :18 (it runs a package fetched by npx). Reword.
- lawbook/changes/doctor-npx-resolution/reports/api.md:3 — the header lacks `cwd`, which the required report structure includes.
- src/shared/npx-resolve.ts:77 — `child.kill()` sends SIGTERM to npx only. A child process that ignores it could keep `close` from firing. Low risk.
- src/shared/npx-resolve.ts:59-91 — still no direct test of the stdout parsing, the non-zero-exit → null path, or the timeout. The other doctor tests reach `npxVersion` indirectly and all pass `offline: true`, so they never touch the registry. An unpublished or uncached pin gives null, which shows as skip, never warn.
- Running `npx -y` from doctor is acceptable: it runs the same package and pin the agent's MCP entry already runs, only `--version`, with no shell (injection is not possible). api.md documents it.
- Fixes confirmed: anchored regex at :16 with tests at test/unit/npx-resolve.test.ts:15-16; an install with no version is ignored at :37 (test :25-26); non-zero exit → null at :86.
- The "possible cause" wording (doctor.ts:412) is honest: the record says the mechanism was not reproduced.
- The delta spec keeps both canonical requirements and adds `req~npx-resolution~1`.
- The branch prefix `fix/` does not match the change type `feature`. Convention nit only.
