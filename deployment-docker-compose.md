# Docker Compose 部署

可以使用 Docker Compose 将项目部署到自己的服务器。现有配置使用 Traefik 接收请求、分发流量并处理 HTTPS。当前项目尚未完成真实容器部署验收，下文是配置与操作说明。

## 准备工作

- 准备可连接的远程服务器。
- 将应用域名和需要公开的辅助服务子域名解析到该服务器，例如 `fastapi-project.example.com` 和 `adminer.fastapi-project.example.com`。
- 在服务器安装并配置 [Docker Engine](https://docs.docker.com/engine/install/)，不需要 Docker Desktop。

## 上传代码

以下命令在支持 `rsync` 的终端执行：

```bash
rsync -av --exclude=".git/" --filter=":- .gitignore" ./ root@your-server.example.com:/root/code/app/
```

`--filter=":- .gitignore"` 复用 Git 忽略规则，排除虚拟环境、依赖目录和本地 `.env` 等文件。服务器上的部署变量需要单独配置。

## 配置应用

### 普通环境变量

设置域名、项目名和初始管理员邮箱：

```bash
export DOMAIN=fastapi-project.example.com
export PROJECT_NAME="Full Stack FastAPI Project"
export FIRST_SUPERUSER=admin@example.com
```

按需设置：

| 变量 | 用途 |
| --- | --- |
| `SMTP_HOST` | 邮件服务商的 SMTP 地址 |
| `SMTP_USER` | SMTP 登录账号 |
| `EMAILS_FROM_EMAIL` | 发件邮箱 |
| `SENTRY_DSN` | Sentry 的连接配置 |

### 密钥和密码

分别生成数据库密码、令牌签名密钥和初始管理员密码：

```bash
export POSTGRES_PASSWORD="$(python -c 'import secrets; print(secrets.token_urlsafe(32))')"
export SECRET_KEY="$(python -c 'import secrets; print(secrets.token_urlsafe(32))')"
export FIRST_SUPERUSER_PASSWORD="$(python -c 'import secrets; print(secrets.token_urlsafe(32))')"
```

邮件服务需要认证时，再设置 `SMTP_PASSWORD`。这些变量在当前终端进程生效；使用服务管理或自动部署时，需要通过相应环境配置注入。

## 执行部署

```bash
cd /root/code/app/
docker compose -f compose.yml -f compose.deploy.yml build
docker compose -f compose.yml -f compose.deploy.yml run --rm backend bash scripts/prestart.sh
docker compose -f compose.yml -f compose.deploy.yml up -d
```

显式指定两个文件，可以合并公共配置和生产部署配置，同时排除本地 `compose.override.yml`。部署配置增加 HTTPS 和自动证书处理。

后端镜像构建阶段会编译 Studio，因此服务器不需要另行安装 Bun，也不需要手动上传预构建的前端文件。

## 使用 GitHub Actions 部署

仓库中的 `.github/workflows/deploy-docker-compose.yml` 在手动触发后，通过服务器上的自托管运行器执行部署命令。

自托管运行器直接执行工作流代码，只用于贡献者和工作流代码均可信的仓库。原部署方案建议使用私有仓库，避免不可信代码在服务器运行。

### 配置仓库变量与密钥

在 GitHub 仓库的“设置 → 密钥和变量 → Actions”（Settings → Secrets and variables → Actions）中添加普通变量：

- `DOMAIN`
- `PROJECT_NAME`
- `FIRST_SUPERUSER`

需要发邮件时，添加可选变量 `SMTP_HOST`、`SMTP_USER`、`EMAILS_FROM_EMAIL`；需要 Sentry 时添加 `SENTRY_DSN`。

添加仓库密钥：

- `POSTGRES_PASSWORD`
- `SECRET_KEY`
- `FIRST_SUPERUSER_PASSWORD`

邮件服务需要认证时，还需添加 `SMTP_PASSWORD` 密钥。

### 安装自托管运行器

在服务器创建专用用户，并授予 Docker 访问权限：

```bash
sudo adduser github
sudo usermod -aG docker github
sudo su - github
```

在仓库的“设置 → Actions → 运行器”（Settings → Actions → Runners）中选择“新增自托管运行器”（New self-hosted runner），选择 Linux，按 GitHub 给出的命令下载、配置并注册。安装目录使用 `/home/github/actions-runner`。

注册完成后退出 `github` 会话，将运行器安装为系统服务：

```bash
exit
cd /home/github/actions-runner
sudo ./svc.sh install github
sudo ./svc.sh start
sudo ./svc.sh status
```

相关原始操作说明见 GitHub 的[添加自托管运行器](https://docs.github.com/en/actions/how-tos/manage-runners/self-hosted-runners/add-runners)和[将运行器配置为服务](https://docs.github.com/en/actions/how-tos/manage-runners/self-hosted-runners/configure-the-application?platform=linux)。

### 触发部署

运行器在线后，进入仓库“Actions”，选择 `Deploy with Docker Compose`，再选择“运行工作流”（Run workflow）。工作流名称和配置键保持与代码一致。

## 访问地址

将示例域名替换为自己的域名：

| 服务 | 地址 |
| --- | --- |
| 应用与后端接口 | `https://fastapi-project.example.com` |
| 交互式接口文档 | `https://fastapi-project.example.com/docs` |
| Adminer | `https://adminer.fastapi-project.example.com` |
