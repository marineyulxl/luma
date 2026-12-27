import { defineConfig } from "wxt"

export default defineConfig({
  outDir: process.env.LUMA_EXTENSION_OUTPUT ?? ".output",
  modules: ["@wxt-dev/module-react"],
  imports: false,
  manifest: {
    name: "灵脑 · 收藏对话",
    description: "选择豆包、ChatGPT 网页上已加载的消息，私密收藏到灵脑。",
    minimum_chrome_version: "116",
    permissions: ["activeTab", "scripting", "sidePanel", "storage"],
    action: { default_title: "收藏到灵脑" },
  },
})
