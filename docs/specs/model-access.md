# 大模型接入

## 开发范围

[开发路线](../development/DEVELOPMENT.md#对话与-ai-开发路线) 3.1–3.4 覆盖 DeepSeek 单轮问答、流式输出、连续追问和手写 Agent 循环。开发者从终端或开发环境 API 发送公开练习材料。按 [PRD 的授权规则](../product/PRD.md#个人记忆与授权)，不读取真实笔记、收藏对话或附件。暂不提供 Studio 入口、供应商切换、用户密钥管理和持久化。

## 实现方案

从 backend 运行 `uv run --locked python -m scripts.check_deepseek` 做单轮检查，或运行 `uv run --locked python -m scripts.chat --demo` 重放两轮练习。去掉 `--demo` 进入交互模式。后端从环境变量或根目录 .env 读取可选的 `DEEPSEEK_API_KEY`。参照 [DeepSeek 官方示例](https://api-docs.deepseek.com/zh-cn/)使用 OpenAI Python SDK。关闭思考模式与自动重试，单轮检查最多输出 128 Token，流式调用每步最多输出 1024 Token。无数据库变更。

- [终端](../../backend/scripts/chat.py)与 [SSE 路由](../../backend/app/modules/ai/router.py) 共用 [chat](../../backend/app/modules/ai/agent.py)。仅成功时保存最后一步的问答。终端在进程内保留最近 6 轮，`/new` 清空，`/exit` 退出。HTTP 请求自带历史。取消关闭流并放弃本轮。
- [工具](../../backend/app/modules/ai/tools.py)只允许在两条内置样例中做子串匹配。按 index 合并参数片段，按 ID 对应工具回复。每条请求只接受字段 query，去除首尾空白后 1–64 字符。命中、空数组、不可用的工具和查询错误均回填模型，原始异常不外发。工具记录限本轮。第 4 步仍要求工具时直接终止，不再执行。

| 方法 | 路径 | 用途 | 契约 | 状态 |
| --- | --- | --- | --- | --- |
| POST | `https://api.deepseek.com/chat/completions` | 第三方问答与工具选择 | [Chat Completions](https://api-docs.deepseek.com/zh-cn/api/create-chat-completion)，流式时附工具说明，按步读取增量与用量 | 实测通过 |
| POST | `/api/v1/ai/chat/stream` | 开发环境超级用户发起一轮问答 | [请求限制与 SSE 事件](../architecture/API.md#开发环境的流式对话) | 已注册并核对运行时 OpenAPI |

## 开发任务

- [x] AI-01 在 `backend/app/modules/ai/deepseek.py` 接入模型，在 `backend/scripts/check_deepseek.py` 输出问题、回复和用量，补充离线测试。
- [x] AI-02 使用本机密钥验证一次真实响应，不记录密钥或原始请求头。
- [x] AI-03 接入异步 SDK、终端增量输出和 FastAPI SSE，处理用量、取消与失败。
- [x] AI-04 按历史顺序构造消息，限制输入，支持清空与失败后续问。
- [x] AI-05 实现工具调用、参数校验、结果回填、步数限制和异常测试。
- [x] AI-06 用公开材料完成终端与接口验证，整理学习讲义。

## 验收标准

缺少密钥时不发请求。成功时显示回答以及输入、输出、总 Token 数，缺失时明确标注。认证、余额、限流、超时和无效回复有可读提示，失败退出码非零，错误中不回显密钥或服务端响应正文。

2026-12-30 在 Windows 本机使用真实 SDK 和模拟 HTTP 响应，[16 项离线用例](../../backend/tests/modules/ai/test_deepseek.py)通过。未配置密钥时命令按预期退出，FastAPI 可加载。Ruff、mypy、ty、依赖锁及后端 wheel 构建通过。

同日配置密钥后，运行 `uv run --locked python -m scripts.check_deepseek`，`deepseek-flash` 返回完整中文回答，命令退出码为 0。服务端报告输入 18、输出 23，合计 41 Token。只发送了固定问题。

3.2–3.4 要求先看到文本增量，再确认完成。失败和取消不得进入历史。新会话不携带旧消息。同一步多次调用须分别对应，未知工具、非法参数不得执行，重复调用不得突破上限。

2026-12-30 真实终端演示通过，模型依据上一轮活动名查询到青竹书屋和松果七号。使用测试身份在进程内调用 FastAPI，真实 DeepSeek 经样例搜索返回「灯塔」「广场」两段和完成事件。非开发配置的 OpenAPI 不含该路由。[流式测试](../../backend/tests/modules/ai/test_chat.py)和单轮测试共 38 项通过，含中途断开、终端中断、异常流、工具失败、历史隔离、步数上限与权限检查。未使用真实账号登录、线上代理或私人数据。
