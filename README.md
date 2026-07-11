# PSX Price Watch (Firefox extension)

Adds a small floating widget on any PSX stock quote page (`https://dps.psx.com.pk/company/<SYMBOL>`)
where you can set a buy target and/or a sell target price. Every time you open that stock's page
(or the price updates live on the page), it checks the current price against your targets and:

- Highlights the widget green/red when a target is hit
- Fires a native Firefox desktop notification the first time a target is hit
- Shows a badge (`!`) on the extension's toolbar icon for that tab while a target is hit

Targets are saved per stock symbol in the extension's local storage, so they persist across
sessions until you change them.

## Features

- **Buy target** — alerts when the price is at or below your number
- **Sell target** — alerts when the price is at or above your number
- **Draggable widget** — click and drag the header to reposition it anywhere on the page;
  the position is remembered and reused on every stock page
- **Collapsible + remembered** — click the `−`/`+` button to collapse the widget; your
  preference is remembered across pages and reloads
- **Toolbar badge** — the extension icon shows `!` on the current tab whenever that stock's
  buy or sell target is currently hit (green background = buy, red = sell), so you can glance
  at the toolbar instead of the page itself

## Load it in Firefox (unpacked, for personal use / testing)

1. Open Firefox and go to `about:debugging#/runtime/this-firefox`
2. Click **Load Temporary Add-on**
3. Select the `manifest.json` file inside this folder
4. Visit any stock page, e.g. `https://dps.psx.com.pk/company/PSO`, and you should see the
   "Price Watch" box appear.

Note: temporary add-ons are removed when Firefox restarts. To keep it permanently, package it
as a signed `.xpi` via Mozilla's `web-ext sign` tool (free AMO developer account required).

## Making it permanent (summary)

1. Get a free API key/secret at https://addons.mozilla.org/developers/addon/api/key/
2. Install Node.js, then `npm install -g web-ext`
3. From this folder: `web-ext sign --api-key=YOUR_KEY --api-secret=YOUR_SECRET --channel=unlisted`
4. Install the resulting `.xpi` from `about:addons` → gear icon → **Install Add-on From File…**
5. Any time you change the code, bump the `version` in `manifest.json` and re-run step 3/4 —
   Mozilla rejects re-uploading the same version number.

## How it works

- `content.js` runs only on `dps.psx.com.pk/company/*` pages and reads the price from the
  page's own `.quote__close` element (the dedicated element PSX renders for the live quote)
- It re-checks every 2 seconds by re-querying that element fresh each time, so it keeps working
  even if the page's own JavaScript re-renders or replaces that element
- `browser.storage.local` stores:
  - `targets:<SYMBOL>` — your buy/sell targets and one-time notification flags per stock
  - `widgetUiState` — the widget's collapsed state and dragged position, shared across all
    stock pages
- `background.js` is a small background script that owns the toolbar badge — content scripts
  can't set the badge directly, so `content.js` messages it whenever a target's hit/clear state
  changes for that tab

## Customizing

- Change the check interval: edit the `2000` (ms) in `content.js` (`setInterval(checkPrice, 2000)`)
- Change widget colors/spacing: edit `content.css`
- If PSX ever renames the `.quote__close` class and the widget stops finding a price, that
  selector in `findPriceElement()` (in `content.js`) is the one place to update — right-click
  the price on the page → Inspect → copy the class name of the highlighted element

## A note on PSX's terms of use

PSX's site terms restrict automated tools from "navigating or determining" the website and
prohibit redistributing market data commercially. This extension only reads the page you're
already viewing in your own browser and stores your targets locally — it doesn't scrape,
redistribute, or republish PSX data anywhere. Still, it's built for personal use; if you ever
want to share or publish it publicly, it's worth re-reading PSX's terms first.
