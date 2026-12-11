import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/**
 * Whether an agent will load a project's MCP config at all. Codex and GitHub
 * Copilot CLI skip a project's servers until the user trusts the folder; that
 * trust lives in the user's own config, which speclaw only ever reads.
 *
 * Each check returns `true` (trusted), `false` (the agent is set up here but the
 * project is not trusted), or `null` (no config for that agent on this machine).
 */

/** The project path and its realpath (macOS /tmp → /private/tmp), both as trust keys. */
function keys(projectPath: string): string[] {
  const abs = path.resolve(projectPath);
  let real = abs;
  try {
    real = fs.realpathSync(abs);
  } catch {
    // a path that does not exist yet
  }
  return [...new Set([abs, real])];
}

/**
 * Codex: `[projects."<dir>"]` with `trust_level = "trusted"` in
 * `$CODEX_HOME/config.toml` (default `~/.codex/config.toml`).
 *
 * @param projectPath - Project root.
 * @param env - Environment (`CODEX_HOME`, `HOME`).
 */
export function codexTrusted(
  projectPath: string,
  env: NodeJS.ProcessEnv = process.env,
): boolean | null {
  // Covers: req~agent-trust-read-only~1
  const home = env.CODEX_HOME ?? path.join(env.HOME ?? os.homedir(), ".codex");
  const file = path.join(home, "config.toml");
  if (!fs.existsSync(file)) return null;
  const lines = fs.readFileSync(file, "utf8").split(/\r?\n/);
  const wanted = new Set(keys(projectPath));
  for (let i = 0; i < lines.length; i++) {
    const m = /^\s*\[\s*projects\s*\.\s*(?:"((?:[^"\\]|\\.)*)"|'([^']*)')\s*\]/.exec(lines[i]!);
    if (!m) continue;
    const dir = m[1] !== undefined ? (JSON.parse(`"${m[1]}"`) as string) : m[2]!;
    if (!wanted.has(dir)) continue;
    for (let j = i + 1; j < lines.length && !/^\s*\[/.test(lines[j]!); j++) {
      if (/^\s*trust_level\s*=\s*(?:"trusted"|'trusted')\s*(#.*)?$/.test(lines[j]!)) return true;
    }
  }
  return false;
}

/**
 * GitHub Copilot CLI: the project (or a folder above it) in `trustedFolders`
 * of `~/.copilot/config.json`.
 *
 * @param projectPath - Project root.
 * @param env - Environment (`HOME`).
 */
export function copilotTrusted(
  projectPath: string,
  env: NodeJS.ProcessEnv = process.env,
): boolean | null {
  const file = path.join(env.HOME ?? os.homedir(), ".copilot", "config.json");
  if (!fs.existsSync(file)) return null;
  let folders: unknown;
  try {
    folders = (JSON.parse(fs.readFileSync(file, "utf8")) as { trustedFolders?: unknown })
      .trustedFolders;
  } catch {
    return null;
  }
  if (!Array.isArray(folders)) return false;
  return keys(projectPath).some((dir) =>
    folders.some(
      (f) => typeof f === "string" && (dir === f || dir.startsWith(f.endsWith("/") ? f : `${f}/`)),
    ),
  );
}
