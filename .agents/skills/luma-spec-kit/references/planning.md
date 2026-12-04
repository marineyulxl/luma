# planning

依据 GitHub Spec Kit 1.4.7 的对应阶段定制。模块归属与文档结构见 [SKILL.md](../SKILL.md)。

## speckit-plan

### Outline

Inspect the current module spec, relevant existing code and canonical contracts. Write the implementation plan into the same module spec's 实现方案 section, including the affected code paths, data changes, dependencies, API method/path/purpose/contract/status table, front-end interaction and meaningful validation. Record research findings only where they influence decisions. Update canonical API and database documents if the planned contract changes. Use existing stack and project structure.

### Applicable upstream guidance

### Phase 0: Outline & Research

1. **Extract unknowns from the current module implementation context**:
   - For each NEEDS CLARIFICATION → research task
   - For each dependency → best practices task
   - For each integration → patterns task

## speckit-tasks

### Outline

Generate the dependency-ordered tasks in the existing module spec's 开发任务 section. Group by independently testable user journey. Keep still-valid IDs and verified completion marks when revising; add only genuinely new work. Map each task to requirement and affected file(s); use the upstream checklist syntax below, with story/parallel labels only where useful. Include meaningful regression and acceptance validation. No separate tasks file.

### Applicable upstream guidance

### Checklist Format (REQUIRED)

Every task MUST strictly follow this format:

```text
- [ ] [TaskID] [P?] [Story?] Description with file path
```

**Format Components**:

1. **Checkbox**: New tasks start with `- [ ]` (markdown checkbox)
2. **Task ID**: Stable sequential ID (T001, T002, ...), retain existing IDs after reordering
3. **[P] marker**: Include ONLY if task is parallelizable (different files, no dependencies on incomplete tasks)
4. **[Story] label**: Optional when useful for traceability
   - Format: [US1], [US2], [US3], etc. (maps to user stories from the module spec)
   - Setup phase: NO story label
   - Foundational phase: NO story label
   - Add a story label if it helps map the task to a user journey.
   - Polish phase: NO story label
5. **Description**: Clear action with exact file path
