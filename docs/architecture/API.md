# API 契约

## 当前运行接口

当前接口沿用模板，前缀由 backend/app/core/config.py 中的 API_V1_STR 定义，默认 /api/v1。路由由 backend/app/api/main.py 汇总，请求响应模型在 app/modules 各业务的 schemas.py，共享响应位于 app/api/schemas.py。开发时以 http://localhost:8000/docs 及 /api/v1/openapi.json 为准。

现有接口包含账号密码登录（兼容旧邮箱）、刷新会话、退出登录、用户管理、密码恢复与示例 Item 管理，尚未提供灵脑记录、导入及思考脉络 API。Studio 的生成客户端位于 frontend/studio/src/client，按运行时 OpenAPI 重新生成。

## 灵脑目标接口

原有 93 项业务接口及权限规则保留在 [灵脑目标 API 规格](API-TARGET.md)。api/openapi.json 同为旧目标规格快照，不能当作模板已实现接口，也不能直接用于覆盖 Studio 客户端。

契约生成器和模块 Schema 保留在 scripts/contracts/openapi.py、business.py 与 app/modules。93 项目标操作均标为 planned，不把旧项目的四个认证端点标成模板已实现。当前账号接口以已调整的运行时路由为准，后续业务接口在同一应用、同一认证下实现。

## 认证接口

| 方法与路径 | 输入 | 结果 |
| --- | --- | --- |
| POST /api/v1/login/access-token | 表单 username（自定义账号，兼容旧邮箱）、password | 返回 Access Token，设置刷新 Cookie；超过登录频率限制返回 429 和 Retry-After |
| POST /api/v1/login/refresh | 刷新 Cookie | 返回新 Access Token，轮换刷新 Cookie；无效返回 401 |
| POST /api/v1/login/logout | 刷新 Cookie | 撤销会话并清除 Cookie；重复退出成功 |

以上三项要求 Origin 与 FRONTEND_HOST 一致，否则返回 403。会话存储与期限见 [系统设计](ARCHITECTURE.md)。业务接口使用 Authorization: Bearer；无效、过期或已撤销的会话返回 401，权限不足返回 403。

当前不提供公开注册接口 /api/v1/users/signup，账号由管理方式创建。登录使用账号与密码，兼容已有邮箱账号。
