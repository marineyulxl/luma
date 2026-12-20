# 空间与分类管理

## 开发范围

依据 [PRD · 知识空间与动态分类](../product/PRD.md#spc知识空间与动态分类beta) 和 [设计规范 · 导航与布局参考](../design/DESIGN.md#导航与布局参考)，交付 Beta 阶段的空间和分类目录。

- 初始空间为空。用户可创建、重命名、排序、删除空间，以及创建、重命名、排序、移动和删除多级分类。
- 侧栏目录树为每行预留展开按钮的位置，叶节点和可展开节点按相同规则缩进。
- 桌面端从侧栏顶部收起，收起后点击 Logo 展开；悬停或键盘聚焦时显示展开图标。移动端从页面顶栏打开目录抽屉。
- 侧栏展示可展开的目录树；点击节点打开对应记录列表，目录的新建笔记操作预填当前空间和分类。自由新建笔记允许无归属。
- 空间和分类支持内置图标、Emoji、图片上传，可替换及恢复默认图标。图标设置持久化，图片按私人附件权限管理。
- 同级名称不可重复；分类父子必须属于同一空间，禁止循环移动。删除含子级或正常、回收站记录的目录时阻止操作。

当前已接入目录浏览、创建、编辑和图片图标。直属记录列表、自动保存与重开见[笔记模块](content.md)。删除、排序与移动已有后端接口，Studio 操作入口和展开偏好持久化待接入。备份恢复时须保留目录图标。标签管理后续在本文件扩展。

## 实现方案

### 后端与数据库

复用 [organization 模型与 Schema](../../backend/app/modules/organization/) 及现有 SQLModel 迁移链。空间、分类和图片图标的业务接口已实现。

- 新增 organization/router.py、service.py，注册到 api/main.py。所有查询与写入按当前账号 owner_id 限定。
- 复用目录模型及名称规范化规则，按 [目标数据库设计](../architecture/DATABASE-TARGET.md#目录管理待实现变更) 补充图标、创建幂等字段及排序索引。通过 Alembic 迁移保留已有数据。
- 创建、修改、移动、排序、删除采用显式事务。并发排序与删除遵循目标契约的锁及版本检查；记录归属写入沿用同一锁协议。
- 图片上传复用 attachments 模块，图标引用已有附件 ID；PNG、JPG、WebP 经服务端校验后才能关联。已被目录引用的附件禁止直接删除。PostgreSQL 的外键冲突与 RESTRICT 冲突均转为 HTTP 409，删除目录返回 `directory_not_empty`，删除附件返回 `reference_conflict`。

### API 接口

完整请求、响应和错误规则见 [目标接口契约与 JSON 示例](../architecture/API-TARGET.md#目录接口示例)。本次使用以下接口。

| 方法 | 路径 | 用途 | 请求 | 成功响应 | 状态 |
| --- | --- | --- | --- | --- | --- |
| GET | /api/v1/spaces | 空间列表 | limit、cursor | 200 SpacePage | 已实现 |
| POST | /api/v1/spaces | 创建空间 | SpaceCreate | 201 SpaceDetail；幂等重试 200 | 已实现 |
| GET | /api/v1/spaces/{space_id} | 空间详情 | 无请求体 | 200 SpaceDetail | 已实现 |
| PATCH | /api/v1/spaces/{space_id} | 修改名称、简介、图标 | SpacePatch | 200 SpaceDetail | 已实现 |
| DELETE | /api/v1/spaces/{space_id} | 删除空空间 | expected_updated_at | 204 无响应体 | 已实现 |
| PUT | /api/v1/spaces/order | 空间排序 | OrderRequest | 204 无响应体 | 已实现 |
| GET | /api/v1/spaces/{space_id}/categories | 分类列表 | limit、cursor | 200 CategoryPage | 已实现 |
| POST | /api/v1/spaces/{space_id}/categories | 创建分类 | CategoryCreate | 201 CategoryDetail；幂等重试 200 | 已实现 |
| GET | /api/v1/categories/{category_id} | 分类详情 | 无请求体 | 200 CategoryDetail | 已实现 |
| PATCH | /api/v1/categories/{category_id} | 修改名称、图标、父级与顺序 | CategoryPatch | 200 CategoryDetail | 已实现 |
| DELETE | /api/v1/categories/{category_id} | 删除空分类 | expected_updated_at | 204 无响应体 | 已实现 |
| POST | /api/v1/attachments | 上传图片图标 | multipart/form-data | 201 AttachmentDetail，幂等重试返回 200 | 已实现 |
| GET | /api/v1/attachments/{attachment_id}/download | 读取图片图标 | 无请求体 | 200 图片二进制 | 已实现 |
| DELETE | /api/v1/attachments/{attachment_id} | 删除未被引用的图片 | 无请求体 | 204 无响应体 | 已实现 |
| GET | /api/v1/contents | 读取选中目录记录 | space_id、category_id、title、limit、offset | 200 ContentPage，next_cursor 为下一页 offset | 已实现 |

### 前端

沿用 Studio 的 TanStack Router、React Query、i18next 和 shadcn/ui。目录组件归入 frontend/studio/src/components/Sidebar/，目录浏览路由在 routes/_layout/ 下，复用已生成 API 客户端。

- 侧栏「+」新建空间，目录行的「⋯」菜单提供编辑和新建子分类。「编辑」进入目录详情，桌面端自动聚焦标题。详情页标题按 Enter 或离开输入框时保存，图标在标题区直接选择。新建目录使用创建弹窗。
- 目录详情标题默认以正文标题显示，点击后进入原位编辑。顶栏展示可导航的目录路径，宽屏显示上次编辑时间。侧栏 Logo 下方的全局搜索入口当前禁用。
- 桌面在空间或分类行上点击右键可在指针位置打开菜单，菜单操作与「⋯」一致。
- 桌面目录行在悬停、键盘聚焦或菜单打开时显示「⋯」，触屏和窄屏下始终显示。
- 目录行的「⋯ → 在此新建笔记」打开编辑页，预填该空间及分类。侧栏主导航的「新建笔记」进入无归属编辑页。笔记持久化和目录内记录列表依赖记录模块。
- 目录树使用服务端数据，获取完整分类分页后按 parent_id 组树并按 sort_order、id 排序。选中节点由路由确定。当前展开状态保存在组件内，按账号持久化待实现。
- 编辑目录时点击「选择图标」打开贴近图标按钮的浮层，优先在按钮下方展示。浮层包含 Emoji Mart 表情选择、Lucide 内置图标及图片上传三个标签页。选中后关闭浮层，编辑界面保留预览，随目录一同保存。Emoji 数据和中英文面板文字随 Studio 打包。
- 当前目录详情展示直属记录，点击记录进入编辑页。待接入拖拽和菜单移动、排序，失败后回到服务端顺序并显示原因。
- 加载、空目录、失败、名称冲突、并发冲突均有可见反馈；新建或修改成功后刷新对应查询缓存。

目录编辑读取业务错误码及 422 校验类型，使用当前语言展示名称、排序及关联等错误。

## 开发任务

- [x] T001 补全 backend/app/modules/organization/models.py 与 schemas.py，新增 Alembic 迁移 a2f7e9c4b610，更新目标契约生成产物。
- [x] T002 实现空间和分类查询与增删改，支持创建幂等、版本校验及非空删除保护。
- [x] T003 实现空间排序、分类移动和同级排序，校验目标顺序、非法父级及过期版本。
- [x] T004 完成图片附件上传、鉴权读取和引用检查，接通空间与分类图片图标持久化。
- [ ] T005 已生成 Studio API 客户端，接通目录树、创建弹窗、详情编辑、Emoji 选择器及中英文反馈。后续接入目录删除、排序和移动。
- [ ] T006 已接通空间和分类详情路由、直属子分类、新建笔记归属预填、记录列表和正文保存。展开偏好待接入。
- [ ] T007 在 backend/tests/modules/organization/ 验证接口及数据库约束，在 frontend/studio/tests/ 验证桌面、移动端目录操作；同步现行 API、数据库及测试文档。
- [ ] T008 在数据管理模块交付完整备份时验证目录图标随备份恢复。

## 验收标准

| 场景 | 预期结果 |
| --- | --- |
| 空间管理（AC-11） | 首次为空；创建、重命名两个空间并排序，刷新后名称与顺序一致；同名被拒绝 |
| 分类管理（AC-12） | 创建至少三级分类，拖拽同级排序及移动至同空间其他父级；刷新后结构、顺序、展开偏好一致 |
| 非法移动 | 移到自身、后代、其他空间或其他账号的节点均失败，原树保持不变 |
| 删除（AC-13） | 含记录（含回收站）或子级节点的目录删除失败；空目录删除成功 |
| 图标（AC-53） | 分别设置 Emoji、内置图标和上传图片，刷新后仍显示；恢复默认成功；其他账号不能读取图片或修改目录 |
| 幂等与并发 | 重试相同创建请求仅生成一个节点；名称冲突、过期版本、失效顺序返回契约约定错误并保留本地修改 |
| 新建笔记 | 顶部新建不强制填归属；从目录新建自动预填归属，保存后能从对应目录和全部记录重新打开（依赖记录模块） |
| 响应式与偏好 | 展开、折叠侧栏、触控菜单、中文英文切换、浅色深色模式均可操作；用户目录名保留原文 |
| 备份（AC-53） | 完整备份恢复后图标类型、值与图片内容一致（依赖数据管理模块） |

当前验证（2026-12-08）：后端 106 项测试通过。目录接口覆盖创建重试、跨账号隔离、图标修改、排序移动及冲突保护。图片图标覆盖内容和大小校验、幂等重传、鉴权下载、空间与分类引用及解除引用后删除。Studio 桌面和移动端的两项浏览器测试通过，覆盖新建空间与分类、通过目录菜单修改名称和上传图标，以及刷新后重新读取图片。测试使用本机 PostgreSQL 临时 schema 和临时文件目录。

PostgreSQL 18.7 验证（2026-12-20）：目录和图片图标的删除冲突用例均通过。目标 OpenAPI 快照重新导出后，完整后端回归 111 项通过。
