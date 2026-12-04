# implementation

依据 GitHub Spec Kit 1.4.7 的对应阶段定制。模块归属与文档结构见 [SKILL.md](../SKILL.md)。

## speckit-implement

### Outline

Resolve the existing module spec and check scope, implementation and tasks. Do not create new scaffolding for existing project infrastructure. Use its task list, current code and canonical API/data documents to implement the authorized scope. Follow applicable project coding skills. Confirm database test isolation before writes. Mark completed tasks only after actual checks, and update the same spec with actual results. Never commit, push or publish without explicit authorization.

### Applicable upstream guidance

- **Follow TDD approach when specified**: Execute planned test-first tasks before their corresponding implementation tasks.
- **File-based coordination**: Tasks affecting the same files must run sequentially.
- **Validation checkpoints**: Verify each phase completion before proceeding.

### Completion validation
   - Verify all required tasks are completed
   - Check that implemented features match the original specification
   - Validate that tests pass and coverage meets requirements
   - Confirm the implementation follows the technical plan
