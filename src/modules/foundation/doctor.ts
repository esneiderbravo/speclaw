import fs from "node:fs";
import path from "node:path";
import {
  AGENTS,
  type AgentDef,
  agentById,
  detectConfiguredAgents,
  readMcpConfig,
} from "../../shared/agents.js";
import { codexTrusted, copilotTrusted } from "../../shared/agent-trust.js";
import { claudeShadowingSpeclaw } from "../../shared/claude-scope.js";
import { isMinimalMode, packageRoot } from "../../shared/exposure.js";
import { isGitRepo } from "../../shared/git.js";
import { readManifest } from "../../shared/manifest.js";
import { pkgName, pkgVersion } from "../../shared/version.js";
import { indexExists, openDb, probeFts5Support } from "../compass/db.js";
import { getEmbedder } from "../compass/embedder.js";
import { specList } from "../lawbook/engine.js";
import { doctorDriftCheck } from "../lawbook/drift.js";
import { loadCeremonyConfig, type CeremonyLevel } from "../lawbook/levels.js";
import { doctorOwnersChecks } from "../team/owners.js";
import { globError, hasBackend, hasBatchBackend, readLawManifest } from "./laws.js";
import { estimateAlwaysOnTokens } from "./compile-laws.js";
import { redactValue } from "../../shared/redact.js";
import { scanRetiredToolReferences } from "../../shared/deprecation.js";
import { CANONICAL_TOOLS, isCanonicalTool } from "../../shared/tool-catalog.js";
import { discoverIntegrityPaths, lockfilePath, readLockfile, rootDigest } from "./lock.js";
import { HOOK_IDS, HOOK_PROFILES, hookSettings } from "./hook-profile.js";
import { npxVersion, pinnedVersion, shadowingInstall } from "../../shared/npx-resolve.js";

/** Pass / warn / fail / not-applicable for a single diagnostic check. */
export type CheckStatus = "ok" | "warn" | "error" | "skip";

/** Stable section ids — never rename without bumping schemaVersion. */
export type DoctorSectionId =
  "environment" | "configuration" | "authentication" | "connectivity" | "notes";

/** One actionable diagnostic line. Stable `id` values are a public contract. */
export interface DoctorCheck {
  /** Stable id. NEVER rename: users and scripts grep for these. */
  id: string;
  title: string;
  status: CheckStatus;
  /** The measured fact, machine-readable. */
  value?: string | number | boolean | null;
  /** Human explanation of what was found. */
  detail?: string;
  /** Exact command that fixes it — required for warn/error. */
  remedy?: string;
  docs?: string;
}

/** One of the five doctor sections. */
export interface DoctorSection {
  id: DoctorSectionId;
  status: CheckStatus;
  checks: DoctorCheck[];
}

/** Versioned diagnostic report (`schemaVersion: 1`). */
export interface DoctorReport {
  schemaVersion: 1;
  generatedAt: string;
  speclaw: {
    version: string;
    mode: "full" | "minimal";
    installKind: "npx" | "local" | "global" | "unknown";
  };
  status: CheckStatus;
  redacted: boolean;
  sections: DoctorSection[];
}

/** Options for {@link doctor}. */
export interface DoctorOptions {
  /** Skip registry / network checks. */
  offline?: boolean;
  /**
   * What `npx -y <spec> --version` prints in the project (test seam; the
   * default spawns npx).
   */
  npxVersion?: (cwd: string, spec: string, offline: boolean) => Promise<string | null>;
  /** Redact paths (default true). */
  redact?: boolean;
}

const STATUS_RANK: Record<CheckStatus, number> = {
  skip: 0,
  ok: 1,
  warn: 2,
  error: 3,
};

/** Worst status among a list (`error` > `warn` > `ok` > `skip`). */
export function worstStatus(statuses: CheckStatus[]): CheckStatus {
  let worst: CheckStatus = "skip";
  for (const s of statuses) {
    if (STATUS_RANK[s] > STATUS_RANK[worst]) worst = s;
  }
  return worst;
}

function sectionOf(id: DoctorSectionId, checks: DoctorCheck[]): DoctorSection {
  return { id, status: worstStatus(checks.map((c) => c.status)), checks };
}

function detectInstallKind(): "npx" | "local" | "global" | "unknown" {
  const argv1 = process.argv[1] ?? "";
  if (
    argv1.includes("_npx") ||
    argv1.includes(`${path.sep}npx${path.sep}`) ||
    process.env.npm_command === "exec"
  ) {
    return "npx";
  }
  if (argv1.includes(`${path.sep}node_modules${path.sep}`)) return "local";
  if (argv1.includes(`${path.sep}bin${path.sep}`) || argv1.includes(`${path.sep}.npm-global`)) {
    return "global";
  }
  return "unknown";
}

function enginesRequirement(): string {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(packageRoot(), "package.json"), "utf8")) as {
      engines?: { node?: string };
    };
    return pkg.engines?.node ?? ">=22.16";
  } catch {
    return ">=22.16";
  }
}

