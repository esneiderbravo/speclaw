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

### Requirement: Blocking laws stop every write the agent attempts `req~bash-write-laws~1`

Needs: impl, utest

WHEN a `bloqueo` law matches a file the agent is about to write — through its edit tools or through a shell command that redirects into, copies or moves onto, edits in place, truncates or deletes that file — the system SHALL deny the call in the agent's hook schema (`permissionDecision: "deny"` with the law's citation as the reason), and SHALL NOT set any other permission decision on any call.

#### Scenario: A write through the Write tool
- Given a `bloqueo` law on `**/.env`
- When the agent calls Write on `.env`
- Then the hook result carries `permissionDecision: "deny"` and the file is not written

#### Scenario: A write through the shell
- Given the same law
- When the agent runs `echo KEY=1 > .env`, `cat > .env <<EOF … EOF` or `cd config && sed -i '' 's/a/b/' .env`
- Then the command is denied, naming the law and the file it writes

#### Scenario: Reading is not writing
- Given the same law
- When the agent runs `cat .env`, `grep KEY .env` or `cp .env .env.bak`
- Then nothing is denied

### Requirement: Where the work stands, after a compaction or a resume `req~resume-brief~1`

Needs: impl, itest

WHEN an agent session starts again after a context compaction or a resume and a change is active, the system SHALL add to the agent's context the active change, its Cortex stage, role, task count, rework count and pending verdicts when it has a harness, the human's open questions, and the artifacts its level still owes — read from `lawbook/`, without saving anything before the compaction; it SHALL add nothing with no active change or when `session:resume-brief` is off.

#### Scenario: A compacted session mid-change
- Given the branch's change `coupons` is at level 2 with a Cortex harness in `exploring`
- When the agent's context is compacted
- Then the agent's next context names `coupons`, `exploring (explorer)`, its tasks and pending verdicts, the next `cortex` `brief` call, and the level-2 artifacts still owed

#### Scenario: Nothing in flight
- Given no active change
- When a session resumes
- Then nothing is added
