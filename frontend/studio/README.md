# Studio 前端开发

Studio 使用 [Vite](https://vitejs.dev/)、[React](https://react.dev/)、[TypeScript](https://www.typescriptlang.org/)、[TanStack Query](https://tanstack.com/query)、[TanStack Router](https://tanstack.com/router)、[Tailwind CSS](https://tailwindcss.com/) 和 [shadcn/ui](https://ui.shadcn.com/)。

## 环境要求

安装 [Bun](https://bun.sh/)。依赖由仓库根目录的 Bun 工作区统一管理，保留现有根目录布局。

## 快速启动

在项目根目录安装依赖并启动前端：

```bash
bun install
bun run dev
```

浏览器打开 <http://localhost:5173/>。

后端与数据库的启动方式见 [开发指南](../../docs/development/DEVELOPMENT.md)。已有本机 PostgreSQL 时不需要 Docker；使用 Compose 时，可在 `backend` 目录执行 `uv run bash scripts/prestart.sh` 和 `uv run fastapi dev`，执行初始化前先核对数据库目标。

如果需要由 FastAPI 托管页面，在 `frontend/studio` 目录执行 `bun run build`，再访问 `http://localhost:8000`。

其他命令见当前目录的 `package.json`。

## 基于模板构建纯后端项目

灵脑保留 Studio，不执行本节操作。若将来将模板另用于纯 API 项目，需要一起调整以下位置：

- 移除 `frontend/studio`。
- 移除 `backend/app/main.py` 中的 `app.frontend()`。
- 移除 `backend/Dockerfile` 的前端构建阶段和 `COPY --from=frontend-build`。
- 移除 `compose.override.yml` 中的 `playwright` 服务。
- 同步根工作区、脚本和 CI 对该前端的引用，避免留下失效路径。

## 生成接口客户端

### 使用工程脚本

在项目根目录运行：

```bash
bash ./scripts/generate-client.sh
```

检查生成结果，再按需要提交。该脚本根据后端的运行时 OpenAPI 生成客户端，不使用尚未实现的目标业务契约。

### 手动生成

1. 启动后端。
2. 从 `http://localhost:8000/api/v1/openapi.json` 获取 OpenAPI JSON，保存为 `frontend/studio/openapi.json`。
3. 在 `frontend/studio` 目录执行：

```bash
bun run generate-client
```

4. 检查并提交生成的客户端变更。

后端改动影响 OpenAPI 时，应重新生成客户端，不手工修改生成文件。

## 使用远程后端

构建后的前端默认与 FastAPI 同源。使用 Vite 开发服务器时，可在 `frontend/studio/.env` 中指定远程后端地址：

```env
VITE_API_URL=https://my-domain.example.com
```

重启前端开发服务器后，该地址会作为 API 请求的基础地址。前后端来源不同时，还需与后端允许的跨域来源一致。

## 代码目录

| 路径 | 内容 |
| --- | --- |
| `frontend/studio/src` | 前端源码 |
| `frontend/studio/public` | 静态资源 |
| `frontend/studio/src/client` | 根据 OpenAPI 生成的客户端 |
| `frontend/studio/src/components` | 页面与通用组件，`ui` 子目录存放基础 UI 组件 |
| `frontend/studio/src/hooks` | 自定义 Hook |
| `frontend/studio/src/lib` | 共享工具 |
| `frontend/studio/src/router.tsx` | 路由、参数校验和访问守卫 |
| `frontend/studio/src/layouts` | 共享布局 |
| `frontend/studio/src/pages` | 页面入口 |

## Playwright 端到端测试

本机开发时，在 backend 目录运行以下命令，自动启动隔离测试服务、在独立的 `luma_test` 库生成临时 PostgreSQL schema，结束后清理：

```powershell
uv run python -m scripts.run_studio_tests
```

可附加测试文件、`--ui` 等 Playwright 参数。Windows 默认使用 Microsoft Edge，也可设置 PLAYWRIGHT_BROWSER_CHANNEL。每个用例建立独立登录会话。

独立的 Compose 测试环境可使用以下启动命令（在仓库根目录运行）：

```bash
export COMPOSE_FILE=compose.yml:compose.override.yml:compose.test.yml
export COMPOSE_PROJECT_NAME=luma-test
docker compose build backend
docker compose run --rm backend bash scripts/prestart.sh
docker compose up -d --wait backend
```

以下测试命令在 `frontend/studio` 目录运行：

```bash
bunx playwright test
```

使用可视化界面调试：

```bash
bunx playwright test --ui
```

直接运行 Playwright 时须提供独立测试环境的 PLAYWRIGHT_BASE_URL 和 VITE_API_URL，账号创建和清理会写入测试数据。确认该环境使用 `luma_test`，勿指向日常服务。

结束后，如需删除测试专用 Compose 服务及数据卷，回到根目录执行：

```bash
docker compose -p luma-test down -v
unset COMPOSE_FILE COMPOSE_PROJECT_NAME
```

`-v` 会删除数据卷，仅用于确认可丢弃的测试数据环境。

在当前目录 `tests` 中修改或新增用例。更多编写和运行方式见 [Playwright 文档](https://playwright.dev/docs/intro)。
