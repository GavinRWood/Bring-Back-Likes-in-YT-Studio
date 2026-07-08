/**
 * Isolated content script. Receives like counts from inject.js and adds a
 * Likes column to the YouTube Studio content table.
 */
(function () {
  "use strict";

  const store = new Map();
  let enabled = true;
  let debug = false;

  chrome.storage?.local.get(["enabled", "debug"], (config) => {
    enabled = config.enabled !== false;
    setDebug(!!config.debug);
    scheduleRefresh();
  });

  chrome.storage?.onChanged.addListener((changes) => {
    if (changes.enabled) {
      enabled = changes.enabled.newValue !== false;
      enabled ? scheduleRefresh() : clearAll();
    }
    if (changes.debug) setDebug(!!changes.debug.newValue);
  });

  function setDebug(on) {
    debug = !!on;
    window.dispatchEvent(new CustomEvent("bbytsl:setDebug", { detail: { on } }));
  }

  window.addEventListener("bbytsl:data", (event) => {
    const records = (event.detail && event.detail.records) || [];
    let changed = false;

    for (const record of records) {
      if (!record.videoId || record.likes == null) continue;
      store.set(record.videoId, record.likes);
      changed = true;
    }

    if (changed && enabled) scheduleRefresh();
  });

  function formatCount(value) {
    return new Intl.NumberFormat().format(value != null ? value : 0);
  }

  function formatExact(value) {
    return formatCount(value);
  }

  function rowVideoId(row) {
    if (!row) return null;
    const link = row.querySelector('a[href*="/video/"]');
    const match = link && (link.getAttribute("href") || "").match(/\/video\/([^/?#]+)/);
    return match ? match[1] : null;
  }

  function findCommentsCell(row) {
    return (
      row.querySelector("ytcp-video-list-cell-comments") ||
      row.querySelector('[id*="comments"], [class*="comments"]')
    );
  }

  function findHeaderByLabel(header, label) {
    for (const child of header.children) {
      if (child.textContent.trim() === label) return child;
    }
    for (const child of header.children) {
      if (child.textContent.trim().includes(label)) return child;
    }
    return null;
  }

  function findHeaderRow() {
    return document.querySelector(
      ".video-table-content ytcp-table-header, ytcp-table-header#table-header, ytcp-table-header"
    );
  }

  function leafTextElements(root) {
    return [...root.querySelectorAll("div, span")].filter((el) => el.children.length === 0);
  }

  function setLabelText(cell, text) {
    const label = leafTextElements(cell).find((el) => /[A-Za-z]/.test(el.textContent.trim()));
    if (label) {
      label.textContent = text;
      return;
    }
    cell.textContent = text;
  }

  function setMetricText(cell, text) {
    const metric = leafTextElements(cell).find((el) =>
      /^[\d,.\s]+$/.test(el.textContent.trim())
    );
    if (metric) {
      metric.textContent = text;
      return;
    }
    cell.textContent = text;
  }

  function stripInteractivity(cell) {
    cell.querySelectorAll("a").forEach((anchor) => {
      const span = document.createElement("span");
      span.className = anchor.className;
      span.textContent = anchor.textContent;
      anchor.replaceWith(span);
    });
    cell.querySelectorAll("button").forEach((button) => button.remove());
  }

  function syncHeaderClasses(target, template) {
    target.className = `${template.className} bbytsl-header-cell`.trim();
    for (const name of template.getAttributeNames()) {
      if (name === "class" || name === "id") continue;
      target.setAttribute(name, template.getAttribute(name));
    }
  }

  function ensureHeaderCell() {
    const header = findHeaderRow();
    if (!header) return;

    const commentsHeader = findHeaderByLabel(header, "Comments");
    let likesHeader = header.querySelector(".bbytsl-header-cell");

    if (!likesHeader) {
      likesHeader = commentsHeader
        ? commentsHeader.cloneNode(true)
        : document.createElement("div");
      likesHeader.classList.add("bbytsl-header-cell");
      header.appendChild(likesHeader);
    }

    if (commentsHeader) {
      syncHeaderClasses(likesHeader, commentsHeader);
    }

    setLabelText(likesHeader, "Likes");
  }

  function removeHeaderCell() {
    document.querySelectorAll(".bbytsl-header-cell").forEach((node) => node.remove());
  }

  function updateLikeCell(cell, likes) {
    const text = formatCount(likes);
    setMetricText(cell, text);
    cell.title = `${formatExact(likes)} likes`;
  }

  function makeLikeCell(videoId, likes, commentsCell) {
    const cell = commentsCell
      ? commentsCell.cloneNode(true)
      : document.createElement("div");

    if (commentsCell) {
      cell.className = commentsCell.className;
    }

    cell.classList.add("bbytsl-cell");
    cell.dataset.bbytslFor = videoId;
    stripInteractivity(cell);
    updateLikeCell(cell, likes);
    return cell;
  }

  function ensureLikeCell(row, videoId, likes) {
    const commentsCell = findCommentsCell(row);
    const parent = commentsCell?.parentElement;
    if (!parent) return false;

    let cell = parent.querySelector(":scope > .bbytsl-cell");

    if (cell && cell.dataset.bbytslFor !== videoId) {
      cell.remove();
      cell = null;
    }

    if (!cell) {
      cell = makeLikeCell(videoId, likes, commentsCell);
      parent.appendChild(cell);
    } else {
      updateLikeCell(cell, likes);
    }

    return true;
  }

  function refreshAll() {
    if (!enabled) return;

    ensureHeaderCell();

    document.querySelectorAll(".bbytsl-cell").forEach((cell) => {
      const row = cell.closest("ytcp-video-row");
      if (!row || rowVideoId(row) !== cell.dataset.bbytslFor) {
        cell.remove();
      }
    });

    const linksByVideoId = new Map();
    document.querySelectorAll('a[href*="/video/"]').forEach((link) => {
      const match = (link.getAttribute("href") || "").match(/\/video\/([^/?#]+)/);
      if (!match) return;

      const videoId = match[1];
      const textLength = (link.textContent || "").trim().length;
      const current = linksByVideoId.get(videoId);
      if (!current || textLength > current.textLength) {
        linksByVideoId.set(videoId, { link, textLength });
      }
    });

    let placed = 0;
    linksByVideoId.forEach(({ link }, videoId) => {
      const likes = store.get(videoId);
      if (likes == null) return;

      const row = link.closest("ytcp-video-row");
      if (!row || !ensureLikeCell(row, videoId, likes)) return;

      placed += 1;
    });

    if (debug) {
      console.log(
        `[BBYTSL] Placed ${placed} like cell(s). ${store.size} video(s) in memory.`
      );
    }
  }

  function clearAll() {
    document.querySelectorAll(".bbytsl-cell").forEach((cell) => cell.remove());
    removeHeaderCell();
  }

  function isOwnNode(node) {
    if (!node) return false;
    const element = node.nodeType === 1 ? node : node.parentElement;
    if (!element) return false;
    return (
      element.classList?.contains("bbytsl-cell") ||
      element.classList?.contains("bbytsl-header-cell") ||
      !!element.closest?.(".bbytsl-cell, .bbytsl-header-cell")
    );
  }

  let timer = null;
  function scheduleRefresh() {
    clearTimeout(timer);
    timer = setTimeout(refreshAll, 200);
  }

  new MutationObserver((mutations) => {
    if (!enabled) return;

    for (const mutation of mutations) {
      const nodes = [...mutation.addedNodes, ...mutation.removedNodes];
      if (nodes.length ? nodes.some((node) => !isOwnNode(node)) : !isOwnNode(mutation.target)) {
        scheduleRefresh();
        return;
      }
    }
  }).observe(document.documentElement, { childList: true, subtree: true });

  console.log("[BBYTSL] Content script ready.");
})();
