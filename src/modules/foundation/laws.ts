import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { adaptedLaws, catalogLaws, mergeAdaptedSeed, type PersistableLaw } from "./seed-laws.js";

// The machine-readable law model and its manifest. This is the contract seam
// (`.speclaw/laws-manifest.json`) between where laws come from and how they are
// enforced: check-dispatcher owns the schema and the single `path` verification
// backend; executable-laws extends the same model with `ast`/`deps`/`process`
// backends by filling in more `verification.kind` cases — it never rewrites it.

/** Severity of a law violation, mirrored into the check verdict. */
export type Severity = "error" | "warn" | "info";

/**
 * How a violation is punished — maps to the hook event a law compiles to.
 * A new law defaults to `feedback`; only `bloqueo` stops the keystroke.
 */
export type Enforcement =
  | "bloqueo" // PreToolUse — the action is denied before it happens
  | "feedback" // PostToolUse — the message enters context, the agent self-corrects
  | "gate"; // Stop + CI (verify-ci) — blocks the merge, not the keystroke

/**
 * The set of verification-backend kinds a law can name. `path` runs on the
 * action-time hot path; `deps` and `graph` run in the batch verifier
 * (`law_verify`); the rest are declared-only until a later `executable-laws`
 * slice supplies their engine.
 */
export type VerificationKind =
  "path" | "ast" | "graph" | "deps" | "process" | "traceability" | "semantic" | "none";

/**
 * A dependency-cruiser-style file/import rule for the `deps` backend. `from`/`to`
 * are **regular expressions on POSIX paths** (not globs): a capture group in
 * `from` is referenceable as `$1` in `to`/`toNot`, so one rule covers "no feature
 * imports another feature".
 */
export interface DepsRule {
  /** Optional human name for the rule, surfaced in findings. */
  name?: string;
  /** Regex the source file path must match for the rule to apply. */
  from: string;
  /** Regex the destination file path must match to count as a dependency. */
  to: string;
  /** Optional regex that excludes destinations (e.g. the source's own feature). */
  toNot?: string;
  /** `forbidden` (default): a match is a violation. `required`: absence is. */
  type?: "forbidden" | "required";
  /** Edge kinds to consider; defaults to {@link DEFAULT_EDGE_KINDS}. */
  edgeKinds?: string[];
}

/**
 * Edge kinds a `deps`/`graph` law reads when it names none: calls and
 * imports. Compass type-reference (`ref`) edges only feed explore callers.
 */
export const DEFAULT_EDGE_KINDS: readonly string[] = ["call", "import"];

/**
 * A rule for the `graph` backend: dependency cycles and transitive reachability
 * over the file-level import graph.
 */
export interface GraphRule {
  /** Optional human name for the rule, surfaced in findings. */
  name?: string;
  /** Forbid dependency cycles among the files in scope. */
  circular?: boolean;
  /** Forbid a transitive path from a `from` file to any `to` file. */
  reachable?: boolean;
  /** Regex on the source file path (used by `reachable`). */
  from?: string;
  /** Regex on the destination file path (used by `reachable`). */
  to?: string;
  /**
   * Edge kinds to consider when building the file graph (default
   * {@link DEFAULT_EDGE_KINDS}). Prefer `["import"]`
   * for module-boundary laws — unresolved `call` name matches create false
   * cycles (e.g. two local helpers both named `push`).
   */
  edgeKinds?: string[];
}

/**
 * How a law is checked, as a discriminated union on `kind`. This EXTENDS the
 * check-dispatcher model — it never rewrites it: the `path` and other
 * payload-free arms are unchanged, and `deps`/`graph` add a validated rule
 * payload. A manifest entry written by an older version whose `verification` is
 * `{ "kind": "path" }` still validates against the `path` arm.
 */
export type Verification =
  | { kind: "path" }
  | { kind: "deps"; rule: DepsRule }
  | { kind: "graph"; rule: GraphRule }
  | { kind: "ast" }
  | { kind: "process" }
  | { kind: "traceability" }
  | { kind: "semantic" }
  | { kind: "none" };

/** Lifecycle of a law in the manifest. Draft imports do not gate verify/check. */
export type LawStatus = "active" | "draft";

/** A single declared law in the manifest. */
export interface Law {
  /** OFT-style stable id, e.g. `law~protect-templates~1`. */
  id: string;
  title: string;
  /** WHY the law exists — cited when a violation is reported. */
  rationale?: string;
  severity: Severity;
  /** Globs the law applies to; an empty array means "everywhere". */
  scope: string[];
  /** The natural-language instruction, cited verbatim when blocking. */
  prose: string;
  verification: Verification;
  enforcement: Enforcement;
  /** Provenance, so a block can point back at the source. */
  source: { file: string; line?: number };
  /** Omit or `active` = enforced; `draft` = pending (import), never gates. */
  status?: LawStatus;
}

