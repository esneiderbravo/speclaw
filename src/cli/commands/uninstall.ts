import * as clack from "@clack/prompts";
import { Flags } from "../lib/args.js";
import { ui, c } from "../lib/ui.js";
import { applyUninstall, planUninstall } from "../../modules/foundation/uninstall.js";

/** Test-only seams: product code must never reassign them. */
export const uninstallPrompt: {
  isInteractive: () => boolean;
  confirm: (message: string) => Promise<boolean>;
} = {
  isInteractive: () => Boolean(process.stdin.isTTY && process.stdout.isTTY),
  confirm: async (message) => {
    const answer = await clack.confirm({ message, initialValue: false });
    return !clack.isCancel(answer) && answer === true;
  },
};

/**
 * `speclaw uninstall [--dry-run] [--yes]`: take speclaw's wiring and local
 * state out of the project. `--dry-run` prints the plan and changes nothing;
 * without `--yes` it asks first, and refuses when it cannot ask.
 */
// Covers: req~uninstall~1
export async function runUninstall(flags: Flags, cwd: string = process.cwd()): Promise<void> {
  const plan = planUninstall(cwd);
  if (plan.actions.length === 0) {
    ui.info("nothing of speclaw's to remove here");
    return;
  }
  const verb = flags["dry-run"] ? "would" : "will";
  console.log(`speclaw uninstall ${verb}:`);
  for (const a of plan.actions)
    console.log(
      `  ${a.kind === "remove" || a.content === null ? "remove" : "edit  "} ${a.path} ${c.muted(`— ${a.why}`)}`,
    );
  if (plan.kept.length)
    console.log(
      `\nkept — your project content, written with speclaw (delete it yourself if you want):\n  ${plan.kept.join("\n  ")}`,
    );
  if (plan.edited.length)
    ui.warn(
      `edited by hand since speclaw wrote them — removed with ai-specs/:\n  ${plan.edited.join("\n  ")}`,
    );
  if (flags["dry-run"]) return;
  if (!flags.yes) {
    if (!uninstallPrompt.isInteractive()) {
      ui.err("not a terminal: pass --yes to uninstall, or --dry-run to only see the plan");
      process.exitCode = 1;
      return;
    }
    if (!(await uninstallPrompt.confirm("Remove these?"))) {
      ui.info("nothing removed");
      return;
    }
  }
  applyUninstall(cwd, plan);
  ui.ok(`removed speclaw from ${cwd} (${plan.actions.length} step(s))`);
}
