# 对话阅读器讲义一 · Python 后端

**目标**　读完能解释为什么你把笔记中的「调用示例」删掉，仍能搜到 AI 当时写的那句话。先看例子，再打开源码。暂时跳过项目的其他文件。

## 第一课　先用十行 Python 理解原文

在 Python 交互窗口逐行输入。最后一行后再按一次回车结束缩进。

```python
note = "我整理过的答案"
messages = [
    {"role": "user", "text": "如何输出？"},
    {"role": "assistant", "text": "调用示例 print(42)"},
]
q = "调用示例"
for message in messages:
    if q in message["text"]:
        print(message["role"], message["text"])
```

你会看到 `assistant 调用示例 print(42)`。试着修改第一行的 note 再运行，结果相同。因为 for 循环只读取 messages。

- `=` 给一个值起名字。双引号包住的是字符串，也就是文字。
- 方括号里的两条记录组成列表，顺序有意义。花括号里是一条字典，像一张有字段名的小表格。用 `message["text"]` 取出这一条的文字。
- `for` 每次把一条记录交给 message。缩进表示哪些语句属于循环。`if` 决定是否打印。把 print 左移一层会让 if 缺少内容，Python 会报错。

项目把数据长期存在 PostgreSQL 数据库，让数据库执行筛选。这个小例子只演示思路。

## 第二课　从浏览器走进 Python

在 Studio 搜索「调用示例」并点开结果。浏览器会先问哪些消息匹配，再拿笔记编号请求上下文。打开[路由文件](../../backend/app/modules/ingestion/router.py)，找到第二步。

```python
@router.get("/conversations/by-note/{content_id}", operation_id="readConversation")
def read_conversation(
    db: SessionDep, user: CurrentUser, content_id: UUID
) -> list[reader.Fragment]:
    return reader.read(db, user.id, content_id)
```

1. `@` 开头这行叫装饰器，让 FastAPI 知道收到哪种请求时调用下面的函数。项目统一加上 /api/v1 前缀。GET 表示读取。
2. `def` 定义函数。括号里是它要用的三个输入。db 是这次操作数据库的会话，user 是认证得到的账号，content_id 来自网址。前两个由框架按[依赖配置](../../backend/app/api/deps.py)提供。
3. 冒号后面的 UUID 是类型提示，表示这里需要一个特定格式的编号。FastAPI 会检查网址参数，格式错误时返回 422。`-> list[reader.Fragment]` 描述输出是一组片段。
4. `return` 把结果交给调用者。点号表示取出模块里的函数或对象上的属性。`user.id` 取当前登录人的编号，不能让浏览器自己指定要看谁的收藏。

## 第三课　按编号把资料找齐

打开[reader.py](../../backend/app/modules/ingestion/reader.py)，从 read 往下读。想象一个笔记先收藏两条消息，第二天又追加一条。

| 数据表对应的 Python 类 | 这个例子中负责什么 |
| --- | --- |
| Content | 一篇可编辑的笔记，带账号和删除状态 |
| ImportItem | 记录每次收藏归入哪篇笔记 |
| Conversation | 这一次保存的对话片段 |
| SourceVersion | 采集时间和哪些位置跳过了消息 |
| ConversationMessage，代码中简称 Message | 每条原话、角色和片段内顺序 |

`select` 指定要拿的资料，`join` 用相同的编号连接两张表，`where` 排除其他账号和已删除笔记，`order_by` 先按采集时间再按片段和消息顺序排列。`db.exec` 才会把查询交给数据库执行。这里只读，不用 commit 提交修改。

三条消息会得到三行。函数用 fragments 字典按片段编号归组。遇到新编号就创建一个空列表，随后用 append 把当前消息放进去。最后得到两个片段，分别有两条和一条消息。缺少父消息编号时，无法从排列顺序推断谁回复了谁。

## 第四课　搜索和验证

同文件的 search 从消息正文中取 text，用 icontains 做不区分大小写的包含匹配。autoescape 让百分号和下划线按普通字符查询。每次最多返回十条。Hit 只带定位所需的编号、标题、角色和摘录。阅读器再用 note_id 找上下文，用 message_id 标出命中位置。

打开[测试](../../backend/tests/modules/ingestion/test_clips.py)，搜索 `turns[1]`。Python 从 0 数起，所以它是第二条消息。`assert` 表示「这个条件必须成立」。如果搜到的消息编号与第二条不同，测试就会失败。再看移入回收站后的断言，详情应返回 404，搜索应返回空列表。

**自测**　把第一课的 q 改成「如何」，会打印谁？如果把 note 改成「如何」，结果会多一条吗？

**答案**　只打印 user。note 没有加入循环。Studio 同时显示笔记和原消息，是因为前端分别请求两类结果。继续读[前端讲义](reader-frontend.md)。
