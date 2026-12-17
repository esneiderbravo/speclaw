import fs from "node:fs";
import path from "node:path";
import { InstallReport, ensureGitignore } from "./install.js";
import { pkgName, pkgVersion } from "./version.js";
import { readTomlServer, upsertTomlServer } from "./mcp-toml.js";

/** Describes an AI coding agent speclaw knows how to wire into a project. */
export interface AgentDef {
  /** Stable identifier used on the CLI and in reports. */
  id: string;
  /** Human-readable name for display. */
  label: string;
  /** IDE directory that mirrors ai-specs via symlinks. */
  ideDir: string;
  /** ai-specs subdirectories this agent reads. */
  linkTargets: string[];
  /** Where this agent looks for its MCP server config (relative to project). Omit if it has no MCP. */
  mcpFile?: string;
  /** How {@link mcpFile} is written: an `mcpServers` JSON object (default) or Codex TOML. */
  mcpFormat?: "json" | "toml";
  /** Config files an older speclaw wrote for this agent that it never read; removed when only speclaw's. */
  legacyMcpFiles?: string[];
  /**
   * Where this agent's hooks live and the JSON key they sit under. Omit if the
   * agent has no hook support — the hook compiler then skips it by construction
   * (not by an `id === "claude"` branch), and `doctor` reports the asymmetry.
   */
  hooks?: { file: string; key: string };
  /** Other paths speclaw writes inside {@link ideDir} for this agent (e.g. compiled-rule links). */
  ownedPaths?: string[];
}

/** The agents speclaw can configure. Add one here and the CLI picks it up. */
export const AGENTS: AgentDef[] = [
  {
    id: "claude",
    label: "Claude Code",
    ideDir: ".claude",
    linkTargets: ["skills", "commands", "agents"],
    mcpFile: ".mcp.json",
    hooks: { file: ".claude/settings.json", key: "hooks" },
    ownedPaths: [".claude/rules/speclaw"],
  },
  {
    id: "cursor",
    label: "Cursor",
    ideDir: ".cursor",
    linkTargets: ["skills", "commands", "rules", "agents"],
    mcpFile: ".cursor/mcp.json",
  },
  {
    id: "codex",
    label: "Codex",
    ideDir: ".codex",
    linkTargets: ["skills", "commands", "agents"],
    // Codex reads MCP servers from TOML only — a trusted project's
    // .codex/config.toml, or ~/.codex/config.toml — never from a JSON file.
    mcpFile: ".codex/config.toml",
    mcpFormat: "toml",
    legacyMcpFiles: [".codex/mcp.json"],
  },
  {
    id: "windsurf",
    label: "Windsurf",
    ideDir: ".windsurf",
    linkTargets: ["skills", "commands", "agents"],
    mcpFile: ".windsurf/mcp.json",
  },
  {
    id: "agents",
    label: "Generic (AGENTS.md)",
    ideDir: ".agents",
    linkTargets: ["skills", "commands", "agents", "rules"],
    // The default agent must still reach Compass and the lawbook tools: without
    // a server entry the agent contract (Compass first) cannot be followed.
    // `.mcp.json` is the project-scoped MCP file Claude Code reads.
    mcpFile: ".mcp.json",
  },
];

/**
 * Look up a known agent definition by its id.
 *
 * @param id - The agent identifier (e.g. `"claude"`, `"cursor"`).
 * @returns The matching {@link AgentDef}, or `undefined` if no agent has that id.
 */
export function agentById(id: string): AgentDef | undefined {
  return AGENTS.find((a) => a.id === id);
}

/** The shape of the `speclaw` server entry in an agent's MCP config. */
export interface McpEntry {
  type: string;
  command: string;
  args: string[];
}

/**
 * The speclaw MCP server entry, pinned to the running package version so the
 * agent's MCP server matches the CLI that wrote the config (an unpinned entry
 * runs whatever npx happens to have cached).
 *
 * @returns `npx -y <pkg>@<version> mcp` over stdio.
 */
// Covers: req~mcp-entry-pinned~1
export function mcpEntry(): McpEntry {
  return { type: "stdio", command: "npx", args: ["-y", `${pkgName()}@${pkgVersion()}`, "mcp"] };
}

/**
 * Whether an existing `speclaw` entry is the stock npx launcher speclaw wrote
 * (pinned or not), as opposed to a custom one the user owns.
 *
 * @param entry - The existing `mcpServers.speclaw` value.
 * @returns True for `{ type?, command: "npx", args: ["-y", <pkg>[@<v>], "mcp"] }`.
 */
export function isStockMcpEntry(entry: unknown): boolean {
  if (!entry || typeof entry !== "object" || Array.isArray(entry)) return false;
  const e = entry as Record<string, unknown>;
  if (Object.keys(e).some((k) => k !== "type" && k !== "command" && k !== "args")) return false;
  if (e.command !== "npx" || !Array.isArray(e.args) || e.args.length !== 3) return false;
  const [y, pkg, mcp] = e.args as unknown[];
  const name = pkgName();
  return (
    y === "-y" &&
    mcp === "mcp" &&
    typeof pkg === "string" &&
    (pkg === name || pkg.startsWith(`${name}@`))
  );
}

