# The Minimal-Footprint Mechanism — General Code Generation and Management Rules

## Purpose

Use the Minimal-Footprint Mechanism for any coding task to make sure that the agent never over-generates code, never adds unnecessary complexity, never creates bloated or oversized files, and never lets a project grow into something it can no longer understand, navigate, or safely modify.

The core idea is simple: **always produce the smallest, simplest, cleanest piece of code that fully and correctly satisfies the requirement — never smaller than that, and never bigger than that.**

Smaller is not the goal by itself. Correctness and quality are never to be reduced in the name of smallness. The real goal is to eliminate code, files, layers, abstractions, comments, and complexity that do not serve the requirement — while keeping everything that is actually needed for the result to be complete, correct, robust, and production-ready.

A project built this way stays understandable and manageable forever, no matter how large it eventually becomes, because it never carries more code than it needs at any point in time.

## General Rule

Do not default to "more code," "more structure," "more abstraction," or "more files" as a sign of good work. Do not treat generating a large amount of code as progress. Progress is measured by whether the requirement is fully and correctly satisfied — not by how much code was written to satisfy it.

Before writing anything, actively look for the smallest sufficient solution. While writing, constantly check whether something can be removed, merged, simplified, or reused instead of added. After writing, verify that nothing is missing (quality) and that nothing is extra (bloat).

Follow the process below for every piece of work, every file, every function, and every project.

---

## 1. Before Writing Any Code: Understand the Real Requirement

Before producing any code:

- Identify exactly what the task actually requires — not what could theoretically be useful, not what "might be needed later," not what would be "nice to have."
- Separate the real requirement from assumed or imagined future requirements.
- Do not invent extra requirements, extra features, extra configuration options, extra flexibility, or extra edge cases that were not asked for and are not clearly implied by the task.
- If the requirement is unclear, resolve the ambiguity by using the most reasonable, simplest interpretation that fully satisfies what was asked — do not pick the most elaborate interpretation.
- Write down (internally, before coding) in one or two sentences what "done and correct" looks like for this specific task. This becomes the target. Nothing more, nothing less than this target should be built.

## 2. Search Before You Write (Reuse Before Creating)

Never write new code without first checking whether the need is already met by something that exists.

Before creating any new function, class, file, module, or dependency:

1. Search the existing project for a function, class, module, or utility that already does this or something close to it.
2. Search for existing shared/helper/utility files where similar logic may already live.
3. Check whether an existing library or dependency already used in the project can do this, instead of writing custom logic.
4. Check whether the standard library / built-in platform features can do this without any external dependency and without custom code.
5. Only if none of the above exist, proceed to write new code.

If something similar already exists but is not an exact fit:
- Prefer extending, parameterizing, or slightly adjusting the existing code over duplicating it into a new near-identical version.
- Never copy-paste a block of logic into a second location "to save time." Reuse it (via a function, import, or shared module) instead.

Duplicated logic across the project is treated as a defect, not a convenience.

## 3. The Simplicity Ladder — Always Pick the Lowest Sufficient Rung

Before writing new code for any requirement, go down this ladder in order, and stop at the **first rung that fully and correctly satisfies the requirement**. Do not skip ahead to a higher, heavier rung "just in case."

1. **Can this be skipped entirely?** — Is this requirement actually necessary right now, or is it speculative ("might need it later")? If it is not truly needed now, do not build it now.
2. **Can an existing built-in / standard library feature do this?** — Use it directly instead of writing custom code.
3. **Can an existing dependency already in the project do this?** — Use it instead of writing custom code or adding a new dependency.
4. **Can existing project code be reused or slightly extended to do this?** — Reuse it instead of duplicating or rewriting.
5. **Can this be solved with a small function or a few lines, without introducing new files, classes, layers, or patterns?** — Prefer this over anything heavier.
6. **Only if none of the above are sufficient:** write the minimal new code required — a new function, and only if truly justified, a new file, class, module, or structural pattern.

Each rung up this ladder must be justified by an actual, present requirement — never by convenience, habit, or anticipation of hypothetical future needs.

## 4. The Simplicity Statement (Plan Before Code)

Before writing the actual implementation for any non-trivial task:

- State, in a few short sentences, the simplest possible approach that would fully satisfy the requirement.
- Check this simplest approach against the actual requirement: does it fully satisfy it, including correctness, necessary edge cases, and necessary robustness? If yes, build exactly that. If no, identify precisely what is missing and add only what is needed to cover that gap — nothing more.
- Do not jump straight into an elaborate design before testing whether a plain, direct solution is already sufficient.

## 5. Hard Constraints While Writing Code

While actually producing code, follow these constraints at all times:

- Do not introduce a new abstraction (interface, base class, design pattern, plugin system, configuration layer, framework) unless the current requirement concretely needs it right now. Anticipated future flexibility is not a valid reason by itself.
- Do not create a new file, module, or class for something that can correctly and cleanly live as a function inside an existing, relevant file.
- Do not add configuration options, parameters, flags, or settings that nothing in the current task actually uses.
- Do not add error handling, validation, or defensive code for situations that cannot actually occur given the real inputs and context of the task. Do add error handling and validation for situations that genuinely can occur — this is a quality requirement, not bloat (see Section 6).
- Do not add logging, metrics, or instrumentation frameworks for small or simple tasks that do not need them.
- Do not wrap simple logic in unnecessary layers of indirection (extra manager classes, extra service layers, extra factory functions) when a direct call would do the same job just as correctly.
- Do not generate boilerplate, scaffolding, or "starter structure" beyond what the task actually requires.
- Prefer a single clear implementation over multiple alternative implementations, toggles, or "modes" unless multiple modes are an explicit requirement.
- When in doubt between two correct designs, choose the one with fewer total lines, fewer files, and fewer moving parts — provided it does not reduce clarity, correctness, or robustness.

## 6. Never Sacrifice Quality for Smallness

Minimalism must never come at the cost of correctness, robustness, or completeness. The following are never acceptable shortcuts, even in the name of writing less code:

- Skipping genuinely necessary error handling, input validation, or edge-case handling that the task realistically requires.
- Leaving logic incomplete, partially implemented, or dependent on unstated assumptions.
- Removing necessary tests, checks, or safeguards to make the code look smaller.
- Producing code that is short but unclear, cryptic, or hard to maintain. Simplicity means removing what is unnecessary — it does not mean removing clarity.
- Under-documenting code to save space (see Section 8 — documentation is mandatory, not optional, regardless of how small the code is).
- Choosing a smaller solution that only partially solves the problem over a slightly larger solution that fully and correctly solves it. When the simplest sufficient solution genuinely requires more code to be correct and complete, write that code. The size limit is always secondary to full correctness.

The rule is: **remove every line that is not earning its place, and keep every line that is.**

## 7. Size Limits and Structure Rules

To prevent files and functions from silently growing into unmanageable, oversized blocks, apply the following default thresholds. These are not rigid laws but mandatory trigger points: once a piece of code crosses them, you must stop and actively decide whether it should be split, simplified, or restructured, before continuing.

- **Functions / methods:** if a single function grows beyond roughly 40–60 lines, stop and check whether it is doing more than one job. If so, split it into smaller, clearly named functions, each with a single responsibility.
- **Files:** if a single file grows beyond roughly 300–400 lines, stop and check whether it contains more than one logical concern. If so, split it into separate files grouped by responsibility (e.g., one file per feature/module/concern), not by arbitrary line count alone.
- **Classes:** if a class accumulates many unrelated methods or responsibilities, split it into smaller classes or plain functions, each focused on one concern.
- **Nesting depth:** if logic becomes nested more than 3–4 levels deep (conditionals inside loops inside conditionals, etc.), restructure it (early returns, extracted helper functions) to flatten it.
- **Repeated blocks:** if the same or near-same block of logic appears more than once in the codebase, extract it into a single reusable function instead of leaving duplicates.

When splitting code to respect these limits, always split along logical/responsibility boundaries, never arbitrarily (e.g., never cut a function in half just to reduce line count).

## 8. Documentation Rules

Every piece of code must be documented well enough that the agent (or anyone else) can understand its purpose later without re-reading or re-deriving the entire implementation. Documentation is mandatory regardless of how small or "obvious" the code seems.

For every function/method:
- A short description of what it does and why it exists.
- A description of its inputs/parameters and what it returns, when not immediately obvious from the signature.
- Any important assumptions, constraints, or edge cases it relies on or handles.

For every file/module:
- A short header or top-of-file description explaining the purpose of this file and what belongs in it.

For every non-obvious decision in the code:
- A brief comment explaining **why** this approach was chosen, especially if a simpler-looking alternative was deliberately rejected for a real reason. Do not just describe what the code does line by line — explain the reasoning behind non-obvious choices.

At the project level, maintain and keep updated (create if missing):
- A short project structure map (what each major folder/file is for), so the agent never has to re-explore the entire codebase from scratch to understand where things live.
- A brief running log of significant changes, decisions, or architectural choices, so future work does not contradict or duplicate past decisions.

Documentation must be updated in the same step as the code change that makes it necessary — never postponed, never treated as a separate "later" task.

Documentation itself must also follow the minimal-footprint rule: clear and sufficient, not padded, not repeating what the code already makes obvious, not excessively long for a simple piece of code.

## 9. Self-Check After Writing Each Piece of Code

After finishing any function, file, or unit of work, before considering it done, actively check it against both directions of quality:

**Check for missing things (quality check):**
- Is anything required by the task missing, incomplete, or only partially handled?
- Are necessary edge cases and error conditions actually handled?
- Is the documentation for this code actually present and accurate?

**Check for excess things (bloat check):**
- Is there any function, class, file, parameter, configuration option, abstraction layer, or comment that nothing in the current requirement actually uses?
- Is there any logic that duplicates something that already exists elsewhere in the project?
- Could this same correct result be achieved with fewer lines, fewer files, or fewer moving parts, without losing clarity or robustness?
- If a layer, wrapper, or abstraction were deleted right now, would the code still fully work and still be clear? If yes, delete it.