function nodeSatisfies(required: string, version: string): boolean {
  const m = /^>=\s*(\d+)(?:\.(\d+))?/.exec(required.trim());
  if (!m) return true;
  const parts = version
    .replace(/^v/, "")
    .split(".")
    .map((x) => parseInt(x, 10));
  const major = parts[0] ?? 0;
  const minor = parts[1] ?? 0;
  const needMajor = parseInt(m[1]!, 10);
  const needMinor = m[2] !== undefined ? parseInt(m[2], 10) : 0;
  if (major > needMajor) return true;
  if (major < needMajor) return false;
  return minor >= needMinor;
}

function libcLabel(): string {
  if (process.platform !== "linux") return "";
  try {
    const report = (process as NodeJS.Process & { report?: { getReport?: () => unknown } }).report;
    const r = report?.getReport?.() as { header?: { glibcVersionRuntime?: string } } | undefined;
    if (r?.header?.glibcVersionRuntime) return `glibc ${r.header.glibcVersionRuntime}`;
  } catch {
    /* ignore */
  }
  return "libc unknown";
}

function addCheck(
  checks: DoctorCheck[],
  partial: Omit<DoctorCheck, "status"> & { status: CheckStatus },
): void {
  if ((partial.status === "warn" || partial.status === "error") && !partial.remedy) {
    // Spec: no remedy → demote to notes-style ok detail rather than a false warn.
    checks.push({ ...partial, status: "ok", remedy: undefined });
    return;
  }
  checks.push(partial);
}

/** The law ids recorded as loaded into agent context, from the append-only log. */
function loadedLawIds(projectPath: string): Set<string> {
  const loaded = new Set<string>();
  try {
    const log = fs.readFileSync(path.join(projectPath, ".speclaw", "context-log.jsonl"), "utf8");
    for (const line of log.split(/\r?\n/)) {
      if (!line.trim()) continue;
      const ids = (JSON.parse(line) as { lawIds?: string[] }).lawIds ?? [];
      for (const id of ids) loaded.add(id);
    }
  } catch {
    /* no log yet */
  }
  return loaded;
}

function readIndexedAt(projectPath: string): string | null {
  if (!indexExists(projectPath)) return null;
  try {
    const db = openDb(projectPath);
    try {
      const row = db.prepare("SELECT value FROM meta WHERE key = 'indexed_at'").get() as
        { value: string } | undefined;
      return row?.value ?? null;
    } finally {
      db.close();
    }
  } catch {
    return null;
  }
}

function countFilesNewerThan(projectPath: string, sinceMs: number): number {
  if (!indexExists(projectPath)) return 0;
  try {
    const db = openDb(projectPath);
    try {
      const rows = db.prepare("SELECT path FROM files").all() as Array<{ path: string }>;
      let n = 0;
      for (const r of rows) {
        try {
          if (fs.statSync(path.join(projectPath, r.path)).mtimeMs > sinceMs) n++;
        } catch {
          /* deleted */
        }
      }
      return n;
    } finally {
      db.close();
    }
  } catch {
    return 0;
  }
}

function environmentChecks(): DoctorCheck[] {
  const checks: DoctorCheck[] = [];
  const required = enginesRequirement();
  const okNode = nodeSatisfies(required, process.version);
  addCheck(checks, {
    id: "env.node",
    title: "node",
    status: okNode ? "ok" : "error",
    value: process.version,
    detail: `${process.version} (requires ${required})`,
    remedy: okNode ? undefined : `Install Node.js ${required} (https://nodejs.org)`,
  });

  const libc = libcLabel();
  addCheck(checks, {
    id: "env.platform",
    title: "platform",
    status: "ok",
    value: `${process.platform} ${process.arch}`,
    detail: [process.platform, process.arch, libc].filter(Boolean).join(" "),
  });

  // Filled by caller with projectPath — placeholder; see buildEnvironment.
  return checks;
}

function buildEnvironment(projectPath: string): DoctorCheck[] {
  const checks = environmentChecks();
  const git = isGitRepo(projectPath);
  addCheck(checks, {
    id: "env.git",
    title: "git",
    status: git ? "ok" : "warn",
    value: git,
    detail: git ? "repository" : "not a git repository",
    remedy: git ? undefined : "git init",
  });

  const ftsOk = probeFts5Support();
  addCheck(checks, {
    id: "env.fts5",
    title: "fts5",
    status: ftsOk ? "ok" : "warn",
    value: ftsOk,
    detail: ftsOk
      ? "node:sqlite FTS5 available"
      : "FTS5 unavailable — hybrid search degrades to vector+name (need Node >=22.16)",
    remedy: ftsOk ? undefined : "Upgrade to Node.js >=22.16",
  });

  const embedderId = getEmbedder().id;
  addCheck(checks, {
    id: "env.embedder",
    title: "embedder",
    status: "ok",
    value: embedderId,
    detail: `active embedder: ${embedderId}`,
  });

  addCheck(checks, {
    id: "env.ast-engine",
    title: "ast engine",
    status: "skip",
    detail: "@ast-grep/napi not shipped yet — skip until executable-laws wires it",
    remedy: "speclaw update",
  });

  return checks;
}

