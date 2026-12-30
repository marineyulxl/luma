# 账号与认证

## 开发范围

依据 [PRD](../product/PRD.md)，支持预设账号及旧邮箱登录、双 Token 会话、退出、账号管理与密码修改。关闭公开注册，邮件找回入口保留底层兼容用途。Studio 支持按账号在本机保存界面风格与强调色。当前补齐 7 天未刷新失效、30 天绝对上限、基础登录限流和统一密码规则。

## 实现方案

A003 沿用 [Studio 材质规范](../design/DESIGN.md)，仅调整 CSS，接口和数据结构不变。

Studio 开发环境在 `frontend/studio/vite.config.ts` 中对 React 与 React DOM 去重并统一预构建。隔离测试入口设置 `PLAYWRIGHT_BASE_URL` 时使用独立的 Vite 缓存目录。登录表单与主题提供器沿用现有实现，认证接口不变。

外观偏好沿用 `Common/Appearance.tsx` 的账号本地存储。`studio.css` 统一提供浅色和深色的默认中性灰，风格不覆盖强调色与选中背景。`UserSettings/SettingsWindow.css` 按手动选择的颜色更新两者，设置预览复用选中背景。

后端沿用 backend/app/modules/accounts/，权限校验由 app/api/deps.py 负责。AuthSession 增加 last_refreshed_at，刷新时在事务内更新；认证同时检查闲置与绝对期限。迁移 e4b8c1d2a709 对存量会话以迁移时刻初始化最近刷新时间，原绝对到期时间保留。

登录基础限流由 login_limit.py 维护，单进程按请求来源每 60 秒最多 10 次尝试，成功登录清除当前来源计数；达到限制返回 429 和 Retry-After。多进程或多实例部署需要统一的共享限流机制。

密码创建和变更复用 schemas.py 中的校验规则，历史已有密码仍可用于登录。请求校验反馈不回显提交值。前端沿用内存 Access Token、HttpOnly Refresh Cookie 和 React Query。

### API 接口

完整运行契约见 [API.md](../architecture/API.md#认证接口)。

| 方法 | 路径 | 用途 | 请求 | 成功响应 | 状态 |
| --- | --- | --- | --- | --- | --- |
| POST | /api/v1/login/access-token | 登录 | 表单 username、password | 200 Token | 已实现 |
| POST | /api/v1/login/refresh | 刷新会话 | 刷新 Cookie | 200 Token | 已实现 |
| POST | /api/v1/login/logout | 退出 | 刷新 Cookie | 200 Message | 已实现 |
| PATCH | /api/v1/users/me/password | 修改密码并撤销会话 | UpdatePassword | 200 Message | 已实现 |
| POST | /api/v1/users/ | 管理员创建账号 | UserCreate | 200 UserPublic | 已实现 |
| PATCH | /api/v1/users/{user_id} | 管理员修改账号 | UserUpdate | 200 UserPublic | 已实现 |

登录和账号业务错误通过 `X-Error-Code` 提供稳定错误码。Studio 共享提示按当前语言翻译，校验错误读取 422 的错误类型。

## 开发任务

- [x] A001 修复 Studio 登录页加载时的 React Hook 异常，在 `frontend/studio/tests/login.spec.ts` 覆盖初次加载与缓存刷新。

- [x] 个人菜单按权限展示账号管理，退出登录独立置底。设置在工作区内打开，复用资料和密码表单，不新增接口。

- [x] 增加闲置期限字段、会话迁移与失效判断。
- [x] 登录限流及统一密码校验、校验反馈脱敏。
- [x] 清理认证相关 Any 返回类型。
- [x] 更新 Playwright 登录、退出和关闭注册用例，避免复用已轮换的刷新会话。

- [x] A002 在 `frontend/studio/src/studio.css` 和 `frontend/studio/src/components/UserSettings/SettingsWindow.css` 统一默认强调色，在 `frontend/studio/tests/workspace.spec.ts` 验证实际配色。

- [x] A003 在 Studio 共用样式与设置窗口区分面板和胶囊材质，保留强调色和简约风格。

## 验收标准

- A003 Chromium 模拟数据验证了切换简约和 macOS 风格时设置窗口关闭和恢复模糊，降低透明度时侧栏搜索与顶栏回退实底。未跑真实账号联调。

- 登录页首次打开、刷新和开发服务重启后，账号与密码输入框可编辑，登录按钮可见，无未捕获页面异常或 `Invalid hook call`。

2026-12-23 在原白屏标签页检查刷新和 Vite 重启后的表单，未出现新的控制台错误。Edge 隔离登录回归 8 项通过，Studio 和 Vite 配置的类型检查、改动文件 Biome 检查通过。

- 从个人菜单打开设置，关闭后保留笔记。颜色模式菜单向上打开，风格从设置切换。手机关闭侧栏后样式仍生效。
- macOS 和简约风格默认均为中性灰。自选强调色在切换风格、明暗模式和刷新后仍生效，选回自动时恢复中性灰。

2026-12-26 隔离 Chromium 工作区回归 4 项通过。新增用例检查设置中实际渲染的选中框与背景，使用紫色验证切换风格、刷新、切换明暗模式及恢复自动配色。未逐一验证其余手动颜色。

- 正确账号密码可登录，刷新页面后恢复会话；退出、密码修改后撤销会话。
- 会话闲置或绝对期限到期时拒绝读取私人数据及刷新。
- 触发登录频率限制返回 429 和 Retry-After。
- 新密码满足 PRD 规则，校验响应不回显密码。
- 登录页无注册及找回入口，现有账户管理、密码更新接口回归通过；退出请求失败时提示重试，成功后清理本地登录状态。

2026-12-07：后端完整回归 102 项通过，覆盖两种期限、限流、密码校验、校验响应脱敏及会话迁移。Playwright 在独立端口与临时 PostgreSQL schema 执行，账号、设置、主题和语言切换完成验证。迁移已应用本机 luma，Alembic check 无差异。多实例共享限流、真实邮件连通和生产部署不在本次验证范围。
