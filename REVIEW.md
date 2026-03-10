# QA Review Rules (NewsIntel API)

## Always check
- Any new or changed API route has behavior-level tests for:
  - happy path
  - validation/error path
- Any scheduler/background/worker change has deterministic tests for edge cases.
- Changes touching parsing/extraction include regression tests for known failure modes.

## For feature PRs
- If feature behavior changed and coverage is missing, add tests before merge.
- Prefer integration-style assertions at API boundary over internal implementation assertions.

## Skip
- Formatting-only changes with no runtime impact.
- Generated artifacts if they are committed by tooling and unchanged logically.

## Manual QA autofix trigger
When QA guard reports concrete gaps and you want automatic remediation on the PR branch, comment:

`/qa-fix`

Optional:

`/qa-fix focus on missing error-path tests for briefing route`

## QA Guard Smoke
- This line exists only to validate the QA Guardian workflow trigger after setup merge.
