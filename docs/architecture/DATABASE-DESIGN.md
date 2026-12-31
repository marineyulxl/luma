# 数据库设计

## 当前模型

所有表使用 SQLModel，共享 SQLModel.metadata，由 backend/app/models.py 注册。app/modules/accounts/models.py 中的 User 是唯一账号模型，业务 owner_id 统一关联 user.id。

| 范围 | 表 |
| --- | --- |
| 模板与认证 | user、item、auth_session |
| Studio 对话 | ai_threads、ai_messages |
| 记录 | contents、content_bodies、note_revisions、content_relations、content_sources、index_jobs |
| 目录 | folders、tags、content_tags |
| 附件 | attachments、content_attachments |
| 来源与导入 | sources、source_versions、raw_assets、import_jobs、import_items、conversations、conversation_messages、ingestion_runs、normalized_documents |

共 25 张表。业务模型按领域维护在 app/modules/*/models.py，原字段类型、约束、索引与中文备注已保留。完整业务字段设计见 [数据库目标](DATABASE-TARGET.md)，其中旧账号和会话部分不代表当前实现。

## 迁移

迁移 `c3d710ba2f86` 接在 `b71ef213ae04` 后。[Studio 对话](../../backend/app/modules/ai/models.py)独立于网页收藏。会话按账号和更新时间索引，保存首问标题和当前末条消息 ID。消息以会话 ID 和消息 ID 组成主键，保留父消息 ID、时间和经校验的 JSONB 消息体。写入时锁定所属会话并核对末条消息。删除账号级联删除会话和消息。回退会删除这两张表，已在临时 schema 验证回退和升级。本机开发库只执行升级。

迁移 `b71ef213ae04` 接在 `a91f8e32d512` 后。将空间迁为顶层文件夹，原分类的上级取父分类或原空间。笔记的 `folder_id` 优先取原分类，其次取原空间，均为空时保持未归类。迁移覆盖回收站，保留笔记 ID 与父笔记关系。回退按当前顶层拆回空间，嵌套文件夹的简介在旧结构中无法保留。

迁移 `a91f8e32d512` 接在 `f6c9a82db134` 后。标签增加颜色和账号内唯一创建请求编号。新增历史表和正文调度时间，按已有笔记当前状态建立基线，沿用附件引用表保护历史图片。重建正文检索文本时合并相邻行内文本，不改结构化正文。回退将删除历史快照、历史图片引用、标签颜色和调度字段，不还原旧纯文本分隔方式。

2026-12-22 的迁移 `f6c9a82db134` 在 `contents` 增加可空的 `parent_note_id`、默认值为 1 的正整数 `location_version`，以及按所有者和父笔记查询的索引。同账号复合外键限制父级，检查约束禁止自身引用。服务层在账号锁内校验目录和祖先关系。存量记录保留原空间及分类，初始父级为空。回退会丢失新增层级和位置版本，原有正文表及附件关联表不受影响。升级与回退在临时 schema 验证，本机开发库只执行升级。

2026-12-07：空间与分类迁移 a2f7e9c4b610、认证迁移 e4b8c1d2a709 已在临时 schema 验证，并应用至本机 luma；Alembic check 无差异。目录字段见[目录字段扩展](DATABASE-TARGET.md#文件夹图标与排序)。auth_session 新增 last_refreshed_at（timestamptz、非空、默认 now()），存量会话保留原绝对到期时间。

只维护 backend/alembic.ini 和 app/alembic。业务迁移 b4c8d2e6f901 接在模板 fe56fa70289e 后，新增 20 张业务表；不引入旧迁移链。

2026-12-01 已在本机 luma 应用迁移，版本为 b4c8d2e6f901，22 张表已建立，Alembic 模型一致性检查通过。连接角色 luma_app 无超级用户、创建数据库或创建角色权限，凭据只保存在本地 .env。

旧 luma_dev 的 23 张业务表（包括 users）在迁移前均为 0 行；旧库保留且未修改。以后发现其他来源的数据时，须单独核对来源与账号映射，不直接套用旧迁移历史。
