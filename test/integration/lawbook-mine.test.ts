import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { tmpRepo, write } from "../helpers/env.js";
import { buildIndex } from "../../src/modules/compass/indexer.js";
import { specInit, specSync } from "../../src/modules/lawbook/engine.js";
import {
  mineIntoChange,
  mineRequirements,
  renderMinedSpec,
} from "../../src/modules/lawbook/mine.js";
import { PLACEHOLDER_DELTA_MARKER } from "../../src/modules/lawbook/scaffold-change.js";

/** billing/price.ts: discount used by cart.ts and tested; VAT only tested; round only used inside billing. */
async function shop(t: Parameters<typeof tmpRepo>[0]): Promise<string> {
  const root = tmpRepo(t);
  write(
    root,
    "src/billing/price.ts",
    [
      'import { round } from "./round.js";',
      "export function discount(x: number): number {",
      "  return round(x * 0.9);",
      "}",
      "export const VAT = 0.19;",
      "",
    ].join("\n"),
  );
  write(
    root,
    "src/billing/round.ts",
    "export function round(x: number): number {\n  return Math.round(x);\n}\n",
  );
  write(
    root,
    "src/cart.ts",
    'import { discount } from "./billing/price.js";\nexport const total = (x: number) => discount(x);\n',
  );
  write(
    root,
    "test/price.test.ts",
    [
      'import { test } from "node:test";',
      'import { discount, VAT } from "../src/billing/price.js";',
      'test("a discount takes ten percent off", () => {',
      "  discount(10);",
      "});",
      "test('VAT is \\'19%\\'', () => {",
      "  void VAT;",
      "  discount(1);",
      "});",
      "",
    ].join("\n"),
  );
  await buildIndex(root);
  return root;
}

// Covers: req~lawbook-mine~1
test("mineRequirements keeps what the rest of the project uses and names the tests that exercise it", async (t) => {
  const root = await shop(t);
  const reqs = mineRequirements(root, "src/billing/");
  const names = reqs.map((r) => r.symbol);
  assert.ok(names.includes("discount"));
  assert.ok(!names.includes("round"), "used only inside the target: not a contract");
  const discount = reqs.find((r) => r.symbol === "discount")!;
  assert.equal(names[0], "discount", "most used first");
  assert.deepEqual(discount.usedBy, ["src/cart.ts"]);
  assert.equal(discount.file, "src/billing/price.ts");
  assert.deepEqual(
    discount.scenarios.map((s) => [s.title, s.line]),
    [
      ["a discount takes ten percent off", 3],
      ["VAT is '19%'", 6],
    ],
  );
  assert.throws(() => mineRequirements(root, "src/nowhere"), /nothing indexed under src\/nowhere/);
});

// Covers: req~lawbook-mine~1
test("the mined draft is a placeholder delta: it validates as a spec but sync refuses it", async (t) => {
  const root = await shop(t);
  specInit(root);
  const r = mineIntoChange(root, "src/billing");
  assert.equal(r.change, "mine-billing");
  assert.equal(r.capability, "billing");
  assert.equal(r.specPath, "lawbook/changes/mine-billing/specs/billing/spec.md");
  const spec = fs.readFileSync(path.join(root, r.specPath), "utf8");
  assert.ok(spec.includes(PLACEHOLDER_DELTA_MARKER));
  assert.match(
    spec,
    /### Requirement: discount\n\n<!-- `discount` \(function\) at src\/billing\/price\.ts:2 — used by src\/cart\.ts -->/,
  );
  assert.match(
    spec,
    /#### Scenario: a discount takes ten percent off\n<!-- test\/price\.test\.ts:3 -->/,
  );
  assert.match(spec, /SHALL/);
  assert.throws(() => specSync(root, "mine-billing"), /placeholder/);

  // A capability that already has a canonical spec is never overwritten by a draft.
  write(root, "lawbook/specs/billing/spec.md", "# billing\n");
  assert.throws(() => mineIntoChange(root, "src/billing", { change: "again" }), /already|exists/);
  assert.ok(!fs.existsSync(path.join(root, "lawbook/changes/again")));
});

// Covers: req~lawbook-mine~1
test("an untested symbol still gets a scenario to write", () => {
  const md = renderMinedSpec("x", "src/x", [
    {
      symbol: "makeThing",
      kind: "function",
      file: "src/x/a.ts",
      line: 1,
      usedBy: ["src/y.ts"],
      scenarios: [],
    },
  ]);
  assert.match(md, /### Requirement: make thing/);
  assert.match(md, /#### Scenario: make thing — untested\n- Given …/);
});

// Covers: req~lawbook-mine~1
test("the target is an exact, case-sensitive path prefix; '.' is the whole project", async (t) => {
  const root = tmpRepo(t);
  write(root, "src/user_api/a.ts", "export function inside(): number {\n  return 1;\n}\n");
  write(root, "src/userXapi/b.ts", "export function sibling(): number {\n  return 2;\n}\n");
  write(
    root,
    "src/main.ts",
    'import { inside } from "./user_api/a.js";\nimport { sibling } from "./userXapi/b.js";\nexport const m = () => inside() + sibling();\n',
  );
  await buildIndex(root);
  assert.deepEqual(
    mineRequirements(root, "src/user_api").map((r) => r.symbol),
    ["inside"],
  );
  assert.throws(() => mineRequirements(root, "src/USER_API"), /nothing indexed/);
  // From the root nothing is "outside", so only tested symbols would count: none here.
  assert.deepEqual(mineRequirements(root, "."), []);
  specInit(root);
  assert.throws(() => mineIntoChange(root, "."), /not kebab-case — pass --capability/);
  assert.throws(
    () => mineIntoChange(root, "src/user_api", { capability: "../x" }),
    /not kebab-case/,
  );
  assert.equal(mineIntoChange(root, "src/user_api").capability, "user-api");
});
