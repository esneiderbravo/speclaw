import fs from "node:fs";
import path from "node:path";
import { performance } from "node:perf_hooks";
import {
  CompiledScope,
  Law,
  LawManifest,
  compileScope,
  hasBackend,
  isActiveLaw,
  manifestPath,
  matchCompiled,
  readLawManifest,
} from "./laws.js";
import { compassNudge, isNudgeEvent } from "./compass-nudge.js";
import { testNudge } from "./test-nudge.js";
import { HookId, hookSettings } from "./hook-profile.js";
import { bashWriteTargets } from "./bash-writes.js";

// The evaluator behind the `speclaw_check` tool and the `speclaw check` CLI. It
// answers one question — "does this pending or completed action break a law?" —
// on the critical path of every matching tool call, so it must be fast and it
// must fail open: a crashed evaluator returns `allow`, never a block.

/** The hook events speclaw wires; the payload shape differs per event. */
export type CheckEvent =
  "PreToolUse" | "PostToolUse" | "PostToolUseFailure" | "Stop" | "InstructionsLoaded";

/** Events whose result reaches the agent as `additionalContext` (never a permission decision). */
export function isContextEvent(event: string): boolean {
  return event === "PostToolUse" || event === "PostToolUseFailure";
}

/** ACS-aligned verdict. Claude Code's PreToolUse has no `warn`; it maps to `allow` + message. */
export type Verdict = "allow" | "warn" | "deny" | "escalate";

/** One law evaluated during a check, recorded for auditability. */
export interface EvaluatedLaw {
  lawId: string;
  severity: Law["severity"];
  passed: boolean;
  message?: string;
  file?: string;
}

/** The result of evaluating an action against the project's laws. */
export interface CheckResult {
  verdict: Verdict;
  evaluated: EvaluatedLaw[];
  /** Text returned to the hook; on `deny`, the reason cites id + prose + source. */
  reason?: string;
  /** Milliseconds spent evaluating — a requirement, benchmarked in the suite. */
  elapsedMs: number;
  /** Set when the evaluator failed open (missing/corrupt manifest, exception). */
  diagnostic?: string;
  /**
   * Compass-first nudge on `PostToolUse` Read/Grep/Glob of indexed code with no
   * recent Compass call, and the test-run nudge after a Bash test command (see
   * `testNudge`). Also appended to `reason`; never changes `verdict`.
   */
  nudge?: string;
  /**
   * Claude Code hook output: on `PostToolUse` / `PostToolUseFailure` when there
   * is a `reason`, and on an allowed `PreToolUse` that carries the first-edit
   * context (see `edit-context-hook.ts`). Its `additionalContext` is what
   * reaches the agent's context from an `mcp_tool` hook. On a `PreToolUse`
   * deny it is the `permissionDecision: "deny"` Claude Code acts on — never
   * `allow` or `ask`.
   */
  hookSpecificOutput?:
    | { hookEventName: string; additionalContext: string }
    | {
        hookEventName: "PreToolUse";
        permissionDecision: "deny";
        permissionDecisionReason: string;
      };
}

/**
 * Whether a check call should carry the documentation hint: its own mutation
 * hook group, or a Bash call (agents edit through the shell too). The hint
 * itself lives in the lawbook module and is loaded by the MCP handler only, so
 * this hot path never loads the index database.
 */
export function wantsDocHint(args: CheckArgs): boolean {
  if (args.event !== "PostToolUse") return false;
  const payload = (args.payload ?? {}) as Record<string, unknown>;
  return payload.speclaw_hint === "doc" || (args.toolName ?? payload.tool_name) === "Bash";
}

/** Append a hint to a `PostToolUse` result's reason and the agent's additional context. */
export function withHint(result: CheckResult, hint: string): CheckResult {
  const reason = result.reason ? `${result.reason}\n${hint}` : hint;
  return {
    ...result,
    reason,
    hookSpecificOutput: { hookEventName: "PostToolUse", additionalContext: reason },
  };
}

/** The hook id of each law-evaluating event. */
const LAW_HOOK: Record<CheckEvent, HookId> = {
  PreToolUse: "pre:laws",
  PostToolUse: "post:laws",
  PostToolUseFailure: "failure:test-nudge",
  Stop: "stop:laws",
  InstructionsLoaded: "instructions:coverage",
};

/**
 * Which hooks run, read once per call. Fails open: unreadable settings leave
 * every hook on, so a broken config never silently drops enforcement.
 */
function enabledHooks(projectPath: string): (id: HookId) => boolean {
  try {
    const { enabled } = hookSettings(projectPath);
    return (id) => enabled.has(id);
  } catch {
    return () => true;
  }
}

/** Arguments accepted by {@link checkAction} and the `speclaw_check` tool. */
export interface CheckArgs {
  projectPath: string;
  event: CheckEvent;
  toolName?: string;
  payload: Record<string, unknown>;
}

