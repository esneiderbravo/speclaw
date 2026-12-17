/**
 * An optional second reviewer: another agent CLI (another model, another
 * vendor) reviews the same diff with the same checklist. Opt-in and run only
 * on request, so a project that does not configure it pays nothing.
 *
 * The command is whatever the developer has, in its read-only mode —
 * `claude -p --permission-mode plan`, `codex exec -s read-only -`,
 * `agent -p --trust --mode ask "$(cat)"`, `copilot -s --deny-tool write -p "$(cat)"`
 * — run through the shell with the
 * prompt on stdin (and in a file). The external CLI may not have Compass, so
 * the prompt carries the diff itself. Its stdout becomes
 * `reports/review-second.md`; the verdict is read from it.
 *
 * Cortex must not import from the lawbook module, so the config keys are
 * read with a local line scan of `lawbook/config.yaml`, like `compassGate`.
 *
 * // Covers: req~second-reviewer~1
 */
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { REVIEW_CHECKLIST, exportReviewDiff } from "./review.js";
import { resolveChangeDir } from "./paths.js";
import type { HarnessState } from "./types.js";

/** The configured second reviewer. */
export interface SecondReviewer {
  /** Shell command; reads the prompt on stdin, prints the review on stdout. */
  command: string;
  timeoutSeconds: number;
  /** When true, leaving `reviewing` with PASS needs a current second PASS. */
  gate: boolean;
  /** Where the command came from. */
  source: "env" | "config";
}

export const SECOND_REVIEW_REPORT = "review-second.md";
const DEFAULT_TIMEOUT_SECONDS = 600;
/** Diff bytes inlined in the prompt; beyond that the reviewer is pointed at the file. */
const MAX_INLINE_DIFF = 200_000;

