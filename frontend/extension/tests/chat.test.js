import { expect, test } from "bun:test"
import {
  defaults,
  recent,
  reselect,
  selected,
  source,
  unchanged,
} from "../lib/chat"

const rows = Array.from({ length: 120 }, (_, i) => ({
  message_id: String(i),
  role: i % 2 ? "assistant" : "user",
  text: `原文${i}`,
  busy: false,
}))
test("只接收支持的聊天路径，过滤凭据和分享链接", () => {
  expect(
    source(new URL("https://www.doubao.com/chat/42?token=hidden#private")),
  ).toEqual({ platform: "doubao", conversation_id: "42" })
  expect(
    source(new URL("https://chatgpt.com/c/abc-def"))?.conversation_id,
  ).toBe("abc-def")
  for (const url of [
    "https://chatgpt.com/share/abc",
    "https://doubao.com.attacker.test/chat/123",
    "http://chatgpt.com/c/a",
  ])
    expect(source(new URL(url))).toBeUndefined()
})
test("默认全选已完成的已知角色，生成中的末轮不回退", () => {
  expect(defaults(rows)).toHaveLength(120)
  expect(recent(rows)).toEqual([118, 119])
  const newer = [
    ...rows,
    { role: "unknown", text: "未知" },
    { role: "user", text: "问题" },
    { role: "assistant", text: "生成中", busy: true },
  ]
  expect(defaults(newer).slice(-2)).toEqual([119, 121])
  expect(recent(newer)).toEqual([])
})
test("按原始顺序提交，跳过内容不泄露", () => {
  const messages = selected(rows, [5, 1, 2])
  expect(messages.map((m) => m.text)).toEqual(["原文1", "原文2", "原文5"])
  expect(messages.map((m) => m.gap)).toEqual([false, false, true])
  expect(JSON.stringify(messages)).not.toContain("原文3")
})
test("追加回复不扩大选择，换分支或改写原文须重新核对", () => {
  const before = rows.slice(0, 4)
  expect(unchanged(before, rows, [0, 2])).toBe(true)
  const after = [rows[0], { ...rows[1], text: "新分支" }, ...rows.slice(2)]
  expect(unchanged(before, after, [1])).toBe(false)
  expect(reselect(before, after, [0, 1, 3])).toEqual([0, 3])
})
test("页面重新排版不影响核对和重选，提交内容仍来自原预览", () => {
  const preview = {
    ...rows[1],
    html: '<p style="color:rgb(30, 30, 30)">原文1</p>',
    layout: [[0, 3, "bar", 360, "aaaaaa"]],
  }
  const rendered = {
    ...preview,
    html: '<p style="color:rgb(70, 70, 70)">原文1</p>',
    layout: [[0, 3, "bar", 363, "bbbbbb"]],
  }
  expect(unchanged([preview], [rendered], [0])).toBe(true)
  expect(reselect([preview], [rows[0], rendered], [0])).toEqual([1])
  expect(selected([preview], [0])[0].html).toBe(preview.html)
})
test("选中原文、身份、顺序、生成状态或附件状态变化时不提交", () => {
  const preview = [rows[1]]
  for (const change of [
    { text: "改写" },
    { message_id: "other" },
    { role: "user" },
    { busy: true },
    { missing_media: true },
  ]) {
    const current = [{ ...rows[1], ...change }]
    expect(unchanged(preview, current, [0])).toBe(false)
    expect(reselect(preview, current, [0])).toEqual([])
  }
  expect(unchanged(preview, [rows[0], ...preview], [0])).toBe(false)
  expect(unchanged(preview, [], [0])).toBe(false)
  expect(unchanged(preview, preview, [])).toBe(false)
})