/** A law with its scope pre-compiled to regexes — the hot-path unit. */
interface IndexedLaw {
  law: Law;
  scope: CompiledScope;
}

/** A per-project cache of the compiled law index, invalidated by manifest mtime. */
interface CacheEntry {
  mtimeMs: number;
  laws: IndexedLaw[];
}
const cache = new Map<string, CacheEntry>();

/**
 * Load the project's compiled law index, using the in-process cache when the
 * manifest is unchanged (keeps `PreToolUse` off the disk and off the regex
 * compiler on the hot path). Returns null when the manifest is missing or
 * unparseable, so the caller fails open.
 */
function loadLaws(projectPath: string): IndexedLaw[] | null {
  let mtimeMs: number;
  try {
    mtimeMs = fs.statSync(manifestPath(projectPath)).mtimeMs;
  } catch {
    cache.delete(projectPath);
    return null;
  }
  const hit = cache.get(projectPath);
  if (hit && hit.mtimeMs === mtimeMs) return hit.laws;
  const manifest: LawManifest | null = readLawManifest(projectPath);
  if (!manifest) return null;
  const laws = manifest.laws
    .filter(isActiveLaw)
    .map((law) => ({ law, scope: compileScope(law.scope) }));
  cache.set(projectPath, { mtimeMs, laws });
  return laws;
}

/** Clear the manifest cache (used by tests and by a manifest rewrite in-process). */
export function clearLawCache(): void {
  cache.clear();
}

