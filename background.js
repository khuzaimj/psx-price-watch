// Content scripts can't touch the toolbar icon directly, so they message this
// background script whenever a target is hit or cleared for their tab.
browser.runtime.onMessage.addListener((message, sender) => {
  if (!sender.tab || sender.tab.id == null) return;
  const tabId = sender.tab.id;

  if (message.type === "psx-target-hit") {
    browser.action.setBadgeText({ tabId, text: "!" });
    browser.action.setBadgeBackgroundColor({
      tabId,
      color: message.mode === "sell" ? "#b02525" : "#0b7a3c",
    });
  } else if (message.type === "psx-target-clear") {
    browser.action.setBadgeText({ tabId, text: "" });
  }
});

// Clear the badge if a watched tab navigates away or closes, so it doesn't
// show a stale alert on an unrelated page.
browser.tabs.onRemoved.addListener(() => {});