/** True when `p` exists as a filesystem entry (including a symlink), without following it. */
function isSymlink(p: string): boolean {
  try {
    fs.lstatSync(p);
    return true;
  } catch {
    return false;
  }
}

/**
 * Register the speclaw stdio MCP server in an agent's config file, merging into
 * any existing config. A missing entry is written pinned; a stock npx entry
 * (pinned to another version or unpinned) is re-pinned; any other shape is a
 * custom entry and is kept untouched.
 */
function writeMcpConfig(projectPath: string, agent: AgentDef, report: InstallReport): void {
  const mcpFile = agent.mcpFile!;
  // The agent MCP config is per-developer wiring — regenerated by `speclaw init`
  // / `agent add`, points at a local runner — not shared source. Keep it out of
  // version control (done regardless of whether we write or skip the file below).
  ensureGitignore(
    projectPath,
    mcpFile,
    "speclaw agent MCP config (per-developer; regenerated by init)",
    report,
  );

  const mcpPath = path.join(projectPath, mcpFile);
  if (agent.mcpFormat === "toml") return writeTomlMcpConfig(mcpPath, report);
  let config: { mcpServers?: Record<string, unknown> } = {};
  if (fs.existsSync(mcpPath)) config = JSON.parse(fs.readFileSync(mcpPath, "utf8"));
  config.mcpServers = config.mcpServers ?? {};
  const pinned = mcpEntry();
  const existing = config.mcpServers["speclaw"];
  let note = "speclaw MCP server";
  if (existing) {
    if (!isStockMcpEntry(existing)) {
      report.skipped.push(`${mcpPath} (custom speclaw entry kept)`);
      return;
    }
    const e = existing as Partial<McpEntry>;
    if (e.type === pinned.type && JSON.stringify(e.args) === JSON.stringify(pinned.args)) {
      report.skipped.push(`${mcpPath} (speclaw already registered)`);
      return;
    }
    note = `speclaw MCP entry pinned to ${pkgVersion()}`;
  }
  config.mcpServers["speclaw"] = pinned;
  fs.mkdirSync(path.dirname(mcpPath), { recursive: true });
  fs.writeFileSync(mcpPath, JSON.stringify(config, null, 2) + "\n");
  report.written.push(`${mcpPath} (${note})`);
}

/** {@link writeMcpConfig} for Codex: the same pin/re-pin/keep-custom rules, as TOML. */
function writeTomlMcpConfig(mcpPath: string, report: InstallReport): void {
  // Covers: req~codex-mcp-toml~1
  const text = fs.existsSync(mcpPath) ? fs.readFileSync(mcpPath, "utf8") : "";
  const state = readTomlServer(text);
  const pinned = mcpEntry();
  const launch = { command: pinned.command, args: pinned.args };
  let note = "speclaw MCP server";
  if (state.kind === "custom" || (state.kind === "table" && !isStockMcpEntry(state.server))) {
    report.skipped.push(`${mcpPath} (custom speclaw entry kept)`);
    return;
  }
  if (state.kind === "table") {
    if (JSON.stringify(state.server.args) === JSON.stringify(pinned.args)) {
      report.skipped.push(`${mcpPath} (speclaw already registered)`);
      return;
    }
    note = `speclaw MCP entry pinned to ${pkgVersion()}`;
  }
  fs.mkdirSync(path.dirname(mcpPath), { recursive: true });
  fs.writeFileSync(mcpPath, upsertTomlServer(text, launch));
  report.written.push(`${mcpPath} (${note})`);
}

/**
 * Remove a config file an older speclaw wrote for an agent that never read it,
 * when it holds nothing but speclaw's stock entry. Anything else is the user's.
 */
function removeLegacyMcpFile(projectPath: string, rel: string, report: InstallReport): void {
  const file = path.join(projectPath, rel);
  if (!fs.existsSync(file)) return;
  try {
    const cfg = JSON.parse(fs.readFileSync(file, "utf8")) as Record<string, unknown>;
    const servers = cfg.mcpServers as Record<string, unknown> | undefined;
    const onlyOurs =
      Object.keys(cfg).length === 1 &&
      servers !== undefined &&
      Object.keys(servers).length === 1 &&
      isStockMcpEntry(servers.speclaw);
    if (!onlyOurs) return;
  } catch {
    return;
  }
  fs.rmSync(file);
  report.written.push(`${file} (removed: the agent never read it)`);
}

/** What an agent's MCP config holds for speclaw, in whichever format the agent reads. */
export type McpConfigState =
  | { kind: "missing" }
  | { kind: "unreadable" }
  | { kind: "absent" }
  | { kind: "present"; command?: string; args?: string[] };

