#!/usr/bin/env node
/**
 * Agent discovery probe: does each agent CLI on this machine actually see
 * speclaw's MCP server after `speclaw init`? No model call, no tokens.
 *
 * Per supported agent found (see agents.mjs): a throwaway git repo gets the
 * build under test installed the way a user gets it (`npm i -D <tarball>`),
 * then `speclaw init --agents <id>`. The agent's own MCP listing runs with
 * HOME (and CODEX_HOME) pointed at an empty temp dir, so the user's global
 * servers and trust settings neither leak in nor get written. When speclaw is
 * not listed, the folder is trusted inside that sandbox only and the listing
 * runs again.
 *
 *   listed       the agent reads speclaw's config as `init` leaves it
 *   needs-trust  listed only once the folder is trusted (a step the user owes)
 *   missing      not listed even trusted — speclaw does not wire this agent
 *   no-cli       the agent is not installed here
 *
 * Exits 1 when an installed agent is `missing`.
 *
 * Build: the current checkout, packed (`npm run build` first), unless
 * `--speclaw-tarball <file>` or `--speclaw-version <v>` (from the registry).
 *
 * Usage:
 *   node scripts/bench/agent-discovery.mjs [--agents claude,codex,cursor,copilot]
 *     [--speclaw-tarball <file> | --speclaw-version <v>] [--json <file>]
 *     [--md <file>] [--keep]
 *
 * Plain Node ESM with node: modules only.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { AGENTS, AGENT_IDS, cliVersion, parseListing } from "./agents.mjs";

const SELF = fileURLToPath(import.meta.url);
const REPO = path.resolve(path.dirname(SELF), "..", "..");
const GIT_ID = {
  GIT_AUTHOR_NAME: "bench",
  GIT_AUTHOR_EMAIL: "bench@example.invalid",
  GIT_COMMITTER_NAME: "bench",
  GIT_COMMITTER_EMAIL: "bench@example.invalid",
};

function parseArgs(argv) {
  const out = {
    agents: AGENT_IDS,
    tarball: null,
    version: null,
    json: null,
    md: null,
    keep: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => {
      const v = argv[i + 1];
      if (v === undefined || v.startsWith("--")) throw new Error(`${a} needs a value`);
      i++;
      return v;
    };
    if (a === "--agents") out.agents = next().split(",");
    else if (a === "--speclaw-tarball") out.tarball = path.resolve(next());
    else if (a === "--speclaw-version") out.version = next();
    else if (a === "--json") out.json = path.resolve(next());
    else if (a === "--md") out.md = path.resolve(next());
    else if (a === "--keep") out.keep = true;
    else if (a === "--help" || a === "-h") {
      console.log(fs.readFileSync(SELF, "utf8").split("*/")[0]);
      process.exit(0);
    } else throw new Error(`unknown argument: ${a}`);
  }
  for (const id of out.agents) if (!AGENTS[id]) throw new Error(`unknown agent: ${id}`);
  if (out.tarball && out.version) throw new Error("pass --speclaw-tarball or --speclaw-version");
  return out;
}

function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, {
    encoding: "utf8",
    maxBuffer: 16 * 1024 * 1024,
    timeout: 180_000,
    ...opts,
  });
  return {
    code: r.status ?? (r.signal ? 128 : 1),
    out: `${r.stdout ?? ""}${r.stderr ?? ""}`,
    timedOut: r.error?.code === "ETIMEDOUT",
  };
}

function must(cmd, args, opts) {
  const r = run(cmd, args, opts);
  if (r.code !== 0) throw new Error(`${cmd} ${args.join(" ")} failed (${r.code}): ${r.out}`);
  return r;
}

/** A clean env for a child: no parent Claude session can point it at the checkout. */
function childEnv(extra) {
  const env = { ...process.env, ...GIT_ID, npm_config_update_notifier: "false", ...extra };
  delete env.CLAUDE_PROJECT_DIR;
  delete env.CLAUDECODE;
  return env;
}

/** The spec `npm i` installs: a tarball path or a registry version. */
function buildSpec(opts, root) {
  if (opts.tarball) return { spec: opts.tarball, label: path.basename(opts.tarball) };
  if (opts.version)
    return { spec: `@esneiderbravo/speclaw@${opts.version}`, label: `registry ${opts.version}` };
  if (!fs.existsSync(path.join(REPO, "dist", "cli", "index.js")))
    throw new Error("no build in dist/ — run npm run build");
  const r = must("npm", ["pack", "--pack-destination", root, "--silent"], {
    cwd: REPO,
    env: childEnv(),
  });
  const file = path.join(root, r.out.trim().split("\n").pop());
  return { spec: file, label: `checkout (${path.basename(file)})` };
}

