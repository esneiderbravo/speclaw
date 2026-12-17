import fs from "node:fs";
import path from "node:path";
import { FILE_NODE_KIND, indexExists, openDb } from "../compass/db.js";
import { PLACEHOLDER_DELTA_MARKER, scaffoldFeature } from "./scaffold-change.js";

// A first spec for code that has none, mined from the Compass index — no
// model. A module's contract is what the rest of the code uses: every
// top-level symbol another part of the project calls becomes a requirement to
// write, and every test that exercises it lends its title as a scenario. The
// SHALL sentences are left for the agent or the team: the draft carries the
// placeholder marker, so `sync` refuses it until they are written.

/** One test that exercises a mined symbol. */
export interface MinedScenario {
  title: string;
  file: string;
  line: number;
}

/** A symbol the rest of the project depends on. */
export interface MinedRequirement {
  symbol: string;
  kind: string;
  file: string;
  line: number;
  /** Non-test files outside the target that reference it. */
  usedBy: string[];
  scenarios: MinedScenario[];
}

/** Longest list of requirements one mine proposes; a larger surface wants a narrower target. */
const MAX_REQUIREMENTS = 25;
/** Scenarios per requirement. */
const MAX_SCENARIOS = 5;

const TEST_CALL = /^\s*(?:test|it)(?:\.\w+)?\(\s*(["'`])((?:\\.|(?!\1).)+)\1/;

/** `test("…")` / `it("…")` titles with their line, in file order. */
function testTitles(root: string, file: string): Array<{ title: string; line: number }> {
  try {
    return fs
      .readFileSync(path.join(root, file), "utf8")
      .split(/\r?\n/)
      .flatMap((l, i) => {
        const m = TEST_CALL.exec(l);
        return m ? [{ title: m[2]!.replace(/\\(.)/g, "$1"), line: i + 1 }] : [];
      });
  } catch {
    return [];
  }
}

/** The test whose title line is the last at or before `line`. */
function testAt(titles: Array<{ title: string; line: number }>, line: number) {
  let hit: { title: string; line: number } | undefined;
  for (const t of titles) if (t.line <= line) hit = t;
  return hit;
}

/**
 * Mine the requirements of a target (a directory or file, project-relative).
 *
 * @param projectPath - Project root.
 * @param target - Path prefix of the code to specify, e.g. `src/modules/billing`.
 * @returns The symbols used from outside the target or by tests, most used first.
 * @throws When there is no index or nothing indexed under the target.
 */
export function mineRequirements(projectPath: string, target: string): MinedRequirement[] {
  // Covers: req~lawbook-mine~1
  if (!indexExists(projectPath)) throw new Error("no Compass index — run `speclaw index` first");
  // "." (or "./") is the whole project.
  const prefix = target
    .replace(/\\/g, "/")
    .replace(/^\.(\/|$)/, "")
    .replace(/\/+$/, "");
  const inTarget = (p: string) => !prefix || p === prefix || p.startsWith(`${prefix}/`);
  const db = openDb(projectPath);
  try {
    const nodes = db
      .prepare(
        `SELECT n.id, n.name, n.kind, n.start_line AS line, f.path AS file
         FROM nodes n JOIN files f ON f.id = n.file_id
         WHERE (? = '' OR f.path = ? OR substr(f.path, 1, length(?) + 1) = ? || '/') AND f.is_test = 0
           AND n.parent_id IS NULL AND n.kind <> '${FILE_NODE_KIND}'
         ORDER BY f.path, n.start_line`,
      )
      .all(prefix, prefix, prefix, prefix) as Array<{
      id: number;
      name: string;
      kind: string;
      line: number;
      file: string;
    }>;
    if (nodes.length === 0) throw new Error(`nothing indexed under ${prefix || "."}`);
    const refs = db.prepare(
      `SELECT sf.path AS file, sf.is_test AS isTest, e.line AS line
       FROM edges e JOIN files sf ON sf.id = e.src_file_id
       WHERE e.dst_node_id = ?`,
    );
    const titles = new Map<string, Array<{ title: string; line: number }>>();
    const out: MinedRequirement[] = [];
    for (const n of nodes) {
      const rows = refs.all(n.id) as Array<{ file: string; isTest: number; line: number }>;
      const usedBy = [
        ...new Set(rows.filter((r) => !r.isTest && !inTarget(r.file)).map((r) => r.file)),
      ].sort();
      const scenarios: MinedScenario[] = [];
      const seen = new Set<string>();
      for (const r of rows.filter((x) => x.isTest)) {
        if (!titles.has(r.file)) titles.set(r.file, testTitles(projectPath, r.file));
        const t = testAt(titles.get(r.file)!, r.line);
        if (!t || seen.has(`${r.file}:${t.line}`)) continue;
        seen.add(`${r.file}:${t.line}`);
        scenarios.push({ title: t.title, file: r.file, line: t.line });
      }
      if (usedBy.length === 0 && scenarios.length === 0) continue;
      out.push({
        symbol: n.name,
        kind: n.kind,
        file: n.file,
        line: n.line,
        usedBy,
        scenarios: scenarios
          .sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line)
          .slice(0, MAX_SCENARIOS),
      });
    }
    return out
      .sort(
        (a, b) =>
          b.usedBy.length - a.usedBy.length ||
          b.scenarios.length - a.scenarios.length ||
          a.symbol.localeCompare(b.symbol),
      )
      .slice(0, MAX_REQUIREMENTS);
  } finally {
    db.close();
  }
}

/** Title-case-free, readable requirement name from a symbol. */
function humanize(symbol: string): string {
  return symbol
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .toLowerCase();
}

/**
 * The mined spec: one `### Requirement:` per symbol with a SHALL to write,
 * the callers and definition as a comment, and one `#### Scenario:` per test
 * title. Starts with the placeholder marker, so it cannot be synced unwritten.
 *
 * @param capability - The spec's capability name.
 * @param target - What was mined.
 * @param requirements - From {@link mineRequirements}.
 */
export function renderMinedSpec(
  capability: string,
  target: string,
  requirements: MinedRequirement[],
): string {
  const out = [
    `# ${capability}`,
    "",
    PLACEHOLDER_DELTA_MARKER,
    `<!-- Mined by \`speclaw lawbook mine ${target}\` from the Compass index: each requirement is a`,
    "     symbol the rest of the project uses; each scenario, a test that exercises it. Write every",
    "     SHALL and every Given/When/Then from the code, drop what is not a contract, then delete",
    "     the marker above. -->",
    "",
  ];
  for (const r of requirements) {
    out.push(
      `### Requirement: ${humanize(r.symbol)}`,
      "",
      `<!-- \`${r.symbol}\` (${r.kind}) at ${r.file}:${r.line}${
        r.usedBy.length
          ? ` — used by ${r.usedBy.slice(0, 5).join(", ")}${r.usedBy.length > 5 ? `, … (${r.usedBy.length})` : ""}`
          : ""
      } -->`,
      "",
      `WHEN … the system SHALL … (what \`${r.symbol}\` guarantees its callers).`,
      "",
    );
    const scenarios = r.scenarios.length
      ? r.scenarios
      : [{ title: `${humanize(r.symbol)} — untested`, file: "", line: 0 }];
    for (const s of scenarios) {
      out.push(
        `#### Scenario: ${s.title}`,
        ...(s.file ? [`<!-- ${s.file}:${s.line} -->`] : []),
        "- Given …",
        "- When …",
        "- Then …",
        "",
      );
    }
  }
  return out.join("\n");
}

/** What a mine wrote. */
export interface MineResult {
  change: string;
  capability: string;
  specPath: string;
  requirements: number;
  scenarios: number;
}

/**
 * Mine a target into a new level-2 change whose delta spec is the mined
 * draft. Refuses a capability that already has a canonical spec — syncing the
 * draft would replace it.
 *
 * @param projectPath - Project root.
 * @param target - Path prefix to mine.
 * @param opts - `capability` (default: the target's last path segment) and `change` (default `mine-<capability>`).
 */
export function mineIntoChange(
  projectPath: string,
  target: string,
  opts: { capability?: string; change?: string } = {},
): MineResult {
  const base = path.posix
    .basename(target.replace(/\\/g, "/").replace(/\/+$/, ""))
    .replace(/\.\w+$/, "");
  const capability =
    opts.capability ??
    base
      .replace(/[^a-z0-9]+/gi, "-")
      .replace(/^-+|-+$/g, "")
      .toLowerCase();
  // Checked before the name reaches a path or any mining runs.
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(capability))
    throw new Error(`capability "${capability}" is not kebab-case — pass --capability <name>`);
  if (fs.existsSync(path.join(projectPath, "lawbook", "specs", capability, "spec.md")))
    throw new Error(
      `lawbook/specs/${capability}/spec.md exists — syncing a mined draft would replace it; pass --capability <new name>`,
    );
  const requirements = mineRequirements(projectPath, target);
  if (requirements.length === 0)
    throw new Error(`nothing under ${target} is used from outside it or by a test`);
  const change = opts.change ?? `mine-${capability}`;
  const r = scaffoldFeature(projectPath, change, {
    level: 2,
    capability,
    confirmedBy: "human",
    reason: `mined from ${target}`,
  });
  const specPath = path.join(r.dir, "specs", capability, "spec.md");
  fs.mkdirSync(path.dirname(specPath), { recursive: true });
  fs.writeFileSync(specPath, renderMinedSpec(capability, target, requirements));
  return {
    change,
    capability,
    specPath: path.relative(projectPath, specPath).split(path.sep).join("/"),
    requirements: requirements.length,
    scenarios: requirements.reduce((n, q) => n + Math.max(1, q.scenarios.length), 0),
  };
}
