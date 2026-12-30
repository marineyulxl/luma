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

日常开发按[测试范围](TESTING.md#测试范围)筛选相关用例。前端测试说明见 [Studio README](../../frontend/studio/README.md)，阶段性验收结果记入 [TESTING.md](TESTING.md#验收记录)。

## 浏览器插件本地试用

已有 ZIP 安装包时，直接阅读[安装与首次收藏指南](../../frontend/extension/public/INSTALL.md)。解压后也可以在 `manifest.json` 旁找到同一份 `INSTALL.md`。

**从源码构建**需要先完成上文的依赖安装并启动 Studio 和后端。确认能在 `http://localhost:5173` 登录，再从项目根目录执行以下命令。

```sh
bun run --filter luma-extension build
```

本机试用时，按照安装指南第 1 节加载 `frontend/extension/.output/chrome-mv3`，跳过解压步骤。macOS 的文件选择窗口中可按 `⌘ + Shift + G`，输入项目的绝对路径并在末尾加上 `/frontend/extension/.output/chrome-mv3`。改动后重新构建，在 Chrome 扩展程序页面重新加载插件。

需要给其他人试用时，从根目录运行 `bun run --filter luma-extension zip`。安装包位于 `frontend/extension/.output/luma-extension-<版本号>-chrome.zip`，其中包含安装指南。试用者的电脑也需要运行可登录的本地 Studio 和后端。

开发时在 `frontend/extension` 运行 `bun run check`、`bun run test`、`bun run zip`。在 `backend` 运行 `uv run python -m scripts.run_studio_tests tests/extension.spec.ts`，用临时端口构建单独的测试副本，拦截模拟聊天页面，不连接真实账号。

## 对话与 AI 开发路线

**浏览器插件已进入本地试用。** 框架选用 WXT，详见[插件功能与交互规格](../specs/extension.md)。先按 [PRD 的 T-03](../product/PRD.md#待确定事项) 验证一个 AI 网页端，从用户主动选取消息到在 Studio 里重新打开收藏，全程无需导出文件。暂不安排 AI 对话导出包导入或后台自动同步。

0.1.12 修复收藏前将排版变化误判为消息改写的问题。隔离联调验证了重读、保留勾选和补记、收藏、检索及原文改写拦截。桌面 Chrome 重载后观察到「已收藏 4 条消息」和 Studio 笔记页。下一步在真实 ChatGPT 和 Edge 验证临时授权、原页划选及长对话。

0.1.11 将侧栏与网页选择条改为中性灰阶，已在 Chromium 模拟页验证浅深色、窄屏和玻璃层去色。0.1.10 修复 0.1.8 和 0.1.9 的工具栏临时授权问题，桌面 Chrome 在真实豆包普通会话验证了图标授权、关闭与重开、连接 Studio 和读取预览，未提交收藏。测试副本预授权了模拟站点，不能代替桌面实测。

0.1.7 已接入插件原文快照和 Studio HTML 文件导入，使用 [HTML 样例](../../frontend/studio/tests/fixtures/html-study.html) 验证。0.1.6 新增静态排版采集和展示，下一步用真实学习计划页面核对清单、卡片、时长与标题。0.1.4 在用户真实页面仍漏读回复。0.1.5 增加手动划选及结构提示，下一步在该页检查自动识别与划选结果，根据脱敏结构补充回归。此前 0.1.3 已打包并通过模拟页面联调，支持选择多级文件夹和打开 `/n/<笔记 UUID>`。旧版 ZIP 使用旧目录字段和笔记地址，需要同步升级。下一步在 Chrome 重新加载插件，刷新 Studio 和 ChatGPT 并重新连接。在真实单轮对话里确认「自选消息」能分别勾选「我」和「AI」，只收藏回复到子文件夹并从 Studio 打开，再验证长聊天、分支和豆包页面。

**[对话阅读器](../specs/conversation-reader.md)已接入 Studio。** 可从笔记或搜索结果核对原话。当前插件没有写入父消息编号，下一步用真实 ChatGPT 分支样本验证可获得的父子关系，再评估跨片段导航和长对话性能。学习材料分为[后端](reader-backend.md)和[前端](reader-frontend.md)。

前两步服务于 Beta，之后接入大模型并搭建 RAG。后续按[首轮产品验证](../product/PRD.md#首轮产品验证)的结果调整。其他功能和版本验收仍按 [PRD 交付顺序](../product/PRD.md#交付顺序)执行。

| 顺序 | 模块 | 做完后能看到什么 |
| --- | --- | --- |
| 1 | 浏览器插件 | 选择当前网页对话或部分消息，预览确认后私有保存到灵脑，保留来源和角色，重复收藏去重，内容不完整时明确提示 |
| 2 | 对话阅读器 | 从笔记与对话的统一搜索结果定位到原消息，核对上下文和分支 |
| 3 | 大模型接入 | 用 LangChain 接入模型，预览获准发送的材料，观察流式响应和 Token 用量 |
| 4 | 向量化与索引 | 按消息和段落分块，用 Embedding 与 PostgreSQL 的 pgvector 建索引，验证增量更新与删除 |
| 5 | 混合检索 | 对比关键词、向量和组合检索的命中结果，按实测需要加入重排序 |
| 6 | RAG 知识问答 | 基于检索材料回答，逐条回到原文，证据不足时明确指出 |
| 7 | 智能知识提炼 | 区分用户判断、AI 建议和未决问题，预览并纠正分类建议 |
| 8 | 长期记忆 | 确认、纠正和停用记忆，保留观点的时间与适用范围 |
| 9 | Agent | 对需要多轮补查和人工确认的任务，按需用 LangGraph 编排和恢复执行 |
| 10 | 跨 AI 共享 | 先验证可编辑的背景交接，再按需通过 MCP 按范围授权和撤销访问 |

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
