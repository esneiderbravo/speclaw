import fs from "node:fs";
import path from "node:path";

// What the project keeps getting wrong, read from its own history: the notes
// of every rework in archived harnesses and the blocking findings of archived
// reviews. A defect class that sent two or more changes back is a law the
// team has not written down yet. Proposals are drafts for a person to accept —
// speclaw never edits the standards or activates a law on its own. No model:
// the classes are fixed patterns, so the same history always proposes the same.

/** A recurring defect class and the law that would have caught it. */
interface DefectClass {
  id: string;
  title: string;
  /** Matches a finding or rework note of this class. */
  pattern: RegExp;
  /** The law's text, as a team would write it. */
  prose: string;
}

const CLASSES: DefectClass[] = [
  {
    id: "api-report",
    title: "A changed contract owes reports/api.md",
    pattern: /\bapi\.md\b/i,
    prose:
      "A change that adds or alters a CLI command, an MCP tool's input or result, a hook's output, or a doctor check owes reports/api.md: the contract, every status, how it was exercised.",
  },
  {
    id: "discipline-report",
    title: "Gate evidence goes in a discipline report",
    pattern:
      /\b(backend|frontend|database|performance)\.md\b.*\b(owed|missing)\b|\b(owed|missing)\b.*\bdiscipline report|reports\/ (holds|has) only/i,
    prose:
      "Every change keeps its gate output in one report per discipline it touched under reports/, written from the real run.",
  },
  {
    id: "red-first",
    title: "A bug fix shows its test failing first",
    pattern: /red[- ]first|fail(ing|s|ed)? before the fix/i,
    prose: "A bug change's report shows the regression test failing before the fix.",
  },
  {
    id: "spec-drift",
    title: "Specs say what the code does",
    pattern:
      /\bspec (says|said|requires)\b|\bdelta spec\b.*\b(contradict|differs|wrong)|\bdocs? (say|claim)s?\b.*\bcode\b/i,
    prose:
      "A delta spec states the behaviour the code ships; when the design changes during the work, the spec changes with it.",
  },
  {
    id: "real-data-tests",
    title: "Tests never touch the real checkout or data",
    pattern:
      /(\btests?\b|fixture|\.test\.|spec\.ts).{0,80}(\breal (checkout|data|ledger|home|config)\b|process\.cwd\(\)|touch(es|ed)? the (real|user))|(\breal (checkout|data|ledger|home|config)\b|process\.cwd\(\)).{0,80}\btests?\b/i,
    prose:
      "Tests build their world in a temp directory and never read or write the repository, the user's home or real data.",
  },
  {
    id: "user-data-loss",
    title: "Never lose what the user wrote",
    pattern:
      /\b(delet(e|es|ed|ing)|dropp?(s|ed|ing)?|lost|clobber\w*|overwr\w*)\b.{0,40}\b(user'?s?|comments?|every (law|hook|line)|all laws|their)\b|\buser'?s? (lines?|comments?|edits?|hooks?|settings?|data)\b.{0,40}\b(delet|lost|dropp)\w*/i,
    prose:
      "Code that rewrites or removes a file the user also edits (configs, ignore files, settings) keeps every line it did not write.",
  },
  {
    id: "stub-artifact",
    title: "No placeholder passes as written",
    pattern:
      /\b(stub|placeholder)\w*\b.{0,40}\b(proposal|design|tasks?|spec|report|record|artifact)s?\b|\b(proposal|design|tasks?|spec|report|record|artifact)s?(\.md)?\b.{0,40}\b(stub|placeholder)|counted as written|scaffold (text|placeholder)/i,
    prose: "A scaffolded artifact counts as written only once its placeholder text is gone.",
  },
];

/** One place a defect class was found. */
export interface Evidence {
  change: string;
  source: "rework" | "review";
  text: string;
}

/** A proposed draft law and why. */
export interface LawProposal {
  id: string;
  title: string;
  prose: string;
  /** Distinct archived changes the class sent back. */
  changes: string[];
  evidence: Evidence[];
  /** Globs over the source those changes touched, broadest shared first. */
  scope: string[];
}

/** Blocking findings of a review: the `## Blocking` list, minus "none". */
function blockingFindings(text: string): string[] {
  const m = /^##\s*Blocking\s*$([\s\S]*?)(?=^##\s|$(?![\s\S]))/im.exec(text);
  if (!m) return [];
  return (
    m[1]!
      .split(/\n(?=\s*[-*]\s)/)
      .map((b) => b.replace(/\s+/g, " ").trim())
      // "- none. The earlier blocker is fixed…" (a re-review) is no finding.
      .filter((b) => /^[-*]\s/.test(b) && !/^[-*]\s*`?none\b/i.test(b))
  );
}

/** Rework notes from a harness's history. */
function reworkNotes(file: string): string[] {
  try {
    const h = JSON.parse(fs.readFileSync(file, "utf8")) as {
      history?: Array<{ op?: string; note?: string }>;
    };
    return (h.history ?? []).filter((e) => e.op === "rework" && e.note).map((e) => e.note!);
  } catch {
    return [];
  }
}

/** Source files a change touched, from its ship report's file list. */
function changedSource(changeDir: string): string[] {
  try {
    const text = fs.readFileSync(path.join(changeDir, "reports", "change.md"), "utf8");
    const list = /^## Files changed\s*$([\s\S]*?)(?=^##\s|$(?![\s\S]))/m.exec(text)?.[1] ?? "";
    return [...list.matchAll(/^-\s+`([^`]+)`/gm)].map((m) => m[1]!).filter((f) => /^src\//.test(f));
  } catch {
    return [];
  }
}

/** Directory globs shared by at least two changes' files, deepest first, at most three. */
function sharedScope(fileSets: string[][]): string[] {
  const count = new Map<string, number>();
  for (const files of fileSets) {
    const dirs = new Set<string>();
    for (const f of files) {
      const parts = f.split("/").slice(0, -1);
      for (let i = 2; i <= parts.length; i++) dirs.add(parts.slice(0, i).join("/"));
    }
    for (const d of dirs) count.set(d, (count.get(d) ?? 0) + 1);
  }
  const shared = [...count].filter(([, n]) => n >= 2).map(([d]) => d);
  // Keep the deepest directories no other shared directory is inside of.
  const leaves = shared.filter((d) => !shared.some((o) => o !== d && o.startsWith(`${d}/`)));
  return leaves
    .sort((a, b) => count.get(b)! - count.get(a)! || a.localeCompare(b))
    .slice(0, 3)
    .map((d) => `${d}/**`);
}

/**
 * Read the archive and propose a draft law for every defect class that sent
 * at least `minChanges` distinct changes back. Read-only.
 *
 * @param projectPath - Project root.
 * @param minChanges - Distinct changes a class must recur in (default 2).
 */
export function proposeLaws(
  projectPath: string,
  minChanges = 2,
  /** Law ids the project already has (adopted proposals are not proposed again). */
  existing: ReadonlySet<string> = new Set(),
): LawProposal[] {
  // Covers: req~laws-propose~1
  const archive = path.join(projectPath, "lawbook", "changes", "archive");
  let dirs: string[];
  try {
    dirs = fs.readdirSync(archive).filter((d) => fs.statSync(path.join(archive, d)).isDirectory());
  } catch {
    return [];
  }
  const hits = new Map<string, { evidence: Evidence[]; files: Map<string, string[]> }>();
  for (const d of dirs.sort()) {
    const dir = path.join(archive, d);
    const change = d.replace(/^\d{4}-\d{2}-\d{2}-/, "");
    const signals: Array<Omit<Evidence, "change">> = [
      ...reworkNotes(path.join(dir, "harness.json")).map((text) => ({
        source: "rework" as const,
        text,
      })),
    ];
    try {
      const review = fs.readFileSync(path.join(dir, "reports", "review.md"), "utf8");
      signals.push(
        ...blockingFindings(review).map((text) => ({ source: "review" as const, text })),
      );
    } catch {
      // no review for this change
    }
    for (const s of signals) {
      // One class per finding — the first that matches, in CLASSES order — so
      // "the spec requires api.md" is an api-report, not also spec drift.
      for (const c of CLASSES.filter((k) => k.pattern.test(s.text)).slice(0, 1)) {
        const h = hits.get(c.id) ?? {
          evidence: [] as Evidence[],
          files: new Map<string, string[]>(),
        };
        h.evidence.push({ change, ...s, text: s.text.slice(0, 240) });
        if (!h.files.has(change)) h.files.set(change, changedSource(dir));
        hits.set(c.id, h);
      }
    }
  }
  const out: LawProposal[] = [];
  for (const c of CLASSES) {
    const h = hits.get(c.id);
    if (!h || h.files.size < minChanges || existing.has(`law~${c.id}~1`)) continue;
    out.push({
      id: `law~${c.id}~1`,
      title: c.title,
      prose: c.prose,
      changes: [...h.files.keys()],
      evidence: h.evidence,
      scope: sharedScope([...h.files.values()]),
    });
  }
  return out.sort((a, b) => b.changes.length - a.changes.length || a.id.localeCompare(b.id));
}

/**
 * The proposals as a markdown file a person reviews: each a `speclaw:law`
 * block with `status: draft` (it never gates or blocks until accepted),
 * followed by the evidence that proposed it.
 *
 * @param proposals - From {@link proposeLaws}.
 * @param date - ISO date for the heading.
 */
export function renderProposals(proposals: LawProposal[], date: string): string {
  const out = [
    `# Law proposals — ${date}`,
    "",
    "Drafted by `speclaw laws propose` from this project's archived reworks and review findings.",
    "Each law is a **draft**: it neither blocks nor gates. To adopt one, move its block into the",
    "standard it belongs to (`docs/standards/…`), tighten its scope, set `status: active`, and run",
    "`speclaw update`. Delete the ones you reject.",
    "",
  ];
  for (const p of proposals) {
    out.push(
      `## ${p.title}`,
      "",
      "<!-- speclaw:law",
      `id: ${p.id}`,
      `title: ${p.title}`,
      "severity: warn",
      `scope: ${p.scope.length ? p.scope.join(", ") : "src/**"}`,
      "enforcement: feedback",
      "verification: path",
      "status: draft",
      "-->",
      p.prose,
      "",
      // Its own heading: a law's prose runs to the next heading.
      "### Evidence",
      "",
      `Sent back ${p.changes.length} change(s): ${p.changes.map((c) => `\`${c}\``).join(", ")}.`,
      "",
      ...p.evidence.map((e) => `- ${e.change} (${e.source}): ${e.text.replace(/^[-*]\s*/, "")}`),
      "",
    );
  }
  if (proposals.length === 0) out.push("No defect class recurred across enough changes.", "");
  return out.join("\n");
}
