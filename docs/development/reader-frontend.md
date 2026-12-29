# 对话阅读器讲义二 · React 前端

**目标**　跟踪一次点击，弄清搜索词、笔记编号、消息编号各自什么时候用。示例与[后端讲义](reader-backend.md)相同。

## 第一课　两个入口共用一个阅读器

从[笔记编辑器](../../frontend/studio/src/components/editor/NoteEditor.tsx)搜索 `has_conversation`。后端告诉页面这篇笔记有关联原话时，页面才显示「查看原对话」。点击时 setReading(true) 让 React 再画一次界面，加入 ConversationReader。关闭后恢复原编辑界面。阅读器没有调用保存接口。

从[搜索框](../../frontend/studio/src/components/NoteSearch.tsx)搜索 `MessageResults`。输入「调用示例」后，原有 NoteList 查询笔记，新增 MessageResults 查询原话。它们共享关键词和标签。两边都命中时，同一篇笔记可能出现两次。点笔记进入编辑，点消息核对上下文。

## 第二课　点中消息时，页面记住了什么

打开[ConversationReader.tsx](../../frontend/studio/src/components/ConversationReader.tsx)。组件可以理解为接收输入、返回一块界面的函数。从上往下找这四处。

| 代码 | 发生了什么 |
| --- | --- |
| useInfiniteQuery | 请求一页搜索结果。点击更多时带上已读数量 offset。查询键包含账号、搜索词和标签 |
| setTarget | 把命中结果的 note_id 和 message_id 交给 NoteSearch 保存。前者定位笔记，后者定位原话 |
| useQuery | 通过生成的 IngestionService.readConversation 读取这篇笔记的全部收藏片段 |
| useEffect | 等消息显示到页面后，寻找对应 data-turn，调用 scrollIntoView 把它滚到视野中间 |

`const [selected, select] = useState(message)` 可以读作「当前选中的编号叫 selected，换编号时调用 select，初始值来自搜索命中」。每条消息都比较自己的 id 和 selected。相等的那条加上 aria-current，样式给它画一圈边框。点击已有的上级或回复按钮也会改变 selected。

为什么要等数据回来？刚点开时浏览器只画出了弹窗，文章还没出现。此时查找元素会得到空值。useEffect 的依赖包含查询结果，数据到达后会重新尝试定位。

## 第三课　原文怎么变成代码块

0.1.7 起，消息如有 html 字段，先用 [HtmlSnapshot](../../frontend/studio/src/components/HtmlSnapshot.tsx) 展示过滤后的静态原文。编辑稿由 [htmlImport.ts](../../frontend/studio/src/lib/htmlImport.ts) 单独生成。0.1.6 起，新收藏带 layout 时优先走 [conversationLayout.ts](../../frontend/studio/src/components/conversationLayout.ts)，按区间还原标题、清单和图表。下文说明没有排版标记时的处理。

打开[MessageText.tsx](../../frontend/studio/src/components/MessageText.tsx)。Marked 把文字拆成带类型的小段，称为 token。例如双星号包围的文字属于 strong，围栏中的程序属于 code。switch 按类型选择 React 标签。代码放进 pre 和 code 保留换行。外部图片及原始 HTML 作为文字显示，不执行其中的脚本，也不自动加载远程资源。表格等未专门处理的语法保留源文。

每次收藏单独显示。片段内部用外部消息编号查找父消息，再把同一父消息下的回复列成按钮。缺少关系时只展示收藏顺序。收藏时间与发言时间分别来自 captured_at 和 occurred_at。

## 第四课　自己观察一次

1. 在已有收藏的 Studio 打开开发者工具的 Network 面板，筛选 conversations。按 Ctrl+K 搜索一段原话。
2. 看 messages 请求的 Response，记住第一条结果的 message_id。点开该条，查看 by-note 请求返回的 messages 列表。
3. 在 Elements 面板搜索这个编号。对应的 article 应有 `aria-current="true"`。按 Esc 后搜索词应保留。已缓存的结果可能直接显示。
4. 对照[浏览器测试](../../frontend/studio/tests/conversation-reader.spec.ts)。测试用收藏接口创建两条消息，检查代码块、缺口提示、图片未加载、搜索定位和关闭返回。

**自测**　两条 AI 回复文字完全相同时，能靠文字定位吗？

**答案**　不能。两条消息各自有独立的内部编号。即使平台没有提供外部编号，仍能靠内部编号定位。外部编号另用于关联父子消息。
