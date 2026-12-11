# 开发指南

当前采用官方模板底座。命令默认在项目根目录执行；正式应用沿用 SQLModel、模板认证和路由。业务模型已合并，所有代码使用同一套入口、配置和迁移。

## 环境与依赖

使用 Python 3.14、uv、Bun 和本机 PostgreSQL；日常开发使用本机前后端和本机 PostgreSQL，支持代码热更新；Docker 用于部署及容器验证，日常无需启动。后端从 backend 目录读取根目录 .env，不使用旧项目的环境文件。

```powershell
uv sync --all-packages --locked
bun install --frozen-lockfile
```

根目录 .env 需配置 PROJECT_NAME、SECRET_KEY、DATABASE_URL、FIRST_SUPERUSER、FIRST_SUPERUSER_PASSWORD，本地设置 FASTAPI_ENV=development。前端 frontend/studio/.env 中 VITE_API_URL 指向后端地址。

当前本机已配置 luma 数据库，连接角色为受限的 luma_app；凭据只保存在本地 .env。旧 luma_dev 已核对，23 张业务表均无数据，未作改动。以下初始化步骤用于新环境。

首次初始化前，确认 DATABASE_URL 指向已创建的模板专用空数据库，不连接旧 luma_dev 或生产库。旧业务表及 Alembic 历史与模板不同。确认目标后，在根目录执行：

```powershell
cd backend
uv run alembic upgrade head
uv run python app/initial_data.py
```

initial_data.py 根据 FIRST_SUPERUSER 和 FIRST_SUPERUSER_PASSWORD 创建首次管理员；当前不开放公开注册。

## 启动

前端在根目录运行 bun run dev。后端进入 backend，运行 uv run fastapi dev app/main.py。

前端地址通常为 http://localhost:5173，后端文档为 http://localhost:8000/docs。密码找回等功能需要 SMTP；可使用自己的邮件服务，或按根目录 development.md 启动 Mailpit 调试。

## 构建与测试

```powershell
bun run --filter frontend build
```

Studio 输出到 backend/app/frontend。后端测试只允许本地 development 配置，使用随机 luma_test_* schema 和独立连接；HTTP 的 get_db 同步覆盖为隔离连接。测试结束只删除此次创建的 schema，不删除 public 下的业务数据。邮件发送在测试中 mock。

在 backend 目录运行完整后端回归：

```powershell
uv run pytest -q
```

在 backend 目录运行 Studio 浏览器回归，自动使用独立端口和临时 PostgreSQL schema：

```powershell
uv run python -m scripts.run_studio_tests
```

前端测试说明见 frontend/studio/README.md，验证结果统一放 TESTING.md。

## 实现边界

PRD、设计与原型作为业务依据。完整业务数据库和 API 目标规格不代表模板当前已实现。生成 SDK 使用模板运行时 OpenAPI，不直接用旧规格覆盖客户端。后续实现业务路由时同步规格和测试。

## 修改接口契约

模板现有接口以运行时 OpenAPI 为准，Studio 客户端使用 scripts/generate-client.sh 生成。灵脑待实现的业务 Schema 在 app/modules，各操作由 scripts/contracts/openapi.py 和 business.py 汇总。目标契约修改后，在 backend 目录执行：

```powershell
uv run python -m scripts.export_openapi
uv run python -m scripts.export_openapi --check
uv run pytest tests/test_contract.py tests/test_model_registry.py -q
```

这组检查不连接数据库。目标契约产物位于 docs/architecture/api/openapi.json，不用它覆盖模板客户端。

## 修改数据库结构

账号使用 app/modules/accounts/models.py 中的 User。所有业务 SQLModel 按领域放在 app/modules，app/models.py 只统一导入注册，共享 SQLModel.metadata。数据库连接只用 app/core/db.py，配置只用 app/core/config.py。迁移只放 app/alembic，使用 backend/alembic.ini。

新增业务迁移 b4c8d2e6f901 接在模板 fe56fa70289e 后面，创建 20 张业务表；所有 owner_id 指向模板 user.id。已于 2026-12-01 应用到本机 luma 数据库，当前版本为 b4c8d2e6f901。旧 users、sessions、refresh_tokens 和旧迁移链不引入当前项目。旧项目及其数据保留在原位置。

模型修改后生成并人工检查迁移，检查字段、约束、索引、备注和降级逻辑。迁移和数据库测试须先核对目标及隔离；不在日常使用的数据库直接做回退验证。已发布迁移不改写。

## 编辑器与项目技能

项目 skills 保留在 .agents/skills，FastAPI 项目规则与当前模板组织保持一致。编辑器解释器使用 uv workspace 的根目录 .venv，Ruff 在保存时格式化。不要使用旧项目的虚拟环境和凭据。

做 Studio 界面时，使用 shadcn Skill 核对组件配置，先复用 `frontend/studio/src/components/ui`，按需从官方 Registry 补充组件。shadcn CLI 在 `frontend/studio` 下运行，或传入 `--cwd frontend/studio`。Apple Design Skill 用于参考布局、材质和动效，Impeccable 用于界面评审。项目视觉以 [Studio 设计规范](../design/DESIGN.md) 为准。
