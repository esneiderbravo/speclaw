/**
 * The `speclaw` MCP server inside a Codex `config.toml`, edited as text.
 *
 * Codex reads its MCP servers from TOML (`[mcp_servers.<name>]`), never from a
 * JSON file. speclaw only ever touches its own `[mcp_servers.speclaw]` table:
 * every other line of the file — the user's model, profiles, other servers,
 * comments — is kept byte for byte, so no TOML parser (or dependency) is needed.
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
  /** Defined in a shape speclaw does not write (extra keys, a sub-table, inline). */
  | { kind: "custom" };

const HEADER = /^\s*\[\s*mcp_servers\s*\.\s*speclaw\s*\]\s*(#.*)?$/;
const SUB_HEADER = /^\s*\[\s*mcp_servers\s*\.\s*speclaw\s*\./;
const ANY_HEADER = /^\s*\[/;
const INLINE = /^\s*(mcp_servers\s*\.\s*)?speclaw\s*(=|\.)/;

/** Start (inclusive) and end (exclusive) line of the `[mcp_servers.speclaw]` table. */
function tableRange(lines: string[]): [number, number] | null {
  const start = lines.findIndex((l) => HEADER.test(l));
  if (start < 0) return null;
  let end = start + 1;
  while (end < lines.length && !ANY_HEADER.test(lines[end]!)) end++;
  return [start, end];
}

/**
 * Read the `speclaw` server out of a Codex `config.toml`.
 *
 * @param text - The file's content.
 * @returns `absent`, our plain `table`, or `custom` for any other shape.
 */
export function readTomlServer(text: string): TomlServerState {
  const lines = text.split(/\r?\n/);
  const range = tableRange(lines);
  const elsewhere = lines.some(
    (l, i) =>
      (range === null || i < range[0] || i >= range[1]) &&
      (SUB_HEADER.test(l) || (INLINE.test(l) && !HEADER.test(l))),
  );
  if (range === null) return elsewhere ? { kind: "custom" } : { kind: "absent" };
  if (elsewhere) return { kind: "custom" };
  let command: unknown;
  let args: unknown;
  for (const raw of lines.slice(range[0] + 1, range[1])) {
    const line = raw.trim();
    if (line === "" || line.startsWith("#")) continue;
    const m = /^([A-Za-z0-9_-]+)\s*=\s*(.+)$/.exec(line);
    if (!m) return { kind: "custom" };
    try {
      // Basic TOML strings and arrays of them are JSON.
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

/** The `[mcp_servers.speclaw]` table speclaw writes. */
export function renderTomlServer(server: TomlServer): string {
  return [
    "[mcp_servers.speclaw]",
    `command = ${JSON.stringify(server.command)}`,
    `args = [${server.args.map((a) => JSON.stringify(a)).join(", ")}]`,
  ].join("\n");
}

/**
 * Write `server` as the `speclaw` table: replace our own table in place, or
 * append one. Never call it on a `custom` state — that entry is the user's.
 *
 * @param text - The file's content ("" for a new file).
 * @param server - The launch to register.
 * @returns The new file content.
 */
export function upsertTomlServer(text: string, server: TomlServer): string {
  const table = renderTomlServer(server);
  const lines = text.split(/\r?\n/);
  const range = tableRange(lines);
  if (range === null) {
    const body = text.replace(/\s+$/, "");
    return body === "" ? `${table}\n` : `${body}\n\n${table}\n`;
  }
  // Keep the blank lines that separated our table from the next one.
  let end = range[1];
  while (end > range[0] + 1 && lines[end - 1]!.trim() === "") end--;
  return [...lines.slice(0, range[0]), table, ...lines.slice(end)].join("\n");
}
