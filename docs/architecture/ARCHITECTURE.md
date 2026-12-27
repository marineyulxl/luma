# 系统设计

灵脑使用 FastAPI 官方全栈模板作为唯一工程底座。Studio 位于 frontend/studio；Site 需要开发时再建立 frontend/site，共用后端。产品规则见 PRD。

## 工程目录

```text
backend/app/main.py           应用入口
backend/app/core/             配置、连接、安全、邮件发送与共享校验
backend/app/api/main.py       路由汇总
backend/app/api/deps.py       请求 Session 与当前用户依赖
backend/app/api/schemas.py    共享 HTTP 响应
backend/app/models.py         仅注册所有业务表模型
backend/app/modules/
  accounts/                  账号模型、校验、用户/认证路由、服务和邮件内容
  items/                     模板示例模型、校验、路由与服务
  system/                    健康检查与管理员邮件测试接口
  content/                   记录与正文
  organization/              文件夹、标签
  attachments/               附件
  ingestion/                 来源与导入
  data_management/           导出恢复的目标 Schema
  site/                      公开内容的目标 Schema
backend/app/alembic/          唯一迁移历史
backend/tests/modules/        按业务组织的接口与服务测试
backend/scripts/contracts/    目标契约生成工具
frontend/studio/              React + Vite 工作台
frontend/extension/           WXT + React 浏览器插件，经 Studio 授权收藏对话
prototypes/                   静态交互原型
```

业务模块内部按需要增加 models.py、schemas.py、router.py、service.py。accounts 的认证路由和开发辅助路由分别在 auth_router.py、development_router.py；业务相关文件均在同一目录。共享邮件发送在 core/mail.py，账号邮件内容在 accounts/emails.py。不为简单操作建立通用 repository 或空文件。

## 技术与运行

