# 灵脑 Studio

以下路径相对 `frontend/studio/`。工作区包名为 `frontend`。沿用 React、Vite、TanStack Router / Query 和 Tiptap。Site 开发时才建立 `frontend/site/`。

- 界面遵循 [设计规范](../../docs/design/DESIGN.md)。复用 [现有组件](src/components/ui) 和 [shadcn 配置](components.json)，组件命令在本目录执行。原型只供参考。新增界面文案接入 `src/i18n/`，保留用户原文。
- 使用 TanStack Router 代码式路由，在 [router.tsx](src/router.tsx) 集中注册路由、校验参数并配置访问守卫。共享布局放在 [layouts/](src/layouts/)，页面入口放在 [pages/](src/pages/)，通过 `lazyRouteComponent` 按需加载。
- 不要手改 `src/client/` 下的生成代码。接入接口复用 [现有认证](src/lib/auth.ts) 和运行时客户端，私人数据的查询键和本地偏好按账号隔离。
- 改笔记保存时核对 [笔记规格](../../docs/specs/content.md)。首次创建重试复用原请求编号和快照，后续修改携带服务端版本。验证请求期间继续输入、失败重试和重开，避免旧响应覆盖新草稿。
- 组件组合、渲染性能、材质动效、界面评审分别按需参考相应技能。不要把 Next.js 服务端示例套到 Vite，或因局部调整替换全局设计规范。

## 验证

按影响使用 `bun run tsc --noEmit -p tsconfig.json` 和 `bun run biome check <改动文件>`。项目的 `bun run lint` 包含 `--write --unsafe`，根目录的客户端生成脚本也会调用它，执行前注意已有修改。浏览器联调使用 [后端隔离入口](../../backend/AGENTS.md#本地验证)，按场景检查窄屏、主题及语言切换。
