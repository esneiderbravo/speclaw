import { FILE_NODE_KIND, indexExists, openDb } from "./db.js";
import { isTestPath, loadAffectedConfig } from "./affected-config.js";

/**
 * What an agent should know before its first edit of a file, straight from the
 * index: who imports it, which of its symbols the rest of the code calls, and
 * which tests import it directly. Only direct edges — one indexed query, tens
 * of milliseconds — because it runs before an edit. The transitive test set
 * (`affectedTests`, about a second) is left to `speclaw affected-tests`.
 */
export interface EditContext {
  file: string;
  /** Non-test files with an edge into this file, most references first. */
  importers: Array<{ file: string; refs: number }>;
  importerCount: number;
  /** This file's symbols by how many other files call them. */
  symbols: Array<{ name: string; callers: number }>;
  /** Test files with a direct edge into this file. */
  tests: string[];
  testCount: number;
}

/** Longest list of each kind shown to the agent. */
const SHOWN = 4;

/**
 * Compute the {@link EditContext} for one indexed file.
 *
 * @param projectPath - Project root.
 * @param file - Project-relative POSIX path of the file about to be edited.
 * @returns The context, or null when there is no index, the file is not
 *   indexed, or nothing else in the code refers to it.
 */
export function editContext(projectPath: string, file: string): EditContext | null {
  // Covers: req~first-edit-context~1
  if (!indexExists(projectPath)) return null;
  const db = openDb(projectPath);
  try {
    const known = db.prepare("SELECT id FROM files WHERE path = ?").get(file) as
      { id: number } | undefined;
    if (!known) return null;
    const refs = db
      .prepare(
        `SELECT sf.path AS file, COUNT(*) AS refs
         FROM edges e
         JOIN nodes dn ON dn.id = e.dst_node_id
         JOIN files sf ON sf.id = e.src_file_id
         WHERE dn.file_id = ? AND e.src_file_id <> ?
         GROUP BY sf.id ORDER BY refs DESC, sf.path`,
      )
      .all(known.id, known.id) as Array<{ file: string; refs: number }>;
    if (refs.length === 0) return null;
    const symbols = db
      .prepare(
        `SELECT dn.name AS name, COUNT(DISTINCT e.src_file_id) AS callers
         FROM edges e JOIN nodes dn ON dn.id = e.dst_node_id
         WHERE dn.file_id = ? AND e.src_file_id <> ? AND dn.kind <> '${FILE_NODE_KIND}'
         GROUP BY dn.id ORDER BY callers DESC, dn.name LIMIT ${SHOWN}`,
      )
      .all(known.id, known.id) as Array<{ name: string; callers: number }>;
    const { testGlobs } = loadAffectedConfig(projectPath);
    const tests = refs.filter((r) => isTestPath(r.file, testGlobs)).map((r) => r.file);
    const importers = refs.filter((r) => !isTestPath(r.file, testGlobs));
    return {
      file,
      importers: importers.slice(0, SHOWN),
      importerCount: importers.length,
      symbols,
      tests: tests.slice(0, SHOWN),
      testCount: tests.length,
    };
  } finally {
    db.close();
  }
}

const more = (shown: number, total: number): string =>
  total > shown ? `, … (${total} in all)` : "";

/**
 * The few lines an agent reads before the edit. Facts only, no instruction
 * beyond where to look next.
 *
 * @param ctx - The context to render.
 */
export function formatEditContext(ctx: EditContext): string {
  const lines = [`speclaw · before editing ${ctx.file} (Compass index):`];
  if (ctx.importerCount > 0)
    lines.push(
      `- imported by: ${ctx.importers.map((i) => i.file).join(", ")}${more(ctx.importers.length, ctx.importerCount)}`,
    );
  if (ctx.symbols.length > 0)
    lines.push(
      `- called from other files: ${ctx.symbols.map((s) => `${s.name} (${s.callers})`).join(", ")}`,
    );
  if (ctx.testCount > 0)
    lines.push(
      `- tests importing it: ${ctx.tests.join(", ")}${more(ctx.tests.length, ctx.testCount)}`,
    );
  lines.push(
    `- every covering test: \`speclaw affected-tests --file ${ctx.file}\`; callers of one symbol: \`compass_explore <name>\``,
  );
  return lines.join("\n");
}