/** The compiled law manifest persisted to `.speclaw/laws-manifest.json`. */
export interface LawManifest {
  /** Manifest format version, independent of the package version. */
  version: number;
  laws: Law[];
}

const depsRuleSchema = z.object({
  name: z.string().optional(),
  from: z.string(),
  to: z.string(),
  toNot: z.string().optional(),
  type: z.enum(["forbidden", "required"]).optional(),
  edgeKinds: z.array(z.string()).optional(),
});

const graphRuleSchema = z.object({
  name: z.string().optional(),
  circular: z.boolean().optional(),
  reachable: z.boolean().optional(),
  from: z.string().optional(),
  to: z.string().optional(),
  edgeKinds: z.array(z.string()).optional(),
});

const verificationSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("path") }),
  z.object({ kind: z.literal("deps"), rule: depsRuleSchema }),
  z.object({ kind: z.literal("graph"), rule: graphRuleSchema }),
  z.object({ kind: z.literal("ast") }),
  z.object({ kind: z.literal("process") }),
  z.object({ kind: z.literal("traceability") }),
  z.object({ kind: z.literal("semantic") }),
  z.object({ kind: z.literal("none") }),
]);

const lawSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  rationale: z.string().optional(),
  severity: z.enum(["error", "warn", "info"]),
  scope: z.array(z.string()),
  prose: z.string().min(1),
  verification: verificationSchema,
  enforcement: z.enum(["bloqueo", "feedback", "gate"]),
  source: z.object({ file: z.string(), line: z.number().optional() }),
  status: z.enum(["active", "draft"]).optional(),
});

/** True when a law participates in enforcement (default active). */
export function isActiveLaw(law: Law): boolean {
  return (law.status ?? "active") !== "draft";
}

// Reject a malformed `from`/`to` regex when the manifest is validated — naming
// the law id, not a bare array index — rather than letting it explode at verify
// time. Mirrors the generation-time treatment of malformed globs.
const manifestSchema = z
  .object({
    version: z.number(),
    laws: z.array(lawSchema),
  })
  .superRefine((manifest, ctx) => {
    manifest.laws.forEach((law, i) => {
      const v = law.verification;
      const patterns: Array<[string, string | undefined]> = [];
      if (v.kind === "deps") {
        patterns.push(["from", v.rule.from], ["to", v.rule.to], ["toNot", v.rule.toNot]);
      } else if (v.kind === "graph") {
        patterns.push(["from", v.rule.from], ["to", v.rule.to]);
      }
      for (const [field, pattern] of patterns) {
        if (pattern == null) continue;
        const err = regexError(pattern);
        if (err) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["laws", i, "verification", "rule", field],
            message: `${law.id}: verification.rule.${field} is not a valid regular expression (${err})`,
          });
        }
      }
    });
  });

/** Backends evaluated on the action-time hot path (`speclaw_check`) — glob only. */
export const IMPLEMENTED_BACKENDS: readonly VerificationKind[] = ["path"];

/** Backends evaluated by the batch verifier (`law_verify`) — they read the index. */
export const BATCH_BACKENDS: readonly VerificationKind[] = ["deps", "graph"];

/** True when a law is evaluated on the action-time hot path (only `path` today). */
export function hasBackend(law: Law): boolean {
  return IMPLEMENTED_BACKENDS.includes(law.verification.kind);
}

/** True when a law is evaluated by the batch verifier (`deps`/`graph`). */
export function hasBatchBackend(law: Law): boolean {
  return BATCH_BACKENDS.includes(law.verification.kind);
}

/** Longest `from`/`to` pattern a law may carry. */
const MAX_PATTERN = 512;

/**
 * A quantified group whose body is itself quantified — `(a+)+`, `(\w*)*`,
 * `(x{1,9})+` — the shape behind catastrophic backtracking. An exact count
 * (`{2}`) is not a quantifier here: it cannot blow up. JavaScript regexes
 * cannot be timed out on the main thread, so such a pattern is refused before
 * it ever runs against every edge of the index.
 */
const NESTED_QUANTIFIER = /\((?:[^()\\]|\\.)*(?:[+*]|\{\d+,\d*\})\)(?:[+*]|\{\d+,\d*\})/;

/**
 * Why a pattern is unsafe to run over every edge of the index, or null.
 * Checked per law by `speclaw verify` (which skips only that law) rather than
 * in the manifest schema: a manifest that fails validation is dropped whole,
 * and the hot path then fails open — one bad pattern would turn every law off.
 *
 * @param pattern - A regular-expression source string.
 */
