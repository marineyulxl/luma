# review

依据 GitHub Spec Kit 1.4.7 的对应阶段定制。模块归属与文档结构见 [SKILL.md](../SKILL.md)。

## speckit-analyze

### Goal

Perform a read-only consistency review across the current module spec's four sections, PRD, API and database contracts and relevant code. Report actionable findings with evidence and severity. Do not create a report file. If asked to fix findings, update the existing source of truth and same module spec.

### Applicable upstream guidance

### 4. Detection Passes (Token-Efficient Analysis)

Focus on high-signal findings. Limit to 50 findings total; aggregate remainder in overflow summary.

#### A. Duplication Detection

- Identify near-duplicate requirements
- Mark lower-quality phrasing for consolidation

#### B. Ambiguity Detection

- Flag vague adjectives (fast, scalable, secure, intuitive, robust) lacking measurable criteria
- Flag unresolved placeholders (TODO, TKTK, ???, `<placeholder>`, etc.)

#### C. Underspecification

- Requirements with verbs but missing object or measurable outcome
- User stories missing acceptance criteria alignment
- Tasks referencing files or components not defined in module spec

#### F. Inconsistency

- Terminology drift (same concept named differently across files)
- Data entities referenced in plan but absent in spec (or vice versa)
- Task ordering contradictions (e.g., integration tasks before foundational setup tasks without dependency note)
- Conflicting requirements (e.g., one requires Next.js while other specifies Vue)

Check coverage of every in-scope requirement by tasks and acceptance criteria; check field constraints against the canonical database specification. Assign CRITICAL, HIGH, MEDIUM or LOW severity based on impact.

## speckit-checklist

### Checklist purpose

Assess the quality of the module's requirements, not the implementation. Check completeness, clarity, consistency, observable acceptance criteria and meaningful edge cases. Report gaps in chat; when authorized to fix them, update the current spec sections. No separate checklist artifact or status file.

## speckit-converge

### Goal

Compare the existing module spec, current code and canonical product/API/data requirements. Review both completed and pending tasks against observable evidence. Record unresolved actionable work in the same module's 开发任务 section if authorized. Preserve stable IDs, do not create another convergence document, and do not delete unrequested application code.

### Applicable upstream guidance

### 4. Assess the Codebase and Classify Findings

Include every existing task in the intent inventory, regardless of checkbox state or
Convergence phase: completion claims are not evidence. Verify current behavior against
the module spec and AGENTS.md; for corrective task chains, assess the resulting
behavior, not superseded implementation details. Check both unmet obligations and
implementation that contradicts, exceeds, or falls outside the stated intent.

For each item in the intent inventory, inspect the current code in scope and produce a
`Finding` only where there is a gap. Classify every finding by **gap type**:

- **`missing`**: the required work is absent from the code entirely.
- **`partial`**: the work exists but does not yet fully satisfy the requirement /
  acceptance criterion / plan decision.
- **`contradicts`**: the code does something that conflicts with stated intent or a
  AGENTS.md requirement.
- **`unrequested`**: the code contains work not called for by the module spec
  (surfaced for awareness — converge does **not** delete code, it only appends a task to
  review/justify or remove it).

Each `Finding` records: a stable id, the `source-ref` it traces to, the `gap-type`, a
severity, and a short human-readable description with the evidence (the file/area observed).

**Edge cases:**

- **Little or no code yet**: treat the entire specified scope as `missing` remaining work
  rather than failing.
- **Nothing remains**: produce zero findings and report that no gaps remain.

### 5. Assign Severity

- **CRITICAL**: violates a AGENTS.md requirement, or a `missing`/`contradicts` gap
  that blocks baseline functionality of a P1 user story.
- **HIGH**: a `missing` or `partial` gap on a core functional requirement or acceptance
  criterion.
- **MEDIUM**: a `partial` gap on a secondary requirement, or an `unrequested` addition with
  unclear justification.
