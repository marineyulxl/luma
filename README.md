# 灵脑（Luma）

灵脑致力于构建一个由个人掌控的长期记忆与认知系统。把散落在笔记与 AI 对话中的想法、依据和决定留下来，隔一段时间再回看，能知道自己为什么这样想、还有什么没想清楚。换一个 AI，也能带着自己选定的背景继续。

目前已具备私人笔记和目录管理能力。下一步先用真实对话验证如何延续思考、回顾判断变化和跨 AI 传递背景。详见[产品定位](docs/product/PRD.md#产品定位)与[首轮产品验证](docs/product/PRD.md#首轮产品验证)。

## 当前状态

| 内容 | 当前情况 |
| --- | --- |
| 账号 | 账号密码登录、会话刷新和退出、账户设置及管理员管理已接入。公开注册关闭，兼容旧邮箱账号 |
| Studio | 可新建、自动保存和重新打开笔记。默认入口恢复上次打开的笔记或目录，首次进入显示「全部记录」。「知识库」支持多级文件夹、跨层移动与排序 |
| 编辑器 | 支持 Tiptap 富文本、表格、结构化粘贴、正文图片、待办、折叠、提示框、目录和笔记链接，详见[笔记规格](docs/specs/content.md) |
| 后端 | 账号、笔记、文件夹、私有图片附件接口已接入统一认证。其余目标接口按模块实现，详见[当前 API](docs/architecture/API.md) |
| 笔记管理 | 标题及正文搜索、彩色标签与筛选、历史版本预览和恢复、Markdown 批量与目录导入、单篇导出 |
| 浏览器插件 | [Chrome 安装与首次收藏指南](frontend/extension/public/INSTALL.md) · [从源码构建](docs/development/DEVELOPMENT.md#浏览器插件本地试用)。可勾选已加载的网页对话并收藏到 Studio，真实平台兼容性待验证 |
| 后续能力 | 思考脉络、长期记忆、跨 AI 授权、独立附件、完整备份和 Site 仍待实现 |

[Studio 静态原型](prototypes/studio/index.html) 保留历史设计。正式产品规则以 [PRD](docs/product/PRD.md) 为准，当前实现与验收范围见模块规格。

## 技术栈

项目以 [FastAPI 官方全栈模板](https://github.com/fastapi/full-stack-fastapi-template) 为基础。

- Studio：React、TypeScript、Vite、Tailwind CSS、shadcn/ui、TanStack Router / Query。
- 后端：FastAPI、SQLModel、Pydantic、PostgreSQL、psycopg、Alembic。
- 工具：Bun 管理前端依赖，uv 管理 Python 工作区，Ruff / Biome 检查代码，pytest / Playwright 测试，Docker Compose 部署。

## 工程目录

```text
frontend/extension/        WXT 浏览器插件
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

Studio：<http://localhost:5173>；接口文档：<http://localhost:8000/docs>。首次管理员使用 `.env` 中的 `FIRST_SUPERUSER` 和 `FIRST_SUPERUSER_PASSWORD` 登录，其他账号由管理员创建。邮件恢复接口的本地调试见开发说明。

生产构建在根目录运行 `bun run --filter frontend build`。后端与 Studio 测试使用独立的 `luma_test` 数据库，本地每次运行都创建并清理专属临时 schema。完整步骤见[开发指南](docs/development/DEVELOPMENT.md)。

## 文档入口

首次接手或新开开发会话时，先读 [AGENTS.md](AGENTS.md)，再按任务进入对应模块规格。近期已经交付的变化见 [变更记录](docs/CHANGELOG.md)。

| 内容 | 文档 |
| --- | --- |
| 安装插件、连接账号、收藏对话与排查问题 | [灵脑浏览器插件使用指南](frontend/extension/public/INSTALL.md) |
| 功能范围、规则与验收要求 | [产品需求](docs/product/PRD.md) |
| 颜色、排版、布局和组件 | [设计规范](docs/design/DESIGN.md) |
| 当前工程与技术组织 | [系统设计](docs/architecture/ARCHITECTURE.md) |
| 前端架构案例 | [Dify 为什么从 Next.js 迁到 Vite](docs/architecture/DIFY-VITE.md) |
| 当前表结构 / 待迁入的业务表结构 | [数据库设计](docs/architecture/DATABASE-DESIGN.md) / [业务目标](docs/architecture/DATABASE-TARGET.md) |
| 当前接口 / 待实现的业务契约 | [API](docs/architecture/API.md) / [业务目标](docs/architecture/API-TARGET.md) |
| 环境、运行与构建 | [开发指南](docs/development/DEVELOPMENT.md) |
| 测试范围与验证结果 | [测试与验收](docs/development/TESTING.md) |
| 当前模块行为和验收 | [笔记](docs/specs/content.md) / [目录](docs/specs/organization.md) / [账号](docs/specs/accounts.md) |
| 容器部署 | [Docker Compose 部署](deployment-docker-compose.md) |
| 模板历史版本变化 | [发布说明](release-notes.md) |
| 关键问题与文档变更 | [Q&A](docs/QA.md) / [变更记录](docs/CHANGELOG.md) |

`*-TARGET.md` 保留完整业务规格，不代表所有接口已经实现。业务模型已并入模板 SQLModel 和迁移链；入口、配置、账号、迁移和测试均只维护一套。旧账号与业务数据没有搬迁，业务接口实现范围见 API 文档。

发布说明保留上游模板的版本历史，正文已翻译为中文；`Release Notes`、`Latest Changes` 及分类标题是发布工具识别标记，保留英文。该历史不代表灵脑已实现相应功能。