export function unsafeRegex(pattern: string): string | null {
  // Covers: req~law-regex-safe~1
  if (pattern.length > MAX_PATTERN) return `pattern longer than ${MAX_PATTERN} characters`;
  if (NESTED_QUANTIFIER.test(pattern))
    return "nested quantifier (e.g. `(a+)+`) can backtrack catastrophically — unroll it";
  return null;
}

/**
 * The first unsafe `from`/`to`/`toNot` pattern of a `deps` or `graph` law, as
 * `<field>: <why>`, or null.
 */
export function lawUnsafePattern(law: Law): string | null {
  const v = law.verification;
  const fields: Array<[string, string | undefined]> =
    v.kind === "deps"
      ? [
          ["from", v.rule.from],
          ["to", v.rule.to],
          ["toNot", v.rule.toNot],
        ]
      : v.kind === "graph"
        ? [
            ["from", v.rule.from],
            ["to", v.rule.to],
          ]
        : [];
  for (const [field, pattern] of fields) {
    const why = pattern == null ? null : unsafeRegex(pattern);
    if (why) return `${field}: ${why}`;
  }
  return null;
}

/**
 * Validate a regular expression without using it, so manifest generation and
 * `doctor` can fail loudly on a malformed `from`/`to` pattern.
 *
 * @param pattern - A regular-expression source string.
 * @returns An error message if the pattern does not compile, else null.
 */
export function regexError(pattern: string): string | null {
  try {
    new RegExp(pattern);
    return null;
  } catch (err) {
    return (err as Error).message;
  }
}

/** Absolute path to a project's compiled law manifest (under the gitignored `.speclaw/`). */
export function manifestPath(projectPath: string): string {
  return path.join(projectPath, ".speclaw", "laws-manifest.json");
}

/**
 * Read and validate a project's law manifest.
 *
 * @param projectPath - Project root to read from.
 * @returns The parsed manifest, or null if it is missing or unparseable (the
 *   caller fails open — a broken manifest never blocks the agent).
 */
export function readLawManifest(projectPath: string): LawManifest | null {
  try {
    const raw = JSON.parse(fs.readFileSync(manifestPath(projectPath), "utf8"));
    return manifestSchema.parse(raw);
  } catch {
    return null;
  }
}

/**
 * Write a project's law manifest, validating every law first.
 *
 * @param projectPath - Project root to write into.
 * @param manifest - The manifest to persist; each law is schema-validated.
 * @throws If any law fails validation.
 */
export function writeLawManifest(projectPath: string, manifest: LawManifest): void {
  const validated = manifestSchema.parse(manifest);
  const p = manifestPath(projectPath);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, JSON.stringify(validated, null, 2) + "\n");
}

/**
 * The full shipped catalog as persistable laws (adapter metadata stripped).
 * Prefer {@link seedManifestFor} at init/verify time so consumer repos do not
 * inherit speclaw-dogfood paths that do not exist there.
 *
 * @returns The validated catalog.
 * @throws If the catalog fails the law schema.
 */
export function seedManifest(): LawManifest {
  return manifestSchema.parse({ version: 1, laws: catalogLaws() });
}

/**
 * Catalog laws adapted to `projectPath`: only laws whose `requires` paths exist,
 * with the cycle law scoped to detected source roots.
 *
 * @param projectPath - Project root whose tree is inspected.
 * @returns The validated adapted manifest.
 */
export function seedManifestFor(projectPath: string): LawManifest {
  // Covers: req~adapt-seed-to-repo~1
  return manifestSchema.parse({ version: 1, laws: adaptedLaws(projectPath) });
}

/**
 * The manifest the batch verifier should use: the project's file when present,
 * otherwise the **adapted** seed (so a clean CI clone does not silently pass,
 * and does not evaluate inapplicable dogfood laws).
 *
 * @param projectPath - Project root to read from.
 */
export function loadManifestForVerify(projectPath: string): LawManifest {
  return readLawManifest(projectPath) ?? seedManifestFor(projectPath);
}

/**
 * Merge an on-disk manifest with the adapted catalog. Existing curated entries
 * (title or prose differs from the catalog) are never overwritten. Unmodified
 * shipped laws whose required paths are absent are removed; unmodified cycle
 * laws are replaced with the adapted scope.
 *
 * @param existing - The project's current manifest.
 * @param projectPath - Project root used to adapt the catalog.
 * @returns The merged manifest and the ids that were added or removed.
 */
export function mergeSeedLaws(
  existing: LawManifest,
  projectPath: string,
): { manifest: LawManifest; added: string[]; removed: string[] } {
  const { manifest, added, removed } = mergeAdaptedSeed(
    { version: existing.version, laws: existing.laws as PersistableLaw[] },
    projectPath,
  );
  return { manifest: manifestSchema.parse(manifest), added, removed };
}

