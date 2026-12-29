# 对话阅读器

## 开发范围

对应 [PRD](../product/PRD.md#同一段对话如何被使用) 的原话核对场景。在 Studio 搜索笔记及原始消息，从命中处阅读已收藏的上下文。支持从笔记打开。只读，不请求模型，不补全未收藏内容。

## 实现方案

后端 `app/modules/ingestion/reader.py` 按用户、有效笔记、导入项、对话、消息关联查询，沿用[现有表](../architecture/DATABASE-DESIGN.md)。按采集时间区分多次收藏，按 sequence 排列片段内消息。Studio 的 ConversationReader 在片段内按外部 ID 关联父子，父消息缺失时提示。详见 [API](../architecture/API.md)。

| 方法 | 路径 | 用途 | 契约 | 状态 |
| --- | --- | --- | --- | --- |
| GET | /contents/{content_id} | 入口 | ContentDetail 增加 has_conversation | 已实现 |
| GET | /conversations/messages | 原文搜索 | q、tag_id、offset → Hit[] | 已实现 |
| GET | /conversations/by-note/{content_id} | 阅读 | Fragment[]，不可见返回 404 | 已实现 |

## 开发任务

- [x] CR-01 读取和搜索私有原文，更新运行时客户端。
- [x] CR-02 接入笔记和统一搜索，定位消息，展示角色、缺口、媒体及已有父子关系。
- [ ] CR-03 用真实平台样本验证分支采集与跨片段关系，评估长对话分页。

- [x] CR-04 Studio 原文、笔记和历史预览用 conversationLayout.ts 还原新收藏的静态结构，保留可搜索文字。排版块整体只读，周围可补记。导出 Markdown 降级为文字。无排版信息仍走原路径。

- [x] CR-05 读取原消息 html 时通过 HtmlSnapshot 展示只读快照。未带 html 的消息沿用排版标记或 Markdown。新快照的笔记正文独立编辑。

## 验收标准

2026-12-29 排版增量验证通过。临时库后端 14 项，Studio 浏览器 1 项，覆盖标题、清单、四色条及重新打开。真实网页和第三方嵌入未验证。

搜索原话能定位到对应消息并保留上下文。多次追加按片段显示，备注不混入原话。其他账号及回收站内容不可见。无父子信息不推断分支。

2026-12-29 在临时 PostgreSQL 16 的 luma_test 随机 schema 验证，收藏、笔记、回收站共 13 项通过。Edge 阅读器用例通过，覆盖双入口、Markdown 代码、图片不加载、缺口、命中边框、模拟父子与同级回复跳转、Esc 保留搜索词。插件联调因缺少 Playwright Chromium 1248 未完成，未验证真实分支、窄屏和超长对话。
