import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { pkgName } from "./version.js";

// An agent's MCP entry pins `npx -y <pkg>@<version> mcp`, but that is only
// what npx asks for, not proof of what it runs: with a stray speclaw 2.0.13
// installed in the home directory, every project under it ran 2.0.13 for two
// months, with nothing to show it. So the check runs npx itself and compares;
// an installed copy above the project is only named as a possible cause.

/** The version a stock speclaw MCP entry pins (`-y <pkg>@<v> mcp`), or null. */
export function pinnedVersion(args: readonly string[] | undefined): string | null {
  const spec = args?.find((a) => a.startsWith(`${pkgName()}@`));
  const v = spec?.slice(pkgName().length + 1);
  return v && /^\d+\.\d+\.\d+(?:-[\w.]+)?$/.test(v) ? v : null;
}

/**
 * The first installed speclaw, from the project up to the filesystem root,
 * whose version is not `pin` — the copy npx would run instead.
 *
 * @param projectPath - Project root.
 * @param pin - The pinned version.
 * @returns Its directory (the one holding `node_modules/`) and version, or null.
 */
export function shadowingInstall(
  projectPath: string,
  pin: string,
): { dir: string; version: string } | null {
  // Covers: req~npx-resolution~1
  let dir = path.resolve(projectPath);
  for (;;) {
    const manifest = path.join(dir, "node_modules", ...pkgName().split("/"), "package.json");
    try {
      const { version } = JSON.parse(fs.readFileSync(manifest, "utf8")) as { version?: unknown };
      if (typeof version === "string") {
        if (version !== pin) return { dir, version };
        return null; // the pinned version is installed: npx runs it
      }
    } catch {
      // nothing installed here
    }
    const up = path.dirname(dir);
    if (up === dir) return null;
    dir = up;
  }
}

/**
 * Run `npx -y <spec> --version` in `cwd` and return the version it printed —
 * the speclaw that the agent's MCP entry really starts there. Offline, npx
 * may not fetch: an uncached pin then yields null. Never throws.
 *
 * @param cwd - Project root (npx resolves from here).
 * @param spec - `<pkg>@<version>`.
 * @param offline - Do not let npx reach the registry.
 */
export function npxVersion(cwd: string, spec: string, offline: boolean): Promise<string | null> {
  return new Promise((resolve) => {
    const env = { ...process.env, npm_config_update_notifier: "false" };
    if (offline) Object.assign(env, { npm_config_offline: "true" });
    let out = "";
    let child;
    try {
      // Windows ships npx as a .cmd shim, which Node only spawns through a shell
      // (CVE-2024-27980); the arguments are fixed and the version validated.
      const win = process.platform === "win32";
      child = spawn(win ? "npx.cmd" : "npx", ["-y", spec, "--version"], {
        cwd,
        env,
        shell: win,
        stdio: ["ignore", "pipe", "ignore"],
      });
    } catch {
      resolve(null);
      return;
    }
    const timer = setTimeout(() => child.kill(), 30_000);
    child.stdout?.on("data", (d) => (out += d));
    child.on("error", () => {
      clearTimeout(timer);
      resolve(null);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      // A failed run proves nothing about what the agent starts.
      if (code !== 0) return resolve(null);
      const m = out.match(/\d+\.\d+\.\d+(?:-[\w.]+)?/g);
      resolve(m ? m[m.length - 1]! : null);
    });
  });
}
