import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { tmpRepo } from "../helpers/env.js";
import { sampleProfile } from "../helpers/fixtures.js";
import { scaffold } from "../../src/modules/foundation/scaffold.js";
import { doctor } from "../../src/modules/foundation/doctor.js";
import { writeLawManifest } from "../../src/modules/foundation/laws.js";

// A developer's own hook overrides must not change what these tests see.
delete process.env.SPECLAW_HOOK_PROFILE;
delete process.env.SPECLAW_DISABLED_HOOKS;
// The developer's own ~/.claude.json (a user-scope speclaw, say) must not change what doctor reports here.
process.env.HOME = fs.mkdtempSync(path.join(os.tmpdir(), "speclaw-home-"));
process.on("exit", () => fs.rmSync(process.env.HOME!, { recursive: true, force: true }));

test("doctor reports an empty project with skip configuration and remediation", async (t) => {
  const root = tmpRepo(t);
  const report = await doctor(root, { offline: true });
  const cfg = report.sections.find((s) => s.id === "configuration")!;
  const nonIntegrity = cfg.checks.filter((c) => !c.id.startsWith("cfg.integrity."));
  assert.ok(nonIntegrity.every((c) => c.status === "skip"));
  assert.ok(nonIntegrity.every((c) => c.remedy?.includes("speclaw init")));
  assert.ok(cfg.checks.some((c) => c.id === "cfg.integrity.lock"));
  assert.equal(report.schemaVersion, 1);
});

test("doctor passes symlink check after scaffold", async (t) => {
  const root = tmpRepo(t);
  scaffold(root, sampleProfile(), [], ["claude"]);
  const report = await doctor(root, { offline: true });
  const byId = (id: string) => report.sections.flatMap((s) => s.checks).find((c) => c.id === id)!;

  assert.equal(byId("cfg.manifest").status, "ok");
  assert.equal(byId("cfg.symlinks").status, "ok");
  assert.equal(byId("auth.none").status, "ok");
});

test("doctor reports laws when deps/graph laws exist without an index", async (t) => {
  const root = tmpRepo(t);
  scaffold(root, sampleProfile(), [], ["claude"]);
  writeLawManifest(root, {
    version: 1,
    laws: [
      {
        id: "law~no-domain-to-infra~1",
        title: "Domain must not depend on infra",
        severity: "error",
        scope: ["src/domain/**"],
        prose: "The domain must not depend on infrastructure.",
        verification: { kind: "deps", rule: { from: "^src/domain/", to: "^src/infra/" } },
        enforcement: "gate",
        source: { file: "docs/standards/architecture.md" },
      },
    ],
  });
  const report = await doctor(root, { offline: true });
  const laws = report.sections.flatMap((s) => s.checks).find((c) => c.id === "cfg.laws")!;
  assert.equal(laws.status, "ok");
  assert.match(laws.detail ?? "", /deps\/graph/);
  const fresh = report.sections
    .flatMap((s) => s.checks)
    .find((c) => c.id === "cfg.index.freshness")!;
  assert.ok(fresh.status === "warn" || fresh.status === "skip");
});

test("doctor flags a broken symlink as error with remedy", async (t) => {
  const root = tmpRepo(t);
  scaffold(root, sampleProfile(), [], ["claude"]);
  const link = path.join(root, ".claude", "skills");
  fs.rmSync(link);
  fs.symlinkSync(path.join("..", "ai-specs", "gone"), link);

  const report = await doctor(root, { offline: true });
  const check = report.sections.flatMap((s) => s.checks).find((c) => c.id === "cfg.symlinks")!;
  assert.equal(check.status, "error");
  assert.match(check.detail ?? "", /broken/i);
  assert.equal(check.remedy, "speclaw update");
});

test("unconfigured mcp is distinguished from configured", async (t) => {
  const root = tmpRepo(t);
  scaffold(root, sampleProfile(), [], ["claude"]);
  // Remove MCP registration for claude.
  fs.rmSync(path.join(root, ".mcp.json"), { force: true });
  const report = await doctor(root, { offline: true });
  const mcp = report.sections.flatMap((s) => s.checks).find((c) => c.id === "cfg.mcp.claude");
  assert.ok(mcp);
  assert.equal(mcp!.status, "warn");
  assert.match(mcp!.detail ?? "", /not configured/i);
  assert.notEqual(mcp!.status, "error");
});