function symlinkChecks(projectPath: string): DoctorCheck {
  const has = (rel: string) => fs.existsSync(path.join(projectPath, rel));
  const configured = AGENTS.filter((a) => detectConfiguredAgents(projectPath).includes(a.id));
  if (configured.length === 0) {
    return {
      id: "cfg.symlinks",
      title: "agent surfaces",
      status: "warn",
      detail: "none configured",
      remedy: "speclaw init",
    };
  }

  const broken: string[] = [];
  let linkCount = 0;
  for (const agent of configured) {
    for (const target of agent.linkTargets) {
      if (!has(path.join("ai-specs", target))) continue;
      const linkPath = path.join(projectPath, agent.ideDir, target);
      linkCount++;
      try {
        const stat = fs.lstatSync(linkPath);
        if (stat.isSymbolicLink()) {
          if (!fs.existsSync(linkPath)) broken.push(`${agent.ideDir}/${target}`);
        }
      } catch {
        broken.push(`${agent.ideDir}/${target}`);
      }
    }
  }

  if (broken.length) {
    return {
      id: "cfg.symlinks",
      title: "agent surfaces",
      status: "error",
      value: broken.join(", "),
      detail: `${configured.length} configured · broken: ${broken.join(", ")}`,
      remedy: "speclaw update",
    };
  }

  return {
    id: "cfg.symlinks",
    title: "agent surfaces",
    status: "ok",
    detail: `${configured.length} configured, ${linkCount} link(s) intact`,
  };
}

/**
 * The agent will not load this project's MCP servers until the folder is
 * trusted: a warning with how to trust it, or null. Reads the user's agent
 * config only — speclaw never writes trust on the user's behalf.
 */
function trustGap(projectPath: string, agentId: string): { detail: string; remedy: string } | null {
  if (agentId === "codex" && codexTrusted(projectPath) === false)
    return {
      detail: "Codex does not trust the project yet",
      remedy:
        "Codex loads a project's .codex/config.toml only once the project is trusted: run `codex` here and trust it",
    };
  // Covers: req~claude-scope-shadow~1
  if (agentId === "claude" || agentId === "agents") {
    const shadow = claudeShadowingSpeclaw(projectPath);
    if (shadow)
      return {
        detail: "another speclaw server may run instead",
        remedy: `Claude Code also has a ${shadow.scope}-scope \`speclaw\` (${[shadow.command, ...shadow.args].join(" ")}) that may run instead of this project's pinned one: \`claude mcp remove speclaw -s ${shadow.scope}\``,
      };
  }
  if (agentId === "agents" && copilotTrusted(projectPath) === false)
    return {
      detail: "GitHub Copilot CLI does not trust the project yet",
      remedy:
        "GitHub Copilot CLI skips .mcp.json until the folder is trusted: run `copilot` here and trust it (or add it to trustedFolders in ~/.copilot/config.json)",
    };
  return null;
}

/**
 * Whether the speclaw an agent's MCP entry pins is the one npx really starts
 * in this project. npx runs an installed copy found in the project or any
 * directory above it, whatever version that is; the stock entry only pins
 * what it would fetch. One `npx --version` per distinct pin.
 */
async function mcpResolveCheck(
  projectPath: string,
  agents: AgentDef[],
  offline: boolean,
  run: DoctorOptions["npxVersion"] = npxVersion,
): Promise<DoctorCheck> {
  // Covers: req~npx-resolution~1
  const id = "cfg.mcp.resolve";
  const title = "mcp · runs pinned version";
  const pins = new Set<string>();
  for (const a of agents) {
    const state = readMcpConfig(projectPath, a);
    const pin =
      state.kind === "present" && state.command === "npx" ? pinnedVersion(state.args) : null;
    if (pin) pins.add(pin);
  }
  if (pins.size === 0) return { id, title, status: "skip", detail: "no pinned npx entry" };
  const wrong: string[] = [];
  const unknown: string[] = [];
  let remedy: string | undefined;
  for (const pin of pins) {
    const got = await run(projectPath, `${pkgName()}@${pin}`, offline);
    if (got === null) unknown.push(pin);
    else if (got !== pin) {
      wrong.push(`pins ${pin}, npx runs ${got}`);
      const shadow = shadowingInstall(projectPath, pin);
      remedy = shadow
        ? `possible cause: a speclaw ${shadow.version} installed in ${shadow.dir}/node_modules — remove that install, or add ${pkgName()}@${pin} to this project, then restart the agent`
        : `npx resolves another copy: run \`npx -y ${pkgName()}@${pin} --version\` here to see it`;
    }
  }
  if (wrong.length)
    return { id, title, status: "warn", detail: wrong.join("; "), ...(remedy ? { remedy } : {}) };
  if (unknown.length)
    return {
      id,
      title,
      status: "skip",
      detail: `could not run ${unknown.join(", ")}${offline ? " offline (not in the npx cache)" : ""}`,
    };
  return { id, title, status: "ok", detail: `npx runs ${[...pins].join(", ")} as pinned` };
}