/** `key: value` from the top-level `cortex:` block, unquoted and without a trailing comment. */
function cortexKey(raw: string, key: string): string | undefined {
  const lines = raw.split(/\r?\n/);
  const start = lines.findIndex((l) => /^cortex:[ \t]*(?:#.*)?$/.test(l));
  if (start < 0) return undefined;
  for (let i = start + 1; i < lines.length; i++) {
    const l = lines[i]!;
    if (/^\S/.test(l) && !l.startsWith("#")) break;
    const m = new RegExp(`^\\s+${key}:\\s*(.*)$`).exec(l);
    if (!m) continue;
    const v = m[1]!.trim();
    const quoted = /^(["'])(.*)\1(?:\s+#.*)?$/.exec(v);
    return quoted ? quoted[2]! : v.replace(/\s+#.*$/, "");
  }
  return undefined;
}

/**
 * The second reviewer for this project, or null when none is configured.
 * `SPECLAW_SECOND_REVIEWER` (a command, or `off`) wins over
 * `cortex.secondReviewer` in `lawbook/config.yaml` — each developer has their
 * own agent CLIs. `secondReviewerTimeoutSeconds` (default 600) and
 * `secondReviewerGate` (default false) are read from the config.
 *
 * @param projectPath - Project root.
 * @param env - Environment (default `process.env`).
 */
export function readSecondReviewer(
  projectPath: string,
  env: NodeJS.ProcessEnv = process.env,
): SecondReviewer | null {
  let raw = "";
  try {
    raw = fs.readFileSync(path.join(projectPath, "lawbook", "config.yaml"), "utf8");
  } catch {
    // no config: env only
  }
  const fromEnv = env.SPECLAW_SECOND_REVIEWER?.trim();
  if (fromEnv === "off") return null;
  const fromConfig = cortexKey(raw, "secondReviewer");
  const command = fromEnv || fromConfig;
  if (!command) return null;
  const t = cortexKey(raw, "secondReviewerTimeoutSeconds");
  return {
    command,
    timeoutSeconds: t && /^\d+$/.test(t) && Number(t) > 0 ? Number(t) : DEFAULT_TIMEOUT_SECONDS,
    gate: readSecondReviewerGate(projectPath),
    source: fromEnv ? "env" : "config",
  };
}

/**
 * `cortex.secondReviewerGate` from the config alone: the gate is a team
 * decision, so neither `SPECLAW_SECOND_REVIEWER=off` nor a missing command
 * lifts it.
 *
 * @param projectPath - Project root.
 */
export function readSecondReviewerGate(projectPath: string): boolean {
  try {
    const raw = fs.readFileSync(path.join(projectPath, "lawbook", "config.yaml"), "utf8");
    return cortexKey(raw, "secondReviewerGate") === "true";
  } catch {
    return false;
  }
}

/** The review round a harness is in: reworks so far. A second review answers one round. */
export function reviewRound(state: Pick<HarnessState, "history"> | null): number {
  return (state?.history ?? []).filter((e) => e.op === "rework").length;
}

/**
 * The prompt for an external reviewer: the same checklist as the Cortex
 * reviewer, the change's tasks, and the diff inline. The review is printed,
 * not written — speclaw writes the report.
 */
export function renderSecondReviewPrompt(
  change: string,
  diff: string,
  files: readonly string[],
  tasks: string | null,
): string {
  const inline =
    diff.length > MAX_INLINE_DIFF
      ? `${diff.slice(0, MAX_INLINE_DIFF)}\n… (diff truncated at ${MAX_INLINE_DIFF} bytes; the full diff is at .speclaw/review/${change}.diff)`
      : diff;
  return [
    `You are a second, independent code reviewer for change \`${change}\`. Scope is the diff below, not the repo.`,
    "Read the repository only to verify a finding. Do not edit any file.",
    "",
    "Check every defect class:",
    ...REVIEW_CHECKLIST.map((c) => `- ${c}`),
    "- Correctness: logic errors, unhandled edge cases, broken contracts, security issues in the changed code.",
    "",
    "Print your review to stdout in exactly this format (at most 40 lines), nothing before it:",
    "```",
    `# Review: ${change}`,
    "Verdict: PASS | FAIL",
    "## Blocking",
    "- path/to/file.ts:42 — defect, why it blocks, the fix (or `none`)",
    "## Non-blocking",
    "- path:line — one line each (or `none`)",
    "```",
    "FAIL only on a blocking finding you verified at file:line.",
    "",
    ...(tasks ? ["## tasks.md", "", tasks.trim(), ""] : []),
    `## Diff (${files.length} file(s))`,
    "",
    "```diff",
    inline || "(empty diff)",
    "```",
  ].join("\n");
}

/**
 * The verdict a review prints: the last line that is only `Verdict: PASS` or
 * `Verdict: FAIL`, markdown emphasis allowed. The template's
 * `Verdict: PASS | FAIL`, echoed back, is no verdict.
 */
export function parseVerdict(text: string): "PASS" | "FAIL" | null {
  const all = [...text.matchAll(/^[\s>*_#-]*Verdict\W{0,4}\s*(PASS|FAIL)[\s*_.]*$/gim)];
  return (all.at(-1)?.[1]?.toUpperCase() as "PASS" | "FAIL" | undefined) ?? null;
}

/** What one second review produced. */
export interface SecondReviewResult {
  verdict: "PASS" | "FAIL" | null;
  command: string;
  exitCode: number | null;
  timedOut: boolean;
  /** The reviewer changed the change's diff while it ran; its verdict is void. */
  treeChanged: boolean;
  durationMs: number;
  round: number;
  /** Project-relative path of the written report. */
  reportPath: string;
}

/**
 * Run the configured second reviewer on a change and write
 * `reports/review-second.md` from its output.
 *
 * @param projectPath - Project root.
 * @param change - Active change name.
 * @param opts - `reviewer` overrides the configured one; `round` is the harness review round.
 * @throws When no reviewer is configured or the change does not exist.
 */
export async function runSecondReview(
  projectPath: string,
  change: string,
  opts: { reviewer?: SecondReviewer | null; round?: number } = {},
): Promise<SecondReviewResult> {
  const reviewer = opts.reviewer === undefined ? readSecondReviewer(projectPath) : opts.reviewer;
  if (!reviewer)
    throw new Error(
      "no second reviewer — set SPECLAW_SECOND_REVIEWER (e.g. 'codex exec -s read-only -') or cortex.secondReviewer in lawbook/config.yaml",
    );
  const dir = resolveChangeDir(projectPath, change);
  if (!dir || dir.archived) throw new Error(`no active change "${change}"`);
  const before = diffFingerprint(projectPath, change);
  let tasks: string | null = null;
  try {
    tasks = fs.readFileSync(path.join(dir.dir, "tasks.md"), "utf8");
  } catch {
    // level 0/1 changes may have none
  }
  const prompt = renderSecondReviewPrompt(change, before.diff, before.files, tasks);
  const promptFile = path.join(projectPath, ".speclaw", "review", `${change}.second-prompt.md`);
  fs.mkdirSync(path.dirname(promptFile), { recursive: true });
  fs.writeFileSync(promptFile, prompt);

  const started = Date.now();
  const res = await runCommand(reviewer.command, {
    cwd: projectPath,
    input: prompt,
    timeoutMs: reviewer.timeoutSeconds * 1000,
    env: {
      ...process.env,
      SPECLAW_CHANGE: change,
      SPECLAW_REVIEW_PROMPT_FILE: promptFile,
      ...(before.diffPath
        ? { SPECLAW_REVIEW_DIFF_FILE: path.join(projectPath, before.diffPath) }
        : {}),
    },
  });
  const durationMs = Date.now() - started;
  // A reviewer must not change what it reviews: an edit voids its verdict.
  const treeChanged = diffFingerprint(projectPath, change).hash !== before.hash;
  const out = res.stdout.trim();
  // A review that did not finish has no verdict, whatever it printed so far.
  const verdict = res.timedOut || res.status !== 0 || treeChanged ? null : parseVerdict(out);
  const round = opts.round ?? 0;

  const reportAbs = path.join(dir.dir, "reports", SECOND_REVIEW_REPORT);
  fs.mkdirSync(path.dirname(reportAbs), { recursive: true });
  const err = res.stderr.trim().split(/\r?\n/).slice(-10).join("\n");
  fs.writeFileSync(
    reportAbs,
    [
      `<!-- speclaw:second-review round=${round} verdict=${verdict ?? "none"} -->`,
      `<!-- \`${reviewer.command}\` · exit ${res.status ?? "none"}${res.timedOut ? " (timed out)" : ""} · ${(durationMs / 1000).toFixed(1)} s -->`,
      "",
      ...(treeChanged
        ? ["**The reviewer changed the working tree while it ran — its verdict is void.**", ""]
        : []),
      out || "(no output)",
      ...(verdict ? [] : ["", "## stderr (last lines)", "", "```", err || "(empty)", "```"]),
      "",
    ].join("\n"),
  );
  return {
    verdict,
    command: reviewer.command,
    exitCode: res.status,
    timedOut: res.timedOut,
    treeChanged,
    durationMs,
    round,
    reportPath: path.relative(projectPath, reportAbs).split(path.sep).join("/"),
  };
}

/**
 * The change's diff (exported again) and a hash of what the reviewer must not
 * touch: everything but the change's `reports/` and `harness.json`, which
 * the Cortex reviewer and the coordinator write while a second review runs.
 */
function diffFingerprint(projectPath: string, change: string) {
  const { diffPath, files } = exportReviewDiff(projectPath, change);
  const diff = diffPath ? fs.readFileSync(path.join(projectPath, diffPath), "utf8") : "";
  const own = `lawbook/changes/${change}/`;
  const reviewed = diff
    .split(/^(?=diff --git )/m)
    .filter((section) => {
      const file = /^diff --git a\/(.+?) b\//.exec(section)?.[1] ?? "";
      // Untracked files diff against /dev/null: the path is the b/ side.
      const b = /^\+\+\+ b\/(.+)$/m.exec(section)?.[1] ?? file;
      return ![file, b].some((f) => f.startsWith(`${own}reports/`) || f === `${own}harness.json`);
    })
    .join("");
  return { diffPath, files, diff, hash: createHash("sha256").update(reviewed).digest("hex") };
}

/** Grace for a finished reviewer's stdout to drain when a leftover child still holds it. */
const DRAIN_MS = 2000;

/**
 * Run a shell command in its own process group (POSIX), feeding `input` on
 * stdin. On timeout — and once it exits — the whole group is killed, so an
 * agent CLI's own children cannot outlive the review or hold stdout open.
 */
function runCommand(
  command: string,
  opts: { cwd: string; input: string; timeoutMs: number; env: NodeJS.ProcessEnv },
): Promise<{ status: number | null; stdout: string; stderr: string; timedOut: boolean }> {
  return new Promise((resolve) => {
    const group = process.platform !== "win32";
    const child = spawn(command, { shell: true, cwd: opts.cwd, env: opts.env, detached: group });
    const out: Buffer[] = [];
    const err: Buffer[] = [];
    let size = 0;
    child.stdout.on("data", (d: Buffer) => {
      if ((size += d.length) <= 16 * 1024 * 1024) out.push(d);
    });
    child.stderr.on("data", (d: Buffer) => err.push(d));
    // A reviewer that never reads stdin closes it early: not an error.
    child.stdin.on("error", () => {});
    child.stdin.end(opts.input);
    const killGroup = () => {
      try {
        if (group && child.pid) process.kill(-child.pid, "SIGKILL");
        else child.kill("SIGKILL");
      } catch {
        // already gone
      }
    };
    let timedOut = false;
    let status: number | null = null;
    let done = false;
    // Ctrl-C on speclaw must not leave a detached reviewer running unbounded.
    const onSignal = (sig: NodeJS.Signals) => {
      killGroup();
      process.kill(process.pid, sig);
    };
    process.once("SIGINT", onSignal);
    process.once("SIGTERM", onSignal);
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      process.off("SIGINT", onSignal);
      process.off("SIGTERM", onSignal);
      killGroup();
      resolve({
        status,
        stdout: Buffer.concat(out).toString("utf8"),
        stderr: Buffer.concat(err).toString("utf8"),
        timedOut,
      });
    };
    const timer = setTimeout(() => {
      timedOut = true;
      killGroup();
      setTimeout(finish, DRAIN_MS).unref();
    }, opts.timeoutMs);
    child.on("exit", (code) => {
      status = code;
      setTimeout(finish, DRAIN_MS).unref();
    });
    child.on("close", (code) => {
      status ??= code;
      finish();
    });
    child.on("error", (e) => {
      err.push(Buffer.from(String(e)));
      finish();
    });
  });
}

/**
 * When the gate is on, why leaving `reviewing` with PASS is refused: no
 * second review for the current round, or one that did not PASS. Null when
 * the gate is off or the second review passed. The report header is a
 * convention, not a signature: the gate keeps honest agents in step, it does
 * not stop someone who writes the header by hand.
 *
 * @param projectPath - Project root.
 * @param change - Change name.
 * @param state - The harness, for the current round.
 */
export function secondReviewBlocker(
  projectPath: string,
  change: string,
  state: Pick<HarnessState, "history">,
): string | null {
  if (!readSecondReviewerGate(projectPath)) return null;
  const dir = resolveChangeDir(projectPath, change);
  let head = "";
  try {
    head = fs.readFileSync(path.join(dir?.dir ?? "", "reports", SECOND_REVIEW_REPORT), "utf8");
  } catch {
    // no report yet
  }
  const m = /<!-- speclaw:second-review round=(\d+) verdict=(\w+) -->/.exec(head);
  const round = reviewRound(state);
  const run = readSecondReviewer(projectPath)
    ? `run \`speclaw cortex second-review ${change}\``
    : `set SPECLAW_SECOND_REVIEWER (or cortex.secondReviewer) to an agent CLI and run \`speclaw cortex second-review ${change}\``;
  if (!m) return `cortex.secondReviewerGate is on and there is no second review — ${run}`;
  if (Number(m[1]) !== round)
    return `the second review is from review round ${m[1]}, this is round ${round} — ${run}`;
  if (m[2] !== "PASS")
    return `the second review did not pass (${m[2]}) — see reports/${SECOND_REVIEW_REPORT}, rework, or ${run} again`;
  return null;
}

/**
 * What the reviewing brief says about the second reviewer, when one is
 * configured: the command to run and whether its PASS is required.
 *
 * @param projectPath - Project root.
 * @param change - Change name.
 */
export function secondReviewHint(
  projectPath: string,
  change: string,
): { run: string; command: string; source: "env" | "config"; gate: boolean } | undefined {
  const r = readSecondReviewer(projectPath);
  return r
    ? {
        run: `speclaw cortex second-review ${change}`,
        command: r.command,
        source: r.source,
        gate: r.gate,
      }
    : undefined;
}
