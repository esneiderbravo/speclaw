import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { tmpRepo, write } from "../helpers/env.js";
import { pinnedVersion, shadowingInstall } from "../../src/shared/npx-resolve.js";

const pkg = (v: string) => JSON.stringify({ name: "@esneiderbravo/speclaw", version: v });

// Covers: req~npx-resolution~1
test("pinnedVersion reads the version a stock entry pins", () => {
  assert.equal(pinnedVersion(["-y", "@esneiderbravo/speclaw@2.1.11", "mcp"]), "2.1.11");
  assert.equal(pinnedVersion(["-y", "@esneiderbravo/speclaw", "mcp"]), null, "unpinned");
  assert.equal(pinnedVersion(["/opt/cli.js", "mcp"]), null);
  assert.equal(pinnedVersion(undefined), null);
  assert.equal(pinnedVersion(["-y", "@esneiderbravo/speclaw@2.1.11garbage", "mcp"]), null);
  assert.equal(pinnedVersion(["-y", "@esneiderbravo/speclaw@2.2.0-rc.1", "mcp"]), "2.2.0-rc.1");
});

// Covers: req~npx-resolution~1
test("shadowingInstall finds an installed speclaw above the project with another version", (t) => {
  const home = tmpRepo(t);
  const project = path.join(home, "Projects", "app");
  write(project, "package.json", "{}");
  assert.equal(shadowingInstall(project, "2.1.11"), null);
  write(home, "node_modules/@esneiderbravo/speclaw/package.json", "{}");
  assert.equal(shadowingInstall(project, "2.1.11"), null, "no version: not a candidate");
  write(home, "node_modules/@esneiderbravo/speclaw/package.json", pkg("2.0.13"));
  assert.deepEqual(shadowingInstall(project, "2.1.11"), { dir: home, version: "2.0.13" });
  // The pinned version installed in the project itself wins: nothing to report.
  write(project, "node_modules/@esneiderbravo/speclaw/package.json", pkg("2.1.11"));
  assert.equal(shadowingInstall(project, "2.1.11"), null);
});