async function mcpCheckAsync(projectPath: string, agentId: string): Promise<DoctorCheck> {
  const agent = agentById(agentId)!;
  const id = `cfg.mcp.${agentId}`;
  const title = `mcp · ${agentId}`;

  if (!agent.mcpFile) {
    return {
      id,
      title,
      status: "skip",
      detail: `${agent.label} has no MCP config surface`,
    };
  }

  const state = readMcpConfig(projectPath, agent);
  if (state.kind !== "present") {
    const detail = {
      missing: "not configured",
      unreadable: "MCP config unreadable",
      absent: "not configured (no speclaw server entry)",
    }[state.kind];
    return { id, title, status: "warn", detail, remedy: `speclaw agent add ${agentId}` };
  }

  try {
    const { collectRegisteredTools } = await import("./context-budget.js");
    const tools = collectRegisteredTools(isMinimalMode(projectPath));
    const gap = trustGap(projectPath, agentId);
    if (gap) {
      return {
        id,
        title,
        status: "warn",
        value: tools.length,
        detail: `${agent.mcpFile} configured, but ${gap.detail}`,
        remedy: gap.remedy,
      };
    }
    return {
      id,
      title,
      status: "ok",
      value: tools.length,
      detail: `reachable (self-probe), ${tools.length} tools`,
    };
  } catch (err) {
    return {
      id,
      title,
      status: "warn",
      detail: `configured but probe failed: ${(err as Error).message}`,
      remedy: `speclaw agent add ${agentId}`,
    };
  }
}

/** Semver compare — true when `latest` is strictly newer than `current`. */
function isNewerVersion(latest: string, current: string): boolean {
  const parse = (v: string) =>
    v
      .split("-")[0]!
      .split(".")
      .map((n) => parseInt(n, 10) || 0);
  const a = parse(latest);
  const b = parse(current);
  for (let i = 0; i < 3; i++) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    if (x > y) return true;
    if (x < y) return false;
  }
  return false;
}

async function fetchLatestVersion(name: string): Promise<string | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 2500);
  try {
    const url = `https://registry.npmjs.org/${name.replace("/", "%2F")}/latest`;
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) return null;
    const body = (await res.json()) as { version?: string };
    return typeof body.version === "string" ? body.version : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function lawsCheck(projectPath: string): DoctorCheck {
  const manifest = readLawManifest(projectPath);
  if (!manifest) {
    return {
      id: "cfg.laws",
      title: "laws",
      status: "warn",
      detail: "manifest missing",
      remedy: "speclaw update",
    };
  }

  const badGlobs: string[] = [];
  for (const law of manifest.laws) {
    for (const pattern of law.scope) {
      const err = globError(pattern);
      if (err) badGlobs.push(`${law.id}: ${pattern}`);
    }
  }
  if (badGlobs.length) {
    return {
      id: "cfg.laws",
      title: "laws",
      status: "error",
      detail: `invalid globs: ${badGlobs.join("; ")}`,
      remedy: "Fix scope globs in .speclaw/laws-manifest.json",
    };
  }

  const withPath = manifest.laws.filter(hasBackend).length;
  const withBatch = manifest.laws.filter(hasBatchBackend).length;
  const budget = estimateAlwaysOnTokens(manifest.laws);
  if (budget.total > 2000) {
    const top = budget.top.map((t) => `${t.id}(~${t.tokens})`).join(", ");
    return {
      id: "cfg.laws",
      title: "laws",
      status: "warn",
      detail: `always-on laws ~${budget.total} tokens (budget 2000); top: ${top || "n/a"}`,
      remedy: "Add scope globs to the largest always-on laws, then speclaw laws compile",
    };
  }

  return {
    id: "cfg.laws",
    title: "laws",
    status: "ok",
    value: manifest.laws.length,
    detail: `${manifest.laws.length} declared · ${withPath} path · ${withBatch} deps/graph · always-on ~${budget.total} tokens`,
  };
}

async function budgetCheck(projectPath: string): Promise<DoctorCheck> {
  try {
    const { measureInstallBudget } = await import("./context-budget.js");
    const m = measureInstallBudget(projectPath);
    return {
      id: "cfg.budget",
      title: "context cost",
      status: "ok",
      value: m.total,
      detail: `~${m.total} always-on tokens (${m.profile}, ${m.toolCount} tools)`,
    };
  } catch (err) {
    return {
      id: "cfg.budget",
      title: "context cost",
      status: "skip",
      detail: `could not measure: ${(err as Error).message}`,
      remedy: "speclaw budget",
    };
  }
}

async function toolSurfaceCheck(projectPath: string): Promise<DoctorCheck> {
  try {
    const { measureInstallBudget, collectRegisteredTools } = await import("./context-budget.js");
    const full = measureInstallBudget(projectPath, false);
    const mini = measureInstallBudget(projectPath, true);
    const canonicalCount = collectRegisteredTools(false).filter((t) =>
      isCanonicalTool(t.name),
    ).length;
    const staleRefs = scanRetiredToolReferences(projectPath);
    const staleDetail =
      staleRefs.length > 0
        ? `retired names in: ${[...new Set(staleRefs.map((r) => `${r.file} (${r.alias}→${r.replacement})`))].join("; ")}`
        : undefined;
    return {
      id: "cfg.tool-surface",
      title: "MCP tool surface",
      status: staleRefs.length > 0 ? "warn" : "ok",
      value: canonicalCount,
      detail: [
        `${canonicalCount}/${CANONICAL_TOOLS.length} canonical tools`,
        `~${full.tools} tool-definition tokens (full), ~${mini.tools} (minimal)`,
        staleDetail,
      ]
        .filter(Boolean)
        .join(" · "),
      remedy: staleRefs.length > 0 ? "speclaw update" : undefined,
    };
  } catch (err) {
    return {
      id: "cfg.tool-surface",
      title: "MCP tool surface",
      status: "skip",
      detail: `could not measure: ${(err as Error).message}`,
      remedy: "speclaw budget",
    };
  }
}