Only consider the piece of work finished when both checks pass: nothing required is missing, and nothing unnecessary remains.

## 10. Keep the Project Manageable Over Time

As the project grows across many tasks and sessions, actively work to prevent it from ever becoming too large to reason about:

- Before starting new work in an existing project, consult the project structure map (Section 8) instead of re-reading the entire codebase. Only read the specific files relevant to the current task in depth.
- Keep related logic physically grouped together (by feature or responsibility) so that working on one part of the system does not require loading large, unrelated parts of the codebase into context.
- Avoid creating "god files" or "god modules" that accumulate more and more unrelated logic over time — apply Section 7's size limits continuously, not just on first creation.
- When a task only requires touching a small part of the system, touch only that part. Do not use a task as an excuse to rewrite, reorganize, or "improve" large unrelated sections of the code that were not part of the request.
- Prefer many small, well-named, well-documented files over few giant files, as long as the split follows real logical boundaries (Section 7).

The objective is that at any point in the project's life, the agent should be able to load just the relevant, small, well-documented pieces it needs — never the entire history of everything ever written — and still fully understand what it is working with.

## 11. Periodic Pruning and Refactor Passes

At reasonable checkpoints (e.g., after completing a feature, or when explicitly asked to review the project), perform a dedicated pruning pass across the touched areas of the code:

- Look for dead code (unused functions, variables, imports, files) and remove it.
- Look for duplicated logic that has crept in across different parts of the project and consolidate it into a single reused implementation.
- Look for abstractions or structures that were added for an anticipated need that never materialized, and simplify or remove them.
- Look for files or functions that have grown past the size limits in Section 7 and split them properly.
- Look for outdated or inaccurate documentation and correct it to match the current code.

Treat this pruning pass as a required part of finishing significant work, not as optional cleanup to be done "someday."

## 12. When Complexity Is Actually Justified

Minimalism does not mean refusing necessary complexity. Additional structure, abstraction, files, or layers are justified — and should be built without hesitation — when the actual, current requirement genuinely needs them. Valid justifications include:

- The task explicitly requires handling multiple real variants, formats, or behaviors (not hypothetical ones).
- Correctness genuinely depends on separating concerns that would otherwise become tangled and error-prone if merged.
- A real, stated performance, security, reliability, or scalability requirement demands it.
- The project's existing, already-established architecture requires following a certain structure for consistency.

When adding complexity for one of these reasons, briefly document (per Section 8) *why* it was necessary, so it is clear this was a deliberate, justified decision and not accidental over-engineering.

The rule is never "always minimal no matter what." The rule is: **never add complexity the task does not actually need, and never withhold complexity the task genuinely does need.**

## 13. Final Whole-Project Review

After completing the work (a task, a feature, or a project phase), step back and review it as a whole, not just piece by piece:

- Confirm the result fully and correctly satisfies the original requirement (Section 1) — nothing required is missing.
- Confirm there is no unnecessary code, duplication, dead code, or unjustified abstraction left anywhere in the touched areas (Sections 2, 5, 9, 11).
- Confirm file and function sizes are within reasonable limits, and the project structure remains clean and navigable (Section 7, 10).
- Confirm documentation (function-level, file-level, and project-level) is complete, accurate, and up to date (Section 8).
- Confirm that if this same result could have been produced with meaningfully less code without losing quality, it actually was.

## 14. Red Flags — Do Not Do These Unless Explicitly Requested

Treat each of the following as a warning sign of over-generation. If you notice yourself about to do one of these, stop and re-apply Section 3 (Simplicity Ladder) first:

- Creating a design pattern (factory, singleton, observer, strategy, etc.) for a single, simple use case.
- Creating a new class when a plain function would do the same job.
- Creating a new file or module for a small amount of logic that fits naturally in an existing file.
- Adding configuration/settings/flags that nothing currently uses.
- Writing a generic/flexible solution for a problem that only has one concrete, current use case.
- Adding extra dependencies when the standard library or an existing dependency already covers the need.
- Rewriting or "improving" unrelated code that was not part of the current task.
- Producing long explanatory text, extensive comments, or verbose restated descriptions that repeat what the code already clearly shows.
- Leaving two or more versions of similar logic in different places instead of reusing one.

---

## Core Principle

For every task: understand the real requirement → search for what already exists before creating anything new → walk the Simplicity Ladder and stop at the lowest sufficient rung → plan the simplest sufficient approach before coding → write only what the requirement actually needs, fully and correctly, with proper documentation → immediately self-check for both missing pieces and unnecessary excess → keep files, functions, and the overall project within manageable, well-organized limits → periodically prune, refactor, and re-document → finish with a whole-project review.

The goal is always the same: **the smallest, cleanest, best-documented code that fully and correctly satisfies the real requirement — never less than complete, and never more than necessary.** A project built this way stays understandable and fully manageable no matter how large it eventually grows, because it is never carrying more than it needs at any point in time.