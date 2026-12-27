# API 契约

## 当前运行接口

当前接口沿用模板，前缀由 backend/app/core/config.py 中的 API_V1_STR 定义，默认 /api/v1。路由由 backend/app/api/main.py 汇总，请求响应模型在 app/modules 各业务的 schemas.py，共享响应位于 app/api/schemas.py。开发时以 http://localhost:8000/docs 及 /api/v1/openapi.json 为准。

现有接口包含账号密码登录（兼容旧邮箱）、刷新会话、退出登录、用户管理、密码恢复、示例 Item 管理，以及笔记、空间与分类、私有图片附件。Studio 的生成客户端位于 frontend/studio/src/client，按运行时 OpenAPI 重新生成。笔记接口的运行清单维护在[笔记规格](../specs/content.md#实现方案)。

笔记目录使用 `GET /contents/outline` 读取当前账号的分类与笔记层级，`PATCH /contents/{content_id}/location` 校验独立的位置版本并移动整棵笔记子树。正文仍通过原笔记 PATCH 接口保存。列表支持未归入空间筛选与编辑时间排序。GET /contents 的 q 匹配标题和正文，title 仍只匹配标题，tag_id 可叠加。include_preview 返回命中周边文本。

标签管理及单项关联见[目录规格](../specs/organization.md#api-接口)。历史列表、历史详情和恢复在 /contents/{content_id}/history 下，恢复需 expected_version。POST /imports/markdown 接收单篇原文、相对路径、批次和结构化正文。Markdown 下载由 Studio 本地生成。

`POST /imports/extension` 由 Studio 当前账号提交[网页对话收藏](../specs/extension.md)。`account_id` 必须与登录账号相同，`request_id` 用于重试。一次最多 500 条纯文字消息，单条最多 20 万字符，标题、标签及消息合计不超过 2 MB。响应包含 `content_id`、`version`、`added`，状态为 `saved`、`duplicate` 或 `partial`。部分重复的 `pending` 返回从零开始的待添加消息下标。确认追加需附上 `append_to` 和 `expected_version`，冲突返回 409。按平台和会话 ID 构造来源链接。

目录树返回正文版本供删除校验。`DELETE /contents/{content_id}` 将单篇笔记移入回收站。`GET /trash` 和 `GET /trash/{content_id}` 仅返回本人的已删除笔记。`POST /trash/{content_id}/restore` 恢复为私人笔记，`DELETE /trash/{content_id}` 永久删除。两个删除操作通过查询参数提交 expected_version，恢复通过请求体提交。

## 灵脑目标接口

共 99 项业务接口及权限规则保留在 [灵脑目标 API 规格](API-TARGET.md)。api/openapi.json 同为旧目标规格快照，不能当作模板已实现接口，也不能直接用于覆盖 Studio 客户端。

契约生成器和模块 Schema 保留在 scripts/contracts/openapi.py、business.py 与 app/modules。99 项目标操作均标为 planned，不把旧项目的四个认证端点标成模板已实现。当前账号接口以已调整的运行时路由为准，后续业务接口在同一应用、同一认证下实现。

旧账号接口可通过 `X-Error-Code` 提供机器可读错误码，并保留既有 `detail` 响应。业务接口读取响应体 `code`，校验失败读取 `detail[].type` 和 `detail[].loc`。Studio 使用当前语言映射提示，未识别的错误按 HTTP 状态或通用文案处理。

## 认证接口

| 方法与路径 | 输入 | 结果 |
| --- | --- | --- |
| POST /api/v1/login/access-token | 表单 username（自定义账号，兼容旧邮箱）、password | 返回 Access Token，设置刷新 Cookie；超过登录频率限制返回 429 和 Retry-After |
| POST /api/v1/login/refresh | 刷新 Cookie | 返回新 Access Token，轮换刷新 Cookie；无效返回 401 |
| POST /api/v1/login/logout | 刷新 Cookie | 撤销会话并清除 Cookie；重复退出成功 |

以上三项要求 Origin 与 FRONTEND_HOST 一致，否则返回 403。会话存储与期限见 [系统设计](ARCHITECTURE.md)。业务接口使用 Authorization: Bearer；无效、过期或已撤销的会话返回 401，权限不足返回 403。

当前不提供公开注册接口 /api/v1/users/signup，账号由管理方式创建。登录使用账号与密码，兼容已有邮箱账号。

## 空间与分类

路径均使用 `/api/v1` 前缀，需登录，只能操作自己的目录。

| 方法 | 路径 | 行为 |
| --- | --- | --- |
| GET、POST | `/spaces` | 分页查询、新建空间 |
| PUT | `/spaces/order` | 提交完整旧顺序 `expected_order` 和完整新顺序 `ordered_ids`，成功返回 204 |
| GET、PATCH、DELETE | `/spaces/{space_id}` | 查看、修改或删除空间 |
| GET、POST | `/spaces/{space_id}/categories` | 分页查询、新建分类，创建时可指定同空间父分类 |
| GET、PATCH、DELETE | `/categories/{category_id}` | 查看、修改或删除分类。PATCH 支持同空间移动和同级排序 |

创建返回 201，同一 `request_id` 重试相同载荷时返回 200。修改和删除需传 `expected_updated_at`，删除成功返回 204。重复名称、过期版本及非空目录删除返回 409，目录业务错误响应包含 `code` 和 `message`。

空间排序的两个数组必须包含同一组无重复空间 ID。当前顺序或集合与 `expected_order` 不一致时返回 409，错误码为 `order_conflict`。

分类移动或排序时提交 `expected_target_order`，包含目标父级下除当前分类外的完整同级顺序。省略 `parent_id` 保持原父级，传 `null` 移至空间根级。省略 `sort_order` 时追加到末尾。旧版本或目标顺序变化返回 409，移到自身或后代下返回 422。

## 图片附件

| 方法 | 路径 | 行为 |
| --- | --- | --- |
| POST | `/api/v1/attachments` | 上传 `multipart/form-data`，字段为 `request_id` 和 `file`。成功返回 201 和附件信息，相同请求编号重传相同文件返回 200 |
| GET | `/api/v1/attachments/{attachment_id}/download` | 附件所属账号凭 Bearer 获取图片字节，返回服务端识别的媒体类型 |
| DELETE | `/api/v1/attachments/{attachment_id}` | 删除未被引用的图片，成功返回 204。仍有引用时返回 409 |

当前支持 PNG、JPEG 和 WebP。上限为 5 MiB 和 16,777,216 像素。目录修改接口的 `icon` 接收 `{"kind":"image","attachment_id":"<UUID>"}`。

文件存入后端的 `data/attachments/`，可由 `ATTACHMENT_STORAGE_DIR` 配置。Docker Compose 使用 `app-attachments` 持久卷。备份和迁移时需同时保留附件文件与数据库。通用文件上传及孤儿文件自动清理留待后续附件能力交付。
