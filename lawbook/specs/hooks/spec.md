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
