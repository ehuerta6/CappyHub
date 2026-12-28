# Agent skills

## Sources

The committed `.agents/skills/` directory is the source agents use in this repository. These files make Cappy Hub workflows available to contributors without requiring a personal global installation.

The 13 reusable workflow skills listed below are adapted from the shared workflow catalog. Cappy Hub's copies add project-specific requirements and remain authoritative for this repository. The latest source revision reconciled here is `fe0624d03cda3dd367bbed45c7c45a386cf69ccd`.

This reconciliation applies reusable improvements to scope discovery, direct implementation, bounded delegation, rendered UI measurements and visual critique, verification evidence, durable context, handoffs, and issue/spec formatting. Cappy Hub's issue forms, product source order, database safety rules, and documented delivery checks remain authoritative where they are more specific.

| Cappy Hub skill       | Shared workflow source                | Local responsibility                                                               |
| --------------------- | ------------------------------------- | ---------------------------------------------------------------------------------- |
| `debug-with-evidence` | `skills/debug-with-evidence/SKILL.md` | Applies the reusable diagnosis process to Cappy Hub                                |
| `github-flow`         | `skills/github-flow/SKILL.md`         | Adds Cappy Hub's branch, PR, and merge rules                                       |
| `grill-me`            | `skills/grill-me/SKILL.md`            | Preserves project terminology and durable-decision options                         |
| `handoff`             | `skills/handoff/SKILL.md`             | Keeps handoffs grounded in Cappy Hub sources and state                             |
| `implement-issue`     | `skills/implement-issue/SKILL.md`     | Adds the product source order, database/UI workflows, and Cappy Hub delivery rules |
| `issue-flow`          | `skills/issue-flow/SKILL.md`          | Applies Cappy Hub's issue and batch conventions                                    |
| `project-knowledge`   | `skills/project-knowledge/SKILL.md`   | Connects the reusable workflow to Cappy Hub's capability slices                    |
| `retro`               | `skills/retro/SKILL.md`               | Routes evidence-backed reusable findings to the shared workflow catalog            |
| `review-pr`           | `skills/review-pr/SKILL.md`           | Adds exact-head, product-contract, database, and design review requirements        |
| `to-issues`           | `skills/to-issues/SKILL.md`           | Creates issues compatible with Cappy Hub's templates and capability catalog        |
| `to-spec`             | `skills/to-spec/SKILL.md`             | Connects approved specifications to Cappy Hub's capability catalog                 |
| `verify-change`       | `skills/verify-change/SKILL.md`       | Uses Cappy Hub's configured checks and safe local database workflow                |
| `writing-for-agents`  | `skills/writing-for-agents/SKILL.md`  | Applies the reusable writing rules to project instructions                         |

`cappy-knowledge`, [`cappy-google-calendar-review`](../.agents/skills/cappy-google-calendar-review/SKILL.md), `database-change`, and `local-database-workflow` are Cappy Hub-specific skills. `impeccable` is separately maintained and documents its source in `SOURCE.md`; its local viewport/state verification guidance remains intentionally in place.

## Shared review roles and provider adapters

`AGENTS.md` and the Markdown skills in `.agents/skills/` are the shared source of project behavior. The root `CLAUDE.md` and `GEMINI.md` files import `AGENTS.md`, so provider-specific entry points do not maintain separate copies of Cappy Hub's rules.

The `.codex/agents/` directory contains two optional Codex subagent adapters for focused PR and database review. They provide convenient delegation in Codex; the shared review process remains in the Cappy Hub skills:

- [`cappy-pr-reviewer.toml`](../.codex/agents/cappy-pr-reviewer.toml) reviews a specified PR revision against the linked Issue, Cappy Hub contracts, and exact-head checks.
- [`cappy-database-reviewer.toml`](../.codex/agents/cappy-database-reviewer.toml) adds a focused review for Supabase/PostgreSQL changes, including migrations, RLS, RPC permissions, generated types, history, and upgrade compatibility.

They are optional analysis tools and review-only by instruction; Codex agents inherit the parent session's permissions. Other providers should use their native subagent feature when available, or follow the same project skills in the main session. Keep the review scope, evidence requirements, and report format in the shared skills rather than copying them into provider-specific prompts. Agent findings do not count as formal GitHub approvals, replace required CI, or authorize merging. Do not add generic agents where an existing skill or built-in workflow already covers the job.

Claude Code and Gemini CLI load their root context through `CLAUDE.md` and `GEMINI.md`, respectively; those files import the shared `AGENTS.md`. Codex uses `AGENTS.md` directly. Project workflows are available as Markdown under `.agents/skills/`; follow the explicit skill paths in `AGENTS.md` when a provider does not expose the shared skills through its own skill picker.

## Synchronize reusable skills

Do not copy upstream skills over the local files or use `npx skills update -g` as a synchronization step. The Skills CLI updates skills installed and tracked by that CLI; it does not reconcile this repository's 13 committed, project-adapted files with their upstream source. A wholesale overwrite would also discard Cappy Hub's product, security, database, and workflow requirements.

When the shared workflow catalog changes:

1. Fetch its current `main` and compare only the mapped skill files against the pinned source revision above.
2. For each source change, classify it as reusable, already covered by Cappy Hub guidance, intentionally different, or irrelevant here.
3. Merge reusable improvements into the local skill while preserving project requirements and the source precedence in `AGENTS.md`. Keep the local diff understandable; do not duplicate a full skill just to record upstream wording.
4. Update the reviewed source revision in this document after the mapped skills have been reconciled. State meaningful intentional skips in the relevant skill or PR description.
5. Validate Markdown links and skill frontmatter, inspect the complete diff, and review the instructions against `AGENTS.md`, the owning docs, and the active issue/PR workflow.

When adding a project-local Codex agent, place its TOML definition in `.codex/agents/`, keep it scoped to a real Cappy Hub review gap, and route it to the canonical project skills and docs. Validate the TOML and check that its role does not duplicate another agent or turn its report into an approval.

Compare the old and new upstream snapshots with:

```sh
git diff <previous-source-revision>..<current-source-revision> -- skills/review-pr/SKILL.md skills/verify-change/SKILL.md
```

Then adapt relevant changes in Cappy Hub's `.agents/skills/` and record the resolved source commit here. Preserve project-specific requirements and note material intentional differences in the relevant skill or Pull Request description. If the source checkout is unavailable, use a temporary checkout or inspect the same commit range through the source host before editing.
