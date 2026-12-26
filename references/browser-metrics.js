// Paste as one expression into a browser tool's JavaScript runner after a fresh page load.
// Reads only the page's own Performance API buffers; returns compact JSON. No network calls, no page changes.
(async () => {
  const round = (v) => (typeof v === "number" ? Math.round(v * 10) / 10 : null);
  const strip = (u) => { try { const x = new URL(u, location.href); return x.origin + x.pathname; } catch { return String(u).split("?")[0]; } };
  const observe = (type) => new Promise((res) => {
    const out = [];
    try {
      const po = new PerformanceObserver((l) => out.push(...l.getEntries()));
      po.observe({ type, buffered: true });
      setTimeout(() => { po.disconnect(); res(out); }, 150);
    } catch { res(null); }
  });
  const [lcpE, lsE, loafE] = await Promise.all([observe("largest-contentful-paint"), observe("layout-shift"), observe("long-animation-frame")]);
  const nav = performance.getEntriesByType("navigation")[0];
  const paint = Object.fromEntries(performance.getEntriesByType("paint").map((e) => [e.name, round(e.startTime)]));
  const lcp = lcpE && lcpE.length ? lcpE[lcpE.length - 1] : null;
  let cls = null;
  if (lsE) {
    cls = 0; let win = 0, first = 0, prev = 0;
    for (const e of lsE) {
      if (e.hadRecentInput) continue;
      if (win && e.startTime - prev < 1000 && e.startTime - first < 5000) win += e.value; else { win = e.value; first = e.startTime; }
      prev = e.startTime; cls = Math.max(cls, win);
    }
  }
  const res = performance.getEntriesByType("resource");
  return JSON.stringify({
    source: "Performance API in the current tab (not a trace)",
    url: strip(location.href),
    navigationType: nav ? nav.type : null,
    visibility: document.visibilityState,
    hiddenDuringLoad: performance.getEntriesByType("visibility-state").some((e) => e.name === "hidden") || document.visibilityState !== "visible",
    ttfbMs: nav ? round(nav.responseStart - nav.startTime) : null,
    fcpMs: paint["first-contentful-paint"] ?? null,
    lcpMs: lcp ? round(lcp.startTime) : null,
    lcpElement: lcp && lcp.element ? lcp.element.tagName.toLowerCase() + (lcp.element.id ? "#" + lcp.element.id : "") : null,
    lcpUrl: lcp && lcp.url ? strip(lcp.url) : null,
    cls: cls === null ? null : Math.round(cls * 1000) / 1000,
    domContentLoadedMs: nav ? round(nav.domContentLoadedEventEnd) : null,
    loadMs: nav && nav.loadEventEnd ? round(nav.loadEventEnd) : null,
    longAnimationFrames: loafE === null ? "unsupported" : loafE.filter((f) => f.duration >= 50).sort((a, b) => b.duration - a.duration).slice(0, 5).map((f) => ({
      startMs: round(f.startTime), durationMs: round(f.duration), blockingMs: round(f.blockingDuration),
      scripts: (f.scripts || []).sort((a, b) => b.duration - a.duration).slice(0, 2).map((s) => ({ source: strip(s.sourceURL || "") || null, fn: s.sourceFunctionName || null, invoker: s.invoker || null, durationMs: round(s.duration) })),
    })),
    requests: res.length,
    transferKB: Math.round(res.reduce((t, r) => t + (r.transferSize || 0), 0) / 1024),
    renderBlocking: res.filter((r) => r.renderBlockingStatus === "blocking").map((r) => strip(r.name)).slice(0, 5),
    slowest: [...res].sort((a, b) => b.duration - a.duration).slice(0, 5).map((r) => ({ url: strip(r.name), type: r.initiatorType, durationMs: round(r.duration), kB: Math.round((r.transferSize || 0) / 1024) })),
  });
})()