/** POSIX-normalize a path and make it project-relative when it is absolute. */
function toRelPosix(projectPath: string, p: string): string {
  let rel = p;
  if (path.isAbsolute(p)) rel = path.relative(projectPath, p);
  return rel.split(path.sep).join("/").replace(/^\.\//, "");
}

/** Extract the file the action targets from a tool payload, across common shapes. */
export function targetPath(projectPath: string, payload: Record<string, unknown>): string | null {
  const input = (payload.tool_input ?? payload.toolInput ?? payload) as Record<string, unknown>;
  const candidate =
    input.file_path ?? input.filePath ?? input.path ?? input.notebook_path ?? input.notebookPath;
  return typeof candidate === "string" ? toRelPosix(projectPath, candidate) : null;
}

/** Extract the instructions file that was loaded, across common payload shapes. */
function loadedFile(projectPath: string, payload: Record<string, unknown>): string | null {
  const candidate = payload.file ?? payload.filePath ?? payload.path ?? payload.file_path;
  return typeof candidate === "string" ? toRelPosix(projectPath, candidate) : null;
}

/** Format the citation for a matched law: id, source, and its literal prose. */
function cite(law: Law): string {
  const at = law.source.line ? `${law.source.file}:${law.source.line}` : law.source.file;
  return `${law.id} (${at}): «${law.prose}»`;
}

/** Append the ids of the laws a just-loaded instructions file declares to the context log. */
function recordContextCoverage(projectPath: string, laws: Law[], file: string | null): string[] {
  const ids = laws.filter((l) => (file ? l.source.file === file : true)).map((l) => l.id);
  if (ids.length === 0) return ids;
  try {
    const logDir = path.join(projectPath, ".speclaw");
    fs.mkdirSync(logDir, { recursive: true });
    const line = JSON.stringify({ at: new Date().toISOString(), file, lawIds: ids }) + "\n";
    fs.appendFileSync(path.join(logDir, "context-log.jsonl"), line);
  } catch {
    // Best-effort audit — never let a logging failure affect the verdict.
  }
  return ids;
}

/**
 * Evaluate an agent action against every law whose scope matches its target and
 * return an ACS-aligned verdict. Only the `path` backend is evaluated; laws with
 * another (unimplemented) backend are skipped. The evaluator fails open: a
 * missing or unparseable manifest, or any exception, yields `allow` with a
 * diagnostic — an enforcement layer that blocks when its own checker crashes is
 * worse than none. On `PostToolUse` Read/Grep/Glob it evaluates no law and carries
 * only the advisory Compass-first `nudge` (see `compass-nudge.ts`), which never
 * alters the verdict.
 *
 * @param args - The project, hook event, optional tool name, and raw payload.
 * @returns The verdict, the laws evaluated, an optional reason, and `elapsedMs`.
 */
export function checkAction(args: CheckArgs): CheckResult {
  const start = performance.now();
  const on = enabledHooks(args.projectPath);
  const failure = args.event === "PostToolUseFailure";
  // Runs before the manifest load so the nudge works with no laws at all; it
  // swallows its own errors and returns null. testNudge always runs: it also
  // records the green test runs the stop reuses; only its message is gated.
  const testMsg = testNudge(args);
  const nudges = [
    on("post:compass-nudge") ? compassNudge(args) : null,
    testMsg && on(failure ? "failure:test-nudge" : "post:compass-nudge") ? testMsg : null,
  ].filter((n): n is string => !!n);
  const nudge = nudges.length ? nudges.join("\n") : null;
  // The documentation-hint group never evaluates a law (see wantsDocHint).
  const docGroup = (args.payload as Record<string, unknown> | null)?.speclaw_hint === "doc";
  const done = (r: Omit<CheckResult, "elapsedMs">): CheckResult => {
    const reason = nudge ? (r.reason ? `${r.reason}\n${nudge}` : nudge) : r.reason;
    return {
      ...r,
      ...(nudge ? { nudge, reason } : {}),
      // Only PostToolUse(Failure): Stop / InstructionsLoaded keep their pre-change shape.
      ...(reason && isContextEvent(args.event)
        ? { hookSpecificOutput: { hookEventName: args.event, additionalContext: reason } }
        : {}),
      // Covers: req~bash-write-laws~1
      // Claude Code reads an `mcp_tool` hook's result as hook output: a deny
      // stops the call only in its own schema. Never `allow` or `ask` — an
      // allowed call stays under the agent's own permission flow.
      ...(args.event === "PreToolUse" && r.verdict === "deny"
        ? {
            hookSpecificOutput: {
              hookEventName: "PreToolUse" as const,
              permissionDecision: "deny" as const,
              permissionDecisionReason: r.reason ?? "Blocked by a speclaw law",
            },
          }
        : {}),
      elapsedMs: performance.now() - start,
    };
  };
  try {
    // Laws govern mutations: a PostToolUse Read/Grep/Glob carries only the
    // nudge and never evaluates a law, so reads stay as silent as on main.
    // A failed tool call mutated nothing: it carries only the test-run nudge.
    if (isNudgeEvent(args) || docGroup || args.event === "PostToolUseFailure") {
      return done({ verdict: "allow", evaluated: [] });
    }
    // A law hook the settings turned off (still installed until the next update).
    if (!on(LAW_HOOK[args.event])) return done({ verdict: "allow", evaluated: [] });

    const laws = loadLaws(args.projectPath);
    if (!laws) {
      return done({
        verdict: "allow",
        evaluated: [],
        diagnostic: "law manifest missing or unparseable — failing open",
      });
    }

    if (args.event === "InstructionsLoaded") {
      const ids = recordContextCoverage(
        args.projectPath,
        laws.map((il) => il.law),
        loadedFile(args.projectPath, args.payload),
      );
      return done({
        verdict: "allow",
        evaluated: ids.map((id) => ({ lawId: id, severity: "info", passed: true })),
      });
    }

    // A shell command can write a file as surely as the Edit tool: the same
    // `bloqueo` laws hold for the files it writes (see bash-writes.ts).
    if (args.event === "PreToolUse" && (args.toolName ?? args.payload.tool_name) === "Bash") {
      const input = (args.payload.tool_input ?? {}) as Record<string, unknown>;
      const command = typeof input.command === "string" ? input.command : "";
      const hits: Array<{ law: Law; file: string }> = [];
      for (const file of bashWriteTargets(command, args.projectPath)) {
        for (const il of laws) {
          if (
            il.law.enforcement === "bloqueo" &&
            hasBackend(il.law) &&
            matchCompiled(il.scope, file)
          )
            hits.push({ law: il.law, file });
        }
      }
      if (hits.length === 0) return done({ verdict: "allow", evaluated: [] });
      return done({
        verdict: "deny",
        evaluated: hits.map(({ law, file }) => ({
          lawId: law.id,
          severity: law.severity,
          passed: false,
          message: cite(law),
          file,
        })),
        reason: `Blocked by ${hits.map(({ law, file }) => `${cite(law)} — this command writes \`${file}\``).join("; ")}`,
      });
    }

    const target = targetPath(args.projectPath, args.payload);
    if (target === null) return done({ verdict: "allow", evaluated: [] });

    const matched = laws
      .filter((il) => hasBackend(il.law) && matchCompiled(il.scope, target))
      .map((il) => il.law);
    const evaluated: EvaluatedLaw[] = matched.map((l) => ({
      lawId: l.id,
      severity: l.severity,
      passed: l.enforcement !== "bloqueo" || args.event !== "PreToolUse",
      message: cite(l),
      file: target,
    }));

    // Only a `bloqueo` law, and only on PreToolUse, stops the keystroke. Every
    // other match still enters context as a message the agent reads.
    const blocking =
      args.event === "PreToolUse" ? matched.filter((l) => l.enforcement === "bloqueo") : [];
    if (blocking.length > 0) {
      return done({
        verdict: "deny",
        evaluated,
        reason: `Blocked by ${blocking.map(cite).join("; ")}`,
      });
    }

    const messages = evaluated.map((e) => e.message).filter(Boolean) as string[];
    return done({
      verdict: "allow",
      evaluated,
      reason: messages.length ? messages.join("; ") : undefined,
    });
  } catch (err) {
    return done({
      verdict: "allow",
      evaluated: [],
      diagnostic: `check failed open: ${(err as Error).message}`,
    });
  }
}
