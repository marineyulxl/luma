# 开发指南

Studio 开发时可设置 `VITE_DEVTOOLS=true` 并重启 Vite 来显示调试工具。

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

Studio 输出到 backend/app/frontend。本机日常开发连接 `luma`，后端和 Studio 测试共用独立数据库 `luma_test`。新环境先由本机 PostgreSQL 管理员执行一次 `createdb -O luma_app -T template0 luma_test`，按实际开发角色调整所有者。开发角色无需建库权限，测试库无需预先执行迁移。

测试入口在 development 下沿用本机 DATABASE_URL 的主机、端口和凭据，只在测试进程中将库名固定为 `luma_test`。连接失败或实际库名不符时中止。每轮使用独立的 `luma_test_<uuid>` schema 与 search_path，HTTP 的 get_db 同步覆盖，邮件发送在测试中模拟。退出时只清理本轮 schema。强制终止进程时可能在测试库留下临时 schema。

Docker 测试脚本与 CI 叠加 `compose.test.yml`，使用独立的 `luma-test` 项目及数据卷。容器内仅专用测试配置允许通过服务名 `db` 访问 `luma_test`。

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

产品规则以 [PRD](../product/PRD.md) 为准，原型只供交互参考。运行接口从 [路由汇总](../../backend/app/api/main.py) 追到实现和测试，目标规格单独校验。根目录 `bash scripts/generate-client.sh` 使用运行时 OpenAPI，末尾还会执行带自动修复的前端 lint。生成前先检查工作区，生成后复核差异。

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

业务迁移 b4c8d2e6f901 接在模板 fe56fa70289e 后面，创建 20 张业务表；所有 owner_id 指向模板 user.id。仓库随后加入会话、账号、目录和会话闲置期限迁移，笔记层级与位置版本迁移 f6c9a82db134 接在 e4b8c1d2a709 后，笔记历史与标签迁移 a91f8e32d512 接在 f6c9a82db134 后，为当前迁移链头部。已运行的数据库版本以目标库的 `uv run alembic current` 为准。旧项目数据及迁移链保留在原位置。

模型修改后生成并人工检查迁移，检查字段、约束、索引、备注和降级逻辑。迁移和数据库测试须先核对目标及隔离；不在日常使用的数据库直接做回退验证。已发布迁移不改写。

## 项目技能

从仓库根目录启动时，按 [项目约定](../../AGENTS.md) 进入 [后端](../../backend/AGENTS.md) 或 [Studio](../../frontend/studio/AGENTS.md) 约定。下表按任务选用，名称取自 `SKILL.md` 的 `name`。第三方技能仅提供相关技术参考。

| 任务 | 适用入口与边界 |
| --- | --- |
| 业务变更 | [luma-spec-kit](../../.agents/skills/luma-spec-kit/SKILL.md) 按任务读需求、计划、实施或评审。沿用现行规格格式，只读评审不写文件。 |
| FastAPI 路由、事务、契约 | `fastapi-templates` 按 [后端约定](../../backend/AGENTS.md) 适配，认证以 [账号规格](../specs/accounts.md) 为准。设计 REST 契约才参考 `api-design-principles`。 |
| 数据建模、查询诊断 | `database-schema-designer` 处理模型和约束，`supabase-postgres-best-practices` 按问题查 PostgreSQL 索引、锁或执行计划。项目使用 SQLModel 与 Alembic。 |
| 组件与性能 | `shadcn` 查组件配置或 Registry。组件组合用 `vercel-composition-patterns`，渲染和请求性能用 `vercel-react-best-practices`。直接查相关规则，长篇汇编按需读取。 |
| 视觉与交互 | `apple-design` 参考材质、手势和动效，`impeccable` 用于界面设计与评审。以 [Studio 设计规范](../design/DESIGN.md) 为准。 |
| 环境维护 | `docker-patterns` 用于容器或 Compose，`library-skills` 用于依赖附带的技能。使用根目录 uv 工作区的 `.venv`，不引入旧环境或凭据。 |

技能发现依赖包含 `SKILL.md` 的目录或有效目录链接。仅含路径文本的普通文件不会加载为技能。排查 FastAPI 或 SQLModel 技能时，先核对本机依赖与实际路径，再用 `uvx library-skills --check` 检查已管理链接。该命令不能代替核对普通文件。
