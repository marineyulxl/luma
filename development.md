# 容器开发与工程工具

## 本地开发

使用本机 PostgreSQL 时，按 [本地开发指南](docs/development/DEVELOPMENT.md) 操作，无需 Docker。本文件说明另一种方式：通过 Docker Compose 提供 PostgreSQL、Mailpit 等服务，本机运行 FastAPI 和 Vite。初始化前核对数据库目标，不向旧 `luma_dev` 应用当前项目的迁移。

在项目根目录启动配套服务：

```bash
docker compose up -d db mailpit
```

进入 `backend` 安装依赖并初始化目标数据库：

```bash
uv sync
uv run bash scripts/prestart.sh
```

启动 FastAPI 开发服务器：

```bash
uv run fastapi dev
```

另开终端，在项目根目录安装前端依赖并启动 Vite：

```bash
bun install
bun run dev
```

可访问的地址：

| 服务 | 地址 |
| --- | --- |
| Studio 开发服务器 | <http://localhost:5173> |
| 后端 | <http://localhost:8000> |
| Swagger UI 接口文档 | <http://localhost:8000/docs> |
| Mailpit 邮件预览 | <http://localhost:8025> |

前端通过 `frontend/studio/.env` 中的 `VITE_API_URL` 连接后端，默认地址为 `http://localhost:8000`。上述 Bash 脚本在 Windows 下需要 Git Bash 或 WSL；原生 PowerShell 的启动命令见本地开发指南。

### 由 FastAPI 托管前端

在 `frontend/studio` 目录构建：

```bash
bun run build
```

产物输出到 `backend/app/frontend`，由 FastAPI 在 <http://localhost:8000> 提供访问。修改前端后，需要重新构建才能更新这份托管产物；Vite 开发服务器不依赖这次构建。

## 使用 Docker Compose 运行完整应用

在根目录执行：

```bash
docker compose run --rm backend bash scripts/prestart.sh
docker compose watch
```

主要地址：

| 服务 | 地址 |
| --- | --- |
| 应用及后端接口 | <http://localhost:8000> |
| Swagger UI 接口文档 | <http://localhost:8000/docs> |
| Adminer 数据库管理 | <http://localhost:8080> |
| Traefik 路由管理 | <http://localhost:8090> |
| Mailpit 邮件预览 | <http://localhost:8025> |

本机 FastAPI 和 Compose 后端都会占用 `8000`，切换运行方式前先停止另一个实例。

首次启动可能需要等待镜像和服务准备完成。使用 `docker compose logs` 查看全部日志，或用 `docker compose logs backend` 只看后端日志。

## Mailpit

[Mailpit](https://mailpit.axllent.org) 用于接收本地开发邮件并在网页展示，不向真实收件人投递。本机后端使用 `localhost:1025`，容器内后端使用 `mailpit` 服务名；预览入口为 <http://localhost:8025>。

## Compose 文件和环境变量

- `compose.yml`：各环境共用的服务配置，默认加载。
- `compose.override.yml`：本地开发设置，例如端口映射、源码挂载和自动重载，默认叠加加载。
- `compose.deploy.yml`：部署设置，包括 HTTPS 和证书处理，部署时显式与 `compose.yml` 合并。

本机后端从根目录 `.env` 读取配置，Compose 也使用该文件做变量替换，并向容器传入所需值。修改配置后重新启动服务，例如：

```bash
docker compose watch
```

## 本地环境文件

仓库提供不含真实凭据的 `.env.example`。本地 `.env` 保存当前机器的连接和密钥，已由 `.gitignore` 排除，不提交到 Git。

本机进程使用本机数据库地址；Compose 会将数据库和 SMTP 地址改为容器服务名。部署使用独立配置，不复制本机开发凭据；具体步骤见 [Docker Compose 部署指南](deployment-docker-compose.md)。

## Git 提交前检查与格式化

项目保留 [prek](https://prek.j178.dev/) 配置，规则在根目录 `.pre-commit-config.yaml`。它可以运行代码检查和格式化；是否安装自动钩子由开发者选择，配置文件存在不代表钩子已启用。

### 安装自动钩子

`prek` 已列入开发依赖。在根目录运行以下命令，可安装或替换提交前钩子：

```bash
uv run prek install -f
```

`-f` 会覆盖同名钩子，执行前确认没有需要保留的自定义逻辑。

安装后，每次执行：

```bash
git commit
```

都会运行配置的提交前检查。若检查器改写文件，核对结果后重新暂存再提交。

### 手动运行

在项目根目录执行：

```bash
uv run prek run --all-files
```

首次运行部分检查器可能下载工具和规则，需要可用的网络连接。
