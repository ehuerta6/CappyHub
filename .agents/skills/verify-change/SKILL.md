---
name: verify-change
description: Verify a Cappy Hub change using configured checks and report concrete evidence without hiding failures.
---

# Verify change

Verify that a change works and is safe to deliver.

Do not assume every repository uses the same commands.

Discover the project's real validation workflow first.

## Process

### 1. Identify what changed

Determine:

- intended behavior;
- affected boundaries;
- relevant acceptance criteria;
- likely regression areas.

Use the issue, spec, and final diff as evidence.

For a changed business rule, trace the affected transition from the prior state through the action to the stored result and relevant side effects. Where permissions differ, check both allowed and denied operations for the affected roles. When updating an old expectation, retain independent guarantees such as preventing duplicate awards under concurrent requests. Target plausible failures only.

For performance claims, compare the same workload under equivalent conditions before and after the change. Report missing baselines or measurement limits.

### 2. Discover repository checks

Inspect the repository for configured validation such as:

- test scripts;
- type checking;
- linting;
- formatting;
- builds;
- integration tests;
- end-to-end tests;
- database validation;
- CI workflows.

Use project-provided commands instead of inventing replacements.

Before running checks in parallel, identify shared generated files. Sequence checks when one creates, regenerates, or removes files another consumes; parallelize independent checks when safe.

### Interpret tool outcomes

Classify a command by its output, purpose, and documented exit contract. For example, `rg` exit 1 means no matches (while exit 2 normally signals a search error); an `lsof` lookup may also return nonzero when there is no match, but can fail for other reasons. An expected no-match is not a failed check or proof that an unrelated check passed.

For an unexpected result, inspect stdout/stderr, arguments and help, response shape where relevant, and the resolved executable, version, environment, or runtime before retrying. Set a small retry budget; each retry should test a changed hypothesis or follow a meaningful asynchronous state change. Stop when retries add no information or access is unavailable, and report any remaining gap. Do not hide genuine failures with blanket `|| true` or silent fallbacks.

### 3. Run focused checks

During iteration, prefer the smallest check that exercises the changed behavior.

Examples:

- one test file;
- one package;
- one route;
- one affected subsystem.

Do not rerun the full suite after every minor edit.

### 4. Verify actual application behavior

For a change to a user-facing workflow, use the project's existing tests, HTTP checks, or other configured harness. If a project-local `verify-*` skill exists, use its documented process for affected journeys and meaningful regression paths.

Check the user action, observed result, and relevant persisted or external side effect—not merely a screenshot or direct internal state setter. Verify error paths, authorization, and data integrity where they are affected. For bug fixes, compare before/after reproduction when feasible. Keep test instances, accounts, ports, and data isolated; do not pull production data or invoke destructive external actions without authorization.

Focused agent-driven browser interaction with an already available tool is allowed against the local synthetic application when it materially improves confidence; it is ad hoc validation, not a permanent E2E suite. Do not add browser dependencies or suites, browser automation to CI/CD or deployment, or automatic persistent screenshots. Keep Preview and Production smoke checks HTTP-only and do not automate production administrative workflows. Follow `docs/local-development.md`. When interactive verification is unavailable, report that gap and use the best reliable configured test or HTTP signal.

#### Rendered UI checks

For affected layouts, use the local browser policy above and the relevant contracts in `docs/design/`. Select checks that can expose a regression in the changed surface.

1. Reproduce the state with real controls. Check adjacent CSS pixels on either side of each relevant layout transition (for example, Tasks at 1439 and 1440px with an active filter). Keep height, role, data and theme constant. Wait for content, `document.fonts.ready` and layout to settle after resizing.
2. Compare `getBoundingClientRect()` heights and aligned edges of equivalent visible controls in the same row. For bottom-aligned filters, report the largest minus smallest `bottom` in CSS pixels. Measure the Assignee wrapper, since its input excludes the border. Use `getComputedStyle()` to check the intended minimum height. Distinguish wrapped actions and permitted table scrolling from page overflow (`document.documentElement.scrollWidth > document.documentElement.clientWidth`).
3. At initial scroll, compare the first useful result or action's top and bottom with the viewport area unobstructed by fixed navigation. Record what is visible and how much scrolling the task requires. Evaluate density against the task in the independent visual pass in [impeccable](../impeccable/SKILL.md#9-verify-in-bounded-passes).

### 5. Run required completion checks

Before a meaningful PR, run `npm run lint`, `npm run format:check`, `npm run typecheck`, and `npm run build`, as required by `docs/development-workflow.md`. Run focused checks while iterating; do not repeat the full suite after every small edit. Before full `npm test`, use `local-database-workflow` to prepare the migrations-only database with `npm run db:start` and `npm run db:reset`. Never run the full database-backed suite against arbitrary or seeded local database state.

For database changes, also follow `database-change` and `local-database-workflow` for applicable migration replay, generated-type, upgrade, and seed checks. Run only additional checks that apply to the change.

If a check cannot be run:

- say which check;
- explain why;
- identify the resulting verification gap.

### 6. Inspect the final diff

Verify that the diff contains:

- only intended changes;
- no debug output;
- no accidental generated files;
- no credentials or secrets;
- no unexplained dependency additions;
- tests when behavior changed.

For documentation changes, check behavior and deployment claims against current code and accepted decisions. Distinguish dated deployment observations from current state, and validate relevant internal links and anchors when practical.

### 7. Report evidence

For real-app verification, record the journey driven, environment, tested revision, observed behavior and side effects, and sanitized evidence artifacts. Screenshots or recordings supplement explicit assertions; do not treat visual appearance alone as proof of persistence or correctness.

For rendered UI, use one compact record per distinct result. Group equivalent states.

`Context (route, role, state, theme, width × height) | Expected (contract) | Observed (measurements and visual observations) | Impact on task | Coverage (inspected, measured, skipped or unavailable, with gaps)`

Report each meaningful check and its actual result, identifying the exact
revision it evaluated. For PR verification, capture the current head SHA and
associate hosted checks with that SHA; keep local, CI, Preview, and manual
results distinct. After a rebase, new commit, or integration, refresh evidence
for the new head instead of carrying forward earlier results.

Confirm that required checks and relevant tests actually executed. A green
workflow does not cover tests or jobs marked skipped, pending, or
`action_required`. State those gaps and any fork or external authorization
needed; do not describe incomplete verification as complete.

Example:

- `npm test`: passed
- `npm run typecheck`: passed
- `npm run build`: failed because `<reason>`
- manual browser verification: not performed

Never convert an unrun check into a pass.

When claiming an experimental or validation procedure is reproducible, replay its described setup and commands from a clean starting state when feasible. State relevant prerequisites, source/ref/branch state, generated parent directories, and execution or lifecycle order needed to reproduce it. If only part was replayed or a full replay was unavailable, identify what was verified and the remaining gap; do not claim complete reproducibility. This does not require unrelated tests or expensive experiments when reproducibility is not being claimed.

## Rules

- Verification is evidence, not assumption.
- Prefer configured project commands.
- Do not bypass or disable failing checks to make the change appear complete.
- Do not hide failures.
- Automated checks passing does not prove the product requirement was implemented correctly.
- Verify both behavior and repository health.
- Do not use production data for development or testing.
- Keep sensitive authorization at a trusted server or database boundary, preserve RLS, and never expose privileged Supabase credentials to browser code.

## Completion

Verification is complete when:

- the changed behavior has a direct verification signal;
- relevant repository checks have been run;
- the final diff has been inspected;
- all results and remaining gaps are reported accurately.