// Covers: req~codex-mcp-toml~1
test("doctor checks Codex's TOML entry and warns until the project is trusted", async (t) => {
  const root = fs.realpathSync(tmpRepo(t));
  const codexHome = tmpRepo(t);
  const saved = process.env.CODEX_HOME;
  process.env.CODEX_HOME = codexHome;
  t.after(() => {
    if (saved === undefined) delete process.env.CODEX_HOME;
    else process.env.CODEX_HOME = saved;
  });
  scaffold(root, sampleProfile(), [], ["codex"]);
  assert.ok(fs.existsSync(path.join(root, ".codex", "config.toml")));
  fs.writeFileSync(path.join(codexHome, "config.toml"), 'model = "gpt-5"\n');

  const mcpOf = async () =>
    (await doctor(root, { offline: true })).sections
      .flatMap((s) => s.checks)
      .find((c) => c.id === "cfg.mcp.codex")!;
  const untrusted = await mcpOf();
  assert.equal(untrusted.status, "warn");
  assert.match(
    untrusted.detail ?? "",
    /\.codex\/config\.toml configured, but Codex does not trust the project yet/,
  );
  assert.match(untrusted.remedy ?? "", /run `codex` here and trust it/);

  fs.appendFileSync(
    path.join(codexHome, "config.toml"),
    `\n[projects.${JSON.stringify(root)}]\ntrust_level = "trusted"\n`,
  );
  const trusted = await mcpOf();
  assert.equal(trusted.status, "ok");
  assert.match(trusted.detail ?? "", /reachable/);
});

// Covers: req~hook-profiles~1
test("doctor names the hook profile and warns when bloqueo laws lose pre:laws", async (t) => {
  const root = tmpRepo(t);
  scaffold(root, sampleProfile(), [], ["claude"]);
  const hooksOf = async () =>
    (await doctor(root, { offline: true })).sections
      .flatMap((s) => s.checks)
      .find((c) => c.id === "cfg.hooks")!;
  const std = await hooksOf();
  assert.equal(std.status, "ok");
  assert.match(std.detail ?? "", /^standard profile \(default\), 12\/12 hooks enabled$/);

  writeLawManifest(root, {
    version: 1,
    laws: [
      {
        id: "law~no-env~1",
        title: "No env",
        severity: "error",
        scope: ["**/.env"],
        prose: "never write .env",
        verification: { kind: "path" },
        enforcement: "bloqueo",
        source: { file: "LAWS.md" },
      },
    ],
  });
  const cfg = path.join(root, "lawbook", "config.yaml");
  fs.mkdirSync(path.dirname(cfg), { recursive: true });
  fs.writeFileSync(cfg, "hooks:\n  disabled: [pre:laws]\n");
  const off = await hooksOf();
  assert.equal(off.status, "warn");
  assert.match(off.detail ?? "", /off: pre:laws; bloqueo laws are not enforced/);

  // A different size, so the settings cache sees the rewrite whatever the mtime granularity.
  fs.writeFileSync(cfg, "hooks:\n  disabled: [pre-laws-typo]\n");
  const typo = await hooksOf();
  assert.equal(typo.status, "warn");
  assert.match(typo.detail ?? "", /unknown: pre-laws-typo/);
});

// Covers: req~claude-scope-shadow~1
test("doctor warns when a user-scope speclaw may run instead of the project's", async (t) => {
  const root = tmpRepo(t);
  scaffold(root, sampleProfile(), [], ["claude"]);
  const home = process.env.HOME!;
  fs.writeFileSync(
    path.join(home, ".claude.json"),
    JSON.stringify({
      mcpServers: { speclaw: { command: "npx", args: ["-y", "@esneiderbravo/speclaw", "mcp"] } },
    }),
  );
  t.after(() => fs.rmSync(path.join(home, ".claude.json"), { force: true }));
  const mcp = (await doctor(root, { offline: true })).sections
    .flatMap((s) => s.checks)
    .find((c) => c.id === "cfg.mcp.claude")!;
  assert.equal(mcp.status, "warn");
  assert.match(mcp.remedy ?? "", /claude mcp remove speclaw -s user/);
});

// Covers: req~npx-resolution~1
test("doctor checks that npx runs the pinned speclaw, and names a possible cause", async (t) => {
  const root = tmpRepo(t);
  scaffold(root, sampleProfile(), [], ["claude"]);
  const pin = JSON.parse(
    fs.readFileSync(path.join(root, ".mcp.json"), "utf8"),
  ).mcpServers.speclaw.args[1].split("@")[2] as string;
  const check = async (npxVersion: (cwd: string, spec: string) => Promise<string | null>) =>
    (await doctor(root, { offline: true, npxVersion })).sections
      .flatMap((s) => s.checks)
      .find((c) => c.id === "cfg.mcp.resolve")!;

  const ok = await check(async (_cwd, spec) => spec.split("@")[2]!);
  assert.equal(ok.status, "ok");
  assert.match(ok.detail ?? "", /as pinned/);

  // An old speclaw installed in the project itself stands in for a stray parent install.
  fs.mkdirSync(path.join(root, "node_modules", "@esneiderbravo", "speclaw"), { recursive: true });
  fs.writeFileSync(
    path.join(root, "node_modules", "@esneiderbravo", "speclaw", "package.json"),
    JSON.stringify({ name: "@esneiderbravo/speclaw", version: "2.0.13" }),
  );
  const wrong = await check(async () => "2.0.13");
  assert.equal(wrong.status, "warn");
  assert.equal(wrong.detail, `pins ${pin}, npx runs 2.0.13`);
  assert.match(
    wrong.remedy ?? "",
    /possible cause: a speclaw 2\.0\.13 installed in .*node_modules/,
  );

  const offline = await check(async () => null);
  assert.equal(offline.status, "skip");
  assert.match(offline.detail ?? "", /offline \(not in the npx cache\)/);
});
