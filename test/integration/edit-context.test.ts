import { test } from "node:test";
import assert from "node:assert/strict";
import { tmpRepo, write } from "../helpers/env.js";
import { captureTools } from "../helpers/contracts.js";
import { buildIndex } from "../../src/modules/compass/indexer.js";
import { editContext, formatEditContext } from "../../src/modules/compass/edit-context.js";
import { registerFoundation } from "../../src/modules/foundation/register.js";
import { clearEditContextSeen } from "../../src/modules/foundation/edit-context-hook.js";
import { clearLawCache } from "../../src/modules/foundation/check.js";
import { writeLawManifest, type Law } from "../../src/modules/foundation/laws.js";

// A developer's own hook overrides must not change what these tests see.
delete process.env.SPECLAW_HOOK_PROFILE;
delete process.env.SPECLAW_DISABLED_HOOKS;

/** price.ts is used by cart.ts and orders.ts and tested by test/price.test.ts; lonely.ts by nobody. */
async function shop(t: Parameters<typeof tmpRepo>[0]): Promise<string> {
  const root = tmpRepo(t);
  write(
    root,
    "src/price.ts",
    "export function discount(x: number): number {\n  return x * 0.9;\n}\nexport const VAT = 0.19;\n",
  );
  write(
    root,
    "src/cart.ts",
    'import { discount } from "./price.js";\nexport const total = (x: number) => discount(x);\n',
  );
  write(
    root,
    "src/orders.ts",
    'import { discount, VAT } from "./price.js";\nexport const bill = (x: number) => discount(x) * (1 + VAT);\n',
  );
  write(
    root,
    "test/price.test.ts",
    'import { discount } from "../src/price.js";\nexport const t = () => discount(10);\n',
  );
  write(root, "src/lonely.ts", "export const alone = 1;\n");
  await buildIndex(root);
  return root;
}

// Covers: req~first-edit-context~1
test("editContext lists a file's importers, called symbols and direct tests from the index", async (t) => {
  const root = await shop(t);
  const ctx = editContext(root, "src/price.ts")!;
  assert.deepEqual(ctx.importers.map((i) => i.file).sort(), ["src/cart.ts", "src/orders.ts"]);
  assert.equal(ctx.importerCount, 2);
  assert.equal(ctx.symbols[0]?.name, "discount");
  assert.equal(ctx.symbols[0]?.callers, 3);
  assert.deepEqual(ctx.tests, ["test/price.test.ts"]);
  const text = formatEditContext(ctx);
  assert.match(text, /^speclaw · before editing src\/price\.ts \(Compass index\):/);
  assert.match(text, /called from other files: discount \(3\)/);
  assert.match(text, /speclaw affected-tests --file src\/price\.ts/);

  assert.equal(editContext(root, "src/lonely.ts"), null, "nothing refers to it");
  assert.equal(editContext(root, "src/new-file.ts"), null, "not indexed yet");
});

// Covers: req~first-edit-context~1
test("speclaw_check adds the context to the first allowed edit of a file only", async (t) => {
  const root = await shop(t);
  clearLawCache();
  clearEditContextSeen();
  const check = captureTools(registerFoundation).get("speclaw_check")!;
  const pre = async (file: string) => {
    const res = (await check.handler({
      projectPath: root,
      event: "PreToolUse",
      toolName: "Edit",
      payload: { tool_name: "Edit", tool_input: { file_path: `${root}/${file}` } },
    })) as { content: Array<{ text: string }> };
    return JSON.parse(res.content[0]!.text) as {
      verdict: string;
      hookSpecificOutput?: {
        hookEventName: string;
        additionalContext: string;
        permissionDecision?: string;
      };
    };
  };
  const first = await pre("src/price.ts");
  assert.equal(first.verdict, "allow");
  assert.equal(first.hookSpecificOutput?.hookEventName, "PreToolUse");
  assert.match(
    first.hookSpecificOutput?.additionalContext ?? "",
    /imported by: src\/(cart|orders)\.ts/,
  );
  assert.equal(
    first.hookSpecificOutput?.permissionDecision,
    undefined,
    "never decides a permission",
  );
  assert.equal((await pre("src/price.ts")).hookSpecificOutput, undefined, "once per file");
  assert.equal((await pre("src/lonely.ts")).hookSpecificOutput, undefined);
});

// Covers: req~first-edit-context~1
test("a denied edit gets no context, and the hook can be turned off", async (t) => {
  const root = await shop(t);
  clearLawCache();
  clearEditContextSeen();
  const law: Law = {
    id: "law~frozen~1",
    title: "Frozen",
    severity: "error",
    scope: ["src/price.ts"],
    prose: "price.ts is frozen",
    verification: { kind: "path" },
    enforcement: "bloqueo",
    source: { file: "LAWS.md" },
  };
  writeLawManifest(root, { version: 1, laws: [law] });
  const check = captureTools(registerFoundation).get("speclaw_check")!;
  const pre = async (file: string) =>
    JSON.parse(
      (
        (await check.handler({
          projectPath: root,
          event: "PreToolUse",
          toolName: "Edit",
          payload: { tool_name: "Edit", tool_input: { file_path: file } },
        })) as { content: Array<{ text: string }> }
      ).content[0]!.text,
    ) as { verdict: string; hookSpecificOutput?: unknown };
  const denied = await pre("src/price.ts");
  assert.equal(denied.verdict, "deny");
  const out = denied.hookSpecificOutput as
    { permissionDecision?: string; additionalContext?: string } | undefined;
  assert.equal(out?.permissionDecision, "deny");
  assert.equal(out?.additionalContext, undefined, "no context on a denied edit");

  write(root, "lawbook/config.yaml", "hooks:\n  disabled: [pre:edit-context]\n");
  assert.equal((await pre("src/cart.ts")).hookSpecificOutput, undefined);
});

// Covers: req~first-edit-context~1
test("context stays on when pre:laws is off: the bloqueo law does not block, the facts still come", async (t) => {
  const root = await shop(t);
  clearLawCache();
  clearEditContextSeen();
  writeLawManifest(root, {
    version: 1,
    laws: [
      {
        id: "law~frozen~1",
        title: "Frozen",
        severity: "error",
        scope: ["src/price.ts"],
        prose: "price.ts is frozen",
        verification: { kind: "path" },
        enforcement: "bloqueo",
        source: { file: "LAWS.md" },
      },
    ],
  });
  write(root, "lawbook/config.yaml", "hooks:\n  disabled: [pre:laws]\n");
  const check = captureTools(registerFoundation).get("speclaw_check")!;
  const res = JSON.parse(
    (
      (await check.handler({
        projectPath: root,
        event: "PreToolUse",
        toolName: "Edit",
        payload: { tool_name: "Edit", tool_input: { file_path: "src/price.ts" } },
      })) as { content: Array<{ text: string }> }
    ).content[0]!.text,
  ) as { verdict: string; hookSpecificOutput?: { additionalContext: string } };
  assert.equal(res.verdict, "allow");
  assert.match(res.hookSpecificOutput?.additionalContext ?? "", /imported by/);
  assert.doesNotMatch(res.hookSpecificOutput?.additionalContext ?? "", /law~frozen~1/);
});
