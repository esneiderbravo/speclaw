import fs from "node:fs";
import path from "node:path";

// The files a shell command writes, so `bloqueo` laws hold when an agent edits
// through Bash (`sed -i`, `>`, a heredoc) instead of its Edit tool. A best
// effort over the forms agents actually use; what it cannot see — a write from
// inside `python -c`, a path held in a variable — it does not guess at. It
// never runs anything.

/** One simple command: its words and the files its redirections write. */
interface Segment {
  words: string[];
  writes: string[];
}

/** Redirection operators that write their target (`2>&1`-style fd copies are not files). */
const WRITE_REDIRECT = /^(?:\d*>>?|\d*>\||&>>?)$/;

/** Whether position `at` of `line` falls inside a quoted string. */
function insideQuotes(line: string, at: number): boolean {
  let q: string | null = null;
  for (let i = 0; i < at; i++) {
    const c = line[i];
    if (q) {
      if (c === q) q = null;
      else if (c === "\\" && q === '"') i++;
    } else if (c === "'" || c === '"') q = c;
    else if (c === "\\") i++;
  }
  return q !== null;
}

/** Drop heredoc bodies: `<<EOF` … `EOF` lines are data, not commands. */
function stripHeredocs(command: string): string {
  const lines = command.split(/\r?\n/);
  const out: string[] = [];
  let until: { word: string; dash: boolean } | null = null;
  for (const line of lines) {
    if (until) {
      const text = until.dash ? line.replace(/^\t+/, "") : line;
      if (text === until.word) until = null;
      continue;
    }
    out.push(line);
    // `<<EOF`, `<<-'EOF'` — not a here-string (`<<<`), not inside quotes.
    const m = /(^|[^<])<<(-?)\s*(['"]?)([A-Za-z_][\w-]*)\3/.exec(line);
    if (m && !insideQuotes(line, m.index + m[1]!.length))
      until = { word: m[4]!, dash: m[2] === "-" };
  }
  return out.join("\n");
}

/** Split a command into simple commands, keeping quotes' contents as one word. */
function segments(command: string): Segment[] {
  const src = stripHeredocs(command);
  const segs: Segment[] = [];
  let words: string[] = [];
  let writes: string[] = [];
  let word = "";
  let quoted = false; // the current word had quotes (so "" is a real, empty word)
  // The next word is a redirection target; `fd` (after `>&`) writes unless it is a fd number.
  let pending: "write" | "skip" | "fd" | null = null;
  const endWord = () => {
    if (word === "" && !quoted) return;
    if (pending === "write" || (pending === "fd" && !/^(\d+|-)$/.test(word))) writes.push(word);
    else if (pending !== "skip") words.push(word);
    pending = null;
    word = "";
    quoted = false;
  };
  const endSeg = () => {
    endWord();
    if (words.length || writes.length) segs.push({ words, writes });
    words = [];
    writes = [];
  };
  for (let i = 0; i < src.length; i++) {
    const c = src[i]!;
    if (c === "\\" && i + 1 < src.length) {
      // A backslash-newline joins lines; it is no character of the word.
      if (src[i + 1] !== "\n") word += src[i + 1];
      i++;
      continue;
    }
    if (c === "'") {
      const end = src.indexOf("'", i + 1);
      word += src.slice(i + 1, end < 0 ? src.length : end);
      quoted = true;
      i = end < 0 ? src.length : end;
      continue;
    }
    if (c === '"') {
      let j = i + 1;
      while (j < src.length && src[j] !== '"') {
        if (src[j] === "\\" && j + 1 < src.length) j++;
        word += src[j];
        j++;
      }
      quoted = true;
      i = j;
      continue;
    }
    if (c === " " || c === "\t") {
      endWord();
      continue;
    }
    // `#` starting a word comments out the rest of the line.
    if (c === "#" && word === "" && !quoted) {
      while (i + 1 < src.length && src[i + 1] !== "\n") i++;
      continue;
    }
    if (c === "\n" || c === ";" || c === "(" || c === ")") {
      endSeg();
      continue;
    }
    if (c === "&" || c === "|") {
      // `&>` / `&>>` write; `&&`, `||`, `|`, `&` end a command.
      if (c === "&" && src[i + 1] === ">") {
        endWord();
        const op = src[i + 2] === ">" ? "&>>" : "&>";
        i += op.length - 1;
        pending = "write";
        continue;
      }
      endSeg();
      if (src[i + 1] === c) i++;
      continue;
    }
    if (c === ">" || c === "<") {
      // A redirection may carry a leading fd that is still in `word` (`2>`).
      const fd = /^\d+$/.test(word) ? word : "";
      if (fd) word = "";
      else endWord();
      let op = fd + c;
      while (src[i + 1] === ">" || src[i + 1] === "<" || src[i + 1] === "|" || src[i + 1] === "&") {
        if (src[i + 1] === "&" && op.endsWith(">")) {
          // `>&1` / `2>&1`: a fd copy, and the fd that follows is no file.
          op += "&";
          i++;
          break;
        }
        op += src[++i];
      }
      pending = op.endsWith(">&") ? "fd" : WRITE_REDIRECT.test(op) ? "write" : "skip";
      continue;
    }
    word += c;
  }
  endSeg();
  return segs;
}

/** Words that run the next word as the command. */
const PREFIXES = new Set(["sudo", "command", "builtin", "exec", "nohup", "time", "env"]);

/** Strip `VAR=x`, `sudo`, `env …` so the real command comes first. */
function commandWords(words: string[]): string[] {
  let i = 0;
  while (i < words.length) {
    const w = words[i]!;
    if (
      /^[A-Za-z_][\w]*=/.test(w) ||
      PREFIXES.has(w) ||
      (i > 0 && words[i - 1] === "env" && w.startsWith("-"))
    )
      i++;
    else break;
  }
  return words.slice(i);
}

/** Options that take the next word as their value, per command. */
const VALUE_OPTIONS: Record<string, Set<string>> = {
  truncate: new Set(["-s", "-r", "--size", "--reference"]),
  touch: new Set(["-t", "-r", "-d", "--reference", "--date"]),
};

/** Non-option words, skipping the values of the options in `valued`. */
function operands(args: string[], valued: Set<string> = new Set()): string[] {
  return args.filter((a, i) => a !== "" && !a.startsWith("-") && !valued.has(args[i - 1] ?? ""));
}

/** What one simple command writes: files as written, and copies that land inside a directory. */
interface Writes {
  files: string[];
  /** `cp`/`mv`/`install` sources that land at `<dir>/<name>` when `dir` is a directory. */
  into?: { dir: string; names: string[] };
}

/** The files one simple command writes, as written (relative to its cwd). */
function commandWrites(words: string[]): Writes {
  const [cmd, ...args] = commandWords(words);
  if (!cmd) return { files: [] };
  const name = path.posix.basename(cmd);
  switch (name) {
    case "tee":
    case "rm":
    case "touch":
    case "truncate":
    case "shred":
    case "unlink":
      return { files: operands(args, VALUE_OPTIONS[name]) };
    case "sed":
    case "perl": {
      // `-i`, `-pi`, `-i.bak`, `--in-place`; not perl's `-Ilib` include path.
      const inPlace = args.some(
        (a) => (/^-[a-zA-Z]*i/.test(a) && !a.startsWith("-I")) || a.startsWith("--in-place"),
      );
      if (!inPlace) return { files: [] };
      const scriptGiven = args.some((a) => a === "-e" || a === "-f" || /^-[a-zA-Z]*e$/.test(a));
      // With no -e/-f the first operand is the script.
      const ops = operands(args.filter((a, i) => !(args[i - 1] === "-e" || args[i - 1] === "-f")));
      return { files: scriptGiven ? ops : ops.slice(1) };
    }
    case "cp":
    case "install":
    case "mv": {
      const t = args.findIndex((a) => a === "-t" || a === "--target-directory");
      const ops = operands(args.filter((_, i) => i !== t + 1 || t < 0));
      const dir = t >= 0 ? args[t + 1] : undefined;
      const sources = dir ? ops : ops.slice(0, -1);
      const dest = dir ?? ops[ops.length - 1];
      if (!dest || (!dir && ops.length < 2)) return { files: [] };
      const into = { dir: dest, names: sources.map((src) => path.posix.basename(src)) };
      return {
        files: name === "mv" ? [...sources, ...(dir ? [] : [dest])] : dir ? [] : [dest],
        into,
      };
    }
    case "xargs": {
      // `xargs [opts] cmd args…`: the command it runs writes as it would alone.
      const valued = new Set(["-I", "-i", "-n", "-P", "-L", "-s", "-d", "-E", "-a"]);
      let k = 0;
      while (k < args.length && args[k]!.startsWith("-")) k += valued.has(args[k]!) ? 2 : 1;
      return commandWrites(args.slice(k));
    }
    case "dd":
      return { files: args.filter((a) => a.startsWith("of=")).map((a) => a.slice(3)) };
    default:
      return { files: [] };
  }
}

/**
 * The project-relative files a shell command writes or deletes, as far as it
 * can be read without running it: write redirections (`>`, `>>`, `&>`, `2>`,
 * a heredoc's `cat > f`), `tee`, `sed -i` / `perl -i`, `cp` / `mv` / `install`
 * (destination, and `mv`'s sources), `rm`, `touch`, `truncate`, `dd of=`. A
 * `cd` earlier in the same command moves the base. Paths with a variable, a
 * `~`, or a glob, and `/dev/*`, are left out — they cannot be matched honestly.
 *
 * @param command - The Bash command line(s).
 * @param projectPath - Project root (the command's starting directory).
 * @returns Project-relative POSIX paths, de-duplicated; outside paths dropped.
 */
export function bashWriteTargets(command: string, projectPath: string): string[] {
  // Covers: req~bash-write-laws~1
  const root = path.resolve(projectPath);
  const out = new Set<string>();
  collect(command, root, root, out, 0);
  return [...out];
}

/** Shells whose `-c <string>` is itself a command to read. */
const SHELLS = new Set(["sh", "bash", "zsh", "dash", "ksh"]);

/** The `-c` script of `bash -c '…'` (also `-lc`, `-ec`), or null. */
function nestedScript(words: string[]): string | null {
  const [cmd, ...args] = words;
  if (!cmd || !SHELLS.has(path.posix.basename(cmd))) return null;
  const c = args.findIndex((a) => /^-[a-zA-Z]*c[a-zA-Z]*$/.test(a));
  return c >= 0 && args[c + 1] !== undefined ? args[c + 1]! : null;
}

function collect(
  command: string,
  root: string,
  start: string,
  out: Set<string>,
  depth: number,
): void {
  let cwd: string | null = start;
  const add = (raw: string) => {
    if (!cwd || raw === "" || /[$`~*?[]/.test(raw) || raw.startsWith("/dev/")) return;
    const abs = path.resolve(cwd, raw);
    const rel = path.relative(root, abs).split(path.sep).join("/");
    if (rel === "" || rel.startsWith("..") || path.isAbsolute(rel)) return;
    out.add(rel);
  };
  for (const seg of segments(command)) {
    const words = commandWords(seg.words);
    const nested = nestedScript(words);
    // `bash -c "echo x > f"`: read the inner script from the same directory.
    if (nested !== null && cwd && depth < 3) collect(nested, root, cwd, out, depth + 1);
    if (words[0] === "cd") {
      const dir = words[1];
      cwd = !dir || /[$`~]/.test(dir) || !cwd ? null : path.resolve(cwd, dir);
      continue;
    }
    for (const w of seg.writes) add(w);
    const { files, into } = commandWrites(seg.words);
    for (const w of files) add(w);
    // A copy into a directory lands at <dir>/<name>: only when it is one, so
    // `cp .env .env.bak` is not read as writing `.env.bak/.env`.
    if (into && cwd && !/[$`~*?[]/.test(into.dir)) {
      const target = path.resolve(cwd, into.dir);
      let isDir = into.dir.endsWith("/");
      try {
        isDir ||= fs.statSync(target).isDirectory();
      } catch {
        // a new path: a file, not a directory
      }
      if (isDir) for (const n of into.names) add(path.posix.join(into.dir, n));
    }
  }
}