// ─── Glob matching (the `path` backend) ──────────────────────────────────────

/**
 * Validate a scope glob without compiling it for use, so generation can fail
 * loudly on a malformed pattern (e.g. an unclosed `[`) rather than silently
 * matching zero files at runtime.
 *
 * @param pattern - A single scope glob (a leading `!` negation is allowed).
 * @returns An error message if the glob is malformed, else null.
 */
export function globError(pattern: string): string | null {
  try {
    compileGlob(pattern);
    return null;
  } catch (err) {
    return (err as Error).message;
  }
}

/** Regex-special characters that are literals in a glob and must be escaped. */
const REGEX_SPECIALS = new Set([".", "+", "^", "$", "(", ")", "|", "\\"]);

/**
 * Compile a glob into an anchored regular expression matching a POSIX-style
 * relative path. Supports `**` (any run of segments), `*`/`?` (within a
 * segment), `{a,b}` alternation, and `[...]`/`[!...]` character classes.
 *
 * @param pattern - A single scope glob; a leading `!` is stripped by the caller.
 * @returns A `RegExp` anchored to the whole path.
 * @throws If the glob contains an unclosed `[` or `{`.
 */
export function compileGlob(pattern: string): RegExp {
  let re = "";
  let braceDepth = 0;
  for (let i = 0; i < pattern.length; i++) {
    const ch = pattern[i];
    if (ch === "*") {
      if (pattern[i + 1] === "*") {
        // `**` (optionally followed by `/`) spans any number of segments.
        i++;
        if (pattern[i + 1] === "/") i++;
        re += "(?:[^/]*(?:/|$))*";
      } else {
        re += "[^/]*";
      }
    } else if (ch === "?") {
      re += "[^/]";
    } else if (ch === "{") {
      braceDepth++;
      re += "(?:";
    } else if (ch === "}") {
      if (braceDepth === 0) throw new Error(`unmatched '}' in glob: ${pattern}`);
      braceDepth--;
      re += ")";
    } else if (ch === "," && braceDepth > 0) {
      re += "|";
    } else if (ch === "[") {
      const close = pattern.indexOf("]", i + 1);
      if (close === -1) throw new Error(`unclosed '[' in glob: ${pattern}`);
      let cls = pattern.slice(i + 1, close);
      if (cls.startsWith("!")) cls = "^" + cls.slice(1);
      re += `[${cls}]`;
      i = close;
    } else if (REGEX_SPECIALS.has(ch)) {
      re += "\\" + ch;
    } else {
      re += ch;
    }
  }
  if (braceDepth !== 0) throw new Error(`unclosed '{' in glob: ${pattern}`);
  return new RegExp(`^${re}$`);
}

/** A scope compiled once into positive/negative matchers — the hot-path index. */
export interface CompiledScope {
  /** True when the scope was empty, meaning it matches every path. */
  matchAll: boolean;
  positives: RegExp[];
  negatives: RegExp[];
}

/**
 * Compile a law's scope globs into regexes once, so runtime matching does no
 * regex compilation on the critical path. Malformed globs are dropped (they are
 * caught and reported at generation time).
 *
 * @param scope - The law's scope globs.
 * @returns The compiled positive and negative matchers.
 */
export function compileScope(scope: string[]): CompiledScope {
  const positives: RegExp[] = [];
  const negatives: RegExp[] = [];
  for (const g of scope) {
    const negated = g.startsWith("!");
    try {
      (negated ? negatives : positives).push(compileGlob(negated ? g.slice(1) : g));
    } catch {
      // Skip malformed globs — generation already flagged them.
    }
  }
  return { matchAll: scope.length === 0, positives, negatives };
}

/**
 * Test a target path against a pre-compiled scope. Positive globs are OR-ed; a
 * `!`-prefixed glob excludes; an empty scope matches everything.
 *
 * @param compiled - The scope compiled by {@link compileScope}.
 * @param target - A POSIX-style project-relative path (forward slashes).
 * @returns True when the target is in scope.
 */
export function matchCompiled(compiled: CompiledScope, target: string): boolean {
  const included =
    compiled.matchAll ||
    compiled.positives.length === 0 ||
    compiled.positives.some((r) => r.test(target));
  return included && !compiled.negatives.some((r) => r.test(target));
}

/**
 * Test whether a target path matches a law's scope, compiling on the spot.
 * Convenience for non-hot paths (doctor, dry-run); the evaluator uses
 * {@link compileScope} + {@link matchCompiled} to stay off the compiler.
 *
 * @param scope - The law's scope globs.
 * @param target - A POSIX-style project-relative path (forward slashes).
 * @returns True when the target is in scope. Malformed globs never match.
 */
export function matchesScope(scope: string[], target: string): boolean {
  return matchCompiled(compileScope(scope), target);
}
