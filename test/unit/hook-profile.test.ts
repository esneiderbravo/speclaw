import { test } from "node:test";
import assert from "node:assert/strict";
import { tmpRepo, write } from "../helpers/env.js";
import {
  HOOK_IDS,
  HOOK_PROFILES,
  hookEnabled,
  hookSettings,
  installedHookIds,
} from "../../src/modules/foundation/hook-profile.js";

// Covers: req~hook-profiles~1
test("with no settings every hook runs (standard)", (t) => {
  const root = tmpRepo(t);
  const s = hookSettings(root, {});
  assert.equal(s.profile, "standard");
  assert.equal(s.source, "default");
  assert.deepEqual([...s.enabled].sort(), [...HOOK_IDS].sort());
});

// Covers: req~hook-profiles~1
test("lawbook/config.yaml picks the profile and disables hooks", (t) => {
  const root = tmpRepo(t);
  write(
    root,
    "lawbook/config.yaml",
    'ship:\n  gates: ["npm test"]\nhooks:\n  profile: minimal # quiet\n  disabled: [post:reindex, nope]\nother:\n  x: 1\n',
  );
  const s = hookSettings(root, {});
  assert.equal(s.profile, "minimal");
  assert.equal(s.source, "config");
  assert.deepEqual(s.disabled, ["post:reindex"]);
  assert.deepEqual(s.unknown, ["nope"]);
  assert.equal(s.enabled.has("pre:laws"), true);
  assert.equal(s.enabled.has("post:reindex"), false);
  assert.equal(s.enabled.has("post:doc-hint"), false, "minimal drops advice");
  assert.ok(
    (HOOK_PROFILES.minimal as readonly string[]).every(
      (id) => id === "post:reindex" || s.enabled.has(id as never),
    ),
  );
});

// Covers: req~hook-profiles~1
test("the environment overrides the profile and adds disabled hooks", (t) => {
  const root = tmpRepo(t);
  write(root, "lawbook/config.yaml", "hooks:\n  profile: minimal\n");
  const s = hookSettings(root, {
    SPECLAW_HOOK_PROFILE: "standard",
    SPECLAW_DISABLED_HOOKS: "post:compass-nudge, stop:ship",
  });
  assert.equal(s.profile, "standard");
  assert.equal(s.source, "env");
  assert.equal(s.enabled.has("post:doc-hint"), true);
  assert.equal(s.enabled.has("post:compass-nudge"), false);
  assert.equal(s.enabled.has("stop:ship"), false);
});

// Covers: req~hook-profiles~1
test("an unknown profile name keeps every hook on instead of turning them off", (t) => {
  const root = tmpRepo(t);
  const s = hookSettings(root, { SPECLAW_HOOK_PROFILE: "minimall" });
  assert.equal(s.profile, "standard");
  assert.deepEqual(s.unknown, ["profile minimall"]);
  assert.equal(hookEnabled(root, "pre:laws", { SPECLAW_HOOK_PROFILE: "minimall" }), true);
});

// Covers: req~hook-profiles~1
test("disabled hooks may be a block list", (t) => {
  const root = tmpRepo(t);
  write(
    root,
    "lawbook/config.yaml",
    'hooks:\n  disabled:\n    - post:doc-hint\n    - "failure:test-nudge" # noisy\n  profile: standard\n',
  );
  const s = hookSettings(root, {});
  assert.deepEqual(s.disabled, ["post:doc-hint", "failure:test-nudge"]);
  assert.equal(s.profile, "standard");
});

// Covers: req~hook-profiles~1
test("what gets installed follows the config file, never the session's environment", (t) => {
  const root = tmpRepo(t);
  write(root, "lawbook/config.yaml", "hooks:\n  disabled: [post:reindex]\n");
  const saved = process.env.SPECLAW_DISABLED_HOOKS;
  process.env.SPECLAW_DISABLED_HOOKS = "stop:ship";
  t.after(() => {
    if (saved === undefined) delete process.env.SPECLAW_DISABLED_HOOKS;
    else process.env.SPECLAW_DISABLED_HOOKS = saved;
  });
  const ids = installedHookIds(root);
  assert.equal(ids.has("stop:ship"), true, "a session override is not installed");
  assert.equal(ids.has("post:reindex"), false);
});
