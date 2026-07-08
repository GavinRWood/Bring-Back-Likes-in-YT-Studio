/**
 * Runs in the page's main world. Intercepts YouTube Studio youtubei responses
 * and extracts likeCount from publicMetrics on each video object.
 */
(function () {
  "use strict";

  const DEBUG_KEY = "__bbytsl_debug";
  const isDebug = () => window[DEBUG_KEY] === true;

  function shouldWatch(url) {
    return !!url && String(url).includes("youtubei");
  }

  function toNumber(value) {
    if (typeof value === "number" && Number.isFinite(value)) return value;
    if (typeof value !== "string") return null;
    const cleaned = value.replace(/[\s\u00a0,]/g, "");
    if (!/^\d+$/.test(cleaned)) return null;
    return parseInt(cleaned, 10);
  }

  function extractVideo(node) {
    if (!node || typeof node.videoId !== "string") return null;

    let likes = null;
    if (node.publicMetrics?.likeCount != null) {
      likes = toNumber(node.publicMetrics.likeCount);
    } else if (node.likeCount != null) {
      likes = toNumber(node.likeCount);
    }

    if (likes == null) return null;
    return { videoId: node.videoId, likes };
  }

  function deepCollect(node, sink, depth) {
    if (depth > 16 || node == null || typeof node !== "object") return;
    if (Array.isArray(node)) {
      for (const item of node) deepCollect(item, sink, depth + 1);
      return;
    }

    const record = extractVideo(node);
    if (record) sink.push(record);

    for (const key of Object.keys(node)) {
      deepCollect(node[key], sink, depth + 1);
    }
  }

  function emit(records) {
    if (!records.length) return;
    window.dispatchEvent(
      new CustomEvent("bbytsl:data", { detail: { records } })
    );
    if (isDebug()) {
      console.log("[BBYTSL] Extracted likes for", records.length, "video(s).");
    }
  }

  function handlePayload(url, text) {
    if (!shouldWatch(url)) return;

    let json;
    try {
      json = JSON.parse(text);
    } catch {
      return;
    }

    const sink = [];
    deepCollect(json, sink, 0);
    emit(sink);
  }

  const originalFetch = window.fetch;
  window.fetch = async function (...args) {
    let url = null;
    try {
      const isRequest = args[0] && typeof args[0] === "object" && "url" in args[0];
      url = isRequest ? args[0].url : args[0];
    } catch {
      // Ignore malformed fetch calls.
    }

    const response = await originalFetch.apply(this, args);

    try {
      if (shouldWatch(url)) {
        response
          .clone()
          .text()
          .then((text) => handlePayload(url, text))
          .catch(() => {});
      }
    } catch {
      // Ignore clone/read failures.
    }

    return response;
  };

  const originalOpen = XMLHttpRequest.prototype.open;
  const originalSend = XMLHttpRequest.prototype.send;

  XMLHttpRequest.prototype.open = function (method, url) {
    this.__bbytsl_url = url;
    return originalOpen.apply(this, arguments);
  };

  XMLHttpRequest.prototype.send = function () {
    this.addEventListener("load", function () {
      try {
        if (!shouldWatch(this.__bbytsl_url)) return;
        if (this.responseType === "" || this.responseType === "text") {
          handlePayload(this.__bbytsl_url, this.responseText);
        } else if (this.responseType === "json" && this.response) {
          handlePayload(this.__bbytsl_url, JSON.stringify(this.response));
        }
      } catch {
        // Ignore response parsing failures.
      }
    });
    return originalSend.apply(this, arguments);
  };

  window.addEventListener("bbytsl:setDebug", (event) => {
    window[DEBUG_KEY] = !!(event.detail && event.detail.on);
    console.log("[BBYTSL] Debug mode:", window[DEBUG_KEY]);
  });

  console.log("[BBYTSL] Network listener active.");
})();
