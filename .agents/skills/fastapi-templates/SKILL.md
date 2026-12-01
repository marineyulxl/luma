---
name: fastapi-templates
description: Develop, refactor, and review Luma FastAPI backend features using business modules, explicit transactions, Pydantic validation, dependency injection, and PostgreSQL tests. Includes upstream templates with project-specific adaptation rules.
---

# FastAPI Project Templates

## 灵脑适配规则

先读 AGENTS.md 和现行规格。本节约束项目实际实现；上游示例和 references/details.md 只作实现参考，不据此重建目录或更换模板技术。

- **唯一底座**：保留官方模板 FastAPI、SQLModel、React/Vite、Bun 与 uv。后端入口为 app/main.py，配置为 core/config.py，数据库连接为 core/db.py；不另存旧入口、配置或独立运行分支。
- **模块与模型**：所有业务按 modules/<领域> 组织，账号归 accounts，模板示例归 items，通用运维接口归 system。模块按需维护 models.py、schemas.py、router.py、service.py；accounts 的认证与开发辅助路由可分别放在 auth_router.py、development_router.py。api/ 仅作路由汇总、共享请求依赖与响应；app/models.py 只导入表模型注册同一 SQLModel.metadata，不放业务模型或 Schema 定义，不再新增全局 crud.py 或 utils.py。邮件发送归 core/mail.py，账号邮件内容归 accounts/emails.py。目标契约生成工具归 scripts/contracts。复杂列与约束可用 Field(sa_column=Column(...))，SQL 列表达式使用 sqlmodel.col 保持类型正确。
- **职责**：路由处理 HTTP，服务处理规则及事务。仅在重复、复杂查询或独立职责出现时抽离，不为简单操作铺设通用仓储和多层转发，不提前建空目录。
- **同步与事务**：沿用同步 psycopg，阻塞数据库路由用 def。Session 生命周期由依赖管理，用例显式提交或回滚，相关写入原子完成；不把提交隐式放到依赖 yield 之后。并发任务不共享 Session，耗时密码校验尽量在持锁事务外执行。
- **账号与接口**：当前统一采用模板邮箱注册、登录、用户管理和 Bearer JWT；不恢复旧 username 账号、单所有者初始化或独立双令牌认证。扩展认证须在同一账号体系中实现。业务数据归属从当前用户获取，不接受任意 owner_id；/api/v1 前缀由模板配置统一提供。
- **迁移**：只维护 backend/alembic.ini 和 app/alembic 一条迁移链。迁入业务适配到模板 User，原字段、约束、索引和中文备注逐项核对；不把旧迁移链拼接进来，不复制旧凭据或向旧数据库执行新迁移。
- **验证**：测试统一放 backend/tests。契约、模型及离线 SQL 检查不连接数据库；写数据库测试先核对目标与隔离，沿用随机临时 schema、独立 search_path 和 HTTP get_db 覆盖，结束只清理此次测试 schema；禁止删除 public 下的业务数据。PostgreSQL 约束不以 SQLite 替代验证。
- **文档**：当前 API 与数据库规格描述实际代码；API-TARGET.md、DATABASE-TARGET.md 保留完整业务目标，不把计划当作实现。相关规格与测试随实现一起更新。

## 上游模板参考

以下示例用于理解实现方式，具体应用须遵守上面的项目适配规则。

Production-ready FastAPI project structures with async patterns, dependency injection, middleware, and best practices for building high-performance APIs.

## When to Use This Skill

- Starting new FastAPI projects from scratch
- Implementing async REST APIs with Python
- Building high-performance web services and microservices
- Creating async applications with PostgreSQL, MongoDB
- Setting up API projects with proper structure and testing

## Core Concepts

### 1. Project Structure

```text
backend/
├── app/
│   ├── main.py          # 唯一入口
│   ├── core/           # 配置、连接、安全、邮件发送与共享校验
│   ├── api/            # main.py 汇总、deps.py 依赖、schemas.py 共享响应
│   ├── models.py       # 仅注册业务表模型
│   ├── modules/
│   │   ├── accounts/   # 模型、Schema、用户/认证路由、服务及邮件内容
│   │   ├── items/      # 示例业务模型、Schema、路由与服务
│   │   ├── system/     # 健康与管理员辅助接口
│   │   └── ...         # 其他业务按需实现
│   └── alembic/        # 唯一迁移链
├── tests/modules/      # 按业务测试；公共契约检查在 tests 根目录
├── scripts/contracts/  # 目标契约生成工具
├── alembic.ini
└── pyproject.toml
```

新增业务沿用现有结构；不为迁移旧代码创建第二套入口、认证、配置、迁移或测试目录。API 目标契约生成器不负责注册运行路由。

### 2. Dependency Injection

FastAPI's built-in DI system using `Depends`:

- Database session management
- Authentication/authorization
- Shared business logic
- Configuration injection

### 3. Async Patterns

Proper async/await usage:

- Async route handlers
- Async database operations
- Async background tasks
- Async middleware

### 4. Dependencies

The packages the examples import:

```text
# requirements.txt
fastapi
uvicorn[standard]
pydantic-settings
sqlalchemy[asyncio]>=2.0  # DeclarativeBase; [asyncio] installs greenlet for the async engine
asyncpg                   # PostgreSQL driver: postgresql+asyncpg://...
PyJWT
pwdlib[argon2]
python-multipart          # only for a login route that uses OAuth2PasswordRequestForm

# requirements-dev.txt
pytest
pytest-asyncio
httpx
aiosqlite                 # test database: sqlite+aiosqlite:///:memory:
```

## Detailed worked examples and patterns

Detailed sections (starting with `## Implementation Patterns`) live in `references/details.md`. Read that file when the navigation summary above is insufficient.

## Testing

```python
# tests/conftest.py
import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import create_async_engine, AsyncSession
from sqlalchemy.orm import sessionmaker

from app.main import app
from app.core.database import get_db, Base

TEST_DATABASE_URL = "sqlite+aiosqlite:///:memory:"

# Async fixtures need pytest_asyncio.fixture in pytest-asyncio's default strict mode
@pytest_asyncio.fixture
async def db_session():
    engine = create_async_engine(TEST_DATABASE_URL, echo=True)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    AsyncSessionLocal = sessionmaker(
        engine, class_=AsyncSession, expire_on_commit=False
    )

    async with AsyncSessionLocal() as session:
        yield session
    await engine.dispose()

@pytest_asyncio.fixture
async def client(db_session):
    async def override_get_db():
        yield db_session

    app.dependency_overrides[get_db] = override_get_db

    # httpx 0.28 removed AsyncClient(app=...); use an ASGI transport
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        yield client
    app.dependency_overrides.clear()

# tests/test_users.py
import pytest

@pytest.mark.asyncio
async def test_create_user(client):
    response = await client.post(
        "/api/v1/users/",
        json={
            "email": "test@example.com",
            "password": "testpass123",
            "name": "Test User"
        }
    )
    assert response.status_code == 201
    data = response.json()
    assert data["email"] == "test@example.com"
    assert "id" in data
```
