# 从两次提问看懂三次模型调用

灵脑开发讲义 · [路线 3.1–3.4](../development/DEVELOPMENT.md#第三阶段的学习顺序)

先猜一个问题。第一次只告诉模型活动名，第二次问「刚才的活动在哪里集合，入场暗号是什么？」。**活动名、集合地点、暗号这三条信息，分别是谁提供的？**

## 先跑一遍

在项目根目录打开 PowerShell。本讲义使用默认的 DeepSeek 配置和根目录 `.env` 中已有的 `DEEPSEEK_API_KEY`，不用启动 Studio 或数据库。演示遵循当前 `AI_PROVIDER` 设置，真实请求会计费，练习时只输入公开材料。

```powershell
cd backend
uv run --locked python -m scripts.chat --demo
```

下面是 2026-12-30 的实际记录。你运行时措辞、步数和用量可能不同。

| 用户轮次 | 本轮步骤 | 模型看到了什么 | 模型做了什么 | 输入 + 输出 |
| --- | --- | --- | --- | --- |
| 1 | 1 | 请记住本次活动叫星桥读书会。只回复活动名称。 | 直接回答「星桥读书会」 | 378 + 4 |
| 2 | 1 | 上一轮问答，以及「刚才的活动在哪里集合，入场暗号是什么？请搜索样例笔记后回答。」 | 请求调用 `search_notes`，本地搜索命中 | 403 + 41 |
| 2 | 2 | 之前的消息、本次工具请求和命中的样例原文 | 回答集合地点是青竹书屋，入场暗号是松果七号 | 480 + 16 |

第一问提供了活动名。第二问靠程序重发历史才知道「刚才的活动」指什么。地点和暗号来自 [tools.py 的 SAMPLE_NOTES](../../backend/app/modules/ai/tools.py)，你可以直接打开核对。试着在第二问原文里找这三个信息，你会发现一个都没有。

**一次用户提问算一轮，一次模型请求算一步。** 第二轮的两步之间，Python 在本机查了样例。那次查找本身没有请求模型。两轮合计 382 + 444 + 496 = **1322 Token**。终端每行用量只统计当前这一步。

## 3.1　先看一次完整问答

```powershell
uv run --locked python -m scripts.check_deepseek
```

跟着 [check_deepseek.py](../../backend/scripts/check_deepseek.py) 的 `main`，经过 [check_model.py](../../backend/scripts/check_model.py) 进入 [completions.py](../../backend/app/modules/ai/completions.py) 的 `ask`。先找三个地方。

1. [model.py](../../backend/app/modules/ai/model.py) 的 `validated_key` 在请求前检查密钥。不要在调试器或日志里打印请求头。
2. `client.chat.completions.create` 把模型名和 `messages` 发到 DeepSeek。这里使用兼容接口的 OpenAI Python SDK。要判断请求去了哪里，看 `base_url`。
3. `choices[0].message.content` 是回答。确认 `finish_reason` 为 `stop` 后再使用。用量从 `usage` 读，缺失时只能说未知。

单轮脚本曾测得 18 + 23 = 41 Token。为什么演示中模型只回答了几个字，输入却有 378 Token？打开 [agent.py](../../backend/app/modules/ai/agent.py) 的 `chat` 看 `messages` 和 `tools`。除了你的问题，模型还需要读系统指令、工具描述和参数格式。后面的请求还会带上历史和工具结果。

## 3.2　看见第一段回答时，程序还能做什么

打开 [completions.py](../../backend/app/modules/ai/completions.py) 的 `ChatSession.stream` 找到 `stream=True`，再看 [agent.py](../../backend/app/modules/ai/agent.py) 的 `async for chunk in stream`。每收到一小段，`Step.add` 一边拼出完整文本，一边交回本次新增的文字。终端的 [ask_turn](../../backend/scripts/chat.py) 用 `flush=True` 立即显示。FastAPI 的 [stream_chat](../../backend/app/modules/ai/router.py) 把同一批事件编码成 SSE。

用另一条公开样例「请查样例笔记，海风骑行队在哪出发？只回答地点。」实测，收到的事件顺序如下。

```text
step 1 → usage 421 → tool search_notes hit
step 2 → delta「灯塔」→ delta「广场」→ usage 453 → done
```

第一步没有文字，模型先申请查资料。第二步先显示「灯塔」，再把「广场」拼上。**只有 done 表示整轮成功。** SDK 的用量片段可能没有候选回答，因此不要对每个片段直接取 `choices[0]`。一个增量也不一定正好是一个 Token。

练习时让它写一段较长的公开介绍，在输出中按 Ctrl+C。终端应提示取消，下一问不会携带这半段回答。HTTP 客户端可以断开请求，断开后无法再接收结束事件。客户端停止接收也不能撤销已产生的用量。

## 3.3　亲手让模型忘记刚才的事

在同一个 backend 终端运行交互版。

```powershell
uv run --locked python -m scripts.chat
```

依次输入下面几行。第三行是本地命令，不会发给模型。

```text
今天的练习代号叫蓝莓九号。请重复代号。
刚才的练习代号是什么？
/new
刚才的练习代号是什么？不知道就说不知道。
/exit
```

去 [build_messages](../../backend/app/modules/ai/agent.py) 看第二次和第三次提问前的列表。第二次应有 `system → user → assistant → user`，第三次只剩 `system → user`。模型偶尔会猜，所以核对发送的消息比看回答更可靠。

终端只保留最近 6 轮成功问答。HTTP 调用方自己带上 `history`。这两种入口都不写数据库。一个细节是 `ask_turn` 每次收到 `step` 都清空当前答案，这样工具调用前的「我查一下」不会混进下一轮历史。

## 3.4　手写循环究竟写了什么

参考纳米 AI 的[《从零手写 Agent · 01 最小循环》](https://namiai.tech/articles/agent-minimal-loop/)。阅读 [chat](../../backend/app/modules/ai/agent.py) 时，先沿着第二问走一遍。图中省略了流式片段。

```mermaid
sequenceDiagram
    participant P as 灵脑 Python
    participant M as DeepSeek
    participant T as 本地样例搜索
    P->>M: 历史、追问和可用工具
    M-->>P: assistant 请求 search_notes，带调用编号
    P->>P: 拼接参数并核对工具名和参数
    P->>T: 用活动名匹配两条样例
    T-->>P: 返回命中的样例原文
    P->>M: 追加 assistant 请求和同编号的 tool 结果
    M-->>P: 集合地点和暗号，stop
```

模型只能提出调用请求。真正能查什么，由 Python 的 [run_tool](../../backend/app/modules/ai/tools.py) 决定。模型没有数据库连接，也没有读取文件或执行命令的入口。

下面是第二轮新增的两条消息示意。调用编号和参数值用于讲解，实际由模型生成。

```json
[
  {
    "role": "assistant",
    "content": null,
    "tool_calls": [{
      "id": "call_A",
      "type": "function",
      "function": {"name": "search_notes", "arguments": "{\"query\":\"星桥\"}"}
    }]
  },
  {
    "role": "tool",
    "tool_call_id": "call_A",
    "content": "[\"星桥读书会周六下午三点在青竹书屋集合，入场暗号是松果七号。\"]"
  }
]
```

把 `id` 和 `tool_call_id` 圈起来。假设模型同时问了两场活动，返回两条搜索结果时，就靠它们辨认哪条对应哪次请求。流式传输还有一个 `index`，用来把交错到达的参数片段分别拼好。等本步完整结束后才解析 JSON 和执行工具。

| 遇到的情况 | 去哪里看 | 程序的选择 |
| --- | --- | --- |
| 普通问题 | `Step.completed_calls` | 正常停止且有文本，发出 done |
| 关键词没命中 | `run_tool` | 交回空数组，让模型知道没有结果 |
| 工具越权、参数错误或搜索失败 | `run_tool` | 返回简短错误，模型仍有机会修正 |
| 一直要求查找 | `MAX_STEPS` | 最多请求模型 4 次，第 4 次仍请求工具就终止 |
| 流中断、输出被截断 | `Step.completed_calls` 和 `ask_turn` | 不将半截内容记成已完成回答 |

## 不花 API 费用的复习方法

仍在 backend 目录执行。测试替换了模型网络请求和数据库依赖。查看 [test_chat.py](../../backend/tests/modules/ai/test_chat.py) 里的 `model.requests` 就能看到程序发给模拟服务的消息。

```powershell
uv run --locked python -m pytest -q tests/modules/ai
```

挑三个断点，每次先猜结果再运行。

1. 在 `test_interleaved_calls_and_matching_results` 看第二次请求的最后三条消息。为什么有一条助手消息、两条工具消息？
2. 在 `test_terminal_drops_partial_turn_and_resets` 找出「半句」消失的位置。失败前的成功问答还在吗？
3. 在 `test_max_steps` 比较模型调用次数和工具执行次数。为什么上限是 4 步，测试却只执行了 3 次搜索？

**自查**　一次助手输出可包含多个调用，每个调用都要单独回填。只有收到 done 才更新历史，失败前的完整轮次仍在。最后一步没有下一次模型请求来读取工具结果，因此直接停止。

读完能自己讲清「谁记住了活动名、谁查出了暗号、谁决定循环结束」，就可以进入 3.5，对照模型配置和调用代码，看看换供应商后哪些逻辑能直接复用。
