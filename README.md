# Bring Back YT Studio Likes

A Chrome extension that restores like counts in YouTube Studio's **Content** tab.

YouTube Studio already loads `publicMetrics.likeCount` from its internal `list_creator_videos` API — this extension reads that existing response and displays the number in the table. No extra API calls, no OAuth, and no data leaves your browser.

## How it works

1. **`src/inject.js`** (main world) wraps `fetch` and `XMLHttpRequest` on `studio.youtube.com`.
2. When a `youtubei` response contains video objects with `publicMetrics.likeCount`, it dispatches a `bbytsl:data` event.
3. **`src/content.js`** listens for that event and injects a **Likes** column into each video row.

## Install (unpacked)

### Chrome, Edge, or Brave

1. Clone or download this repository.
2. Open `chrome://extensions`.
3. Enable **Developer mode**.
4. Click **Load unpacked** and select this folder.
5. Open [YouTube Studio](https://studio.youtube.com) → **Content**.

### Firefox

Requires **Firefox 128 or later** (needed for `world: "MAIN"` content scripts, which intercept Studio's network responses).

1. Clone or download this repository.
2. Open `about:debugging`.
3. Click **This Firefox** in the sidebar.
4. Click **Load Temporary Add-on…** and select `manifest.json` in this folder.
5. Open [YouTube Studio](https://studio.youtube.com) → **Content**.

Temporary add-ons are removed when Firefox closes. Reload the same way after restarting the browser.

You should see a **Likes** column with counts like `22`, `451`, or `1.5K`. Hover a cell for the exact number.

## Debug mode

Open the extension's **background/service worker** console (Chrome: `chrome://extensions` → Details → Inspect; Firefox: `about:debugging` → Inspect) and run:

```js
// Chrome / Edge / Brave
chrome.storage.local.set({ debug: true });

// Firefox (same API; browser.* also works)
browser.storage.local.set({ debug: true });
```

Then reload Studio and filter the page console for `[BBYTSL]`.

To disable the extension without uninstalling, set `{ enabled: false }` instead.

## Privacy

- Runs only on `https://studio.youtube.com/*`
- Makes zero additional network requests
- Sends no data to third parties
- Stores like counts only in memory for the current tab session

## Limitations

- YouTube may change Studio's DOM or API shape without notice. If likes stop appearing, enable debug mode and check whether `publicMetrics.likeCount` is still present in responses.
- Dislike counts are not included in the Studio content list endpoint and are not shown by this extension.

## License

MIT
