# 灵脑后端

以下路径相对 `backend/`。项目根目录的协作约定同样适用。

- 业务实现放在 `app/modules/<领域>/`。路由处理 HTTP，服务处理业务规则与事务。路由在 [api/main.py](app/api/main.py) 汇总，表模型在 [models.py](app/models.py) 注册，迁移沿用 `app/alembic/` 单链。
- 认证以 [账号规格](../docs/specs/accounts.md) 和 [请求依赖](app/api/deps.py) 为准。账号密码登录、兼容旧邮箱、双 Token、公开注册关闭。忽略模板中与此冲突的邮箱注册示例。私人读写按当前用户限定归属，关联对象也要校验，不能信任客户端传入的所有者。
- 沿用同步 psycopg。阻塞数据库路由用 `def`，`get_db` 只管理会话生命周期。相关写入由用例统一提交或回滚，保持原有锁顺序、幂等和版本冲突语义。
- 修改运行接口时核对 [API](../docs/architecture/API.md) 与 Studio 调用方。仅修改目标契约时用 `uv run python -m scripts.export_openapi --check` 校验目标快照。模型变更核对 [数据库设计](../docs/architecture/DATABASE-DESIGN.md) 与升级、回退路径。

## 本地验证

写库前核对 `FASTAPI_ENV=development`、本机专用开发库及 [隔离实现](tests/database.py)。确认本次测试使用随机 `luma_test_*` schema 和独立 `search_path`，HTTP 测试覆盖 `get_db`。不打印凭据，不清理 `public`，不在日常库验证迁移回退。

- 后端按影响运行 `uv run pytest -q tests/modules/<模块>`，共享依赖变化可扩大到 `uv run pytest -q`。
- Studio 联调用 `uv run python -m scripts.run_studio_tests`，可追加 `tests/note-save.spec.ts` 等文件。该入口隔离端口、数据库 schema 和附件目录，需 Node、前端依赖和 Playwright 浏览器。
