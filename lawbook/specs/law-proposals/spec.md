# law-proposals

Laws the project has not written down yet, read from what kept sending its changes back.

### Requirement: Draft laws from recurring review failures `req~laws-propose~1`

Needs: impl, utest

WHEN the user runs `speclaw laws propose`, the system SHALL read the rework notes of archived Cortex harnesses and the blocking findings of archived reviews, classify them into fixed defect classes without a model, and propose a draft law for every class found in at least `--min-changes` (default 2) distinct changes — with its prose, a scope from the source those changes touched, and the evidence — and SHALL NOT activate a law or edit any standard: `--write` only writes `lawbook/proposals/laws-<date>.md`, whose laws are `status: draft`.

#### Scenario: A defect class that recurs
- Given two archived changes sent back for a missing `api.md` and one for a spec contradicting the code
- When `speclaw laws propose` runs
- Then it proposes `law~api-report~1` from both changes, scoped to the source they touched, and nothing for the single spec finding

#### Scenario: A fixed blocker in a re-review
- Given a re-review whose blocking list reads "none. The api.md blocker from review 1 is fixed."
- When proposals are drawn
- Then that line is not evidence

#### Scenario: Drafts only
- Given proposals exist
- When `speclaw laws propose --write` runs
- Then `lawbook/proposals/laws-<date>.md` holds `speclaw:law` blocks with `status: draft`, each law's prose ends before its evidence, and `docs/standards/` is unchanged
