#!/usr/bin/env node
/**
 * Hook round trip: how long one `speclaw_check` call takes over the real MCP
 * stdio transport — what every hooked tool call pays on top of the agent.
 *
 * Usage: node scripts/bench/hook-rtt.mjs <project> [--calls 200]
 *   [--event PreToolUse] [--tool Bash] [--command "<cmd>"] [--file <path>]
 *
 * Runs this checkout's `dist/` (build first). Plain Node ESM, node: modules only.
 */
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const argv = process.argv.slice(2);
const root = path.resolve(
  argv.find((a) => !a.startsWith("--") && !argv[argv.indexOf(a) - 1]?.startsWith("--")) ?? ".",
);
const opt = (name, dflt) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : dflt;
};
const calls = Number(opt("calls", "200"));
const event = opt("event", "PreToolUse");
const tool = opt("tool", "Bash");
const input =
  tool === "Bash"
    ? { command: opt("command", "npm test 2>&1 | tail -20") }
    : { file_path: opt("file", "src/index.ts") };

const p = spawn(process.execPath, [path.join(REPO, "dist", "cli", "index.js"), "mcp"], {
  cwd: root,
  stdio: ["pipe", "pipe", "ignore"],
});
let buf = "";
const waiters = new Map();
p.stdout.on("data", (d) => {
  buf += d;
  let i;
  while ((i = buf.indexOf("\n")) >= 0) {
    const line = buf.slice(0, i);
    buf = buf.slice(i + 1);
    try {
      const m = JSON.parse(line);
      waiters.get(m.id)?.(m);
    } catch {
      // not a JSON-RPC line
    }
  }
});
let id = 0;
const call = (method, params) =>
  new Promise((res) => {
    const n = ++id;
    waiters.set(n, res);
    p.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: n, method, params }) + "\n");
  });

await call("initialize", {
  protocolVersion: "2025-06-18",
  capabilities: {},
  clientInfo: { name: "hook-rtt", version: "1" },
});
p.stdin.write(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) + "\n");
const args = {
  name: "speclaw_check",
  arguments: {
    projectPath: root,
    event,
    toolName: tool,
    payload: { tool_name: tool, tool_input: input },
  },
};
for (let i = 0; i < 20; i++) await call("tools/call", args);
const t = [];
for (let i = 0; i < calls; i++) {
  const s = performance.now();
  await call("tools/call", args);
  t.push(performance.now() - s);
}
t.sort((a, b) => a - b);
const at = (q) => t[Math.min(t.length - 1, Math.floor(q * t.length))].toFixed(2);
console.log(
  `${event} ${tool} ×${calls}: p50 ${at(0.5)} ms · p95 ${at(0.95)} ms · p99 ${at(0.99)} ms`,
);
p.kill();
