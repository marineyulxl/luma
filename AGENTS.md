# 项目协作约定

- 本目录为灵脑主项目。沿用官方模板的 FastAPI、SQLModel、React/Vite、Bun 与 uv，不自动迁入旧后端或更换目录体系。
- Studio 位于 frontend/studio，包名暂为 frontend。Site 需要开发时再建 frontend/site。
- 产品规则见 docs/product/PRD.md，视觉规范见 docs/design/DESIGN.md。当前架构和启动方式见 docs/architecture/ARCHITECTURE.md 与 docs/development/DEVELOPMENT.md。
- API-TARGET.md、DATABASE-TARGET.md 是尚待实现的业务目标，不得描述成模板已实现。业务迁入时同步规格和测试。
- 开发或修改业务模块时使用 .agents/skills/luma-spec-kit/SKILL.md，按需读取其阶段参考。每个业务模块在 docs/specs 下维护唯一现行规格，包含开发范围、实现方案（含 API 接口清单）、开发任务和验收标准；模块按实际业务确定，已有模块直接更新原文件。
- 默认中文沟通，项目文档使用中文；代码标识、命令和机器识别标记保留原样。先检查现有代码，保留无关修改。评估技术方案时优先复用项目已有实现；项目内没有合适方案时，评估 GitHub 等来源的成熟开源方案，结合需求匹配度、兼容性、许可证和维护成本决定复用、改造或自研。同一主题只维护一份现行规格，文档直接表达核心内容。
- 业务规则重复时提取共享实现。一个文件承担多项容易独立变化的职责、维护时难以定位时，按业务职责拆分。行数仅作为复查信号。
- 不复制旧凭据、不直接向旧数据库应用模板迁移；执行写数据库测试前先核对目标与隔离策略。
- 验收时将已完成的功能、修复和接口行为变化同步到 `docs/CHANGELOG.md`。仅涉及格式化或注释的变更留在 Git 提交历史中。
- 未经明确要求不提交、推送或发布。完成后说明实际验证及未覆盖范围。
