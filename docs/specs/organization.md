# 空间与分类管理

## 开发范围

依据 [PRD · 知识空间与动态分类](../product/PRD.md#spc知识空间与动态分类beta) 和 [设计规范 · 导航与布局参考](../design/DESIGN.md#导航与布局参考)，交付 Beta 阶段的空间和分类目录。

- 初始空间为空。用户可创建、重命名、排序、删除空间，以及创建、重命名、排序、移动和删除多级分类。
- 侧栏展示可展开的目录树；点击节点打开对应记录列表，目录的新建笔记操作预填当前空间和分类。自由新建笔记允许无归属。
- 空间和分类支持内置图标、Emoji、图片上传，可替换及恢复默认图标。图标设置持久化，图片按私人附件权限管理。
- 同级名称不可重复；分类父子必须属于同一空间，禁止循环移动。删除含子级或正常、回收站记录的目录时阻止操作。

本次开发先完成真实目录的管理和浏览框架。记录列表读取、笔记自动保存依赖记录模块接口；图片图标依赖附件上传与下载；备份恢复时必须保留目录图标。标签管理后续在本文件扩展。

## 实现方案

### 后端与数据库

复用 [organization 模型与 Schema](../../backend/app/modules/organization/) 及现有 SQLModel 迁移链。Space、Category 的基础表、图标、创建幂等字段及排序索引已在模型和迁移中定义，业务路由与服务尚未实现。

- 新增 organization/router.py、service.py，注册到 api/main.py。所有查询与写入按当前账号 owner_id 限定。
- 复用目录模型及名称规范化规则，按 [目标数据库设计](../architecture/DATABASE-TARGET.md#目录管理待实现变更) 补充图标、创建幂等字段及排序索引。通过 Alembic 迁移保留已有数据。
- 创建、修改、移动、排序、删除采用显式事务。并发排序与删除遵循目标契约的锁及版本检查；记录归属写入沿用同一锁协议。
- 图片上传复用 attachments 模块，图标引用已有附件 ID；PNG、JPG、WebP 经服务端校验后才能关联。已被目录引用的附件禁止直接删除。

### API 接口

完整请求、响应和错误规则见 [目标接口契约与 JSON 示例](../architecture/API-TARGET.md#目录接口示例)。本次使用以下接口。

| 方法 | 路径 | 用途 | 请求 | 成功响应 | 状态 |
| --- | --- | --- | --- | --- | --- |
| GET | /api/v1/spaces | 空间列表 | limit、cursor | 200 SpacePage | 待实现 |
| POST | /api/v1/spaces | 创建空间 | SpaceCreate | 201 SpaceDetail；幂等重试 200 | 待实现 |
| GET | /api/v1/spaces/{space_id} | 空间详情 | 无请求体 | 200 SpaceDetail | 待实现 |
| PATCH | /api/v1/spaces/{space_id} | 修改名称、简介、图标 | SpacePatch | 200 SpaceDetail | 待实现 |
| DELETE | /api/v1/spaces/{space_id} | 删除空空间 | expected_updated_at | 204 无响应体 | 待实现 |
| PUT | /api/v1/spaces/order | 空间排序 | OrderRequest | 204 无响应体 | 待实现 |
| GET | /api/v1/spaces/{space_id}/categories | 分类列表 | limit、cursor | 200 CategoryPage | 待实现 |
| POST | /api/v1/spaces/{space_id}/categories | 创建分类 | CategoryCreate | 201 CategoryDetail；幂等重试 200 | 待实现 |
| GET | /api/v1/categories/{category_id} | 分类详情 | 无请求体 | 200 CategoryDetail | 待实现 |
| PATCH | /api/v1/categories/{category_id} | 修改名称、图标、父级与顺序 | CategoryPatch | 200 CategoryDetail | 待实现 |
| DELETE | /api/v1/categories/{category_id} | 删除空分类 | expected_updated_at | 204 无响应体 | 待实现 |
| POST | /api/v1/attachments | 上传图片图标 | multipart/form-data | 201 AttachmentDetail；幂等重试 200 | 依赖附件 |
| GET | /api/v1/attachments/{attachment_id}/download | 读取图片图标 | 无请求体 | 200 binary | 依赖附件 |
| GET | /api/v1/contents | 读取选中目录记录 | space_id、category_id、limit、cursor | 200 ContentPage | 依赖记录 |

### 前端

沿用 Studio 的 TanStack Router、React Query、i18next 和 shadcn/ui。目录组件归入 frontend/studio/src/components/Sidebar/，目录浏览路由在 routes/_layout/ 下，复用已生成 API 客户端。

- 空间行与分类行统一处理节点缩进、展开、选中及悬停操作；「+」创建节点，更多菜单管理节点及在此新建笔记。移动端通过可触控菜单提供同等操作。
- 目录树使用服务端数据，获取完整分类分页后按 parent_id 组树并按 sort_order、id 排序。展开偏好在当前浏览器按账号保存，选中节点由路由确定。
- 图标选择器支持 Emoji Mart（本地数据）、Lucide React 和图片上传。图片按认证请求获取 Blob 并释放 URL；默认图标支持浅色和深色主题。
- 拖拽提交目标顺序，失败后回到服务端顺序并显示原因；同时提供菜单移动和排序操作。目录选中后中栏展示记录列表，右栏展示记录正文。
- 加载、空目录、失败、名称冲突、并发冲突均有可见反馈；新建或修改成功后刷新对应查询缓存。

## 开发任务

- [x] T001 补全 backend/app/modules/organization/models.py 与 schemas.py，新增 Alembic 迁移 a2f7e9c4b610，更新目标契约生成产物。
- [ ] T002 实现 organization/service.py、router.py 及 api/main.py 注册，完成空间、分类查询与增删改。
- [ ] T003 实现排序、分类移动、并发校验与非空目录删除检查，覆盖重复请求、跨账号及非法父级。
- [ ] T004 完成附件上传、鉴权读取和引用检查，接通目录图片图标持久化。
- [ ] T005 生成 Studio API 客户端；在 components/Sidebar/ 实现目录树、创建和管理弹窗、排序、图标选择与中英文反馈。
- [ ] T006 接入目录路由及展开偏好，向新建笔记页传递空间、分类，待记录模块完成后验证真实列表与保存归属。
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

当前验证（2026-12-07）：T001 后端完整回归 92 项通过，覆盖图标组合、移动请求校验、目标 OpenAPI 一致性、PostgreSQL 临时 schema 迁移回退及升级、存量目录保留、幂等唯一约束、跨账号附件引用和排序索引。Ruff、mypy、全迁移链离线 SQL 生成通过。新迁移已应用至本机 luma，Alembic check 无差异。目录业务接口、上传、拖拽和端到端验收尚未运行。
