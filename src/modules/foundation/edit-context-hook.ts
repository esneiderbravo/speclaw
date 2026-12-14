import { CheckResult } from "./check.js";

/**
 * Files that already got their first-edit context in this MCP server's life.
 * Claude Code starts one speclaw server per session, so this is "once per file
 * per session": later edits of the same file cost nothing.
 */
const seen = new Set<string>();

/** Forget which files got their context (tests). */
export function clearEditContextSeen(): void {
  seen.clear();
}

/**
 * Add the Compass context for the first edit of a file to an allowed
 * `PreToolUse` result, as `additionalContext` with no permission decision —
 * the agent's own permission flow is untouched. A denied edit, a file edited
 * before in this session, a file nothing refers to, or any error: the result
 * is returned unchanged.
 *
 * @param projectPath - Project root.
 * @param file - Project-relative path the edit targets, or null.
 * @param result - The law check's result for this call.
 */
export async function withFirstEditContext(
  projectPath: string,
  file: string | null,
  result: CheckResult,
): Promise<CheckResult> {
  if (result.verdict !== "allow" || !file) return result;
  const key = `${projectPath}\0${file}`;
  if (seen.has(key)) return result;
  seen.add(key);
  try {
    // Loaded here, not with the law check: only a first edit opens the index.
    const { editContext, formatEditContext } = await import("../compass/edit-context.js");
    const ctx = editContext(projectPath, file);
    if (!ctx) return result;
    const text = formatEditContext(ctx);
    // Only the graph facts reach the agent here: a `feedback` law's citation
    // already arrives after the edit (`post:laws`), and must not come twice.
    return {
      ...result,
      hookSpecificOutput: { hookEventName: "PreToolUse", additionalContext: text },
    };
  } catch {
    return result;
  }
}
