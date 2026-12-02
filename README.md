# 灵脑（Luma）

灵脑是个人记录与知识工作台，用于保存笔记、AI 对话、工作记录、生活经历和人生思考，通过搜索与关联找回经验、回顾长期思考。

项目以 [FastAPI 官方全栈模板](https://github.com/fastapi/full-stack-fastapi-template) 为基础，正在迁入灵脑业务。第一阶段完成记录、整理、搜索与人工关联，不接入 AI。

## 当前状态

| 内容 | 当前情况 |
| --- | --- |
| 正式应用 | 保留模板的注册、邮箱登录、用户设置、密码找回、用户管理及示例 Item 管理代码；尚未完成本机端到端验证 |
| 灵脑界面 | [Studio 静态原型](prototypes/studio/index.html) 可查看页面与交互，尚未接入正式应用与后端 |
| 产品与设计 | 需求、视觉规范、采集调研及原型已迁入 |
| 灵脑后端 | 20 张业务表已统一为 SQLModel，关联模板用户表并接入同一迁移链；22 张表已在本机 luma 建立，业务接口尚未实现 |
| 后续能力 | Site、AI、个人记忆和自动梳理尚未实现 |

原型中的演示行为不等于正式功能，产品规则以 PRD 为准。目前还不能作为完整的灵脑笔记应用使用。

## 技术栈

- Studio：React、TypeScript、Vite、Tailwind CSS、shadcn/ui、TanStack Router / Query。
- 后端：FastAPI、SQLModel、Pydantic、PostgreSQL、psycopg、Alembic。
- 工具：Bun 管理前端依赖，uv 管理 Python 工作区，Ruff / Biome 检查代码，pytest / Playwright 测试，Docker Compose 部署。

## 工程目录

```text
frontend/studio/           Studio 应用、API 客户端及 Playwright 测试
backend/app/api/           路由汇总与共享请求依赖
backend/app/core/          配置、数据库连接与认证基础
backend/app/models.py     仅注册各业务 SQLModel，不定义业务模型
backend/app/alembic/       当前数据库迁移
backend/tests/             后端测试
backend/app/modules/      按业务划分模型、校验、路由与服务
packages/react-email/     邮件模板开发包
prototypes/               静态交互原型
docs/                     产品、设计、架构与开发文档
scripts/                  工程辅助脚本
compose*.yml              容器开发与部署配置
```

Site 开发时再建立 `frontend/site/`。Studio 的生产构建输出至 `backend/app/frontend/`，由 FastAPI 托管。

## 本地开发

准备 Python 3.14、uv、Bun 和已启动的 PostgreSQL。本机开发可以直接使用 PostgreSQL，无需安装 Docker。

在项目根目录安装依赖：

```powershell
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
if (-not (Test-Path frontend/studio/.env)) { Copy-Item frontend/studio/.env.example frontend/studio/.env }
uv sync --all-packages --locked
bun install --frozen-lockfile
```

检查根目录 `.env`：配置 `PROJECT_NAME`、`SECRET_KEY`、`DATABASE_URL`、`FIRST_SUPERUSER`、`FIRST_SUPERUSER_PASSWORD`；本地设置 `FASTAPI_ENV=development`。前端连接地址在 `frontend/studio/.env` 的 `VITE_API_URL` 中。

**首次初始化使用模板专用的空数据库。不要指向旧 `luma_dev` 或已有业务数据的数据库，旧项目的迁移历史与当前项目不兼容。** 确认数据库已创建、连接目标正确后执行：

```powershell
cd backend
uv run alembic upgrade head
uv run python app/initial_data.py
uv run fastapi dev app/main.py
```

另开终端，在项目根目录启动 Studio：

```powershell
bun run dev
```

Studio：<http://localhost:5173>；接口文档：<http://localhost:8000/docs>。首次管理员使用 `.env` 中的 `FIRST_SUPERUSER` 和 `FIRST_SUPERUSER_PASSWORD` 登录，也保留自行注册入口。密码找回等邮件功能需要 SMTP 服务，本地邮件调试见开发说明。

生产构建在根目录运行 `bun run --filter frontend build`。后端测试在当前本地开发库的新建临时 schema 中运行，结束后只清理该 schema，不清理业务表。完整步骤见[开发指南](docs/development/DEVELOPMENT.md)。

## 文档入口

| 内容 | 文档 |
| --- | --- |
| 功能范围、规则与验收要求 | [产品需求](docs/product/PRD.md) |
| 颜色、排版、布局和组件 | [设计规范](docs/design/DESIGN.md) |
| 当前工程与技术组织 | [系统设计](docs/architecture/ARCHITECTURE.md) |
| 当前表结构 / 待迁入的业务表结构 | [数据库设计](docs/architecture/DATABASE-DESIGN.md) / [业务目标](docs/architecture/DATABASE-TARGET.md) |
| 当前接口 / 待实现的业务契约 | [API](docs/architecture/API.md) / [业务目标](docs/architecture/API-TARGET.md) |
| 环境、运行与构建 | [开发指南](docs/development/DEVELOPMENT.md) |
| 测试范围与验证结果 | [测试与验收](docs/development/TESTING.md) |
| 容器部署 | [Docker Compose 部署](deployment-docker-compose.md) |
| 模板历史版本变化 | [发布说明](release-notes.md) |
| 关键问题与文档变更 | [Q&A](docs/QA.md) / [变更记录](docs/CHANGELOG.md) |

`*-TARGET.md` 保留完整业务规格，不代表所有接口已经实现。业务模型已并入模板 SQLModel 和迁移链；入口、配置、账号、迁移和测试均只维护一套。旧账号与业务数据没有搬迁，业务接口实现范围见 API 文档。

发布说明保留上游模板的版本历史，正文已翻译为中文；`Release Notes`、`Latest Changes` 及分类标题是发布工具识别标记，保留英文。该历史不代表灵脑已实现相应功能。
