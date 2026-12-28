---
name: code-review
description: "Review pull requests, code diffs, and changes for correctness, design, security, performance, style, and unnecessary complexity. Use when asked to 'review this PR,' 'review my changes,' 'check this diff,' 'review for bloat,' 'what can we delete,' 'YAGNI audit,' 'is this over-engineered,' or before merging code. Also use for pre-landing safety checks. For implementation without a review request, follow the repository's coding instructions instead."
metadata:
  version: 2.1.0
---

# Code Review

Read only the mode file appropriate for the task:

## Mode Selection

| Task | File |
|------|------|
| General PR/diff review (correctness, design, style, tests) | [pr-review.md](pr-review.md) |
| Pre-merge safety check (data safety, race conditions, trust boundaries) | [pre-landing.md](pre-landing.md) |
| About to ship/merge and want a final check | [pre-landing.md](pre-landing.md) |
| Simplicity, bloat, deletion, YAGNI, or over-engineering audit | [simplicity-review.md](simplicity-review.md) |

## When to Use Which

- **pr-review**: Full review across 7 dimensions (intent, correctness, idioms, security, performance, testing, naming). Use for regular code review.
- **pre-landing**: Focused safety review for structural issues tests don't catch. Use right before merging. Terse output, critical/informational classification.
- **simplicity-review**: Focused audit for unnecessary code and complexity. Propose only behavior-preserving simplifications and retain project-required quality and testing.

All modes read project docs (CLAUDE.md, README, linter configs) before reviewing.
