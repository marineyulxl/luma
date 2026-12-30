const channel = "lingnao:toolbar"

export function registerToolbar() {
  // 原生开关会跳过 activeTab 授权。升级时也要重置旧版的开关配置。
  void chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false })
  const clicks = new BroadcastChannel(channel)
  chrome.action.onClicked.addListener(({ windowId }) => {
    // 先通知已经打开的面板。open 必须留在点击事件内，不能等待异步查询。
    clicks.postMessage(windowId)
    void chrome.sidePanel.open({ windowId })
  })
}

export function listenForToolbarClose(close: () => void) {
  const clicks = new BroadcastChannel(channel)
  clicks.onmessage = async ({ data }) => {
    const current = await chrome.windows.getCurrent()
    if (current.id === data) close()
  }
  return () => clicks.close()
}
