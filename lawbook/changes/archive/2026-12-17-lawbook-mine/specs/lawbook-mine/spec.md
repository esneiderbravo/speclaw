# lawbook-mine

A first spec for code that has none, drafted from the Compass index.

### Requirement: Mine a spec skeleton from the index `req~lawbook-mine~1`

Needs: impl, utest

WHEN the user runs `speclaw lawbook mine <path>`, the system SHALL read the Compass index without a model and scaffold a level-2 change whose delta spec has one requirement per top-level symbol under `<path>` that code outside it or a test references (most used first, at most 25), naming its definition and callers, and one scenario per test title that exercises it (at most five; an untested symbol gets one to write); the spec SHALL carry the placeholder marker so `lawbook sync` refuses it until it is written, and the command SHALL refuse a capability that already has a canonical spec and fail with a clear message when there is no index or nothing indexed under `<path>`.

#### Scenario: A module with outside callers and tests
- Given `src/billing/price.ts` whose `discount` is used by `src/cart.ts` and tested, and `round.ts` used only inside `src/billing`
- When `speclaw lawbook mine src/billing` runs
- Then change `mine-billing` holds a requirement for `discount` with its caller and the titles of the tests that call it, and none for `round`

#### Scenario: The draft cannot be synced unwritten
- Given a mined change
- When `speclaw lawbook sync` runs on it
- Then it refuses the placeholder delta

#### Scenario: An existing capability is not overwritten
- Given `lawbook/specs/billing/spec.md` exists
- When `speclaw lawbook mine src/billing` runs
- Then it fails and writes no change

#### Scenario: No index
- Given a project never indexed
- When `speclaw lawbook mine src/pay` runs
- Then it exits non-zero naming `speclaw index`
