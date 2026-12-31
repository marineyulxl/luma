# 大模型接入

## 开发范围

[开发路线](../development/DEVELOPMENT.md#对话与-ai-开发路线) 3.1–3.5 覆盖单轮问答、流式输出、连续追问、手写 Agent 循环和服务端模型配置。默认沿用 DeepSeek，可显式切换到 OpenAI 的 Chat Completions 接口。开发者从终端或开发环境 API 发送公开练习材料。按 [PRD 的授权规则](../product/PRD.md#个人记忆与授权)，普通问答不读取真实笔记、收藏对话或附件。3.6 增加 Studio「新对话」入口，仅供开发环境超级用户使用。对话按账号保存，刷新后可继续，重新登录可从左栏找回。首问自动作为标题。暂不提供用户密钥管理、会话重命名、搜索或删除。

3.7 点击「引用笔记」手选一篇笔记，本轮只使用预览中的正文和问题。用户确认前不请求模型。复用笔记列表和 assistant-ui 消息元数据，不将正文放入历史或交给模型自行从全库取材。

## 实现方案

从 backend 运行 `uv run --locked python -m scripts.check_model` 做单轮检查，或运行 `uv run --locked python -m scripts.chat --demo` 重放两轮练习。去掉 `--demo` 进入交互模式。原 `scripts.check_deepseek` 固定使用 DeepSeek。Studio 需先应用[对话历史迁移](../architecture/DATABASE-DESIGN.md#迁移)。

- [配置解析](../../backend/app/modules/ai/model.py)从后端配置选择供应商、模型与独立密钥，见[配置表](../development/DEVELOPMENT.md#第三阶段大模型接入与最小-agent-loop)。只在使用时校验。模型名最长 200 字符，以 ASCII 字母或数字开头，后续还允许点、下划线、冒号和连字符。地址固定，失败不切换。终端会话或一次 HTTP 请求使用同一份配置。
- [模型调用](../../backend/app/modules/ai/completions.py)使用 OpenAI Python SDK 的 Chat Completions 消息格式。DeepSeek 关闭思考模式并使用 `max_tokens`，OpenAI 使用 `max_completion_tokens`。关闭自动重试，单轮检查预算 128 Token，流式每步预算 1024 Token。两者共用消息组装、流式事件、工具循环和错误处理。

- [终端](../../backend/scripts/chat.py)与 [SSE 路由](../../backend/app/modules/ai/router.py) 共用 [chat](../../backend/app/modules/ai/agent.py)。仅成功的普通问答用于下一轮上下文。终端在进程内保留最近 6 轮，`/new` 清空，`/exit` 退出。HTTP 请求自带历史。取消时关闭流，Studio 保留中断状态和已有片段。
- [工具](../../backend/app/modules/ai/tools.py)普通问答在两条内置样例中匹配。引用笔记时，仅在[本轮预览](../../backend/app/modules/ai/notes.py)的正文内按行查找关键词。按 index 合并参数片段，按 ID 对应工具回复。每条请求只接受字段 query，去除首尾空白后 1–64 字符。命中、空数组、不可用的工具和查询错误均回填模型，原始异常不外发。工具记录限本轮。第 4 步仍要求工具时直接终止，不再执行。

| 方法 | 路径 | 用途 | 契约 | 状态 |
| --- | --- | --- | --- | --- |
| POST | `https://api.deepseek.com/chat/completions` | 第三方问答与工具选择 | [Chat Completions](https://api-docs.deepseek.com/zh-cn/api/create-chat-completion)，流式时附工具说明，按步读取增量与用量 | 实测通过 |
| POST | `https://api.openai.com/v1/chat/completions` | 可选供应商的问答与工具选择 | [Chat Completions](https://developers.openai.com/api/reference/resources/chat/subresources/completions/methods/create)，与 DeepSeek 共用流式消息协议 | 离线模拟通过 |
| GET | `/api/v1/ai/chat/threads` | 当前账号的会话列表 | [历史](../architecture/API.md#studio-对话历史) | 已验证 |
| GET | `/api/v1/ai/chat/threads/{thread_id}` | 读取消息和当前分支 | [历史](../architecture/API.md#studio-对话历史) | 已验证 |
| POST | `/api/v1/ai/chat/threads/{thread_id}/messages` | 创建首问或追加消息 | [历史](../architecture/API.md#studio-对话历史) | 已验证 |
| GET | `/api/v1/ai/chat/notes/{note_id}/preview` | 预览本轮可用正文和服务商 | [预览和确认](../architecture/API.md#开发环境的流式对话) | 已注册并核对运行时 OpenAPI |
| POST | `/api/v1/ai/chat/stream` | 开发环境超级用户发起一轮问答 | [请求限制与 SSE 事件](../architecture/API.md#开发环境的流式对话) | 已注册并核对运行时 OpenAPI |

[Studio 对话页](../../frontend/studio/src/routes/_layout/chat.tsx)使用 `@assistant-ui/react` 的消息与输入组件和 `useDataStreamRuntime`。FastAPI 直接输出 UI Message Stream，沿用现有 SSE 和取消机制。普通对话仅发送当前问题及最近六轮成功的普通问答，不自动附带当前笔记。左栏在主页和对话之间切换，窄屏共用侧栏抽屉。[切换器](../../frontend/studio/src/components/Sidebar/ChatNavigation.tsx)使用 CSS 过渡，路由提交时用浏览器视图过渡切换列表和桌面主区。保留原有笔记离开检查，遵循[减少动态效果设置](../design/DESIGN.md)。[对话区](../../frontend/studio/src/components/chat/ChatThread.tsx)在空白页居中显示标题与输入框，发送后改为底部输入。「＋」菜单可追加示例问题，保留当前草稿，不自动发送。

[引用笔记](../../frontend/studio/src/components/chat/NotePreview.tsx)沿用笔记选择器。预览展示接收方、问题和正文，确认后只提交笔记编号、版本、服务商、模型、确认标志和本次问题。流式响应开始前重新检查归属、版本和接收方。笔记作为参考资料放入用户消息，不能授予额外权限。引用轮次不自动重发，重试须重新选择并确认。

[历史适配器](../../frontend/studio/src/components/chat/messages.ts)采用 [assistant-ui 自有数据库方案](https://www.assistant-ui.com/docs/integrations/persistence/custom-adapter)的 `ThreadHistoryAdapter`。现有左栏和路由管理会话选择，[React Query](../../frontend/studio/src/components/chat/history.ts)按账号加载摘要，进入会话再读取消息。第一条提问创建会话，回答在结束、停止或失败时追加，按会话串行写入。重新生成保留旧回答，用最新分支继续。未提交的草稿与流式生成中的临时状态不持久化。刷新和重新登录不重新请求模型。

## 开发任务

- [x] AI-01 接入 DeepSeek 单轮问答，在 `backend/scripts/check_deepseek.py` 输出问题、回复和用量，补充离线测试。调用实现已在 AI-08 合并。
- [x] AI-02 使用本机密钥验证一次真实响应，不记录密钥或原始请求头。
- [x] AI-03 接入异步 SDK、终端增量输出和 FastAPI SSE，处理用量、取消与失败。
- [x] AI-04 按历史顺序构造消息，限制输入，支持清空与失败后续问。
- [x] AI-05 实现工具调用、参数校验、结果回填、步数限制和异常测试。
- [x] AI-06 用公开材料完成终端与接口验证，整理学习讲义。
- [x] AI-07 在 `backend/app/modules/ai/model.py` 解析独立的模型和密钥配置，保留 DeepSeek 默认值。
- [x] AI-08 在 `backend/app/modules/ai/completions.py` 统一单轮及流式调用，终端和 SSE 共用同一选择逻辑。
- [x] AI-09 在 `backend/tests/modules/ai/` 验证供应商切换、参数和凭据隔离、工具循环与配置错误。

- [x] AI-10 在 `backend/app/modules/ai/` 校验 assistant-ui 消息并输出标准流，保留鉴权、取消和工具边界。
- [x] AI-11 在 `frontend/studio/src/routes/_layout/chat.tsx` 接入「新对话」、会话列表、追问、停止、用量与错误反馈。
- [x] AI-12 在 `backend/tests/modules/ai/test_chat.py` 和 `frontend/studio/tests/chat.spec.ts` 验证协议、界面与异常路径。

- [x] AI-13 在 `backend/app/modules/ai/` 增加笔记预览和确认校验，限制关键词工具的读取范围。
- [x] AI-14 在 `frontend/studio/src/components/chat/` 实现选择、预览、确认或取消，隔离后续问答。
- [x] AI-15 在 `backend/tests/modules/ai/` 和 `frontend/studio/tests/chat.spec.ts` 验证权限、版本冲突、确认与历史隔离。

- [x] AI-16 新建独立会话和消息表，校验账号归属、重复请求和并发冲突。
- [x] AI-17 使用官方消息适配器恢复历史，保留左栏、引用标识、工具状态和用量。
- [x] AI-18 验证刷新、重新登录、保存重试、分支恢复和引用轮次隔离。

## 验收标准

2026-12-31 本机隔离 PostgreSQL 验证[归属、追加与迁移](../../backend/tests/modules/ai/test_history.py)。Chromium [对话用例](../../frontend/studio/tests/chat.spec.ts)验证空白会话不写库、刷新追问、重新登录恢复、停止和失败轮次不重发、引用预览正文和授权不写入保存请求、重新生成、保存及读取重试和跨标签页冲突。浏览器使用模拟 Agent，未调用真实模型，未验证其他浏览器。

3.7 取消时保留草稿且不发模型请求。跨账号、未确认、已删除或版本与模型发生变化时，均在外发前拒绝。超长正文标明截取范围。切回旧会话后，普通追问不带引用问答。左栏下方随主页和对话切换，聊天页不显示独立中栏。

2026-12-30 在 macOS 本机隔离库通过 49 项后端 AI 测试，含[预览和关键词边界](../../backend/tests/modules/ai/test_note_context.py)。Chromium 已验证两栏切换、手机抽屉、预览、取消、发送和重新进入对话。后端模拟供应商，浏览器使用模拟 Agent。未向真实模型发送笔记，未验证实机手机。

3.6 从「新对话」打开空白页，发送前可见外发说明。重复新建不串历史，可重新打开同一工作区的会话。流式回答可停止，失败、取消和断流不进入后续上下文。测试覆盖窄屏、权限、缺少配置和样例工具调用。

缺少密钥时不发请求。成功时显示回答以及输入、输出、总 Token 数，缺失时明确标注。认证、余额、限流、超时和无效回复有可读提示，失败退出码非零，错误中不回显密钥或服务端响应正文。

2026-12-30 在 Windows 本机使用真实 SDK 和模拟 HTTP 响应，[16 项离线用例](../../backend/tests/modules/ai/test_deepseek.py)通过。未配置密钥时命令按预期退出，FastAPI 可加载。Ruff、mypy、ty、依赖锁及后端 wheel 构建通过。

同日配置密钥后，运行 `uv run --locked python -m scripts.check_deepseek`，`deepseek-flash` 返回完整中文回答，命令退出码为 0。服务端报告输入 18、输出 23，合计 41 Token。只发送了固定问题。

3.2–3.4 要求先看到文本增量，再确认完成。失败和取消不得进入历史。新会话不携带旧消息。同一步多次调用须分别对应，未知工具、非法参数不得执行，重复调用不得突破上限。

2026-12-30 真实终端演示通过，模型依据上一轮活动名查询到青竹书屋和松果七号。使用测试身份在进程内调用 FastAPI，真实 DeepSeek 经样例搜索返回「灯塔」「广场」两段和完成事件。非开发配置的 OpenAPI 不含该路由。[流式测试](../../backend/tests/modules/ai/test_chat.py)和单轮测试共 38 项通过，含中途断开、终端中断、异常流、工具失败、历史隔离、步数上限与权限检查。未使用真实账号登录、线上代理或私人数据。

3.5 要求原有单密钥配置继续可用。切换供应商后单轮、终端对话和 SSE 发送对应模型、鉴权和输出参数，复用同一工具逻辑。缺失配置不得发出请求，供应商拒绝请求不得改发另一家。客户端传入配置字段一律拒绝。

2026-12-30 使用原有 DeepSeek 配置重跑两轮公开演示，命中星桥读书会，返回青竹书屋和松果七号。AI 模块 48 项测试通过。使用模拟 HTTP 验证两家供应商、配置错误、跨供应商请求头隔离和工具回填。Ruff、ty、mypy 和后端 wheel 构建通过。未调用真实 OpenAI 服务。

2026-12-30 在 macOS 验证 3.6。运行时 OpenAPI 已核对 `StreamRequest` 和 `text/event-stream`。后端 AI 模块 48 项测试通过，覆盖两家供应商模拟响应、错误、权限、消息校验及断开时关闭上游流。Studio 使用本机 `luma_test` 临时 schema 和模拟 Agent，5 项[聊天用例](../../frontend/studio/tests/chat.spec.ts)通过，覆盖真实 SSE 解码、重置过渡文字、追问、停止、重试、缺少密钥、断流、六轮截断、令牌刷新、会话切换、手机抽屉和笔记离开保存。后端 Ruff、ty、mypy，Studio 类型、Biome 和生产构建通过。此轮没有调用真实供应商，也未验证线上代理、实机手机或其他浏览器。
