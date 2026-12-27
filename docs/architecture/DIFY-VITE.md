# Dify 为什么从 Next.js 迁到 Vite？

2026 年 12 月 27 日整理，依据 Dify 主仓库的公开讨论、合并记录和团队自测。下文讨论的是 `web/` 应用，线上环境和各个发行版的切换时间可能不同。

## 半分钟讲完

> Dify 换了前端架构后，服务器每秒能返回的应用列表 HTML 达到了原来的 41.6 倍。那用户打开列表能快多少？用 HTTP/2 少等了约 8%，用 HTTP/1.1 反而多等了约 11%。这里有个容易忽略的细节。以前它要取数据、渲染页面，现在主要发一个页面框架，浏览器接着取数据、画界面。要判断用户有没有受益，还得看从点开链接到能操作，一共等了多久。

这两组数字来自[迁移主 PR #49098 的性能报告](https://github.com/langgenius/dify/pull/49098)。服务器和浏览器分别做了测试，衡量的是不同环节。

## 为什么先用 Vite，后来才放下 Next.js？

**第一步，团队先问过自己需不需要服务端渲染。** 2024 年 4 月，[社区讨论 #4014](https://github.com/langgenius/dify/discussions/4014) 里已经有人建议改用 Vite，甚至点名了 TanStack Router。维护者 guchenhe 回应，当初看中 Next.js 的通用性和社区规模。那时项目没用上服务端渲染（SSR），但熟悉 Next.js 的人多，贡献者容易上手，换框架的投入未必划算。到后来做迁移对照测试时，旧生产版已经在服务端取数和渲染了。

**第二步，先换工具，保留原来的页面写法。** 2026 年 3 月，Dify 把基于 Vite、兼容 Next.js 的 vinext 引入为[备用开发服务器](https://github.com/langgenius/dify/issues/32558)。10 月它成了[默认开发入口](https://github.com/langgenius/dify/pull/44246)，11 月的 [Docker 镜像却只构建 Next.js](https://github.com/langgenius/dify/pull/46616)。开发环境用上了 Vite，生产环境仍然可以运行 Next.js。

**第三步，改变谁负责渲染页面。** 12 月 22 日合并的 [PR #49098](https://github.com/langgenius/dify/pull/49098) 移除了 Next.js、React Server Components 和 vinext。Vite 负责编译打包，React Router 管理浏览器导航，React 在浏览器里渲染页面。团队仍然保留了轻量的 [Hono 服务器](https://github.com/langgenius/dify/blob/main/web/server/app.ts)，负责响应状态、安全头、运行时配置和资源预加载等工作。

## 两个细节比框架名更能解释这次选择

### 为什么用户明明看到了菜单，第一次点却没反应？

旧版服务器先把菜单画出来，浏览器再接管交互，这一步叫水合（Hydration）。如果浏览器还没拿到菜单需要的翻译，接管过程就会暂停，第一次鼠标按下可能丢失。Dify 当时[专门修改了翻译传输流程](https://github.com/langgenius/dify/pull/42812)，让服务端把用过的词典提前交给浏览器，解决了这个问题。

迁到单页应用后，团队又[移除了服务端翻译 Provider 和多处仅为水合存在的状态](https://github.com/langgenius/dify/pull/49459)。同一份 PR 还保留了独立 Marketplace 服务端渲染宿主所需的逻辑。一个团队对不同页面，可以作出不同的渲染选择。

### 为什么还要算服务器做了多少工作？

在[把 SaaS 前端部署到 Cloudflare Workers 的实验](https://github.com/langgenius/dify/pull/46585)里，一名用户几分钟内的 6 次已登录整页加载，伴随 107 次 React 服务端组件请求，其中包含导航和链接预取。团队明确写道，估算能省多少钱，还需要拿到实际部署资源和流量数据。这组小样本能说明他们在关注什么，不能用来推算生产账单。

**综合判断**：对于工作流编辑器这类重交互页面，把渲染集中到浏览器，有机会减少两端协调界面状态的工作，也能减轻前端服务器的负担。公开材料支持这个解释，团队没有公布一份按重要性排序的迁移动机清单。

## 迁移后，用户到底快了多少？

下表取自 [PR #49098](https://github.com/langgenius/dify/pull/49098) 的页面可操作时间。测试使用 M4 Pro、无头 Chromium、空缓存、80 ms 模拟网络延迟和 30 ms 响应的模拟 API，每项取 4 次测试的中位数。时间越短越好。

| 页面 | HTTP/2 迁移前 → 后 | HTTP/1.1 迁移前 → 后 |
| --- | ---: | ---: |
| 登录 | 1,116 → 1,060 ms | 1,347 → 1,370 ms |
| 应用列表 | 1,699 → 1,560 ms | 2,725 → 3,028 ms |
| 工作流编辑器 | 2,850 → 2,036 ms | 4,315 → 4,097 ms |
| 公开聊天 | 2,788 → 2,039 ms | 3,432 → 3,140 ms |

工作流编辑器在 HTTP/2 下少等了 **814 ms**。这次改动还让页面代码和启动数据并行加载，把小块共享代码合并后，工作流页面请求的文件从约 566 个降到 190 个。全部客户端 JS 的 gzip 总体积反而增长约 9%，单页实际下载量大致不变。[启动优化记录](https://github.com/langgenius/dify/pull/49158)和[路由预加载记录](https://github.com/langgenius/dify/pull/49177)说明，多项优化同时发生，无法把收益单独归给 Vite。

开头的 **41.6 倍** 来自另一组测试。在 2 核、2 GB、50 个并发连接下，服务器返回 `/apps` HTML 文档的吞吐量从每秒 111 份升到 4,617 份，空闲内存从 102 MB 降到 21 MB。作者特别注明，两个版本承担的工作不同，且服务器测试早于后续的导入映射和预加载优化。这个倍数不能套到 API、模型推理或用户操作速度上。

## 换成 SPA 后，哪些事还得自己做？

迁移测试暴露了几个问题。发布新版后，旧标签页可能找不到原来的代码文件。前进或后退时，布局也可能提前读到目标地址，触发错误重定向。团队随后补了[版本恢复、导航时序和错误边界](https://github.com/langgenius/dify/pull/49140)，还要[恢复静态资源缓存和服务关闭行为](https://github.com/langgenius/dify/pull/49141)。

路由也经历了第二轮整理。迁移之初，106 条路由集中在一个 848 行的文件里。随后团队[按业务拆分路由模块](https://github.com/langgenius/dify/pull/49515)，构建时从同一套路由声明生成清单，供首屏占位、资源预加载和国际化分析复用。现在看到的 [`web/app/routes/`](https://github.com/langgenius/dify/tree/main/web/app/routes) 就是这次整理的结果。

## 回到灵脑，怎么判断一次优化值不值？

可以拿“打开一篇笔记”做对照。分别记录列表何时可点击、正文何时可读、编辑器何时能接住第一次输入，再验证切换页面遇到保存失败时能否保留草稿。只测 HTML 返回速度，会漏掉用户最关心的几步。

灵脑已有[列表按需加载与正文并行读取测试](../../frontend/studio/tests/note-save.spec.ts)和[离开页面时保存失败的回归测试](../../frontend/studio/tests/workspace.spec.ts)。公开 Site 还要单独验证[撤回后列表、正文、附件和缓存是否停止提供内容](../product/PRD.md#pub内容发布与-siterelease)。这些是评估两种场景的依据，当前技术选型见[系统设计](ARCHITECTURE.md)。
