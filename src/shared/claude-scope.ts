import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/**
 * A `speclaw` MCP server the user registered in Claude Code outside the
 * project — user scope (`~/.claude.json` `mcpServers`) or local scope
 * (`projects[<dir>].mcpServers`). Claude Code may run that one instead of the
 * project's pinned `.mcp.json` entry, so the hooks and tools come from another
 * speclaw version. Read only; never edits the user's config.
 */
export interface ShadowingServer {
  scope: "user" | "local";
  command: string;
  args: string[];
}

/**
 * The `speclaw` server Claude Code knows outside this project, or null.
 *
 * @param projectPath - Project root.
 * @param env - Environment (`HOME`).
 */
export function claudeShadowingSpeclaw(
  projectPath: string,
  env: NodeJS.ProcessEnv = process.env,
): ShadowingServer | null {
  // Covers: req~claude-scope-shadow~1
  const file = path.join(env.HOME ?? os.homedir(), ".claude.json");
  let cfg: {
    mcpServers?: Record<string, { command?: string; args?: string[] }>;
    projects?: Record<
      string,
      { mcpServers?: Record<string, { command?: string; args?: string[] }> }
    >;
  };
  try {
    cfg = JSON.parse(fs.readFileSync(file, "utf8")) as typeof cfg;
  } catch {
    return null;
  }
  const shape = (e: { command?: string; args?: string[] } | undefined) =>
    e && typeof e.command === "string"
      ? { command: e.command, args: Array.isArray(e.args) ? e.args.map(String) : [] }
      : null;
  const dirs = new Set([path.resolve(projectPath)]);
  try {
    dirs.add(fs.realpathSync(projectPath));
  } catch {
    // not created yet
  }
  for (const dir of dirs) {
    const local = shape(cfg.projects?.[dir]?.mcpServers?.speclaw);
    if (local) return { scope: "local", ...local };
  }
  const user = shape(cfg.mcpServers?.speclaw);
  return user ? { scope: "user", ...user } : null;
}
