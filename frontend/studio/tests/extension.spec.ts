import { execFileSync } from "node:child_process"
import { readFileSync, writeFileSync } from "node:fs"
import path from "node:path"
import { chromium, expect, test } from "@playwright/test"
import { firstSuperuser, firstSuperuserPassword } from "./config"

import { directoryCreator } from "./utils/notes"

test("插件主动连接、选择、收藏和检索", async ({ baseURL, page }, info) => {
  const create = await directoryCreator(page)
  const parent = await create("folders", { name: "收藏目标" })
  const folder = await create("folders", {
    name: "插件笔记",
    parent_id: parent,
  })
  test.setTimeout(60000)
  const output = info.outputPath("wxt")
  execFileSync("bun", ["run", "build"], {
    cwd: path.resolve("../extension"),
    env: {
      ...process.env,
      WXT_STUDIO_ORIGIN: baseURL,
      LUMA_EXTENSION_OUTPUT: output,
    },
  })
  const dir = path.join(output, "chrome-mv3")
  // Headless Chromium cannot click the toolbar. Grant only the intercepted fixture origins in this test copy.
  const file = path.join(dir, "manifest.json")
  const manifest = JSON.parse(readFileSync(file, "utf8"))
  expect(manifest.host_permissions).toBeUndefined()
  manifest.host_permissions = [
    "https://www.doubao.com/*",
    "https://chatgpt.com/*",
  ]
  writeFileSync(file, JSON.stringify(manifest))
  const context = await chromium.launchPersistentContext("", {
    channel: "chromium",
    headless: true,
    args: [`--disable-extensions-except=${dir}`, `--load-extension=${dir}`],
  })
  try {
    const worker =
      context.serviceWorkers()[0] ??
      (await context.waitForEvent("serviceworker"))
    const extension = new URL(worker.url()).host
    // 原生开关跳过 activeTab 授权，下面的模拟页预授权会掩盖这个回归。
    await expect
      .poll(() => worker.evaluate("chrome.sidePanel.getPanelBehavior()"))
      .toMatchObject({ openPanelOnActionClick: false })
    expect(
      await worker.evaluate("chrome.action.onClicked.hasListeners()"),
    ).toBe(true)
    const panel = await context.newPage()
    await panel.setViewportSize({ width: 380, height: 760 })
    await panel.goto(`chrome-extension://${extension}/sidepanel.html`)
    const chat = await context.newPage()
    const submitted: string[] = []
    context.on("request", (request) => {
      if (
        request.url().endsWith("/imports/extension") &&
        request.method() === "POST"
      )
        submitted.push(request.postData() ?? "")
    })
    await context.route("https://www.doubao.com/**", (route) =>
      route.fulfill({
        contentType: "text/html; charset=utf-8",
        body: `<main style="margin:100px">
 ${["不应外发", "不应收藏", "回到讨论", "从上次的问题开始"].map((text, i) => `<article style="height:80px" data-testid="${i % 2 ? "receive_message" : "send_message"}" data-message-id="m${i}"><div data-testid="message_content"><div data-testid="message_text_content">${text}<button>复制</button></div></div></article>`).join("")}<textarea>输入框草稿</textarea></main>`,
      }),
    )
    await chat.goto("https://www.doubao.com/chat/123456?token=private")
    const connecting = context.waitForEvent("page")
    await panel.getByRole("button", { name: "连接灵脑" }).click()
    const studio = await connecting
    await studio.getByTestId("username-input").fill(firstSuperuser)
    await studio.getByTestId("password-input").fill(firstSuperuserPassword)
    await studio.getByRole("button", { name: "登录", exact: true }).click()
    await studio
      .getByRole("button", { name: "允许连接" })
      .click({ timeout: 10000 })
    await expect(panel.getByText("读取当前对话")).toBeVisible()
    await chat.bringToFront()
    await panel.getByText("读取当前对话").click()
    await expect(panel.locator("main")).toContainText("已选全部 4 条消息")
    await expect(
      panel.getByRole("button", { name: "关闭", exact: true }),
    ).toHaveCount(0)
    await panel.screenshot({ path: info.outputPath("panel.png") })
    await chat.screenshot({ path: info.outputPath("chat.png") })
    await chat.mouse.click(80, 110)
    await expect(panel.locator(".count")).toContainText("已选 3 条消息")
    await panel.getByText("最近一轮").click()
    await expect(panel.locator(".count")).toContainText("已选 2 条消息")
    await panel.getByText("自选消息").click()
    await expect(panel.getByLabel("标题")).toHaveValue("回到讨论")
    await panel
      .getByRole("combobox")
      .selectOption({ label: "收藏目标 / 插件笔记" })
    const addTag = panel.getByRole("button", { name: "添加标签" })
    await addTag.click()
    await expect(panel.getByLabel("标签名称")).toBeFocused()
    await panel.keyboard.press("Escape")
    await expect(addTag).toBeFocused()
    await addTag.click()
    await panel.getByLabel("标签名称").fill("灵脑")
    await panel.getByLabel("标签名称").press("Enter")
    await panel.locator("textarea").fill("复盘记忆")
    await test.step("Esc 和工具栏退出都先确认补记，取消后继续收藏", async () => {
      const toolbarClose = () =>
        worker.evaluate(`(async () => {
          const channel = new BroadcastChannel("lingnao:toolbar")
          channel.postMessage((await chrome.windows.getCurrent()).id)
          channel.close()
        })()`)
      for (const exit of [() => panel.keyboard.press("Escape"), toolbarClose]) {
        const confirmation = panel
          .waitForEvent("dialog", { timeout: 3000 })
          .then(async (dialog) => {
            await dialog.dismiss()
            return dialog.message()
          })
        await exit()
        expect(await confirmation).toContain("放弃还没收藏的补记")
        await expect(panel.locator("textarea")).toHaveValue("复盘记忆")
      }
    })
    await test.step("切换到别的标签页不提交，切回后可继续核对", async () => {
      await studio.bringToFront()
      await panel.getByText("收藏 2 条消息", { exact: true }).click()
      await expect(panel.getByRole("alert")).toContainText(
        "切回刚才读取的聊天标签页",
      )
      await panel.getByRole("button", { name: "重新读取" }).click()
      await expect(panel.locator("textarea")).toHaveValue("复盘记忆")
      expect(submitted).toEqual([])
      await chat.bringToFront()
    })
    await test.step("豆包重新排版后保留原选择和补记，按预览快照收藏", async () => {
      const reply = chat.locator('[data-testid="message_text_content"]').last()
      await chat
        .locator('[data-testid="message_text_content"]')
        .first()
        .evaluate((el) => {
          el.textContent = "未选中的新内容"
        })
      await reply.evaluate((el) => {
        el.style.backgroundColor = "rgb(245, 245, 245)"
      })
      await panel.getByRole("button", { name: "重新读取" }).click()
      await expect(panel.locator(".preview")).toContainText("未选中的新内容")
      await expect(panel.locator(".count")).toContainText("已选 2 条消息")
      await expect(panel.locator("textarea")).toHaveValue("复盘记忆")
      await reply.evaluate((el) => {
        el.style.backgroundColor = "rgb(240, 240, 240)"
      })
    })
    expect(submitted).toEqual([])
    await panel.getByText("收藏 2 条消息", { exact: true }).click()
    await expect(panel.locator("main")).toContainText("已收藏 2 条消息")
    expect(submitted).toHaveLength(1)
    const filedClip = JSON.parse(submitted[0])
    expect(filedClip.messages[1].html).toContain("rgb(245, 245, 245)")
    expect(filedClip.folder_id).toBe(folder)
    expect(filedClip).not.toHaveProperty("space_id")
    expect(filedClip).not.toHaveProperty("category_id")
    expect(submitted[0]).not.toMatch(
      /不应|未选中的新内容|复制|输入框草稿|private|checklist/,
    )
    await expect(chat.locator("textarea")).toHaveValue("输入框草稿")
    const opened = context.waitForEvent("page")
    await panel.getByText("在灵脑打开").click()
    const note = await opened
    await expect(note).toHaveURL(/\/n\/[0-9a-f-]{36}$/)
    await expect(note.locator(".tiptap").first()).toContainText(
      "从上次的问题开始",
    )
    await note.keyboard.press("ControlOrMeta+k")
    await note.getByRole("searchbox").fill("复盘记忆")
    await expect(
      note.getByRole("dialog").getByRole("link", { name: "回到讨论" }),
    ).toBeVisible()

    // Check the second adapter in a narrow, dark panel. New replies must not extend the selection.
    await context.route("https://chatgpt.com/**", (route) =>
      route.fulfill({
        contentType: "text/html; charset=utf-8",
        body: `<main style="margin:100px">
        <div data-message-id="one" data-message-author-role="user"><div class="whitespace-pre-wrap">为什么要收藏？</div></div>
        <div data-message-id="two" data-message-author-role="assistant"><div class="markdown"><p>保留原文</p><pre><code>const a = 1</code></pre></div></div>
        <div data-message-author-role="other">待确认</div>
        <div data-message-author-role="assistant" aria-busy="true">生成中回复</div>
      </main>`,
      }),
    )
    await panel.setViewportSize({ width: 320, height: 700 })
    await panel.emulateMedia({ colorScheme: "dark" })
    await chat.goto("https://chatgpt.com/c/abc-123")
    await chat.bringToFront()
    await panel.reload()
    await expect(panel.locator(".count")).toContainText("已选 2 条消息")
    await expect(panel.locator("main")).toContainText("生成中的消息已跳过")
    await test.step("窄屏按需划选，收起说明保留消息选择", async () => {
      const manual = panel.getByText("漏了回复？手动划选")
      const useSelection = panel.getByRole("button", {
        name: "只选划线内容作为 AI 回复",
      })
      await expect(useSelection).toBeHidden()
      await manual.click()
      await expect(useSelection).toBeVisible()
      await useSelection.press("Escape")
      await expect(manual).toBeFocused()
      await expect(useSelection).toBeHidden()
      await expect(panel.locator(".count")).toContainText("已选 2 条消息")
      await expect(
        panel.getByText("收藏 2 条消息", { exact: true }),
      ).toBeInViewport()
      const overflow = await panel
        .locator("main")
        .evaluate((el) => el.scrollWidth - el.clientWidth)
      expect(overflow).toBe(0)
      await panel.emulateMedia({ contrast: "more", reducedMotion: "reduce" })
      await expect(panel.locator("footer")).toHaveCSS("backdrop-filter", "none")
      await panel.emulateMedia({
        contrast: "no-preference",
        reducedMotion: "no-preference",
      })
    })
    await panel.getByText("自选消息").click()
    await expect(panel.locator(".preview")).toContainText("const a = 1")
    await expect(panel.locator(".preview input").last()).toBeDisabled()
    await panel.screenshot({ path: info.outputPath("narrow-dark.png") })
    await chat.locator(".markdown p").evaluate((el) => {
      el.textContent = "被修改的原文"
    })
    await panel.getByText("收藏 2 条消息", { exact: true }).click()
    await expect(panel.getByRole("alert")).toContainText(
      "所选消息的内容或顺序有变化",
    )
    expect(submitted).toHaveLength(1)
    await panel.getByRole("button", { name: "重新读取" }).click()
    await expect(panel.locator(".count")).toContainText("已选 1 条消息")
    await panel.locator(".count").click()
    await expect(panel.locator(".count")).toContainText("已选 2 条消息")
    await panel.locator(".count").click()
    await expect(panel.getByText("请至少选择一条消息")).toBeDisabled()
    // A live transcript has one turn key for the pair and no author attributes.
    await chat.locator("main").evaluate((main) => {
      main.innerHTML = `
        <aside><div class="whitespace-pre-wrap">历史标题</div></aside>
        <div data-turn-key="pair">
          <div data-turn-transcript="live">
            <h4 class="sr-only">你说：</h4>
            <div class="text-size-chat whitespace-pre-wrap" dir="auto">聊聊天文</div>
            <button>复制消息</button>
            <h4 class="sr-only">ChatGPT 说：</h4>
            <div class="text-size-chat"><div class="markdown">
              <p>从月球开始</p><pre><code class="whitespace-pre-wrap">lunar</code></pre>
            </div></div>
            <div hidden><div class="markdown">旧分支</div></div>
            <button>反馈</button>
          </div>
        </div>
        <div contenteditable="true" class="whitespace-pre-wrap">未发送草稿</div>`
    })
    await panel.reload()
    await expect(panel.locator(".count")).toContainText("已选全部 2 条消息")
    await panel.getByText("最近一轮").click()
    await expect(panel.locator(".preview b")).toHaveText(["我", "AI"])
    await expect(panel.getByLabel("标题")).toHaveValue("聊聊天文")
    await expect(panel.locator(".preview")).toContainText("从月球开始")
    await expect(panel.locator(".preview")).toContainText("lunar")
    await expect(panel.locator(".preview")).not.toContainText(
      /草稿|复制|反馈|旧分支|历史标题|你说|ChatGPT 说/,
    )
    await panel.locator(".preview input").first().uncheck()
    await expect(panel.locator(".count")).toContainText("已选 1 条消息")
    await chat.locator("main").evaluate((main) => {
      main.insertAdjacentHTML(
        "beforeend",
        '<button data-testid="stop-button">停止生成</button>',
      )
    })
    await panel.getByRole("button", { name: "重新读取" }).click()
    await expect(panel.locator(".preview input").last()).toBeDisabled()

    await test.step("ChatGPT 回复没有正文类名时，问题和完整回复仍然可单独勾选", async () => {
      await chat.locator("main").evaluate((main) => {
        main.innerHTML = `
          <div data-turn-key="plain">
            <div data-turn-transcript="live">
              <h4 class="sr-only">你说：</h4>
              <div class="text-size-chat whitespace-pre-wrap">解释一下月相</div>
              <button>复制消息</button>
              <div><h4 class="sr-only">ChatGPT 说：</h4></div>
              <div dir="auto"><p>月相随位置变化。</p><p>先看新月。</p></div>
              <div role="toolbar"><span>反馈操作</span><button>复制</button></div>
              <div inert>隐藏的旧回答</div>
              <div style="display:none">其他分支</div>
              <div contenteditable="true">输入草稿</div>
            </div>
          </div>
          <div class="markdown">无关区域</div>`
      })
      await panel.reload()
      await expect(panel.locator(".count")).toContainText("已选全部 2 条消息")
      await panel.getByText("最近一轮").click()
      const preview = panel.locator(".preview")
      await expect(preview.locator("b")).toHaveText(["我", "AI"])
      await expect(preview.locator("label").last()).toHaveText(
        "AI · 原文快照 月相随位置变化。 先看新月。",
        { useInnerText: true },
      )
      await expect(preview).not.toContainText(
        /草稿|复制|反馈|隐藏|其他分支|无关区域|你说|ChatGPT 说/,
      )
      await preview.locator("input").first().uncheck()
      await expect(panel.getByLabel("标题")).toHaveValue("月相随位置变化。")
      await expect(
        panel.getByText("收藏 1 条消息", { exact: true }),
      ).toBeEnabled()
      await chat
        .locator('div[dir="auto"] p')
        .last()
        .evaluate((el) => {
          el.textContent = "回答已变化"
        })
      await panel.getByText("收藏 1 条消息", { exact: true }).click()
      await expect(panel.getByRole("alert")).toContainText(
        "所选消息的内容或顺序有变化",
      )
    })
    expect(submitted).toHaveLength(1)
    await test.step("多轮对话只提交勾选的完整 AI 回复", async () => {
      await chat.locator("main").evaluate((main) => {
        main.innerHTML = `
          <article data-turn-key="previous">
            <div data-turn="user">上一轮问题</div>
            <div data-turn="assistant" class="text-size-chat">
              上一轮回答<button>复制</button>
            </div>
          </article>
          <article data-turn-key="latest">
            <div data-message-author-role="user" data-message-id="ask">
              <div class="whitespace-pre-wrap">这次的问题</div>
            </div>
            <div class="sr-only"><div role="heading" aria-label="ChatGPT said:"></div></div>
            <section style="display:contents"><p>第一段</p><p>第二段</p></section>
            <div class="text-size-chat"><pre><code>example()</code></pre><button>复制代码</button></div>
            <div aria-hidden="true">隐藏分支</div>
          </article>`
      })
      await panel.reload()
      await expect(panel.locator(".count")).toContainText("已选全部 4 条消息")
      await panel.getByText("最近一轮").click()
      await expect(panel.locator(".preview b")).toHaveText(["我", "AI"])
      await panel.locator(".preview input").first().uncheck()
      await panel.getByText("收藏 1 条消息", { exact: true }).click()
      await expect(panel.locator("main")).toContainText("已收藏 1 条消息")
      expect(submitted).toHaveLength(2)
      const clip = JSON.parse(submitted[1])
      expect(clip.folder_id).toBeNull()
      expect(clip.messages).toHaveLength(1)
      expect(clip.messages[0].role).toBe("assistant")
      expect(clip.messages[0].text).toMatch(
        /第一段\s+第二段\s+```\nexample\(\)\n```$/,
      )
      expect(submitted[1]).not.toMatch(/上一轮|这次的问题|复制代码|隐藏分支/)
    })
    await panel.reload()
    await panel.getByTitle("断开连接").click()
    await expect(panel.getByRole("button", { name: "连接灵脑" })).toBeVisible()
    await expect(
      panel.getByRole("button", { name: "关闭", exact: true }),
    ).toHaveCount(0)
    expect(submitted).toHaveLength(2)
  } finally {
    await context.close()
  }
})
