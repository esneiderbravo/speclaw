/**
 * Agent CLI presets shared by the benchmarks: how to find each CLI, which
 * `speclaw init --agents` id configures it, how it lists its MCP servers with
 * no model call, how to trust a folder inside a sandboxed home, and the
 * headless command a benchmark runs, wired to a given speclaw build.
 *
 * Nothing here writes the user's own agent configuration: trust and MCP
 * wiring only ever land in a sandbox home or in a throwaway fixture.
 *
 * Plain Node ESM with node: modules only.
 */
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const CODEX_APP_BIN = "/Applications/Codex.app/Contents/Resources/codex-cli/bin/codex";

/** `command -v`, without a shell builtin dependency. */
function onPath(name) {
  for (const dir of (process.env.PATH ?? "").split(path.delimiter)) {
    const file = path.join(dir, name);
    try {
      fs.accessSync(file, fs.constants.X_OK);
      return file;
    } catch {
      // not in this dir
    }
  }
  return null;
}

/** The speclaw MCP server for a build: `node <dist>/cli/index.js mcp`, sandboxed HOME. */
function serverFor(build) {
  return { command: process.execPath, args: [build.cli, "mcp"], env: { HOME: build.home } };
}

const sq = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`;

/**
 * One entry per supported agent CLI.
 *
 * - `initId`: the `speclaw init --agents` / `agent add` id that configures it.
 * - `bin()`: absolute path of the CLI, or null when it is not installed.
 * - `listArgs`: the model-free MCP listing.
 * - `trust(home, dir)`: mark `dir` trusted inside the sandbox `home` only.
 * - `run(build)`: `{ cmd, args, cortexArgs, files }` for a headless run —
 *   the prompt goes right after `cmd`; `files` are fixture-relative MCP
 *   configs pointing at `build`.
 */
export const AGENTS = {
  claude: {
    label: "Claude Code",
    initId: "claude",
    bin: () => process.env.BENCH_CLAUDE_BIN ?? onPath("claude"),
    listArgs: ["mcp", "list"],
    trust: null,
    run: (build) => ({
      cmd: "claude -p",
      args: "--output-format json --allowedTools Read,Edit,Write,Bash,Glob,Grep,Agent,Task,Skill,mcp__speclaw",
      cortexArgs: "--mcp-config .mcp.json",
      files: { ".mcp.json": { mcpServers: { speclaw: { type: "stdio", ...serverFor(build) } } } },
    }),
  },
  codex: {
    label: "Codex",
    initId: "codex",
    bin: () =>
      process.env.BENCH_CODEX_BIN ??
      onPath("codex") ??
      (fs.existsSync(CODEX_APP_BIN) ? CODEX_APP_BIN : null),
    listArgs: ["mcp", "list"],
    trust: (home, dir) => {
      fs.mkdirSync(path.join(home, ".codex"), { recursive: true });
      fs.appendFileSync(
        path.join(home, ".codex", "config.toml"),
        `[projects.${JSON.stringify(dir)}]\ntrust_level = "trusted"\n`,
      );
    },
    run: (build) => {
      const s = serverFor(build);
      const model = process.env.BENCH_CODEX_MODEL ? ` -m ${sq(process.env.BENCH_CODEX_MODEL)}` : "";
      return {
        cmd: `${sq(AGENTS.codex.bin() ?? "codex")} exec${model} --dangerously-bypass-approvals-and-sandbox --skip-git-repo-check`,
        args: "",
        // Codex reads TOML, not speclaw's JSON configs: pass the server inline.
        cortexArgs: [
          `-c ${sq(`mcp_servers.speclaw.command=${JSON.stringify(s.command)}`)}`,
          `-c ${sq(`mcp_servers.speclaw.args=${JSON.stringify(s.args)}`)}`,
          `-c ${sq(`mcp_servers.speclaw.env.HOME=${JSON.stringify(s.env.HOME)}`)}`,
        ].join(" "),
        files: {},
      };
    },
  },
  cursor: {
    label: "Cursor",
    initId: "cursor",
    bin: () => process.env.BENCH_CURSOR_BIN ?? onPath("cursor-agent") ?? onPath("agent"),
    listArgs: ["mcp", "list"],
    trust: null,
    run: (build) => ({
      cmd: `${sq(AGENTS.cursor.bin() ?? "cursor-agent")} -p --force --approve-mcps --output-format json`,
      args: "",
      cortexArgs: "",
      files: { ".cursor/mcp.json": { mcpServers: { speclaw: serverFor(build) } } },
    }),
  },
  copilot: {
    label: "GitHub Copilot CLI",
    // Copilot has no speclaw agent entry yet: the generic one writes .mcp.json.
    initId: "agents",
    bin: () => process.env.BENCH_COPILOT_BIN ?? onPath("copilot"),
    listArgs: ["mcp", "list"],
    trust: (home, dir) => {
      const file = path.join(home, ".copilot", "config.json");
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const cfg = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : {};
      cfg.trustedFolders = [...(cfg.trustedFolders ?? []), dir];
      fs.writeFileSync(file, JSON.stringify(cfg, null, 2) + "\n");
    },
    run: (build) => ({
      cmd: `${sq(AGENTS.copilot.bin() ?? "copilot")} -p`,
      args: "--allow-all-tools",
      cortexArgs: "--additional-mcp-config @.copilot-bench-mcp.json",
      files: {
        ".copilot-bench-mcp.json": {
          mcpServers: { speclaw: { type: "local", ...serverFor(build), tools: ["*"] } },
        },
      },
    }),
  },
};

/** Agent ids in display order. */
export const AGENT_IDS = Object.keys(AGENTS);

/**
 * Whether an agent's own MCP listing names the `speclaw` server.
 *
 * Pure: takes the listing's combined output. A server the agent read but has
 * not approved yet ("Pending approval", "needs approval") counts as found —
 * the agent did read the config, which is what discovery checks.
 *
 * @param {string} id - Agent id from {@link AGENTS}.
 * @param {string} output - stdout + stderr of the listing command.
 * @returns {{ found: boolean, detail: string }}
 */
export function parseListing(id, output) {
  const lines = output.split(/\r?\n/);
  const hit = (re) => lines.find((l) => re.test(l));
  let line;
  if (id === "claude" || id === "cursor") line = hit(/^speclaw:/);
  else if (id === "codex") line = hit(/^speclaw\s/);
  else if (id === "copilot") {
    const start = lines.findIndex((l) => /^Workspace servers:/.test(l));
    if (start >= 0) {
      for (const l of lines.slice(start + 1)) {
        if (!/^\s/.test(l) || l.trim() === "") break;
        if (/^\s+speclaw\b/.test(l)) {
          line = l;
          break;
        }
      }
    }
  } else throw new Error(`unknown agent: ${id}`);
  if (line) return { found: true, detail: line.trim().replace(/\s{2,}/g, " ") };
  const why =
    hit(/not trusted|Untrusted project/i) ??
    hit(/No MCP servers configured/i) ??
    "no speclaw entry";
  return { found: false, detail: why.trim().slice(0, 200) };
}

/**
 * The installed CLI's version line, or null.
 *
 * @param {string} bin - Absolute path of the CLI.
 * @param {NodeJS.ProcessEnv} [env] - Its environment (a sandboxed home, say).
 */
export function cliVersion(bin, env = process.env) {
  const r = spawnSync(bin, ["--version"], { encoding: "utf8", timeout: 30_000, env });
  return (r.stdout || r.stderr || "").trim().split("\n")[0] || null;
}
