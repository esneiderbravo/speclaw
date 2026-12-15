import { hookEnabled } from "../../modules/foundation/hook-profile.js";

/**
 * `speclaw session-resume`: the `SessionStart` hook for `compact` and `resume`.
 * Prints where the active change stands — its stdout enters the agent's
 * context — or nothing. Never fails the session: any error prints nothing.
 *
 * @param cwd - Project root.
 */
export async function runSessionResume(cwd: string = process.cwd()): Promise<void> {
  try {
    if (!hookEnabled(cwd, "session:resume-brief")) return;
    // Node lines that still flag `node:sqlite` as experimental would print an
    // ExperimentalWarning to stderr; this hook prints only its brief.
    process.removeAllListeners("warning");
    const { resumeBrief } = await import("../../modules/lawbook/resume.js");
    const brief = resumeBrief(cwd);
    if (brief) process.stdout.write(brief + "\n");
  } catch {
    // a resumed session must start whatever happens here
  }
}
