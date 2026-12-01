# 数据库设计

## 当前模型

所有表使用 SQLModel，共享 SQLModel.metadata，由 backend/app/models.py 注册。app/modules/accounts/models.py 中的 User 是唯一账号模型，业务 owner_id 统一关联 user.id。

| 范围 | 表 |
| --- | --- |
| 模板 | user、item |
| 记录 | contents、content_bodies、content_relations、content_sources、index_jobs |
| 目录 | spaces、categories、tags、content_tags |
| 附件 | attachments、content_attachments |
| 来源与导入 | sources、source_versions、raw_assets、import_jobs、import_items、conversations、conversation_messages、ingestion_runs、normalized_documents |

共 22 张表。业务模型按领域维护在 app/modules/*/models.py，原字段类型、约束、索引与中文备注已保留。旧独立用户表和两张会话表不再引入。完整业务字段设计见 [数据库目标](DATABASE-TARGET.md)，其中旧账号和会话部分不代表当前实现。

## 迁移

只维护 backend/alembic.ini 和 app/alembic。业务迁移 b4c8d2e6f901 接在模板 fe56fa70289e 后，新增 20 张业务表；不引入旧迁移链。

2026-12-01 已在本机 luma 应用迁移，版本为 b4c8d2e6f901，22 张表已建立，Alembic 模型一致性检查通过。连接角色 luma_app 无超级用户、创建数据库或创建角色权限，凭据只保存在本地 .env。

旧 luma_dev 的 23 张业务表（包括 users）均为 0 行，无需迁移账号或业务记录；旧库保留且未修改。当前 luma 也没有业务记录或初始化账号。以后发现其他来源的数据时，须单独核对来源与账号映射，不直接套用旧迁移历史。
