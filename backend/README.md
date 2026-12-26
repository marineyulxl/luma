# 后端开发

## 环境要求

- PostgreSQL：使用本机安装或 Docker Compose 提供的服务。
- [uv](https://docs.astral.sh/uv/)：管理 Python 依赖与虚拟环境。
- 项目要求的 Python 版本见 `pyproject.toml`。

## 本机开发

Windows 和本机 PostgreSQL 的操作以 [项目开发指南](../docs/development/DEVELOPMENT.md) 为准，无需 Docker。以下是使用 Compose 数据库的另一种方式，初始化前必须核对目标。

在项目根目录启动 PostgreSQL 和 Mailpit：

```console
$ docker compose up -d db mailpit
```

进入 `backend` 安装依赖、初始化数据库并启动服务：

```console
$ uv sync
$ uv run bash scripts/prestart.sh
$ uv run fastapi dev
```

后端地址为 `http://localhost:8000`，接口文档为 `http://localhost:8000/docs`。Bash 脚本需要 Git Bash、WSL 或相应的 Linux 环境。

## 代码组织与日常修改

后端命令从 `backend` 目录用 `uv run` 执行。编辑器使用根目录工作区的 Python 解释器：Windows 为 `.venv/Scripts/python.exe`，Linux 和 macOS 为 `.venv/bin/python`。

业务代码放在 `app/modules/<领域>/`：

| 文件 | 职责 |
| --- | --- |
| `models.py` | SQLModel 数据表模型 |
| `schemas.py` | 请求和响应校验 |
| `router.py` | HTTP 接口 |
| `service.py` | 需要复用的业务规则与事务 |

`app/models.py` 只导入并注册各业务表模型，`app/api/main.py` 只汇总路由。简单功能不必提前创建所有层次。

## 编辑器调试

Cursor、VS Code 或 PyCharm 先选择工作区解释器，再按需要配置 FastAPI 调试。当前不保证仓库内已经提供完整的编辑器启动配置。

测试使用 pytest，可以在终端运行，也可以配置编辑器的测试入口。不要把解释器误选成系统 Python 或旧项目的虚拟环境。

## 通过 Compose 运行应用

在项目根目录执行：

```console
$ docker compose run --rm backend bash scripts/prestart.sh
$ docker compose watch
```

应用地址为 `http://localhost:8000`。

### 本地覆盖配置

`compose.override.yml` 提供本地端口、源码同步、镜像重建和后端重载设置。不显式列出配置文件时，Compose 会自动加载它。

进入后端容器：

```console
$ docker compose exec backend bash
```

## 后端测试

在 `backend` 目录运行：

```console
$ uv run bash scripts/test.sh
```

也可以直接运行 `uv run pytest -q`。用例放在 `backend/tests`，接口和服务测试按业务放在 `tests/modules`。

数据库测试固定使用独立库 `luma_test`，首次[创建测试库](../docs/development/DEVELOPMENT.md#构建与测试)后即可运行。每轮自动创建并清理独立 schema，HTTP 请求也通过隔离连接执行。邮件发送在测试中模拟。

仓库保留 GitHub Actions 测试配置；远程是否运行成功，以对应工作流结果为准。

### 容器内测试入口

在仓库根目录使用专用测试项目，并确认测试端口可用。

```bash
export COMPOSE_FILE=compose.yml:compose.override.yml:compose.test.yml
export COMPOSE_PROJECT_NAME=luma-test
docker compose build backend
docker compose up -d --wait db
docker compose run --rm backend bash scripts/tests-start.sh
```

仅在测试专用 Docker 配置中允许通过 `db` 服务名连接 `luma_test`。切回日常开发前，在当前终端执行 `unset COMPOSE_FILE COMPOSE_PROJECT_NAME`。

### 测试覆盖率

通过 `scripts/test.sh` 运行时会生成 `htmlcov/index.html`，可在浏览器打开查看。直接运行 pytest 不会自动生成覆盖率报告。

## 数据库迁移

模型修改和数据库结构变更通过 Alembic 管理。在 `backend` 目录操作，Alembic 从 `app/models.py` 导入完整模型注册。

模型变更后生成版本：

```console
$ uv run alembic revision --autogenerate -m "Add column last_name to User model"
```

检查生成文件中的字段、约束、索引、备注和降级逻辑，并将迁移文件纳入 Git。自动生成不保证数据迁移一定安全。

核对数据库目标后执行：

```console
$ uv run alembic upgrade head
```

应用启动不使用 `create_all` 自动建表。已经应用的迁移不删除、不改写；测试临时 schema 的初始化不属于正式数据库迁移。当前项目已建立迁移历史，不能套用模板中删除旧版本再重建的初始化做法。

## 邮件模板

邮件模板使用 [React Email](https://react.email)，代码在根目录 `packages/react-email/`。其中 `emails` 保存各类邮件组件，`ui` 保存布局、标题、按钮、链接和提示块等共享组件。

生成的 HTML 位于 `backend/app/email-templates/`，后端实际发送这些文件，不手工修改生成产物。

在项目根目录启动邮件预览：

```console
$ bun run email:dev
```

后端传入的数据通过 Jinja 占位符声明，例如 `username = "{{ username }}"`。账号邮件上下文在 `app/modules/accounts/emails.py` 的 `generate_*_email()` 中生成；新增占位符时同步维护上下文，通用测试邮件见 `app/core/mail.py`。

修改完成后重新导出：

```console
$ bun run email:export
```
