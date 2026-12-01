# 测试与验收

| 场景 | 预期结果 | 验证 |
| --- | --- | --- |
| Studio 构建 | 输出到 backend/app/frontend | 2026-11-30 通过 |
| 目标业务契约 | Schema、完整规格和 JSON 产物一致 | 2026-12-01 通过 |
| 模型统一 | 业务表共用 SQLModel.metadata，所有者关联唯一用户表 | 2026-12-01 通过 |
| 业务迁移 | 在模板迁移链新增 20 张业务表 | 2026-12-01 已建表，Alembic check 通过 |
| 注册与登录 | 正确凭据登录并读取用户，错误凭据被拒绝 | 2026-12-01 临时 schema 回归通过 |
| 记录流程 | 新建、保存、再次打开 | 待业务接口实现 |

2026-12-01：后端完整回归 83 项通过，覆盖登录、注册、密码找回、用户与 Item 接口、服务、目标契约及模型注册。测试按业务放在 tests/modules，公共契约和模型检查保留在 tests 根目录。Ruff、mypy（54 个应用源文件）和 ty 检查通过。

数据库测试使用随机临时 schema，独立连接只设置该 schema 的 search_path，HTTP get_db 也覆盖为此连接。测试邮件不外发。测试前后 public 下全部数据摘要一致，没有遗留测试 schema。目录重构前后 OpenAPI 和 PostgreSQL DDL 摘要完全一致，Alembic check 无差异。

修复了 Windows 下邮件模板默认 GBK 解码失败的问题，改为 UTF-8。未执行迁移回退、浏览器交互或 Docker 验证。

Playwright 已收集 7 个文件、62 个用例，未执行。此前 Compose / CI 的 YAML 与路径检查通过，尚未运行 Docker。

数据库初始化：旧 luma_dev 的 23 张业务表全部为 0 行；新 luma 的 22 张表也全部为 0 行。迁移版本 b4c8d2e6f901，无模型差异；未创建账号、插入演示数据或修改旧库。
