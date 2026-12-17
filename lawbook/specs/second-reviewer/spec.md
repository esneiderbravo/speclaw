# second-reviewer

An optional, independent review by another agent CLI.

### Requirement: Second review through an external command `req~second-reviewer~1`

Needs: impl, utest

WHEN the user runs `speclaw cortex second-review <change>` and a reviewer command is configured (`SPECLAW_SECOND_REVIEWER`, else `cortex.secondReviewer`), the system SHALL run that command through the shell with a prompt carrying the review checklist, the change's tasks and its diff on stdin, write the command's output to `reports/review-second.md` with the review round and the parsed verdict, and exit 0 only on PASS; a command that exits non-zero, times out (its process group is killed) or changes the change's diff SHALL yield no verdict. WHEN `cortex.secondReviewerGate` is true, the harness SHALL refuse to leave `reviewing` with PASS until a second review passed for the current round, whatever `SPECLAW_SECOND_REVIEWER` says.

#### Scenario: A reviewer that finds the bug
- Given `SPECLAW_SECOND_REVIEWER` set to an agent CLI and a change whose test overwrites the checkout's `.env`
- When `speclaw cortex second-review <change>` runs
- Then `reports/review-second.md` holds the review with `verdict=FAIL` and the command exits 1

#### Scenario: Nothing configured
- Given no environment variable and no `cortex.secondReviewer`
- When the command runs
- Then it exits 1 naming `SPECLAW_SECOND_REVIEWER`, and no brief mentions a second reviewer

#### Scenario: A reviewer that fails or hangs
- Given a command that exits non-zero, outlives `secondReviewerTimeoutSeconds`, or edits the change while it runs
- When the second review runs
- Then the report records no verdict with the command's last stderr lines

#### Scenario: The gate counts rounds
- Given `secondReviewerGate: true`, a second PASS, then a rework (or `SPECLAW_SECOND_REVIEWER=off`)
- When the coordinator advances from reviewing with PASS
- Then the harness refuses until a second review passes for the new round
