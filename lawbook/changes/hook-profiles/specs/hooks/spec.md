# hooks

Which of speclaw's agent hooks run, and how speclaw keeps them cheap and safe on the agent's
critical path.

### Requirement: Hook profiles and disabled hooks `req~hook-profiles~1`

Needs: impl, utest

WHEN speclaw installs or runs its hooks, the system SHALL honour a profile (`standard` by default, or `minimal`) and a list of disabled hook ids from `lawbook/config.yaml`, overridden by `SPECLAW_HOOK_PROFILE` and `SPECLAW_DISABLED_HOOKS`; a hook that is off SHALL NOT be installed on `init`/`update` and SHALL return without effect at runtime while still installed.

#### Scenario: The minimal profile
- Given `hooks: { profile: minimal }` in `lawbook/config.yaml`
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

WHEN a `deps` or `graph` law's `from`, `to` or `toNot` pattern has a quantified group whose body is itself quantified, or is longer than 512 characters, the system SHALL reject the law manifest with a message naming the law and the field.

#### Scenario: A catastrophic pattern
- Given a `deps` law whose `from` is `(a+)+$`
- When the law manifest is built
- Then it is rejected as a nested quantifier that can backtrack catastrophically
