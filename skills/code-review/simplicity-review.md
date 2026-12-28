# Code Review — Simplicity Review

Find unnecessary code and complexity without weakening the requested behavior or the project's engineering standards.

## Step 1: Establish the contract

1. Read the repository's `AGENTS.md`, `CLAUDE.md`, README, architecture notes, and test conventions when present.
2. Read the changed files in context, not only the diff.
3. State the behavior that must remain unchanged, including security, accessibility, compatibility, performance, and test requirements.

Repository instructions and explicit user requirements always take precedence over this review.

## Step 2: Apply the simplicity ladder

For each added or changed component, check in order:

1. Does it need to exist for the requested behavior?
2. Does the repository already contain a suitable implementation or pattern?
3. Can the language's standard library or native platform provide it clearly?
4. Can an already-approved dependency provide it without adding coupling or obscuring behavior?
5. Can the design use fewer concepts, branches, abstractions, files, or state transitions while staying explicit?

Treat this as a decision aid, not a line-count contest. A direct implementation may be longer than a clever one and still be simpler.

## Step 3: Require evidence

Flag a simplification only when all of these are true:

- Identify the concrete complexity cost: duplication, speculative flexibility, wrapper-only indirection, parallel implementations, unreachable behavior, unnecessary configuration, or avoidable state.
- Show the smaller replacement precisely enough to evaluate.
- Explain why behavior remains equivalent.
- Identify the existing tests that protect the change or the tests required before simplifying.

Do not estimate lines saved unless an actual diff establishes the number.

## Safety boundaries

Never recommend removing or weakening:

- Input validation, authorization, secret handling, or data-loss protections
- Accessibility behavior or supported compatibility requirements
- Useful error context, observability, or recovery paths
- Tests required by repository policy or covering meaningful failure modes
- Clear module boundaries merely to reduce file count
- Explicit user-requested functionality

Do not prefer an installed dependency when it is poorly suited, abandoned, unsafe, or less transparent than a small local implementation. Do not flag harmless readability-oriented structure as bloat without a concrete maintenance cost.

## Output

Start with findings, ordered by expected value:

```markdown
## Simplicity Review

### Remove or simplify now
- **[file:line] What is unnecessarily complex**
  - Replacement: concrete smaller design
  - Evidence: why behavior is preserved
  - Validation: existing or required test

### Consider with tradeoffs
- **[file:line] Candidate** — benefit versus readability, coupling, or migration cost

### Keep
- Existing complexity that is justified by requirements or project constraints
```

If there are no defensible simplifications, say `Simplicity Review: No unnecessary complexity found.` Do not manufacture findings.

This mode is read-only unless the user explicitly asks to implement the recommendations. For a complete correctness, security, performance, and testing review, use [pr-review.md](pr-review.md).