function freshnessCheck(projectPath: string): DoctorCheck {
  if (!indexExists(projectPath)) {
    return {
      id: "cfg.index.freshness",
      title: "index freshness",
      status: "warn",
      detail: "no index",
      remedy: "speclaw index",
    };
  }
  const indexedAt = readIndexedAt(projectPath);
  if (!indexedAt) {
    return {
      id: "cfg.index.freshness",
      title: "index freshness",
      status: "skip",
      detail: "meta.indexed_at absent (index from an older speclaw)",
      remedy: "speclaw index",
    };
  }
  const sinceMs = Date.parse(indexedAt);
  if (Number.isNaN(sinceMs)) {
    return {
      id: "cfg.index.freshness",
      title: "index freshness",
      status: "skip",
      detail: "meta.indexed_at unparseable",
      remedy: "speclaw index",
    };
  }
  const ageDays = (Date.now() - sinceMs) / (24 * 60 * 60 * 1000);
  const changed = countFilesNewerThan(projectPath, sinceMs);
  const stale = ageDays > 7 && changed > 0;
  return {
    id: "cfg.index.freshness",
    title: "index freshness",
    status: stale ? "warn" : "ok",
    value: Math.floor(ageDays),
    detail: `${Math.floor(ageDays)} day(s) old · ${changed} file(s) newer than index`,
    remedy: stale ? "speclaw index" : undefined,
  };
}

function specsOrphansCheck(projectPath: string): DoctorCheck {
  const list = specList(projectPath);
  if (!list.initialized) {
    return {
      id: "cfg.specs.orphans",
      title: "specs",
      status: "skip",
      detail: "lawbook not initialised",
      remedy: "speclaw lawbook init",
    };
  }
  const active = list.activeChanges;
  if (active.length === 0) {
    return {
      id: "cfg.specs.orphans",
      title: "specs",
      status: "ok",
      detail: "no active changes",
    };
  }
  return {
    id: "cfg.specs.orphans",
    title: "specs",
    status: "warn",
    value: active.join(", "),
    detail: `${active.length} change(s) not archived: ${active.join(", ")}`,
    remedy: `speclaw lawbook archive ${active[0]}`,
  };
}

/**
 * Fix hint for an unreadable or invalid `speclaw.lock`. `laws lock` refuses
 * such a lock, and deleting it re-baselines every pinned file, silently
 * accepting any pending drift — so that is offered only as a last resort.
 */
export const UNREADABLE_LOCK_REMEDY =
  "resolve the merge conflict in speclaw.lock or restore it from git " +
  "(git checkout HEAD -- speclaw.lock); upgrade speclaw if the lockfileVersion is newer. " +
  "Last resort: delete it and run speclaw laws lock — this re-baselines every " +
  "pinned file and accepts any pending drift";

function integrityChecks(projectPath: string): DoctorCheck[] {
  // Covers: req~doctor-integrity~1
  const out: DoctorCheck[] = [];
  const abs = lockfilePath(projectPath);
  if (!fs.existsSync(abs)) {
    out.push({
      id: "cfg.integrity.lock",
      title: "rule lockfile",
      status: "warn",
      detail: "no speclaw.lock — rule digests are not pinned",
      remedy: "speclaw laws lock",
    });
  } else {
    try {
      const lock = readLockfile(projectPath)!;
      const matches = rootDigest(lock.files) === lock.root;
      out.push({
        id: "cfg.integrity.lock",
        title: "rule lockfile",
        status: matches ? "ok" : "warn",
        value: matches,
        detail: matches
          ? `speclaw.lock root matches (${Object.keys(lock.files).length} files)`
          : "speclaw.lock root does not match recomputed digests",
        remedy: matches ? undefined : "speclaw laws lock",
      });
    } catch (err) {
      out.push({
        id: "cfg.integrity.lock",
        title: "rule lockfile",
        status: "error",
        detail: (err as Error).message,
        // `laws lock` refuses an unreadable lock, so point at repairing it.
        remedy: UNREADABLE_LOCK_REMEDY,
      });
    }
  }

  const imports = findExternalImports(projectPath, 4);
  out.push({
    id: "cfg.integrity.imports",
    title: "external rule imports",
    status: imports.length ? "warn" : "ok",
    value: imports.length ? imports.slice(0, 8).join("; ") : null,
    detail: imports.length
      ? `${imports.length} external @import hop(s) (≤4): ${imports.slice(0, 5).join("; ")}`
      : "no external @import / @~/ paths detected in rule files",
    remedy: imports.length
      ? "review imports that resolve outside the working directory"
      : undefined,
  });

  const { files } = discoverIntegrityPaths(projectPath);
  const outside = files.filter((f) => {
    const n = f.split("\\").join("/");
    return (
      n === ".clinerules" ||
      n === ".windsurfrules" ||
      n === "BUGBOT.md" ||
      n === ".cursorrules" ||
      n.startsWith("ai-specs/skills/") ||
      n.startsWith(".claude/skills/")
    );
  });
  out.push({
    id: "cfg.integrity.outside-pipeline",
    title: "outside-pipeline rules",
    status: "ok",
    value: outside.length,
    detail:
      outside.length > 0
        ? `${outside.length} scan-only / outside-pipeline path(s): ${outside.slice(0, 6).join(", ")}`
        : "no outside-pipeline rule files discovered",
  });

  return out;
}

