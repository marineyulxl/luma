# API 契约

## 当前运行接口

当前接口沿用模板，前缀由 backend/app/core/config.py 中的 API_V1_STR 定义，默认 /api/v1。路由由 backend/app/api/main.py 汇总，请求响应模型在 app/modules 各业务的 schemas.py，共享响应位于 app/api/schemas.py。开发时以 http://localhost:8000/docs 及 /api/v1/openapi.json 为准。

现有接口包含账号密码登录（兼容旧邮箱）、刷新会话、退出登录、用户管理、密码恢复、示例 Item 管理，以及笔记、文件夹、私有图片附件。Studio 的生成客户端位于 frontend/studio/src/client，按运行时 OpenAPI 重新生成。笔记接口的运行清单维护在[笔记规格](../specs/content.md#实现方案)。

笔记目录使用 `GET /contents/outline` 读取当前账号的笔记层级，文件夹从 `GET /folders` 读取，`PATCH /contents/{content_id}/location` 校验独立的位置版本并移动整棵笔记子树。正文仍通过原笔记 PATCH 接口保存。列表支持未归类筛选与编辑时间排序。GET /contents 的 q 匹配标题和正文，title 仍只匹配标题，tag_id 可叠加。include_preview 返回命中周边文本。

标签管理及单项关联见[目录规格](../specs/organization.md#api-接口)。历史列表、历史详情和恢复在 /contents/{content_id}/history 下，恢复需 expected_version。POST /imports/markdown 接收单篇原文、相对路径、批次和结构化正文。Markdown 下载由 Studio 本地生成。

`POST /imports/html` 与 Markdown 导入使用相同批次、路径和编辑稿字段，路径以 .html 或 .htm 结尾。`source` 是客户端清洗的静态 HTML（至多 2 MB），服务端限制标签、样式及深度，非法输入返回 422。返回 content_id 和 skipped。仅所有者可从笔记详情 `html_snapshot` 读取文件快照。网页收藏的消息可另带 `html` 与 `editable`，分别保存为原始消息快照与独立笔记正文。原对话接口返回消息 html。没有新增表或迁移。

[对话阅读器](../specs/conversation-reader.md)沿用当前账号认证。笔记详情的 `has_conversation` 表示是否有关联的原始对话。`GET /conversations/messages` 以 `q`（1–255 字符）搜索原消息文字，可传 `tag_id` 和非负 `offset`，每次至多 10 条，返回笔记 ID、标题、消息 ID、角色和摘要。`GET /conversations/by-note/{content_id}` 返回按收藏时间排列的片段，含平台、标题、采集时间和有序消息。消息保留原文、角色、原时间、缺口及媒体标记，外部 ID 和父 ID 可为空。无对话、已删除或不属于当前用户均返回 404。

`POST /imports/extension` 由 Studio 当前账号提交[网页对话收藏](../specs/extension.md)。`account_id` 必须与登录账号相同，`request_id` 用于重试。一次最多 500 条消息，单条文字最多 20 万字符，标题、标签、文字及排版合计预算 2 MB。消息可带 `layout`，最多 5000 个按先序排列的区间，每项为 [起点, 终点, 类型, 千分比, 颜色]。起止为正文 UTF-16 偏移，左闭右开，允许嵌套或并列，禁止交叉。类型限 ClipMessage 白名单，颜色为空或六位小写十六进制。读取原对话时一并返回。笔记以 `conversationLayout` 块保留文字和区间。响应包含 `content_id`、`version`、`added`，状态为 `saved`、`duplicate` 或 `partial`。部分重复的 `pending` 返回从零开始的待添加消息下标。确认追加需附上 `append_to` 和 `expected_version`，冲突返回 409。按平台和会话 ID 构造来源链接。

目录树返回正文版本供删除校验。`DELETE /contents/{content_id}` 将单篇笔记移入回收站。`GET /trash` 和 `GET /trash/{content_id}` 仅返回本人的已删除笔记。`POST /trash/{content_id}/restore` 恢复为私人笔记，`DELETE /trash/{content_id}` 永久删除。两个删除操作通过查询参数提交 expected_version，恢复通过请求体提交。

### 开发环境的流式对话

`POST /ai/chat/stream` 仅在 `FASTAPI_ENV=development` 注册。使用当前超级用户的 Bearer 登录令牌。调用会使用服务端密钥计费，问题、所附历史和本轮样例查询结果会发给[后端配置](../development/DEVELOPMENT.md#第三阶段大模型接入与最小-agent-loop)的供应商（默认 DeepSeek，可选 OpenAI）。普通问答请使用公开练习材料。客户端不能指定供应商、模型、地址或凭据。见[大模型接入规格](../specs/model-access.md)。

```json
{
  "messages": [
    {"role":"user","content":[{"type":"text","text":"本次活动叫什么？"}]},
    {"role":"assistant","content":[{"type":"text","text":"星桥读书会"}]},
    {"role":"user","content":[{"type":"text","text":"查一下样例笔记，在哪里集合？"}]}
  ],
  "tools": {},
  "runConfig": {}
}
```

同一开发环境和权限下，`GET /ai/chat/notes/{note_id}/preview` 返回 `note_id`、`title`、`version`、`provider`、`model`、`text` 和 `truncated`，禁用缓存，不调用模型。正文最多 8,000 字符，超长明确提示。已删除或非本人笔记返回 404，关联收藏对话或缺少可用正文返回 422。模型未配置返回 503。

确认引用时，流式请求仅带一条用户消息，并增加 `note` 对象，包含预览返回的 `note_id`、`version`、`provider`、`model` 和 `confirmed: true`。服务端重新读取本人笔记，版本、供应商或模型与预览不一致时返回 409。只将预览正文和问题交给模型，关键词工具仅匹配这段正文，不发送标题、笔记 ID、附件和其他问答。Studio 不将此轮放入后续历史。

请求使用 assistant-ui 的纯文本消息格式，替换原有 `question`、`history`。按时间顺序交替排列，首尾均为 `user`，最多 6 组完整问答加本次问题。每条仅允许一个文本部分，去除首尾空白后问题 1–2000 字符，回答 1–8192 字符。可省略 `tools` 和 `runConfig`，提供时只接受空对象，`tools` 也可为空数组。运行时标识 `threadId`、`parentId`、`unstable_assistantMessageId` 可省略或为空值，字符串最长 128 字符，不外发。拒绝其他字段、系统指令、客户端工具与附件。

成功返回 `200 text/event-stream`，使用 [assistant-ui 的 UI Message Stream](https://www.assistant-ui.com/docs/runtimes/custom/data-stream)，响应头含 `x-vercel-ai-ui-message-stream: v1` 和 `Cache-Control: no-store`。跨域 Studio 显式选择 `ui-message-stream`。每帧的 `data` 为 JSON，以 `type` 区分。最多 4 步，工具仅在服务端执行。

| type | 处理方式 |
| --- | --- |
| `start-step`、`text-start`、`text-delta` | 每步以字符串编号作为文本 `id`，按序追加同一编号的 `delta`，保留空白 |
| `data-usage` | `data` 包含本步的 `input`、`output` 和 `total`。逐项累加，任一步缺值的项目显示「—」 |
| `data-tool` | `data` 包含工具名 `name` 和 `status`（`hit`、`empty`、`error`），不传递工具参数或原文 |
| `reset-step` | assistant-ui 在下一步开始前丢弃上一步的过渡文字，保留用量与工具状态 |
| `text-end`、`finish-step`、`finish` | `finishReason` 为 `stop`，本轮成功，下一轮只带最终回答和对应问题 |
| `error` | `errorText` 提供脱敏后的错误，终止本轮 |

流以 `data: [DONE]` 收尾。取消、失败和意外断流均不加入后续上下文。客户端停止时取消请求，服务端关闭上游流。流式接口独立于历史存取，不根据会话编号自动补充上下文。建流前沿用认证错误，普通账号返回 403，参数非法返回 422，未知供应商、模型名格式错误或缺少必要配置时返回 503（`ai_unavailable`）。调用失败不切换供应商。

### Studio 对话历史

与流式对话共用开发环境和超级用户限制，独立于模型密钥。成功响应带 `Cache-Control: no-store`。只允许访问登录账号的会话，其他账号与不存在的会话均返回 404。

- `GET /ai/chat/threads` 按最近更新时间倒序返回摘要数组，含 `id`、`title` 和 `updated_at`。标题取首问去掉首尾空白后的前 100 个字符。
- `GET /ai/chat/threads/{thread_id}` 返回 `head_id` 和 `messages`。每条含 `id`、`parent_id`、`created_at` 与 `body`，由 assistant-ui 按父子关系和当前末条编号恢复分支。
- `POST /ai/chat/threads/{thread_id}/messages` 提交 `id`、`parent_id`、`expected_head` 和 `body`，返回会话摘要。会话编号为 UUID。第一条必须是用户消息，父编号和预期末条编号均为 null，同时创建会话。之后每次按已知末条编号追加。重新生成时父编号仍指向原问题。同一会话内相同消息编号、父编号与正文可重试，内容不一致或末条过期返回 409。非法字段返回 422。
- 用户消息体为 `role=user`、`text` 与可选的引用标题 `note_title`。回答体为 `role=assistant`、`text`、`status`（`complete`、`cancelled`、`error`）、`tools` 状态数组、`usage` 用量数组。不存工具参数、模型错误详情或引用授权。

## 灵脑目标接口

共 93 项业务接口及权限规则保留在 [灵脑目标 API 规格](API-TARGET.md)。api/openapi.json 同为旧目标规格快照，不能当作模板已实现接口，也不能直接用于覆盖 Studio 客户端。

契约生成器和模块 Schema 保留在 scripts/contracts/openapi.py、business.py 与 app/modules。93 项目标操作均标为 planned，不把旧项目的四个认证端点标成模板已实现。当前账号接口以已调整的运行时路由为准，后续业务接口在同一应用、同一认证下实现。

旧账号接口可通过 `X-Error-Code` 提供机器可读错误码，并保留既有 `detail` 响应。业务接口读取响应体 `code`，校验失败读取 `detail[].type` 和 `detail[].loc`。Studio 使用当前语言映射提示，未识别的错误按 HTTP 状态或通用文案处理。

## 认证接口

| 方法与路径 | 输入 | 结果 |
| --- | --- | --- |
| POST /api/v1/login/access-token | 表单 username（自定义账号，兼容旧邮箱）、password | 返回 Access Token，设置刷新 Cookie；超过登录频率限制返回 429 和 Retry-After |
| POST /api/v1/login/refresh | 刷新 Cookie | 返回新 Access Token，轮换刷新 Cookie；无效返回 401 |
| POST /api/v1/login/logout | 刷新 Cookie | 撤销会话并清除 Cookie；重复退出成功 |

以上三项要求 Origin 与 FRONTEND_HOST 一致，否则返回 403。会话存储与期限见 [系统设计](ARCHITECTURE.md)。业务接口使用 Authorization: Bearer；无效、过期或已撤销的会话返回 401，权限不足返回 403。

当前不提供公开注册接口 /api/v1/users/signup，账号由管理方式创建。登录使用账号与密码，兼容已有邮箱账号。

## 文件夹

路径均使用 `/api/v1` 前缀，需登录，只能操作自己的目录。

| 方法 | 路径 | 行为 |
| --- | --- | --- |
| GET、POST | `/folders` | 分页读取所有文件夹或按可空 parent_id 创建 |
| GET、PATCH、DELETE | `/folders/{folder_id}` | 查看、改名、设置图标和简介、排序、移动或删除空文件夹 |

创建返回 201，同一 `request_id` 重试相同载荷时返回 200。修改和删除需传 `expected_updated_at`，删除成功返回 204。重复名称、过期版本及非空目录删除返回 409，目录业务错误响应包含 `code` 和 `message`。

文件夹移动或排序时提交 `expected_target_order`，包含目标父级下除当前文件夹外的完整同级顺序。省略 `parent_id` 保持原父级，传 `null` 移至顶层。省略 `sort_order` 时追加到末尾。旧版本或目标顺序变化返回 409，移到自身或后代下返回 422。

## 图片附件

笔记正文的 `image`（块级）和 `inlineImage`（行内）共用 `attrs.attachment_id`，支持 `alt`、像素宽度 `width` 和块级对齐 `align`（left、center、right）。后端递归汇总两类图片的引用，同一附件在正文中出现多次仅计一次。

| 方法 | 路径 | 行为 |
| --- | --- | --- |
| POST | `/api/v1/attachments` | 上传 `multipart/form-data`，字段为 `request_id` 和 `file`。成功返回 201 和附件信息，相同请求编号重传相同文件返回 200 |
| GET | `/api/v1/attachments/{attachment_id}/download` | 附件所属账号凭 Bearer 获取图片字节，返回服务端识别的媒体类型 |
| DELETE | `/api/v1/attachments/{attachment_id}` | 删除未被引用的图片，成功返回 204。仍有引用时返回 409 |

当前支持 PNG、JPEG 和 WebP。上限为 5 MiB 和 16,777,216 像素。目录修改接口的 `icon` 接收 `{"kind":"image","attachment_id":"<UUID>"}`。

文件存入后端的 `data/attachments/`，可由 `ATTACHMENT_STORAGE_DIR` 配置。Docker Compose 使用 `app-attachments` 持久卷。备份和迁移时需同时保留附件文件与数据库。通用文件上传及孤儿文件自动清理留待后续附件能力交付。