/** One repo with the build installed; each agent's fixture is a copy of it. */
function makeBase(root, spec) {
  const dir = path.join(root, "base");
  fs.mkdirSync(path.join(dir, "src"), { recursive: true });
  fs.writeFileSync(
    path.join(dir, "package.json"),
    JSON.stringify(
      { name: "probe", version: "1.0.0", private: true, scripts: { test: "node --test" } },
      null,
      2,
    ) + "\n",
  );
  fs.writeFileSync(path.join(dir, ".gitignore"), "node_modules/\n");
  fs.writeFileSync(path.join(dir, "src", "sum.js"), "export const sum = (a, b) => a + b;\n");
  must("git", ["init", "-q", "-b", "main"], { cwd: dir, env: childEnv() });
  must("npm", ["i", "-D", "--no-audit", "--no-fund", "--silent", spec], {
    cwd: dir,
    env: childEnv(),
  });
  return dir;
}

/** Probe one agent: fixture, init, sandboxed listing, trusted retry. */
function probe(id, root, base) {
  const preset = AGENTS[id];
  const bin = preset.bin();
  if (!bin) return { id, label: preset.label, status: "no-cli" };
  const dir = path.join(root, id);
  fs.cpSync(base, dir, { recursive: true, verbatimSymlinks: true });
  const real = fs.realpathSync(dir);
  const home = fs.mkdtempSync(path.join(root, `home-${id}-`));
  fs.mkdirSync(path.join(home, ".codex"));
  // XDG_CONFIG_HOME too: some CLIs (Copilot) read it before HOME.
  const sandbox = childEnv({
    HOME: home,
    CODEX_HOME: path.join(home, ".codex"),
    XDG_CONFIG_HOME: path.join(home, ".config"),
  });
  const speclaw = path.join(real, "node_modules", ".bin", "speclaw");
  must(speclaw, ["init", "--yes", "--agents", preset.initId, "--no-index"], {
    cwd: real,
    env: sandbox,
  });
  must("git", ["add", "-A"], { cwd: real, env: sandbox });
  must("git", ["commit", "-qm", "init"], { cwd: real, env: sandbox });

  const list = () => {
    const r = run(bin, preset.listArgs, { cwd: real, env: sandbox });
    return { ...parseListing(id, r.out), exit: r.code, timedOut: r.timedOut };
  };
  const first = list();
  const result = {
    id,
    label: preset.label,
    version: cliVersion(bin, sandbox),
    initId: preset.initId,
    configs: wiredConfigs(real),
  };
  if (first.found) return { ...result, status: "listed", detail: first.detail };
  if (preset.trust) {
    preset.trust(home, real);
    const second = list();
    if (second.found)
      return { ...result, status: "needs-trust", detail: second.detail, untrusted: first.detail };
  }
  return { ...result, status: "missing", detail: first.detail };
}

/** The MCP config files `init` left in the fixture, for the report. */
function wiredConfigs(dir) {
  return [".mcp.json", ".cursor/mcp.json", ".codex/mcp.json", ".codex/config.toml"].filter((f) =>
    fs.existsSync(path.join(dir, f)),
  );
}

function render(results, build) {
  const rows = results.map(
    (r) =>
      `| ${r.label} | ${r.version ?? "—"} | \`${r.initId ?? "—"}\` | ${
        r.configs?.map((c) => `\`${c}\``).join(", ") || "—"
      } | **${r.status}** | ${(r.detail ?? "").replace(/\|/g, "\\|")} |`,
  );
  return [
    `## Agent discovery — ${new Date().toISOString().slice(0, 10)}`,
    "",
    `Build: ${build} · host: ${os.platform()} ${os.release()} · node ${process.version}`,
    "",
    "| Agent | CLI version | init id | MCP config written | Status | Listing |",
    "|---|---|---|---|---|---|",
    ...rows,
    "",
  ].join("\n");
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "speclaw-discovery-")));
  let failed;
  try {
    const build = buildSpec(opts, root);
    const base = makeBase(root, build.spec);
    const results = opts.agents.map((id) => {
      process.stderr.write(`probing ${id}…\n`);
      try {
        return probe(id, root, base);
      } catch (e) {
        return { id, label: AGENTS[id].label, status: "error", detail: e.message.slice(0, 300) };
      }
    });
    failed = results.some((r) => r.status === "missing" || r.status === "error");
    const md = render(results, build.label);
    console.log(md);
    const json = JSON.stringify({ build: build.label, results }, null, 2) + "\n";
    if (opts.json) fs.writeFileSync(opts.json, json);
    if (opts.md) fs.writeFileSync(opts.md, md);
    if (opts.keep) console.error(`kept: ${root}`);
  } finally {
    if (!opts.keep) fs.rmSync(root, { recursive: true, force: true });
  }
  process.exit(failed ? 1 : 0);
}

main();