/**
 * Follow `@~/…`, absolute `@/…`, and `@import "…"` targets outside the project,
 * transitively up to `maxHops`.
 */
/* node:coverage disable */
function findExternalImports(projectPath: string, maxHops: number): string[] {
  const roots = [
    "CLAUDE.md",
    "AGENTS.md",
    "LAWS.md",
    ".cursorrules",
    ".clinerules",
    ".windsurfrules",
  ];
  const seen = new Set<string>();
  const out: string[] = [];
  const queue: Array<{ file: string; hop: number }> = [];

  for (const r of roots) {
    const abs = path.join(projectPath, r);
    if (fs.existsSync(abs)) queue.push({ file: abs, hop: 0 });
  }

  while (queue.length) {
    const { file, hop } = queue.shift()!;
    if (hop > maxHops || seen.has(file)) continue;
    seen.add(file);
    let text: string;
    try {
      text = fs.readFileSync(file, "utf8");
    } catch {
      continue;
    }
    for (const line of text.split(/\r?\n/)) {
      const m =
        /@([~/][^\s)\]>"']+)/.exec(line) ??
        /@import\s+["']([^"']+)["']/.exec(line) ??
        /@([A-Za-z]:[^\s)\]>"']+)/.exec(line);
      if (!m) continue;
      const target = m[1]!;
      const resolved = resolveImportTarget(file, target);
      if (!resolved) continue;
      const projectRoot = path.resolve(projectPath);
      const outside =
        target.startsWith("~/") ||
        path.isAbsolute(target) ||
        !resolved.startsWith(projectRoot + path.sep);
      if (outside) {
        const label = `${path.relative(projectPath, file) || path.basename(file)} → ${target}`;
        out.push(label);
        if (hop < maxHops && fs.existsSync(resolved) && fs.statSync(resolved).isFile()) {
          queue.push({ file: resolved, hop: hop + 1 });
        }
      }
    }
  }
  return out;
}

function resolveImportTarget(fromFile: string, target: string): string | null {
  if (target.startsWith("~/")) {
    const home = process.env.HOME || process.env.USERPROFILE || "";
    if (!home) return null;
    return path.resolve(home, target.slice(2));
  }
  if (target.startsWith("/") || /^[A-Za-z]:/.test(target)) return path.resolve(target);
  if (target.startsWith("./") || target.startsWith("../")) {
    return path.resolve(path.dirname(fromFile), target);
  }
  if (!target.includes("://")) return path.resolve(path.dirname(fromFile), target);
  return null;
}
/* node:coverage enable */

/** Ceremony config validity + archived level histogram. */
function ceremonyChecks(projectPath: string): DoctorCheck[] {
  const out: DoctorCheck[] = [];
  const { invalidCuts } = loadCeremonyConfig(projectPath);
  if (invalidCuts) {
    out.push({
      id: "cfg.ceremony.cuts",
      title: "ceremony thresholds",
      status: "warn",
      detail: "invalid ceremony.cuts — using built-in defaults [5, 16, 25]",
      remedy:
        "fix cuts in lawbook/config.yaml so they are strictly increasing, or remove the block",
    });
  } else {
    out.push({
      id: "cfg.ceremony.cuts",
      title: "ceremony thresholds",
      status: "ok",
      detail: "ceremony cuts valid (or using defaults)",
    });
  }

  const archiveRoot = path.join(projectPath, "lawbook", "changes", "archive");
  const counts: Record<string, number> = { "0": 0, "1": 0, "2": 0, "3": 0, missing: 0 };
  if (fs.existsSync(archiveRoot)) {
    for (const name of fs.readdirSync(archiveRoot)) {
      const dir = path.join(archiveRoot, name);
      if (!fs.statSync(dir).isDirectory()) continue;
      // archived folder is YYYY-MM-DD-name; change.json lives inside
      const rec = (() => {
        try {
          const p = path.join(dir, "change.json");
          if (!fs.existsSync(p)) return null;
          return JSON.parse(fs.readFileSync(p, "utf8")) as { confirmedLevel?: CeremonyLevel };
        } catch {
          return null;
        }
      })();
      if (!rec || rec.confirmedLevel === undefined) {
        counts.missing! += 1;
        counts["3"]! += 1;
      } else {
        counts[String(rec.confirmedLevel)] = (counts[String(rec.confirmedLevel)] ?? 0) + 1;
      }
    }
  }
  const total = (counts["0"] ?? 0) + (counts["1"] ?? 0) + (counts["2"] ?? 0) + (counts["3"] ?? 0);
  out.push({
    id: "cfg.ceremony.levels",
    title: "ceremony level distribution",
    status: "ok",
    value: JSON.stringify(counts),
    detail:
      total === 0
        ? "no archived changes"
        : `archived levels: 0=${counts["0"]}, 1=${counts["1"]}, 2=${counts["2"]}, 3=${counts["3"]} (missing change.json=${counts.missing})`,
  });

  const typeCounts = { feature: 0, bug: 0, unknown: 0 };
  if (fs.existsSync(archiveRoot)) {
    for (const name of fs.readdirSync(archiveRoot)) {
      const dir = path.join(archiveRoot, name);
      if (!fs.statSync(dir).isDirectory()) continue;
      try {
        const p = path.join(dir, "change.json");
        if (!fs.existsSync(p)) {
          typeCounts.unknown += 1;
          typeCounts.feature += 1;
          continue;
        }
        const raw = JSON.parse(fs.readFileSync(p, "utf8")) as { changeType?: string };
        if (raw.changeType === "bug") typeCounts.bug += 1;
        else typeCounts.feature += 1;
      } catch {
        typeCounts.unknown += 1;
      }
    }
  }
  out.push({
    id: "cfg.ceremony.changeTypes",
    title: "change type distribution",
    status: "ok",
    value: JSON.stringify(typeCounts),
    detail: `archived types: feature=${typeCounts.feature}, bug=${typeCounts.bug}`,
  });
  return out;
}

