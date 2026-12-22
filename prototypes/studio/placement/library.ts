import type { JSONContent } from "@tiptap/core"

export type Page = {
  id: string
  title: string
  parent: string
  body: JSONContent | string
  preview: string
  updated: number
}
export type Space = { id: string; title: string; color: string }
export type Library = { spaces: Space[]; pages: Page[] }
export const storageKey = "luma-placement-preview-v1"

export function sample(): Library {
  const now = Date.now()
  function page(
    id: string,
    parent: string,
    title: string,
    preview: string,
    age: number,
    extra = "",
  ): Page {
    return {
      id,
      parent,
      title,
      preview,
      updated: now - age * 60000,
      body: `<p>${preview}</p>${extra}`,
    }
  }
  return {
    spaces: [
      { id: "life", title: "生活手记", color: "#32957f" },
      { id: "design", title: "设计研究", color: "#627bd6" },
      { id: "tech", title: "技术学习", color: "#a16abe" },
    ],
    pages: [
      page(
        "river",
        "",
        "富春江边，慢走两天",
        "这次不赶景点，沿着江水走。带一本薄书、一台相机，留一个下午给渡口和茶馆。",
        0,
        "<figure data-river></figure><h2>第一天 · 桐庐</h2><p>从老街穿过去，顺着堤岸一直走到码头。等一班船，看看对岸的山是怎样一层层淡下去的。</p><ul><li>早上去菜场吃一碗米粿，买两只橘子。</li><li>傍晚在江边等蓝调时刻，拍一张长曝光。</li></ul><h2>第二天 · 富春江</h2><p>睡到自然醒。把昨天拍的照片印成一套明信片，寄给一起走过这里的朋友。</p>",
      ),
      page(
        "interface",
        "design",
        "让界面安静下来",
        "一个好用的工具，应该把最常用的动作放在手边。",
        38,
        "<h2>一些观察</h2><p>选中状态要明确。收起侧栏之后，正文的位置尽量别动。</p>",
      ),
      page(
        "ideas",
        "",
        "书店里的几个灵感",
        "把书架边的小卡片做成阅读索引，每张只写一句话。",
        110,
      ),
      page(
        "trip",
        "life",
        "旅行清单",
        "想去的地方，按季节慢慢收集。",
        1450,
        "<h2>春夏</h2><p>富春江、安吉、霞浦。</p><h2>秋冬</h2><p>大理、泉州。</p>",
      ),
      page(
        "books",
        "life",
        "读书札记",
        "最近在读汪曾祺的散文，记下一些关于日常的小事。",
        1670,
      ),
      page(
        "font",
        "design",
        "中文排版笔记",
        "正文的行距和段落间距，要放在一起看。",
        2960,
      ),
      page(
        "react",
        "web",
        "React 状态管理",
        "把派生状态留给渲染过程计算，只存一份真实数据。",
        3100,
      ),
      page(
        "web",
        "tech",
        "前端开发",
        "组件设计、交互细节和浏览器里的小实验。",
        4210,
      ),
      page(
        "coffee",
        "",
        "手冲咖啡记录",
        "水温 91 度，粉水比 1 比 15。下次试试磨粗一点。",
        5640,
      ),
      page(
        "hike",
        "trip",
        "秋天的山路",
        "沿着山脊走，背阴的那一面还有雾。",
        7410,
      ),
    ],
  }
}

export function name(item: Page | Space) {
  return item.title.trim() || "未命名笔记"
}
export function hierarchy(lib: Library) {
  const byId = new Map(
    [...lib.spaces, ...lib.pages].map((item) => [item.id, item]),
  )
  function path(id: string) {
    const result: (Space | Page)[] = []
    let current = byId.get(id)
    while (current && !result.includes(current)) {
      result.unshift(current)
      current = "parent" in current ? byId.get(current.parent) : undefined
    }
    return result
  }
  const label = (id: string) => path(id).map(name).join(" / ")
  const canMove = (id: string, target: string) =>
    !target || (byId.has(target) && !path(target).some((x) => x.id === id))
  const inSpace = (p: Page) => path(p.id).some((x) => "color" in x)
  const children = (id: string) => lib.pages.filter((x) => x.parent === id)
  return { path, label, canMove, inSpace, children, byId }
}
