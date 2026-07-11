(function () {
  "use strict";

  // ---------- helpers ----------

  function getSymbol() {
    const parts = window.location.pathname.split("/").filter(Boolean);
    // expects /company/SYMBOL
    const idx = parts.indexOf("company");
    if (idx !== -1 && parts[idx + 1]) return parts[idx + 1].toUpperCase();
    return parts[parts.length - 1] ? parts[parts.length - 1].toUpperCase() : "UNKNOWN";
  }

  function parsePrice(text) {
    if (!text) return null;
    const match = text.replace(/,/g, "").match(/\d+\.\d+|\d+/);
    if (!match) return null;
    const val = parseFloat(match[0]);
    return isNaN(val) ? null : val;
  }

  // PSX share prices are essentially never below Rs.1 — this guards against
  // accidentally reading an unrelated small number (e.g. a change value).
  function looksLikeRealPrice(val) {
    return val != null && val >= 1;
  }

  // The live quote price sits in a dedicated element PSX renders specifically
  // for this purpose — far more reliable than scanning page text for patterns.
  function findPriceElement() {
    return document.querySelector(".quote__close");
  }

  const TARGETS_KEY_PREFIX = "targets:";
  const UI_STATE_KEY = "widgetUiState"; // shared across all stock pages: collapsed + position

  function loadTargets(symbol) {
    return browser.storage.local.get(TARGETS_KEY_PREFIX + symbol).then((res) => {
      return (
        res[TARGETS_KEY_PREFIX + symbol] || {
          buy: null,
          sell: null,
          notifiedBuy: false,
          notifiedSell: false,
        }
      );
    });
  }

  function saveTargets(symbol, targets) {
    return browser.storage.local.set({ [TARGETS_KEY_PREFIX + symbol]: targets });
  }

  function loadUiState() {
    return browser.storage.local.get(UI_STATE_KEY).then((res) => {
      return res[UI_STATE_KEY] || { collapsed: false, top: null, left: null };
    });
  }

  function saveUiState(state) {
    return browser.storage.local.set({ [UI_STATE_KEY]: state });
  }

  function notify(title, message) {
    if (browser.notifications) {
      browser.notifications.create({
        type: "basic",
        iconUrl: browser.runtime.getURL("icon.png"),
        title,
        message,
      });
    }
  }

  function sendBadgeMessage(type, mode) {
    browser.runtime.sendMessage({ type, mode }).catch(() => {
      // background script may not be ready yet on very first load; harmless to ignore
    });
  }

  // ---------- widget ----------

  function buildWidget(symbol) {
    const box = document.createElement("div");
    box.id = "psx-price-watch-widget";
    box.innerHTML = `
      <div id="psx-pw-header">
        <span id="psx-pw-title">${symbol} Price Watch <small style="opacity:0.7">v1.2.0</small></span>
        <button id="psx-pw-toggle" title="Collapse">&minus;</button>
      </div>
      <div id="psx-pw-body">
        <div id="psx-pw-current">Current: <span id="psx-pw-current-val">--</span></div>
        <label>
          Buy at or below
          <input type="number" id="psx-pw-buy" step="0.01" placeholder="e.g. 350.00" />
        </label>
        <label>
          Sell at or above
          <input type="number" id="psx-pw-sell" step="0.01" placeholder="e.g. 400.00" />
        </label>
        <button id="psx-pw-save">Save targets</button>
        <div id="psx-pw-status"></div>
      </div>
    `;
    document.body.appendChild(box);
    return box;
  }

  function setStatus(box, message, mode) {
    // mode: "neutral" | "buy" | "sell"
    const statusEl = box.querySelector("#psx-pw-status");
    if (statusEl.textContent !== message) statusEl.textContent = message;
    if (statusEl.className !== mode) statusEl.className = mode;
  }

  // ---------- dragging ----------

  function makeDraggable(box, headerEl, onDragEnd) {
    let dragging = false;
    let startX = 0;
    let startY = 0;
    let startTop = 0;
    let startLeft = 0;

    headerEl.addEventListener("mousedown", (e) => {
      // Don't start a drag when clicking the collapse button itself.
      if (e.target.closest("#psx-pw-toggle")) return;
      dragging = true;
      const rect = box.getBoundingClientRect();
      startX = e.clientX;
      startY = e.clientY;
      startTop = rect.top;
      startLeft = rect.left;
      headerEl.style.cursor = "grabbing";
      e.preventDefault();
    });

    window.addEventListener("mousemove", (e) => {
      if (!dragging) return;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      let newLeft = startLeft + dx;
      let newTop = startTop + dy;
      // Keep the widget on-screen.
      newLeft = Math.max(0, Math.min(window.innerWidth - box.offsetWidth, newLeft));
      newTop = Math.max(0, Math.min(window.innerHeight - box.offsetHeight, newTop));
      box.style.left = newLeft + "px";
      box.style.top = newTop + "px";
      box.style.right = "auto";
    });

    window.addEventListener("mouseup", () => {
      if (!dragging) return;
      dragging = false;
      headerEl.style.cursor = "grab";
      const rect = box.getBoundingClientRect();
      onDragEnd({ top: rect.top, left: rect.left });
    });
  }

  // ---------- main ----------

  function init() {
    const symbol = getSymbol();
    const priceEl = findPriceElement();

    if (!priceEl) {
      // Price element not found yet (page may still be rendering); retry shortly.
      setTimeout(init, 800);
      return;
    }

    if (document.getElementById("psx-price-watch-widget")) return; // already injected

    const box = buildWidget(symbol);
    const buyInput = box.querySelector("#psx-pw-buy");
    const sellInput = box.querySelector("#psx-pw-sell");
    const currentValEl = box.querySelector("#psx-pw-current-val");
    const toggleBtn = box.querySelector("#psx-pw-toggle");
    const bodyEl = box.querySelector("#psx-pw-body");
    const saveBtn = box.querySelector("#psx-pw-save");
    const headerEl = box.querySelector("#psx-pw-header");

    headerEl.style.cursor = "grab";

    // Apply remembered collapsed state + position.
    loadUiState().then((uiState) => {
      if (uiState.collapsed) {
        bodyEl.style.display = "none";
        toggleBtn.textContent = "+";
      }
      if (uiState.top != null && uiState.left != null) {
        box.style.top = uiState.top + "px";
        box.style.left = uiState.left + "px";
        box.style.right = "auto";
      }
    });

    toggleBtn.addEventListener("click", () => {
      const collapsed = bodyEl.style.display === "none";
      bodyEl.style.display = collapsed ? "block" : "none";
      toggleBtn.textContent = collapsed ? "\u2212" : "+";
      loadUiState().then((uiState) => {
        saveUiState({ ...uiState, collapsed: !collapsed });
      });
    });

    makeDraggable(box, headerEl, (pos) => {
      loadUiState().then((uiState) => {
        saveUiState({ ...uiState, top: pos.top, left: pos.left });
      });
    });

    let currentTargets = { buy: null, sell: null, notifiedBuy: false, notifiedSell: false };
    let lastBadgeMode = null; // "buy" | "sell" | null — avoids spamming messages every poll

    loadTargets(symbol).then((targets) => {
      currentTargets = targets;
      if (targets.buy != null) buyInput.value = targets.buy;
      if (targets.sell != null) sellInput.value = targets.sell;
      checkPrice(); // initial check on page load
    });

    saveBtn.addEventListener("click", () => {
      const buyVal = buyInput.value === "" ? null : parseFloat(buyInput.value);
      const sellVal = sellInput.value === "" ? null : parseFloat(sellInput.value);
      currentTargets = {
        buy: buyVal,
        sell: sellVal,
        notifiedBuy: false,
        notifiedSell: false,
      };
      saveTargets(symbol, currentTargets).then(() => {
        setStatus(box, "Targets saved.", "neutral");
        checkPrice();
      });
    });

    function checkPrice() {
      const priceEl = findPriceElement();
      if (!priceEl) return; // element not present right now; try again on next tick
      const current = parsePrice(priceEl.textContent);
      if (current == null || !looksLikeRealPrice(current)) return;
      const formatted = "Rs. " + current.toFixed(2);
      if (currentValEl.textContent !== formatted) {
        currentValEl.textContent = formatted;
      }

      const { buy, sell } = currentTargets;
      let matched = false;
      let mode = null;

      if (buy != null && current <= buy) {
        setStatus(box, `Buy target hit! Current ${current.toFixed(2)} \u2264 ${buy.toFixed(2)}`, "buy");
        matched = true;
        mode = "buy";
        if (!currentTargets.notifiedBuy) {
          notify(`${symbol} hit your buy price`, `Current price Rs.${current.toFixed(2)} is at or below your buy target of Rs.${buy.toFixed(2)}.`);
          currentTargets.notifiedBuy = true;
          saveTargets(symbol, currentTargets);
        }
      }

      if (sell != null && current >= sell) {
        setStatus(box, `Sell target hit! Current ${current.toFixed(2)} \u2265 ${sell.toFixed(2)}`, "sell");
        matched = true;
        mode = "sell";
        if (!currentTargets.notifiedSell) {
          notify(`${symbol} hit your sell price`, `Current price Rs.${current.toFixed(2)} is at or above your sell target of Rs.${sell.toFixed(2)}.`);
          currentTargets.notifiedSell = true;
          saveTargets(symbol, currentTargets);
        }
      }

      if (!matched) {
        if (buy == null && sell == null) {
          setStatus(box, "No targets set yet.", "neutral");
        } else {
          setStatus(box, "Watching\u2026 no target hit yet.", "neutral");
        }
      }

      // Keep the toolbar badge for this tab in sync, only messaging on change.
      if (matched && lastBadgeMode !== mode) {
        sendBadgeMessage("psx-target-hit", mode);
        lastBadgeMode = mode;
      } else if (!matched && lastBadgeMode !== null) {
        sendBadgeMessage("psx-target-clear");
        lastBadgeMode = null;
      }
    }

    // Re-check periodically in case the page updates the live price without a reload.
    // Re-querying the price element fresh each time means this keeps working even
    // if the site replaces the element entirely.
    setInterval(checkPrice, 2000);
  }

  init();
})();
