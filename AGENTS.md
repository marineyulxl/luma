# 灵脑项目协作

默认中文沟通和写文档，保留代码标识、命令与机器标记。先查相关代码和工作区差异，保留无关修改。未经明确要求不提交、推送或发布。

## 按任务选择依据

- 现状从入口、调用方和测试取证。产品规则查 [PRD](docs/product/PRD.md)，模块边界查 [架构](docs/architecture/ARCHITECTURE.md)，命令与技能选用查 [开发指南](docs/development/DEVELOPMENT.md)。
- 按改动范围遵循 [后端](backend/AGENTS.md) 或 [Studio](frontend/studio/AGENTS.md) 约定，跨端核对两端。项目约定优先于技能中的通用示例。
- 业务开发或修复使用 [luma-spec-kit](.agents/skills/luma-spec-kit/SKILL.md)，按需读阶段参考。每个模块在 `docs/specs/` 维护唯一现行规格，含开发范围、实现方案与 API 清单、开发任务、验收标准。沿用原文件与有效编号，只读评审不落盘。
- 以注册路由和运行时 OpenAPI 确认接口。`API-TARGET.md`、`DATABASE-TARGET.md` 和 `docs/architecture/api/openapi.json` 仅描述目标，不用于生成 Studio 客户端。

## 实施与验收

- 保留官方模板的 FastAPI、SQLModel、React/Vite、Bun 和 uv，不自动迁入旧后端或更换目录体系。优先复用项目实现，否则按需求、兼容性、许可和维护成本评估成熟开源方案。提取重复业务规则，按职责而非行数拆分文件。
- 不复制旧凭据，不向旧库应用模板迁移。写库测试（含浏览器测试）前按后端约定核对目标与隔离。无法确认时继续不写库的检查。
- 针对受影响行为补测并验证。完成的功能、修复和接口行为变化同步至 [变更记录](docs/CHANGELOG.md)，纯格式和注释除外。交付时区分实际验证、历史记录与未覆盖范围。
