import fs from "node:fs";
import path from "node:path";
import { AGENTS, isStockMcpEntry } from "../../shared/agents.js";
import { readTomlServer, removeTomlServer } from "../../shared/mcp-toml.js";
import { mergeHooks } from "./hooks.js";
import { readManifest } from "../../shared/manifest.js";
import { sha256 } from "../../shared/install.js";

// `speclaw uninstall`: take speclaw's wiring and local state back out of a
// project, and nothing else. What speclaw regenerates or keeps per checkout
// goes (ai-specs/, .speclaw/, speclaw.lock, agent links, its MCP entries and
// hooks, its .gitignore blocks); what the team wrote with it stays (LAWS.md,
// CLAUDE.md, AGENTS.md, docs/standards/, lawbook/, CODEOWNERS) and is listed
// so the user decides. A user's own MCP entry, hook or gitignore line is never
// touched. The plan is computed first and can be shown without applying it.

/** One step of an uninstall. */
export interface UninstallAction {
  /** `remove` a file or directory, `edit` a file speclaw shares with the user. */
  kind: "remove" | "edit";
  /** Project-relative path. */
  path: string;
  /** Why, in a few words. */
  why: string;
  /** For `edit`: the new content (null removes the file when nothing else is left). */
  content?: string | null;
}

/** What an uninstall would do, and what it leaves for the user. */
export interface UninstallPlan {
  actions: UninstallAction[];
  /** The project content speclaw scaffolded, left in place. */
  kept: string[];
  /** Files under ai-specs/ edited since speclaw wrote them: removed with it, so named first. */
  edited: string[];
}

/** Content speclaw scaffolded that now belongs to the project. */
const PROJECT_CONTENT = [
  "LAWS.md",
  "CLAUDE.md",
  "AGENTS.md",
  "docs/standards",
  "docs/compass.md",
  "docs/cortex.md",
  "lawbook",
  ".github/CODEOWNERS",
];

const rel = (root: string, p: string): string => path.relative(root, p).split(path.sep).join("/");

const exists = (p: string): boolean => {
  try {
    fs.lstatSync(p);
    return true;
  } catch {
    return false;
  }
};

/** A symlink that points into ai-specs/ — one of speclaw's agent links. */
function isAiSpecsLink(p: string): boolean {
  try {
    return fs.lstatSync(p).isSymbolicLink() && /(^|\/)ai-specs(\/|$)/.test(fs.readlinkSync(p));
  } catch {
    return false;
  }
}

/** Every entry `ensureGitignore` may have written for speclaw. */
function speclawIgnoreEntries(): Set<string> {
  const out = new Set([".speclaw/", "*.bak", "ai-specs/", "speclaw.lock"]);
  for (const a of AGENTS) {
    out.add(`${a.ideDir}/`);
    if (a.mcpFile) out.add(a.mcpFile);
    for (const t of a.linkTargets) out.add(`${a.ideDir}/${t}`);
    for (const o of a.ownedPaths ?? []) out.add(o);
    if (a.hooks) out.add(a.hooks.file);
  }
  return out;
}

/**
 * The `.gitignore` without speclaw's `# speclaw …` blocks, or null when
 * unchanged. Inside a block only the entries speclaw writes go; a line the
 * user added there stays where it was.
 */
function gitignoreWithoutSpeclaw(text: string): string | null {
  const ours = speclawIgnoreEntries();
  const lines = text.split("\n");
  const out: string[] = [];
  let changed = false;
  for (let i = 0; i < lines.length; i++) {
    if (!/^# speclaw /.test(lines[i]!)) {
      out.push(lines[i]!);
      continue;
    }
    changed = true;
    const kept: string[] = [];
    while (i + 1 < lines.length && lines[i + 1]!.trim() !== "") {
      i++;
      if (!ours.has(lines[i]!.trim())) kept.push(lines[i]!);
    }
    // The blank line speclaw put before its block, unless a user line stays.
    if (kept.length === 0 && out.length && out[out.length - 1]!.trim() === "") out.pop();
    out.push(...kept);
  }
  if (!changed) return null;
  let joined = out.join("\n");
  if (!joined.endsWith("\n")) joined += "\n";
  return joined.trim() === "" ? "" : joined;
}

/**
 * Plan an uninstall without touching anything.
 *
 * @param projectPath - Project root.
 */