/**
 * Read the speclaw server entry from an agent's MCP config file.
 *
 * @param projectPath - Project root.
 * @param agent - The agent whose {@link AgentDef.mcpFile} to read.
 */
export function readMcpConfig(projectPath: string, agent: AgentDef): McpConfigState {
  if (!agent.mcpFile) return { kind: "missing" };
  const file = path.join(projectPath, agent.mcpFile);
  if (!fs.existsSync(file)) return { kind: "missing" };
  try {
    const text = fs.readFileSync(file, "utf8");
    if (agent.mcpFormat === "toml") {
      const state = readTomlServer(text);
      if (state.kind === "absent") return { kind: "absent" };
      return state.kind === "table" ? { kind: "present", ...state.server } : { kind: "present" };
    }
    const cfg = JSON.parse(text) as {
      mcpServers?: Record<string, { command?: string; args?: string[] }>;
    };
    const entry = cfg.mcpServers?.speclaw;
    return entry
      ? { kind: "present", command: entry.command, args: entry.args }
      : { kind: "absent" };
  } catch {
    return { kind: "unreadable" };
  }
}

/**
 * Configure one agent: create its symlinks into ai-specs and register the MCP server.
 *
 * @param projectPath - Project root to configure.
 * @param agentId - Id of a known agent (see {@link AGENTS}).
 * @param report - Report mutated in place with created symlinks and written/skipped paths.
 * @throws Error if `agentId` does not match any known agent.
 */
export function configureAgent(projectPath: string, agentId: string, report: InstallReport): void {
  const agent = agentById(agentId);
  if (!agent)
    throw new Error(`Unknown agent "${agentId}". Known: ${AGENTS.map((a) => a.id).join(", ")}`);

  const ideRoot = path.join(projectPath, agent.ideDir);
  // Everything speclaw puts in an agent folder is links into the gitignored
  // ai-specs/ plus per-developer wiring: keep it out of version control. A
  // folder speclaw creates is ignored whole; in a folder that already existed
  // (the IDE's own, e.g. `.claude/settings.local.json`) only speclaw's entries are.
  const comment = `speclaw ${agent.label} links (regenerated by init; never commit)`;
  if (!fs.existsSync(ideRoot)) {
    ensureGitignore(projectPath, `${agent.ideDir}/`, comment, report);
  } else {
    const owned = agent.linkTargets
      .filter((t) => fs.existsSync(path.join(projectPath, "ai-specs", t)))
      .map((t) => `${agent.ideDir}/${t}`)
      .concat(agent.ownedPaths ?? []);
    if (agent.hooks && !fs.existsSync(path.join(projectPath, agent.hooks.file)))
      owned.push(agent.hooks.file);
    for (const entry of owned) ensureGitignore(projectPath, entry, comment, report);
  }
  for (const target of agent.linkTargets) {
    const sourceDir = path.join(projectPath, "ai-specs", target);
    if (!fs.existsSync(sourceDir)) continue;
    fs.mkdirSync(ideRoot, { recursive: true });
    const linkPath = path.join(ideRoot, target);
    if (fs.existsSync(linkPath) || isSymlink(linkPath)) {
      report.skipped.push(linkPath);
      continue;
    }
    fs.symlinkSync(path.join("..", "ai-specs", target), linkPath);
    report.symlinks.push(`${linkPath} -> ../ai-specs/${target}`);
  }

  if (agent.mcpFile) writeMcpConfig(projectPath, agent, report);
  for (const legacy of agent.legacyMcpFiles ?? []) removeLegacyMcpFile(projectPath, legacy, report);
}

/**
 * List the agents speclaw set up in this project: those whose IDE dir holds at
 * least one speclaw link into ai-specs/. A bare IDE dir is not enough — Claude
 * Code and Cursor create `.claude/` / `.cursor/` on their own, and treating
 * that as "configured" made `update` populate folders nobody chose.
 *
 * @param projectPath - Project root to inspect.
 * @returns The ids of agents with a speclaw link in their IDE directory.
 */
export function detectConfiguredAgents(projectPath: string): string[] {
  return AGENTS.filter((a) =>
    a.linkTargets.some((t) => isAiSpecsLink(path.join(projectPath, a.ideDir, t), t)),
  ).map((a) => a.id);
}

/** True when `p` is a symlink whose target ends in `ai-specs/<target>`. */
function isAiSpecsLink(p: string, target: string): boolean {
  try {
    return fs.readlinkSync(p).replace(/\\/g, "/").endsWith(`ai-specs/${target}`);
  } catch {
    return false;
  }
}

/**
 * Re-run configuration for every already-configured agent (e.g. after adding a pack).
 *
 * @param projectPath - Project root whose configured agents should be refreshed.
 * @param report - Report mutated in place across all refreshed agents.
 */
export function refreshAgents(projectPath: string, report: InstallReport): void {
  for (const id of detectConfiguredAgents(projectPath)) configureAgent(projectPath, id, report);
}
