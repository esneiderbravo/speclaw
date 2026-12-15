import fs from "node:fs";
import path from "node:path";

// Which of speclaw's hooks run. Every hook speclaw installs has a stable id;
// a profile is a named set of ids, and `disabled` takes ids out of it. The
// settings come from lawbook/config.yaml (`hooks:`), and the environment
// overrides them, so a hook can be silenced for one session without `update`.
//
// A disabled hook is not installed at all on the next init/update — nothing
// spawns, nothing is paid. At runtime, a hook that is still installed (the
// settings changed, or the environment disabled it) returns at once.

/** Every hook speclaw installs, by stable id. */
export const HOOK_IDS = [
  "pre:laws",
  "pre:edit-context",
  "post:laws",
  "post:compass-nudge",
  "post:doc-hint",
  "post:reindex",
  "failure:test-nudge",
  "stop:laws",
  "stop:ship",
  "instructions:coverage",
  "session:reindex",
  "session:resume-brief",
] as const;

export type HookId = (typeof HOOK_IDS)[number];

/** What each hook does, for `doctor` and the docs. */
export const HOOK_PURPOSE: Record<HookId, string> = {
  "pre:laws": "blocks an edit a `bloqueo` law forbids",
  "pre:edit-context": "before the first edit of a file: its importers, called symbols and tests",
  "post:laws": "tells the agent which `feedback` laws an edit touched",
  "post:compass-nudge": "Compass-first and test-run nudges after reads and shell calls",
  "post:doc-hint": "what the change's level owes, while the agent edits",
  "post:reindex": "re-indexes an edited file in the background",
  "failure:test-nudge": "points a failing test run at lawbook_investigate",
  "stop:laws": "checks `gate` laws when the agent stops",
  "stop:ship": "sizes the change, runs the gates, writes the report at the stop",
  "instructions:coverage": "logs which laws reached the agent's context",
  "session:reindex": "refreshes the index when a session starts",
  "session:resume-brief": "after a compaction or resume: where the active change stands",
};

/** Named hook sets. `standard` is everything; `minimal` keeps enforcement and evidence, drops advice. */
export const HOOK_PROFILES = {
  standard: [...HOOK_IDS],
  minimal: [
    "pre:laws",
    "post:laws",
    "post:reindex",
    "stop:laws",
    "stop:ship",
    "session:reindex",
  ] satisfies HookId[],
} as const;

export type HookProfile = keyof typeof HOOK_PROFILES;

/** The active hook settings and where they came from. */
export interface HookSettings {
  profile: HookProfile;
  /** Ids the profile includes but the settings took out. */
  disabled: HookId[];
  /** Ids that will run. */
  enabled: Set<HookId>;
  /** Unknown profile names or hook ids, reported by `doctor` instead of failing. */
  unknown: string[];
  /** `env` when an environment variable decided anything, else `config` or `default`. */
  source: "default" | "config" | "env";
}

const isHookId = (s: string): s is HookId => (HOOK_IDS as readonly string[]).includes(s);
const isProfile = (s: string): s is HookProfile => Object.hasOwn(HOOK_PROFILES, s);

type HooksConfig = { profile?: string; disabled?: string[] };

/** Parsed `hooks:` blocks by config path, reused while its mtime and size hold (hot path). */
const configCache = new Map<string, { stamp: string; cfg: HooksConfig }>();

/** `hooks.profile` and `hooks.disabled` from lawbook/config.yaml (line-oriented, no YAML dependency). */
function readConfig(projectPath: string): HooksConfig {
  const file = path.join(projectPath, "lawbook", "config.yaml");
  let stamp: string;
  try {
    const st = fs.statSync(file);
    stamp = `${st.mtimeMs}:${st.size}`;
  } catch {
    configCache.delete(file);
    return {};
  }
  const hit = configCache.get(file);
  if (hit && hit.stamp === stamp) return hit.cfg;
  let text: string;
  try {
    text = fs.readFileSync(file, "utf8");
  } catch {
    return {};
  }
  const cfg = parseHooksBlock(text);
  configCache.set(file, { stamp, cfg });
  return cfg;
}