/**
 * Which hooks run: the profile, what the settings turned off, and where they
 * came from. Warns on names it does not know (ignored, never fatal) and when
 * `bloqueo` laws exist but `pre:laws` is off — those laws then only hold in CI.
 */
function hooksCheck(projectPath: string): DoctorCheck {
  const s = hookSettings(projectPath);
  const off = s.disabled.length ? `; off: ${s.disabled.join(", ")}` : "";
  const detail = `${s.profile} profile (${s.source}), ${s.enabled.size}/${HOOK_IDS.length} hooks enabled${off}`;
  const bloqueo = readLawManifest(projectPath)?.laws.some((l) => l.enforcement === "bloqueo");
  if (s.unknown.length)
    return {
      id: "cfg.hooks",
      title: "hooks",
      status: "warn",
      detail: `${detail}; unknown: ${s.unknown.join(", ")}`,
      remedy: `use a profile (${Object.keys(HOOK_PROFILES).join(", ")}) and hook ids from docs/hooks.md`,
    };
  if (bloqueo && !s.enabled.has("pre:laws"))
    return {
      id: "cfg.hooks",
      title: "hooks",
      status: "warn",
      detail: `${detail}; bloqueo laws are not enforced at the keystroke (only by speclaw verify)`,
      remedy: "re-enable pre:laws in lawbook/config.yaml, then speclaw update",
    };
  return { id: "cfg.hooks", title: "hooks", status: "ok", value: s.enabled.size, detail };
}

function configurationChecks(projectPath: string, initialised: boolean): DoctorCheck[] {
  if (!initialised) {
    const ids = [
      "cfg.manifest",
      "cfg.ownership",
      "cfg.symlinks",
      "cfg.hooks",
      "cfg.laws",
      "cfg.budget",
      "cfg.tool-surface",
      "cfg.index.freshness",
      "cfg.specs.orphans",
    ] as const;
    return [
      ...ids.map((id) => ({
        id,
        title: id.replace(/^cfg\./, ""),
        status: "skip" as const,
        detail: "project not initialised",
        remedy: "speclaw init",
      })),
      ...integrityChecks(projectPath),
    ];
  }

  const checks: DoctorCheck[] = [];
  const manifest = readManifest(projectPath);
  addCheck(checks, {
    id: "cfg.manifest",
    title: "manifest",
    status: manifest ? "ok" : "warn",
    detail: manifest ? `.speclaw.json (written by ${manifest.version})` : "missing .speclaw.json",
    remedy: manifest ? undefined : "speclaw init",
  });

  addCheck(checks, {
    id: "cfg.ownership",
    title: "managed files",
    status: "skip",
    detail: "content-hash inventory not available yet — skip",
    remedy: "speclaw update",
  });

  checks.push(symlinkChecks(projectPath));

  checks.push(hooksCheck(projectPath));

  checks.push(lawsCheck(projectPath));
  checks.push(...integrityChecks(projectPath));
  // budget + mcp + freshness + specs filled async by caller
  return checks;
}

function notesSection(projectPath: string): DoctorCheck[] {
  const checks: DoctorCheck[] = [];
  const loaded = loadedLawIds(projectPath);
  const manifest = readLawManifest(projectPath);
  const declared = manifest?.laws.map((l) => l.id) ?? [];
  const missing = declared.filter((id) => !loaded.has(id));

  addCheck(checks, {
    id: "notes.compact",
    title: "post-compact rules",
    status: "ok",
    detail:
      "Rules with `paths:` are NOT re-injected after a context compact. " +
      (manifest
        ? `${declared.length - missing.length}/${declared.length} laws seen in context-log.`
        : "No law manifest."),
  });

  const configured = detectConfiguredAgents(projectPath);
  const caps = AGENTS.map((a) => {
    const on = configured.includes(a.id);
    return `${a.id}: hooks=${a.hooks ? "yes" : "no"} mcp=${a.mcpFile ? "yes" : "no"}${on ? " (configured)" : ""}`;
  });
  addCheck(checks, {
    id: "notes.capabilities",
    title: "agent capabilities",
    status: "ok",
    detail: caps.join("; "),
  });

  return checks;
}

