/**
 * The `speclaw` MCP server inside a Codex `config.toml`, edited as text.
 *
 * Codex reads its MCP servers from TOML (`[mcp_servers.<name>]`), never from a
 * JSON file. speclaw only ever touches the key lines of its own
 * `[mcp_servers.speclaw]` table: every other line of the file — the user's
 * model, profiles, other servers, comments, blank lines, line endings — is
 * kept byte for byte, so no TOML parser (or dependency) is needed.
 */

/** A stdio server launch: what goes in `command` and `args`. */
export interface TomlServer {
  command: string;
  args: string[];
}

/** What the file holds for `speclaw`. */
export type TomlServerState =
  | { kind: "absent" }
  /** Our own table with only `command` and `args`, parsed. */
  | { kind: "table"; server: TomlServer }
  /** Defined in a shape speclaw does not write (extra keys, a sub-table, inline, quoted). */
  | { kind: "custom" };

/** `[a.b]` or `[[a.b]]` → its dotted path with quotes kept, e.g. `mcp_servers."speclaw"`. */
function headerPath(line: string): string | null {
  const m = /^\s*\[\[?\s*([^\]]+?)\s*\]\]?\s*(#.*)?$/.exec(line);
  return m ? m[1]!.replace(/\s*\.\s*/g, ".") : null;
}

const OURS = "mcp_servers.speclaw";
/** Any way of naming the speclaw server table other than our plain header. */
const OTHER_SPELLING = /^mcp_servers\.(["'])speclaw\1(\..*)?$|^mcp_servers\.speclaw\..+$/;
const KEY = /^\s*([A-Za-z0-9_."'-]+?)\s*=/;
const isBlankOrComment = (l: string): boolean => l.trim() === "" || l.trim().startsWith("#");

interface Scan {
  /** Line index of our `[mcp_servers.speclaw]` header, or -1. */
  header: number;
  /** One past the last non-comment line of our table (where its keys end). */
  keysEnd: number;
  /** speclaw is also defined some other way (quoted header, sub-table, inline, dotted key). */
  elsewhere: boolean;
}

function scan(lines: string[]): Scan {
  let table = ""; // "" = the root table
  let header = -1;
  let keysEnd = -1;
  let elsewhere = false;
  lines.forEach((line, i) => {
    const h = headerPath(line);
    if (h !== null) {
      table = h;
      if (h === OURS && header < 0) {
        header = i;
        keysEnd = i + 1;
      } else if (h === OURS || OTHER_SPELLING.test(h)) elsewhere = true;
      return;
    }
    if (table === OURS && i >= header && !isBlankOrComment(line)) keysEnd = i + 1;
    const key = KEY.exec(line)?.[1]?.replace(/\s*\.\s*/g, ".");
    if (!key) return;
    const full = table === "" ? key : `${table}.${key}`;
    // `speclaw = {…}` under [mcp_servers], `mcp_servers.speclaw.x = …` at the root,
    // or `mcp_servers = { speclaw = … }` inline.
    if (
      full === OURS ||
      full.startsWith(`${OURS}.`) ||
      /^mcp_servers\.(["'])speclaw\1/.test(full) ||
      (full === "mcp_servers" && /\bspeclaw\b/.test(line))
    ) {
      if (table !== OURS) elsewhere = true;
    }
  });
  return { header, keysEnd, elsewhere };
}

/**
 * Read the `speclaw` server out of a Codex `config.toml`.
 *
 * @param text - The file's content.
 * @returns `absent`, our plain `table`, or `custom` for any other shape.
 */
export function readTomlServer(text: string): TomlServerState {
  const lines = text.split(/\r?\n/);
  const s = scan(lines);
  if (s.header < 0) return s.elsewhere ? { kind: "custom" } : { kind: "absent" };
  if (s.elsewhere) return { kind: "custom" };
  let command: unknown;
  let args: unknown;
  for (const raw of lines.slice(s.header + 1, s.keysEnd)) {
    if (isBlankOrComment(raw)) continue;
    const m = /^\s*([A-Za-z0-9_-]+)\s*=\s*(.+?)\s*$/.exec(raw);
    if (!m) return { kind: "custom" };
    try {
      // Basic TOML strings and arrays of them are JSON; anything else is custom.
      if (m[1] === "command") command = JSON.parse(m[2]!);
      else if (m[1] === "args") args = JSON.parse(m[2]!);
      else return { kind: "custom" };
    } catch {
      return { kind: "custom" };
    }
  }
  if (
    typeof command !== "string" ||
    !Array.isArray(args) ||
    !args.every((a) => typeof a === "string")
  )
    return { kind: "custom" };
  return { kind: "table", server: { command, args: args as string[] } };
}

/** The `[mcp_servers.speclaw]` table speclaw writes, as lines. */
function tableLines(server: TomlServer): string[] {
  return [
    "[mcp_servers.speclaw]",
    `command = ${JSON.stringify(server.command)}`,
    `args = [${server.args.map((a) => JSON.stringify(a)).join(", ")}]`,
  ];
}

/** The `[mcp_servers.speclaw]` table speclaw writes. */
export function renderTomlServer(server: TomlServer): string {
  return tableLines(server).join("\n");
}

/**
 * Write `server` as the `speclaw` table: rewrite only the `command` and `args`
 * lines of our table — its header, comments and blank lines stay — or append
 * the table. Keeps the file's line ending. Never call it on a `custom` state.
 *
 * @param text - The file's content ("" for a new file).
 * @param server - The launch to register.
 * @returns The new file content.
 */
export function upsertTomlServer(text: string, server: TomlServer): string {
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const [header, command, args] = tableLines(server);
  const lines = text.split(/\r?\n/);
  const s = scan(lines);
  if (s.header < 0) {
    const body = text.replace(/\s+$/, "");
    const table = [header, command, args].join(eol);
    return body === "" ? table + eol : body + eol + eol + table + eol;
  }
  const out = [...lines];
  const missing = new Set(["command", "args"]);
  for (let i = s.header + 1; i < s.keysEnd; i++) {
    const key = /^\s*(command|args)\s*=/.exec(out[i]!)?.[1];
    if (!key) continue;
    out[i] = key === "command" ? command! : args!;
    missing.delete(key);
  }
  // A stock table always has both; add any that is missing right after the header.
  const add = [...missing].map((k) => (k === "command" ? command! : args!));
  out.splice(s.header + 1, 0, ...add);
  return out.join(eol);
}

/**
 * Remove speclaw's own `[mcp_servers.speclaw]` table (its header through its
 * last key line); every other line stays. Never call it on a `custom` state.
 *
 * @param text - The file's content.
 * @returns The content without the table (unchanged when there is none).
 */
export function removeTomlServer(text: string): string {
  const eol = text.includes("\r\n") ? "\r\n" : "\n";
  const lines = text.split(/\r?\n/);
  const s = scan(lines);
  if (s.header < 0) return text;
  const out = [...lines.slice(0, s.header), ...lines.slice(s.keysEnd)];
  // Drop the blank line the table left behind (one before or after it).
  const at = s.header;
  if (out[at]?.trim() === "" && (at === 0 || out[at - 1]?.trim() === "")) out.splice(at, 1);
  return out.join(eol);
}
