# hooks

Which of speclaw's agent hooks run, and how speclaw keeps them cheap and safe on the agent's
critical path.

### Requirement: Hook profiles and disabled hooks `req~hook-profiles~1`

Needs: impl, utest

WHEN speclaw installs its hooks, the system SHALL install only the hooks enabled by the profile (`standard` by default, or `minimal`) and disabled ids in `lawbook/config.yaml`, ignoring the environment; and WHEN an installed hook runs, it SHALL return without effect if that file or `SPECLAW_HOOK_PROFILE` / `SPECLAW_DISABLED_HOOKS` turn it off.

#### Scenario: The minimal profile
- Given `profile: minimal` under `hooks:` in `lawbook/config.yaml`
- When `speclaw update` installs hooks
- Then the law, ship, reindex and session hooks are installed and the documentation hint, failure nudge and coverage audit are not

#### Scenario: A hook turned off for one session
- Given `SPECLAW_DISABLED_HOOKS=stop:ship` and the ship hook still installed
- When the agent stops
- Then `speclaw ship-on-stop` prints nothing and does nothing

#### Scenario: Silencing the read nudge keeps the stop fast
- Given the `minimal` profile
- When the agent runs a passing `npm test`
- Then no nudge reaches the agent and the green run is still recorded for the stop to reuse

#### Scenario: A typo in the settings
- Given `SPECLAW_HOOK_PROFILE=minimall`
- When the hooks run
- Then every hook stays on and `speclaw doctor` warns about the unknown name

### Requirement: Law regexes are safe to run `req~law-regex-safe~1`

Needs: impl, utest

WHEN `speclaw verify` meets a `deps` or `graph` law whose `from`, `to` or `toNot` pattern has a quantified group whose body is itself quantified, or is longer than 512 characters, the system SHALL skip that law with reason `unsafe-pattern` naming the field, run every other law, and SHALL NOT invalidate the law manifest.

#### Scenario: A catastrophic pattern
- Given a `deps` law whose `from` is `^(src/+)+x` among three other laws
- When `speclaw verify` runs
- Then that law is skipped as `unsafe-pattern` (`from: nested quantifier…`) and the three others are evaluated

### Requirement: Compass context before the first edit of a file `req~first-edit-context~1`

Needs: impl, itest

WHEN the agent is about to edit an indexed file for the first time in a session and no law denies the edit, the system SHALL add to the agent's context, without a permission decision, the files that import it, its symbols other files call, and the tests that import it directly, from the Compass index; it SHALL add nothing for a later edit of the same file, a denied edit, a file nothing refers to, or when `pre:edit-context` is off.

#### Scenario: A shared module
- Given `src/price.ts` is imported by `src/cart.ts` and `src/orders.ts` and by `test/price.test.ts`
- When the agent first edits `src/price.ts`
- Then its context lists both importers, `discount` with its caller count, and the test, and the edit proceeds under the agent's own permission flow

#### Scenario: The second edit of the same file
- Given the agent already got the context for `src/price.ts` in this session
- When it edits `src/price.ts` again
- Then nothing is added

#### Scenario: A denied edit
- Given a `bloqueo` law forbids editing `src/price.ts`
- When the agent tries to edit it
- Then the edit is denied and no context is added