/**
 * Build the versioned diagnostic report for a project.
 *
 * @param projectPath - Absolute project root.
 * @param opts - Offline / redaction options.
 */
export async function doctor(projectPath: string, opts: DoctorOptions = {}): Promise<DoctorReport> {
  const redact = opts.redact !== false;
  const offline = Boolean(opts.offline);
  const initialised =
    Boolean(readManifest(projectPath)) || fs.existsSync(path.join(projectPath, "LAWS.md"));

  const environment = buildEnvironment(projectPath);
  const configuration = configurationChecks(projectPath, initialised);

  if (initialised) {
    configuration.push(await budgetCheck(projectPath));
    configuration.push(await toolSurfaceCheck(projectPath));
    configuration.push(freshnessCheck(projectPath));
    configuration.push(specsOrphansCheck(projectPath));
    configuration.push(...ceremonyChecks(projectPath));
    {
      const d = doctorDriftCheck(projectPath);
      addCheck(configuration, {
        id: d.id,
        title: d.title,
        status: d.status,
        detail: d.detail,
        remedy: d.remedy,
      });
    }
    for (const o of doctorOwnersChecks(projectPath)) {
      addCheck(configuration, {
        id: o.id,
        title: o.title,
        status: o.status,
        detail: o.detail,
        remedy: o.remedy,
      });
    }

    const configured = detectConfiguredAgents(projectPath);
    const mcpAgents = AGENTS.filter((a) => a.mcpFile && configured.includes(a.id));
    if (mcpAgents.length === 0) {
      // Still report one representative unconfigured surface when agents exist without mcp.
      const withMcp = AGENTS.filter((a) => a.mcpFile);
      for (const a of withMcp.slice(0, 1)) {
        configuration.push(await mcpCheckAsync(projectPath, a.id));
      }
    } else {
      for (const a of mcpAgents) {
        configuration.push(await mcpCheckAsync(projectPath, a.id));
      }
      configuration.push(
        await mcpResolveCheck(projectPath, mcpAgents, opts.offline ?? false, opts.npxVersion),
      );
    }
  }

  const authentication: DoctorCheck[] = [
    {
      id: "auth.none",
      title: "credentials",
      status: "ok",
      detail: "none — speclaw stores no credentials and runs fully local",
    },
  ];

  const connectivity: DoctorCheck[] = [];
  if (offline) {
    connectivity.push({
      id: "conn.registry",
      title: "npm registry",
      status: "skip",
      detail: "skipped (--offline)",
      remedy: "speclaw doctor",
    });
  } else {
    const current = pkgVersion();
    const latest = await fetchLatestVersion(pkgName());
    if (!latest) {
      connectivity.push({
        id: "conn.registry",
        title: "npm registry",
        status: "skip",
        detail: "registry unreachable",
        remedy: "speclaw doctor --offline",
      });
    } else if (isNewerVersion(latest, current)) {
      connectivity.push({
        id: "conn.registry",
        title: "npm registry",
        status: "warn",
        value: latest,
        detail: `${current} installed, ${latest} available`,
        remedy: "npx @esneiderbravo/speclaw@latest update",
      });
    } else {
      connectivity.push({
        id: "conn.registry",
        title: "npm registry",
        status: "ok",
        detail: `${current} installed (latest)`,
      });
    }
  }

  connectivity.push({
    id: "conn.egress",
    title: "outbound requests",
    status: "ok",
    value: 1,
    detail:
      "1 possible: npm version check (disable with --offline). No analytics, no authenticated calls.",
  });

  const notes = notesSection(projectPath);

  const sections: DoctorSection[] = [
    sectionOf("environment", environment),
    sectionOf("configuration", configuration),
    sectionOf("authentication", authentication),
    sectionOf("connectivity", connectivity),
    sectionOf("notes", notes),
  ];

  let report: DoctorReport = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    speclaw: {
      version: pkgVersion(),
      mode: isMinimalMode(projectPath) ? "minimal" : "full",
      installKind: detectInstallKind(),
    },
    status: worstStatus(sections.map((s) => s.status)),
    redacted: redact,
    sections,
  };

  if (redact) {
    report = redactValue(report, projectPath);
    report.redacted = true;
  }

  return report;
}

/**
 * Flatten checks for legacy callers that still expect a name/ok/detail list.
 * Prefer {@link doctor} + {@link DoctorReport}.
 */
export function flattenChecks(
  report: DoctorReport,
): Array<{ name: string; ok: boolean; detail: string }> {
  const out: Array<{ name: string; ok: boolean; detail: string }> = [];
  for (const section of report.sections) {
    for (const c of section.checks) {
      out.push({
        name: c.id,
        ok: c.status === "ok" || c.status === "skip",
        detail: c.detail ?? c.status,
      });
    }
  }
  return out;
}
