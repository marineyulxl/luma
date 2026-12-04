# requirements

依据 GitHub Spec Kit 1.4.7 的对应阶段定制。模块归属与文档结构见 [SKILL.md](../SKILL.md)。

## speckit-specify

### Execution flow

Resolve the business module and its existing docs/specs file. Create the file only if this module has no spec yet. Use the shared four-section structure. Update the development scope and acceptance criteria from the request and PRD; retain existing valid requirements. Clarify substantive uncertainty before implementation. Keep implementation and task content in the same file, even during later stages.

### Applicable upstream guidance

1. **Make informed guesses**: Use context, industry standards, and common patterns to fill gaps
2. **Document assumptions**: Record reasonable defaults in the 开发范围 section
3. **Limit clarifications**: Maximum 3 [NEEDS CLARIFICATION] markers - use only for critical decisions that:
   - Significantly impact feature scope or user experience
   - Have multiple reasonable interpretations with different implications
   - Lack any reasonable default
4. **Prioritize clarifications**: scope > security/privacy > user experience > technical details
5. **Think like a tester**: Every vague requirement should fail the "testable and unambiguous" checklist item

### Success Criteria Guidelines

Success criteria must be:

1. **Measurable**: Include specific metrics (time, percentage, count, rate)
2. **Technology-agnostic**: No mention of frameworks, languages, databases, or tools
3. **User-focused**: Describe outcomes from user/business perspective, not system internals
4. **Verifiable**: Can be tested/validated without knowing implementation details

## speckit-clarify

### Outline

Read AGENTS.md, the module spec, and applicable product/API/database documents. Identify ambiguity and gaps in scope, permissions, data semantics, user flow and observable outcomes. Ask one material unresolved question at a time. After each accepted answer, update the relevant section of the same module spec and its canonical source when the decision changes a shared contract. Do not maintain a separate clarification log.

### Applicable upstream guidance

    - Only include questions whose answers materially impact architecture, data modeling, task decomposition, test design, UX behavior, operational readiness, or compliance validation.
    - Ensure category coverage balance: attempt to cover the highest impact unresolved categories first; avoid asking two low-impact questions when a single high-impact area (e.g., security posture) is unresolved.
    - Exclude questions already answered, trivial stylistic preferences, or plan-level execution details (unless blocking correctness).
    - Favor clarifications that reduce downstream rework risk or prevent misaligned acceptance tests.
