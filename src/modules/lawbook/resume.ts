import fs from "node:fs";
import path from "node:path";
import { readHarness } from "../cortex/harness.js";
import { buildStatusSummary } from "../cortex/status.js";
import { confirmedLevel } from "./levels.js";
import { pendingArtifacts, resolveActiveChange } from "./ship.js";

/**
 * Where the work stands, for an agent whose context was just compacted (or a
 * resumed session): the active change, its Cortex stage and rework count, the
 * human's open questions, and what the change's level still owes. Read-only:
 * every fact is already on disk (`harness.json`, `tasks.md`, the artifacts),
 * so nothing has to be saved before compaction — only said again after it.
 *
 * @param projectPath - Project root.
 * @returns A few lines for the agent's context, or null with no active change.
 */
export function resumeBrief(projectPath: string): string | null {
  // Covers: req~resume-brief~1
  if (!fs.existsSync(path.join(projectPath, "lawbook"))) return null;
  const change = resolveActiveChange(projectPath);
  if (!change) return null;
  const lines = [`speclaw · resuming the change \`${change}\` (state from lawbook/):`];
  const harness = readHarness(projectPath, change);
  if (harness) {
    const s = buildStatusSummary(projectPath, harness);
    lines.push(`- Cortex: ${s.line}`);
    if (harness.openQuestions.length > 0)
      lines.push(`- waiting on the human: ${harness.openQuestions.join(" · ")}`);
    lines.push(
      `- next: \`cortex\` action \`brief\` (change \`${change}\`) for the ${s.role ?? harness.stage} instructions`,
    );
  }
  // `confirmedLevel` defaults an unmeasured change to the highest level: say
  // so plainly instead of listing every artifact as owed.
  if (!fs.existsSync(path.join(projectPath, "lawbook", "changes", change, "change.json"))) {
    lines.push("- level: not measured yet (the Stop hook measures it from the diff)");
    return lines.join("\n");
  }
  let level: number;
  try {
    level = confirmedLevel(projectPath, change);
  } catch {
    // a malformed change.json: report no level rather than fail the session
    lines.push("- level: unreadable change.json");
    return lines.join("\n");
  }
  const owed =
    level > 0
      ? [...new Set(pendingArtifacts(projectPath, change).map((p) => p.split(":")[0]!))]
      : [];
  lines.push(
    `- level ${level}: ${owed.length ? `still owed — ${owed.join(", ")}` : "nothing owed yet"}`,
  );
  return lines.join("\n");
}