function parseHooksBlock(text: string): HooksConfig {
  const out: HooksConfig = {};
  let inHooks = false;
  let inDisabled = false;
  for (const line of text.split(/\r?\n/)) {
    if (/^hooks:\s*(#.*)?$/.test(line)) {
      inHooks = true;
      continue;
    }
    if (inHooks && /^\S/.test(line)) break;
    if (!inHooks) continue;
    // `disabled:` as a block list (`  - post:doc-hint`).
    const item = /^\s+-\s*["']?([\w:-]+)["']?\s*(#.*)?$/.exec(line);
    if (inDisabled && item) {
      (out.disabled ??= []).push(item[1]!);
      continue;
    }
    inDisabled = /^\s+disabled:\s*(#.*)?$/.test(line);
    const p = /^\s+profile:\s*["']?([\w-]+)["']?\s*(#.*)?$/.exec(line);
    if (p) out.profile = p[1];
    const d = /^\s+disabled:\s*\[(.*)\]\s*(#.*)?$/.exec(line);
    if (d) out.disabled = list(d[1]!);
  }
  return out;
}

const list = (s: string): string[] =>
  s
    .split(",")
    .map((x) => x.trim().replace(/^["']|["']$/g, ""))
    .filter(Boolean);

/**
 * Resolve which hooks run for a project: the profile and disabled ids from
 * lawbook/config.yaml, overridden by `SPECLAW_HOOK_PROFILE` and
 * `SPECLAW_DISABLED_HOOKS` (comma-separated ids; they add to the config's).
 * Unknown names are ignored and reported, never fatal: a typo must not turn
 * every hook off.
 *
 * @param projectPath - Project root.
 * @param env - Environment to read the overrides from.
 */
export function hookSettings(
  projectPath: string,
  env: NodeJS.ProcessEnv = process.env,
): HookSettings {
  // Covers: req~hook-profiles~1
  const cfg = readConfig(projectPath);
  const unknown: string[] = [];
  let source: HookSettings["source"] = "default";
  let profile: HookProfile = "standard";
  for (const [name, from] of [
    [cfg.profile, "config"],
    [env.SPECLAW_HOOK_PROFILE?.trim() || undefined, "env"],
  ] as const) {
    if (!name) continue;
    if (isProfile(name)) {
      profile = name;
      source = from;
    } else unknown.push(`profile ${name}`);
  }
  const off = [...(cfg.disabled ?? []), ...list(env.SPECLAW_DISABLED_HOOKS ?? "")];
  if (cfg.disabled?.length && source === "default") source = "config";
  if (env.SPECLAW_DISABLED_HOOKS?.trim()) source = "env";
  const disabled: HookId[] = [];
  for (const id of off) {
    if (!isHookId(id)) unknown.push(id);
    else if (!disabled.includes(id)) disabled.push(id);
  }
  const enabled = new Set<HookId>(
    (HOOK_PROFILES[profile] as readonly HookId[]).filter((id) => !disabled.includes(id)),
  );
  return { profile, disabled, enabled, unknown, source };
}

/**
 * Whether one hook runs. Fails open to `true` on any error: a broken config
 * must never silently drop enforcement.
 */
export function hookEnabled(
  projectPath: string,
  id: HookId,
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  try {
    return hookSettings(projectPath, env).enabled.has(id);
  } catch {
    return true;
  }
}

/**
 * The hooks to install: the config file only, never the environment — an
 * override meant for one session must not be written into the agent's
 * settings by an `update` run inside it. Fails open to every hook.
 */
export function installedHookIds(projectPath: string): Set<HookId> {
  try {
    return hookSettings(projectPath, {}).enabled;
  } catch {
    return new Set(HOOK_IDS);
  }
}