export function planUninstall(projectPath: string): UninstallPlan {
  // Covers: req~uninstall~1
  const root = path.resolve(projectPath);
  const actions: UninstallAction[] = [];
  const add = (a: UninstallAction) =>
    actions.push({ ...a, path: rel(root, path.join(root, a.path)) });

  // Hooks: only speclaw's, in every hook-capable agent's settings.
  for (const agent of AGENTS) {
    if (!agent.hooks) continue;
    const file = path.join(root, agent.hooks.file);
    if (!fs.existsSync(file)) continue;
    let settings: Record<string, unknown>;
    try {
      settings = JSON.parse(fs.readFileSync(file, "utf8")) as Record<string, unknown>;
    } catch {
      continue; // not ours to rewrite
    }
    const before = settings[agent.hooks.key] as Record<string, unknown> | undefined;
    if (!before) continue;
    const after = mergeHooks(before, {});
    if (JSON.stringify(after) === JSON.stringify(before)) continue;
    const next = { ...settings };
    if (Object.keys(after).length) next[agent.hooks.key] = after;
    else delete next[agent.hooks.key];
    add({
      kind: "edit",
      path: agent.hooks.file,
      why: "speclaw hooks",
      content: Object.keys(next).length ? JSON.stringify(next, null, 2) + "\n" : null,
    });
  }

  // MCP entries: only the stock `speclaw` launcher speclaw wrote.
  const seenMcp = new Set<string>();
  for (const agent of AGENTS) {
    if (!agent.mcpFile || seenMcp.has(agent.mcpFile)) continue;
    seenMcp.add(agent.mcpFile);
    const file = path.join(root, agent.mcpFile);
    if (!fs.existsSync(file)) continue;
    const text = fs.readFileSync(file, "utf8");
    if (agent.mcpFormat === "toml") {
      const state = readTomlServer(text);
      if (state.kind !== "table" || !isStockMcpEntry(state.server)) continue;
      const next = removeTomlServer(text);
      add({
        kind: "edit",
        path: agent.mcpFile,
        why: "speclaw MCP server",
        content: next.trim() === "" ? null : next,
      });
      continue;
    }
    let cfg: { mcpServers?: Record<string, unknown> } & Record<string, unknown>;
    try {
      cfg = JSON.parse(text) as typeof cfg;
    } catch {
      continue;
    }
    if (!isStockMcpEntry(cfg.mcpServers?.speclaw)) continue;
    const servers = { ...cfg.mcpServers };
    delete servers.speclaw;
    const next: Record<string, unknown> = { ...cfg, mcpServers: servers };
    if (Object.keys(servers).length === 0) delete next.mcpServers;
    add({
      kind: "edit",
      path: agent.mcpFile,
      why: "speclaw MCP server",
      content: Object.keys(next).length ? JSON.stringify(next, null, 2) + "\n" : null,
    });
  }

  // Agent links into ai-specs/ and speclaw's own paths in agent folders.
  for (const agent of AGENTS) {
    const dir = path.join(root, agent.ideDir);
    if (!fs.existsSync(dir)) continue;
    for (const target of agent.linkTargets) {
      const link = path.join(dir, target);
      if (isAiSpecsLink(link)) add({ kind: "remove", path: rel(root, link), why: "agent link" });
    }
    for (const owned of agent.ownedPaths ?? []) {
      const p = path.join(root, owned);
      if (exists(p)) add({ kind: "remove", path: owned, why: "speclaw-owned agent path" });
    }
  }

  // Local, regenerable state.
  for (const [p, why] of [
    ["ai-specs", "workflow content (regenerated by init)"],
    [".speclaw", "local Compass index and state"],
    ["speclaw.lock", "local integrity lock"],
  ] as const) {
    if (exists(path.join(root, p))) add({ kind: "remove", path: p, why });
  }

  // .gitignore blocks speclaw added.
  const gi = path.join(root, ".gitignore");
  if (fs.existsSync(gi)) {
    const next = gitignoreWithoutSpeclaw(fs.readFileSync(gi, "utf8"));
    if (next !== null)
      add({
        kind: "edit",
        path: ".gitignore",
        why: "speclaw ignore blocks",
        content: next || null,
      });
  }

  const kept = PROJECT_CONTENT.filter((p) => exists(path.join(root, p)));
  // ai-specs/ is regenerated by init, but a hand edit there would be lost: name it.
  const edited = Object.entries(readManifest(root)?.baselines ?? {})
    .filter(([p, sha]) => {
      if (!p.startsWith("ai-specs/")) return false;
      try {
        return sha256(fs.readFileSync(path.join(root, p), "utf8")) !== sha;
      } catch {
        return false;
      }
    })
    .map(([p]) => p);
  return { actions, kept, edited };
}

/** Remove a now-empty agent folder speclaw created (never one holding anything else). */
function removeIfEmpty(dir: string): void {
  try {
    if (fs.readdirSync(dir).length === 0) fs.rmdirSync(dir);
  } catch {
    // gone already, or not a directory
  }
}

/**
 * Apply a plan from {@link planUninstall}.
 *
 * @param projectPath - Project root.
 * @param plan - The plan to apply.
 */
export function applyUninstall(projectPath: string, plan: UninstallPlan): void {
  const root = path.resolve(projectPath);
  for (const a of plan.actions) {
    const p = path.join(root, a.path);
    if (a.kind === "remove") fs.rmSync(p, { recursive: true, force: true });
    else if (a.content === null || a.content === undefined) fs.rmSync(p, { force: true });
    else fs.writeFileSync(p, a.content);
  }
  for (const agent of AGENTS) {
    const dir = path.join(root, agent.ideDir);
    // `.claude/rules/` may be left empty by removing `.claude/rules/speclaw`.
    removeIfEmpty(path.join(dir, "rules"));
    removeIfEmpty(dir);
  }
}