开发数据库为 `luma`。后端与 Studio 的本机测试入口通过 `backend/tests/database.py` 统一使用独立的 `luma_test`，每轮在该库内分配随机 schema。测试引擎在 DDL 前核验实际库名，建表前另核验当前 schema。详见[开发指南](../development/DEVELOPMENT.md#构建与测试)。

Studio 使用 React、Vite、Tailwind、shadcn/ui、TanStack Router/Query、React Hook Form 与 Zod。后端使用 FastAPI、Pydantic、SQLModel、PostgreSQL、psycopg 和 Alembic。Bun 和 uv 管理工作区与根目录锁文件。

Studio 在 `frontend/studio/src/router.tsx` 用 TanStack Router 集中注册路由、校验参数并执行访问守卫。登录、找回密码和重置密码挂在根路由下，工作区页面共用无路径的 `_layout` 父路由和登录校验，管理页额外校验超级用户权限。布局和页面通过 `lazyRouteComponent` 按需加载，页面用 `getRouteApi` 读取类型化参数。

开发时 Studio 和后端分别运行；Studio 生产构建输出到 backend/app/frontend，由 FastAPI 托管。Compose 配置保留在根目录。已用已有镜像挂载当前代码完成本机容器启动、迁移与健康检查；完整镜像重建因 Docker Hub 超时未完成，未完成生产部署验证。日常运行使用本机前后端和本机 PostgreSQL。启动见 [开发指南](../development/DEVELOPMENT.md)。

## 模型与实现范围

账号使用独立 username 与密码，不要求邮箱；公开注册页面和接口已移除。username 转小写保存并唯一，email 可为空；旧邮箱账号保留兼容登录。登录页不提供邮件找回入口，底层邮件恢复接口保留兼容。保留用户设置和示例 Item。认证采用双 Token：Access Token 为 15 分钟 JWT，仅存前端内存；Refresh Token 为随机令牌，通过 HttpOnly、SameSite=Strict Cookie 传递，生产启用 Secure。数据库 auth_session 只保存刷新令牌 SHA-256 摘要，会话默认 7 天未刷新失效、绝对有效期 30 天。刷新时持行锁轮换令牌并更新最近刷新时间，旧令牌失效；退出撤销当前会话，修改或重置密码、停用账号撤销该用户全部会话。业务请求校验 JWT 及对应会话，撤销立即生效。

登录保持 POST /api/v1/login/access-token（表单），新增 POST /api/v1/login/refresh 和 POST /api/v1/login/logout。三者要求 Origin 与 FRONTEND_HOST 一致；Cookie 路径限定 /api/v1/login。刷新返回 Access Token，Refresh Token 不进入响应正文。前端启动时恢复会话，同一页面内并发刷新合并，业务请求遇到 401 刷新后最多重试一次；403 权限不足不触发退出。多标签页同时刷新可能有一个请求失败并需要重新登录。

[模型注册入口](../../backend/app/models.py) 统一导入 20 张业务表和 user、item、auth_session，共用 SQLModel.metadata。业务 owner_id 关联 user.id。迁移沿用 app/alembic 单链。表清单与已验证的迁移见 [数据库设计](DATABASE-DESIGN.md)，实际库版本需在对应环境核对。

笔记保存与读取、文件夹、历史快照、正文搜索、标签、Markdown 导入和私有图片已接入。通用导入执行器和思考脉络接口仍待实现。运行接口见 [API 契约](API.md)，后续业务范围见 [API 目标](API-TARGET.md) 与 [数据库目标](DATABASE-TARGET.md)。

## 请求与事务

业务 API 使用 /api/v1 前缀，运行接口以服务端 OpenAPI 为准。

应用使用模板 main.py；core/config.py 解析配置，core/db.py 提供数据库引擎，api/deps.py 提供请求 Session 和当前用户依赖。账号初始化归 accounts/service.py，由 app/initial_data.py 调用。

请求依赖只创建和关闭 Session，不隐式提交。业务用例显式管理事务：成功提交，异常回滚。当前使用同步 psycopg 3，同步数据库路由放在线程池执行，不直接阻塞 async 事件循环。

已保存笔记的更新流程如下：

```mermaid
sequenceDiagram
    participant UI as Studio
    participant API as API 与认证
    participant Service as 保存服务
    participant DB as PostgreSQL
    UI->>API: 内容修改 + expected_version
    API->>API: 校验请求和所有者
    API->>Service: 已授权的保存请求
    Service->>DB: 按 owner_id 与 id 锁定笔记并检查版本
    alt 版本匹配
        Service->>DB: 保存标题、正文、纯文本与图片引用
        Service->>DB: 增加版本，提交事务
        Service-->>UI: 新记录版本
    else 版本已变化
        Service->>DB: 回滚
        Service-->>UI: 409 version_conflict
    end
```

- owner_id 来源于有效会话，不接受客户端指定。数据库复合外键是关联防错，不能替代查询和接口权限检查。
- 正文、plain_text、version、updated_at 和图片引用在同一事务保存。全局搜索索引任务待接入。
- JSONB 更新赋予新值；当前未配置嵌套 JSON 原地修改追踪。
- 版本号只用于并发控制，不提供编辑历史恢复。
- 图片文件通过私有附件接口单独上传，笔记保存时验证图片可用后写入引用。孤儿附件自动清理待实现。

当前保存契约见 [笔记规格](../specs/content.md#实现方案)，字段、外键和索引见 [数据库设计](DATABASE-DESIGN.md)。

## 内容采集与公开发布（目标架构）

以下描述待交付的处理流程与边界。当前笔记在 content 服务中直接写入正文和图片引用，尚未接入下述导入、索引和发布流程。

主动记录和外部导入遵循统一来源契约，保留所有者、输入类型、幂等标识、原始时间、载荷引用和权限。Studio 输入可以同步保存；普通编辑不重新跑外部解析。

```mermaid
flowchart LR
    Input[Studio / 文件 / URL / ChatGPT 导出] --> Source[来源身份与版本]
    Source --> Raw[原始资料与附件]
    Source --> Job[导入批次与输入项]
    Raw --> Run[处理尝试 / 解析器版本]
    Job --> Run
    Run --> Normal[不可变解析结果]
    Normal --> Validate[清洗与结构校验]
    Validate --> Content[可编辑记录]
    Content --> Index[按内容版本建立索引任务]
    Index --> Search[搜索投影]
    Index -. 后续阶段 .-> Vector[分块与向量检索]
```

| 数据 | 职责 |
| --- | --- |
| Source / SourceVersion | 来源身份、输入版本、原始时间和校验摘要 |
| RawAsset / Attachment | 文件、JSON 或网页快照及其内部存储引用 |
| ImportJob / ImportItem | 批次与单项状态，允许部分成功 |
| IngestionRun | 每次尝试的解析器、版本、配置、阶段、错误与租约 |
| NormalizedDocument | 某次处理生成的规范结果，与用户正文分开 |
| Content / ContentBody | 用户可修改的笔记，以 Tiptap JSON 为正文权威格式 |
| ContentSource / IndexJob | 原文引用及可重建的搜索投影任务 |

原始资料和解析结果不随用户编辑改写。重新导入创建输入版本，重新处理创建新尝试；已有笔记先产生候选结果，经用户确认并校验当前版本后应用，不静默覆盖。

幂等请求复用结果，部分失败保留原件与成功项。接收文件与解析完成分别反馈；URL 不能一概用作全局唯一键，外部身份规则按适配器确定。适配顺序为 Markdown/附件、URL、ChatGPT、DOCX/PDF；解析器在接入前验证许可与资源消耗。

索引任务按内容版本领取，租约 token、到期时间与状态同时更新。完成前复查 token、到期时间和内容版本，旧结果不能覆盖新版。删除记录后旧任务不能重新暴露内容，引用归零的文件才允许回收。

采集执行器验收应覆盖：输入重试与中断不重复生成、解析升级保留旧版本、重新导入识别变化、部分失败和缺失附件有反馈、编辑与重解析并发冲突、删除后的索引和引用清理。

Site 发布阶段须分别保存私人编辑内容与上次成功发布的公开版本。普通自动保存只更新私人记录；所有者预览并执行「更新发布」后才替换公开版本。公开查询从已发布版本读取，不能直接返回当前编辑正文。公开版本及其附件范围的持久化结构在 Site 阶段设计。

V1.0 Release 提供人工思考主题与成员关系。主题引用现有记录，支持多主题归属和按时间回看，默认私有。对应模块、表与接口尚未实现，不将普通关联图作为主题对象替代。中英文界面、响应式阅读和基础编辑由正式前端承接，用户原文不自动翻译。

## 认证与数据权限

当前在同一模板账号体系内实现自定义账号密码登录与双 Token；公开注册关闭，管理接口保留，邮件恢复仅为底层兼容能力。User 是唯一账号模型，JWT 与密码哈希使用 core/security.py，业务接口通过 api/deps.py 校验当前用户。前端使用内存 Access Token，通过刷新 Cookie 恢复会话；刷新与撤销服务属于 accounts 模块，保持唯一账号体系。

私人数据按当前用户隔离，不能接受客户端任意指定 owner_id。数据库复合外键约束关联归属，不能替代查询授权。认证已实现最近刷新时间校验（默认 7 天闲置、30 天绝对期限）、单进程基础登录限流和统一的新密码规则，部署多实例时需使用共享限流机制。详细规则及验证见[账号与认证规格](../specs/accounts.md)。

## 目录图标

目录已支持 Emoji Mart 本地数据、Lucide React 内置图标和私有图片。图片读写复用附件服务，仍被引用的图片不能直接删除。交付边界见 [目录规格](../specs/organization.md)。

## API 错误与界面国际化

后端负责校验和返回稳定的机器可读错误码，HTTP 状态表达错误类别。可定位到字段的错误同时提供字段路径。错误码须能区分需要不同处理的业务场景，诊断文案可使用中文，修改文案时保持错误码兼容。响应不得回显密码或其他敏感输入。

Studio 根据当前语言将已知错误码映射到中英文提示，并在适当位置提示用户如何处理。未知错误码或网络失败使用当前语言的通用提示。前端以错误码判断错误，不匹配或直接展示后端诊断原文。

例如，移动文件夹时目标同级顺序已变化，服务端返回 HTTP `409` 和 `order_conflict`，Studio 提示刷新并重新读取文件夹树。

## 前端代码检查

根目录 biome.json 统一维护前端格式与检查规则。frontend/studio/biome.json 和 packages/react-email/biome.json 设置 root: false 并继承根配置；包内保留现有 lint 命令。Bun workspace 管理依赖与脚本，Biome 独立管理检查规则。
