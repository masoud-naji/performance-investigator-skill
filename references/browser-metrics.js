// Performance Investigator 1.2.1 browser scan. Run as ONE expression (prefix `await ` where the tool needs it) in the
// tab the skill opened on the target URL. Reads only this page's Performance API buffers: no network calls, no page
// changes, no cookies or storage. Returns the Markdown report as an array of lines (each < 1000 chars; join with "\n").
// Args: mode "quick"|"standard"|"deep"; names=false omits resource names; format "md" (lines) or "data" (chart-ready
// object for references/report.html). Waits for load + 1 s, max ~12 s.
(async (mode = "quick", names = true, format = "md") => {
  const V = "1.2.1", t0 = performance.now(), sleep = (t) => new Promise((r) => setTimeout(r, Math.max(0, t)));
  if (document.readyState !== "complete") await Promise.race([new Promise((r) => addEventListener("load", r, { once: true })), sleep(10000)]);
  const nav = performance.getEntriesByType("navigation")[0] || null;
  if (nav && nav.loadEventStart) await sleep(Math.min(nav.loadEventStart + 1000 - performance.now(), 11500 - (performance.now() - t0)));
  const sup = PerformanceObserver.supportedEntryTypes || [];
  const obs = (type) => !sup.includes(type) ? null : new Promise((res) => {
    const out = [], po = new PerformanceObserver((l) => out.push(...l.getEntries()));
    try { po.observe({ type, buffered: true }); } catch { return res(null); }
    setTimeout(() => { out.push(...po.takeRecords()); po.disconnect(); res(out); }, 200);
  });
  const [lcpE, lsE, ltE, loafE] = await Promise.all(["largest-contentful-paint", "layout-shift", "longtask", "long-animation-frame"].map(obs));

  // ---- helpers ----
  const fmt = (v) => v == null ? "n/a" : v >= 1000 ? `${(v / 1000).toFixed(2)} s` : `${Math.round(v)} ms`;
  const kb = (b) => b < 1024 ? `${b} B` : b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.round(b / 1024)} KB`;
  const site = (h) => { if (/^[\d.]+$|:/.test(h)) return h; const p = h.split("."); return p.slice(p.length > 2 && p.at(-1).length === 2 && p.at(-2).length <= 3 ? -3 : -2).join("."); };
  const home = site(location.hostname);
  const url = (u) => { try { return new URL(u, location.href); } catch { return null; } };
  const party = (u) => { const x = url(u); return !x || !x.hostname ? "Unknown" : site(x.hostname) === home ? "First-party" : "Third-party"; };
  const short = (u) => { const x = url(u); if (!names || !x) return null; const seg = x.pathname.split("/").filter(Boolean); return `${x.host === location.host ? "" : x.host}/${seg.length > 1 ? "…/" : ""}${(seg.at(-1) || "").slice(0, 40)}`; };
  const sel = (n) => { const e = n && (n.nodeType === 1 ? n : n.parentElement); return e ? e.tagName.toLowerCase() + (e.id ? `#${e.id}` : e.classList[0] ? `.${e.classList[0]}` : "") : null; };
  const TH = { ttfb: [800, 1800], fcp: [1800, 3000], lcp: [2500, 4000], cls: [0.1, 0.25], tbt: [200, 600] };
  const rate = (k, v) => v == null ? null : v <= TH[k][0] ? "good" : v <= TH[k][1] ? "ni" : "poor";
  const BADGE = { good: "🟢 Good", ni: "🟡 Needs improvement", poor: "🔴 Poor" };
  const sevOf = (r) => (r === "poor" ? "High" : "Medium");

  // ---- page metrics ----
  const act = nav?.activationStart || 0;
  const hidden = document.visibilityState !== "visible" || performance.getEntriesByType("visibility-state").some((e) => e.name === "hidden");
  const ttfb = nav && nav.responseStart > 0 ? Math.max(0, nav.responseStart - act) : null;
  const fcpEntry = performance.getEntriesByName("first-contentful-paint")[0];
  const fcp = fcpEntry ? Math.max(0, fcpEntry.startTime - act) : null;
  const lcpLast = lcpE && lcpE.length ? lcpE.at(-1) : null;
  const lcp = lcpLast ? Math.max(0, lcpLast.startTime - act) : null;
  let cls = null, clsEl = null, shifts = 0;
  if (lsE) {
    cls = 0; let win = 0, first = 0, prev = 0, cur = [], best = [];
    for (const e of lsE) {
      if (e.hadRecentInput) continue; shifts++;
      if (cur.length && e.startTime - prev < 1000 && e.startTime - first < 5000) { win += e.value; cur.push(e); } else { win = e.value; first = e.startTime; cur = [e]; }
      prev = e.startTime; if (win > cls) { cls = win; best = [...cur]; }
    }
    const top = best.sort((a, b) => b.value - a.value)[0];
    clsEl = sel(top?.sources?.find((s) => s.node)?.node);
  }
  const tasks = ltE ? ltE.map((e) => ({ s: e.startTime, d: e.duration })) : null;
  const longest = tasks ? Math.max(0, ...tasks.map((t) => t.d)) : loafE ? Math.max(0, ...loafE.map((f) => f.duration)) : null;
  const tbt = tasks ? tasks.filter((t) => t.s >= (fcp ?? 0)).reduce((a, t) => a + Math.max(0, t.d - 50), 0) : loafE ? loafE.reduce((a, f) => a + (f.blockingDuration || 0), 0) : null;
  const scripts = [], partyMs = {};
  for (const f of loafE || []) for (const s of f.scripts || []) {
    const p = s.sourceURL ? party(s.sourceURL) : "Unknown"; partyMs[p] = (partyMs[p] || 0) + s.duration;
    scripts.push({ p, src: short(s.sourceURL || ""), fn: s.sourceFunctionName || null, inv: s.invokerType || null, d: s.duration });
  }
  scripts.sort((a, b) => b.d - a.d);

  // ---- resources ----
  const res = performance.getEntriesByType("resource");
  const kind = (r) => {
    const p = url(r.name)?.pathname || "";
    if (r.initiatorType === "fetch" || r.initiatorType === "xmlhttprequest") return "API";
    if (/\.m?js$/i.test(p) || r.initiatorType === "script") return "JS";
    if (/\.css$/i.test(p)) return "CSS";
    if (/\.(png|jpe?g|gif|webp|avif|svg|ico)$/i.test(p) || r.initiatorType === "img") return "Image";
    if (/\.(woff2?|ttf|otf)$/i.test(p)) return "Font";
    return "Other";
  };
  const by = {}, proto = {}; let visible = 0, hiddenSz = 0, cached = 0, bytes = 0, fp = 0, tp = 0;
  const R = res.map((r) => {
    const k = kind(r), p = party(r.name), restricted = r.responseStart === 0;
    const fromCache = !restricted && (r.deliveryType === "cache" || (r.transferSize === 0 && r.encodedBodySize > 0));
    const b = (by[k] ||= { n: 0, size: 0, unknown: 0 }); b.n++; p === "First-party" ? fp++ : tp++;
    if (restricted) { hiddenSz++; b.unknown++; } else { visible++; b.size += r.encodedBodySize; bytes += r.transferSize; if (fromCache) cached++; if (r.nextHopProtocol) proto[r.nextHopProtocol] = (proto[r.nextHopProtocol] || 0) + 1; }
    return { r, k, p, restricted, fromCache, wait: restricted || !r.requestStart ? null : r.responseStart - r.requestStart };
  });
  const navCached = !!nav && (nav.deliveryType === "cache" || (nav.transferSize === 0 && nav.encodedBodySize > 0));
  const share = visible >= 3 ? cached / visible : null;
  const warm = navCached || nav?.type === "back_forward" || (share !== null && share >= 0.5);
  const cacheNote = warm ? `likely warm cache \`Suspected\` (${navCached ? "document from cache; " : ""}${share !== null ? `${cached}/${visible} size-visible responses from cache` : "few size-visible responses"})`
    : share !== null && share < 0.2 ? `mostly from network (${cached}/${visible} size-visible responses from cache)` : "unknown (too few size-visible responses)";
  const rbSupported = !res.length || "renderBlockingStatus" in res[0];
  const blocking = R.filter((x) => x.r.renderBlockingStatus === "blocking");
  const sw = !!navigator.serviceWorker?.controller;
  const nodes = document.getElementsByTagName("*").length;
  const heap = performance.memory?.usedJSHeapSize ?? null;
  const loadT = nav && nav.loadEventEnd ? nav.loadEventEnd - act : null, dcl = nav && nav.domContentLoadedEventEnd ? nav.domContentLoadedEventEnd - act : null;

  // ---- findings: statement and evidence are measured; causes are labeled Suspected ----
  const F = [], add = (sev, cat, pty, title, evidence, cause, fix, w) => F.push({ sev, cat, pty, title, evidence, cause, fix, w });
  if (!hidden && rate("lcp", lcp) && rate("lcp", lcp) !== "good") {
    const lr = lcpLast.url ? R.find((x) => x.r.name === lcpLast.url) : null, t = ttfb ?? 0;
    const parts = lr ? { "server response (TTFB)": t, "resource load delay": Math.max(0, lr.r.startTime - act - t), "resource load time": lr.r.responseEnd - lr.r.startTime, "render delay": Math.max(0, lcp - (lr.r.responseEnd - act)) } : { "server response (TTFB)": t, "render delay": Math.max(0, lcp - t) };
    const [big] = Object.entries(parts).sort((a, b) => b[1] - a[1]);
    const CAUSE = { "server response (TTFB)": ["slow server or redirects before the HTML arrives", "cache the HTML at the edge, remove redirects, speed up the server response"], "resource load delay": ["the LCP resource is discovered late (lazy-loaded, injected by JavaScript, or behind CSS)", "reference the LCP image in the HTML, avoid loading=lazy on it, add fetchpriority=high or a preload"], "resource load time": ["the LCP resource is large or served slowly", "compress or resize the LCP resource, serve AVIF/WebP, use a CDN"], "render delay": ["rendering is held up by render-blocking CSS/JS or main-thread work", "inline critical CSS, defer non-critical JavaScript, break up long tasks"] };
    add(sevOf(rate("lcp", lcp)), "Rendering", lr?.p, `Largest Contentful Paint is ${fmt(lcp)}`, `LCP ${fmt(lcp)} (good ≤ 2.5 s) · element ${sel(lcpLast.element) ?? "n/a"}${lr && short(lr.r.name) ? ` · resource ${short(lr.r.name)}` : ""} · ${Object.entries(parts).map(([k, v]) => `${k} ${fmt(v)}`).join(" · ")}`, `largest part is ${big[0]}: ${CAUSE[big[0]][0]}`, CAUSE[big[0]][1], lcp);
  }
  if (rate("ttfb", ttfb) && rate("ttfb", ttfb) !== "good") {
    const p = { redirects: nav.redirectEnd - nav.redirectStart, "DNS": nav.domainLookupEnd - nav.domainLookupStart, connection: nav.connectEnd - nav.connectStart, "server wait": nav.responseStart - nav.requestStart };
    const [big] = Object.entries(p).sort((a, b) => b[1] - a[1]);
    add(sevOf(rate("ttfb", ttfb)), "Network/API", "First-party", `Server response (TTFB) is ${fmt(ttfb)}`, `TTFB ${fmt(ttfb)} (good ≤ 800 ms) · ${Object.entries(p).map(([k, v]) => `${k} ${fmt(Math.max(0, v))}`).join(" · ")}`, big[0] === "server wait" ? "slow backend rendering or uncached HTML" : `time spent in ${big[0]}`, "cache the HTML (CDN or server cache), remove redirect hops, keep connections warm", ttfb);
  }
  if (!hidden && rate("fcp", fcp) && rate("fcp", fcp) !== "good") {
    const end = blocking.length ? Math.max(...blocking.map((x) => x.r.responseEnd - act)) : null;
    const tp3 = blocking.filter((x) => x.p === "Third-party").length;
    add(sevOf(rate("fcp", fcp)), "Rendering", blocking.length ? (tp3 > blocking.length / 2 ? "Third-party" : "First-party") : null, `First Contentful Paint is ${fmt(fcp)}`, `FCP ${fmt(fcp)} (good ≤ 1.8 s) · TTFB ${fmt(ttfb)}${rbSupported ? ` · ${blocking.length} render-blocking resources${end !== null ? `, last finished at ${fmt(end)}` : ""}` : ""}`, blocking.length ? "render-blocking stylesheets/scripts in the head delay first paint" : "first paint waits for the server response or early script work", "inline critical CSS, add defer/async to scripts, preconnect to required origins", fcp);
  }
  if (!hidden && rate("cls", cls) && rate("cls", cls) !== "good")
    add(sevOf(rate("cls", cls)), "Layout Shift", "First-party", `Layout shifts score ${cls.toFixed(3)}`, `CLS ${cls.toFixed(3)} (good ≤ 0.1) · ${shifts} shift${shifts === 1 ? "" : "s"}${clsEl ? ` · largest moved ${clsEl}` : ""}`, "content inserted or resized without reserved space (late banners, images without dimensions, web fonts)", "reserve space with width/height or aspect-ratio, avoid inserting content above existing content", cls * 10000);
  if (longest !== null && (longest >= 50)) {
    const tr = rate("tbt", tbt), top = scripts[0];
    const sev = tr === "poor" || longest >= 500 ? "High" : tr === "ni" || longest >= 200 ? "Medium" : "Low";
    const INV = { "classic-script": "script evaluation", "module-script": "module evaluation", "event-listener": "an event listener", "user-callback": "a timer or animation callback", "resolve-promise": "a promise callback", "reject-promise": "a promise callback" };
    add(sev, "JS Execution", top?.p, `Main thread blocked: longest ${tasks ? "task" : "frame"} ${fmt(longest)}`, `longest ${tasks ? "task" : "animation frame"} ${fmt(longest)} · blocking time after FCP ${fmt(tbt)} (lab TBT-style, good ≤ 200 ms)${top ? ` · top script ${top.src ?? top.p}${top.fn ? ` ${top.fn}()` : ""} ${fmt(top.d)}` : ""}`, `long synchronous JavaScript${top?.inv ? ` in ${INV[top.inv] ?? top.inv}` : ""}`, "split long work into chunks (scheduler.yield()), defer non-critical scripts, move heavy work to a Web Worker", tbt + longest);
  }
  if ((partyMs["Third-party"] || 0) >= 100) add(partyMs["Third-party"] >= 250 ? "Medium" : "Low", "JS Execution", "Third-party", `Third-party scripts ran for ${fmt(partyMs["Third-party"])} in long frames`, `third-party ${fmt(partyMs["Third-party"])} vs first-party ${fmt(partyMs["First-party"] || 0)} of script time inside long animation frames`, "tag managers, analytics, chat or ad scripts running during load", "load third-party scripts after the page is interactive, remove unused tags", partyMs["Third-party"]);
  const slowApi = R.filter((x) => x.k === "API" && x.r.duration >= 1000).sort((a, b) => b.r.duration - a.r.duration);
  if (slowApi.length) {
    const s = slowApi[0], afterLoad = slowApi.every((x) => loadT !== null && x.r.startTime - act > loadT);
    const cause = s.restricted ? "unknown: cross-origin timing is hidden (no Timing-Allow-Origin), so the duration may include queueing or connection setup" : s.wait >= 0.6 * s.r.duration ? `slow backend response (server wait ${fmt(s.wait)} of ${fmt(s.r.duration)})` : `not the server: server wait was only ${fmt(s.wait)} of ${fmt(s.r.duration)}; queueing, connection or download time dominates`;
    add(afterLoad ? "Low" : s.r.duration >= 3000 ? "High" : "Medium", "Network/API", s.p, `${slowApi.length} API request${slowApi.length > 1 ? "s" : ""} took ≥ 1 s`, `slowest ${s.k} ${short(s.r.name) ?? s.p} ${fmt(s.r.duration)}${afterLoad ? " · all started after load" : ""}`, cause + "; streaming and long-polling requests also look slow", "check the endpoint's server timing, cache or batch responses, avoid blocking rendering on API calls", s.r.duration);
  }
  const js = by.JS?.size || 0;
  if (js >= 500 * 1024) add(js >= 1024 * 1024 ? "Medium" : "Low", "Network/API", null, `JavaScript payload is ${kb(js)}`, `JS ${kb(js)} encoded across ${by.JS.n - by.JS.unknown} size-visible files${by.JS.unknown ? ` (+${by.JS.unknown} with hidden size)` : ""}`, "large bundles or unused code shipped on load", "code-split by route, remove unused dependencies, lazy-load non-critical features", js / 1024);
  if (nodes >= 1400) add(nodes >= 3000 ? "Medium" : "Low", "Rendering", "First-party", `Large DOM: ${nodes} elements`, `${nodes} elements (Lighthouse flags > 1,400)`, "long lists or hidden markup rendered up front", "virtualize long lists, render hidden sections on demand", nodes / 10);
  const RANK = { High: 0, Medium: 1, Low: 2 };
  F.sort((a, b) => RANK[a.sev] - RANK[b.sev] || b.w - a.w);
  const limit = mode === "quick" ? 3 : mode === "standard" ? 8 : Infinity;

  const cats = {}; for (const f of F) (cats[f.cat] ||= { High: 0, Medium: 0, Low: 0 })[f.sev]++;
  const tally = (s) => F.filter((f) => f.sev === s).length;
  const lim = ["Single navigation in this browser: lab data, not field (CrUX) data; extensions, warm cache and device load may apply. INP not measured."];
  if (hidden) lim.push("The tab was hidden during load (background tab): paint, layout-shift and frame metrics are unreliable and were not rated. Rerun in a foreground tab.");
  if (hiddenSz) lim.push(`${hiddenSz} cross-origin response${hiddenSz === 1 ? "" : "s"} hide${hiddenSz === 1 ? "s" : ""} size and server timing (no Timing-Allow-Origin).`);
  if (!names) lim.push("Resource names omitted on request.");
  const miss = [lcpE === null && "LCP", lsE === null && "CLS", ltE === null && "long tasks", loafE === null && "long animation frames", heap === null && "JS heap", !rbSupported && "render-blocking status"].filter(Boolean);
  if (miss.length) lim.push(`Not supported by this browser: ${miss.join(", ")}.`);
  lim.push("No CPU profile: attribution is limited to script URLs. Heap size alone is not evidence of a leak.");
  const round = (v) => (typeof v === "number" ? Math.round(v * 10) / 10 : v);
  const run = { ttfb, fcp, lcp, cls, tbt, longest, requests: res.length, warm };
  if (format === "data") {
    // Chart-ready values for references/report.html; only measured values, nulls stay null. Strings stay short.
    const frame = (r) => (hidden ? null : r);
    const metric = (label, v, u, r, note) => ({ label, v: u === "cls" || v == null ? v : round(v), u, r: r ?? null, ...(note ? { note } : {}) });
    const typeList = Object.entries(by).sort((a, b) => b[1].size - a[1].size);
    const d = {
      tool: `performance-investigator browser scan ${V}`, mode, source: "browser Performance API, current tab (not a trace)", url: location.origin + location.pathname,
      metrics: [
        metric("TTFB", ttfb, "ms", rate("ttfb", ttfb)),
        metric("First Contentful Paint", fcp, "ms", frame(rate("fcp", fcp)), hidden && fcp !== null ? "tab hidden" : null),
        metric("Largest Contentful Paint", lcp, "ms", frame(rate("lcp", lcp)), lcpE === null ? "unsupported" : hidden && lcp !== null ? "tab hidden" : lcp === null ? "not observed" : null),
        metric("Cumulative Layout Shift", cls === null ? null : +cls.toFixed(3), "cls", frame(rate("cls", cls)), lsE === null ? "unsupported" : hidden ? "tab hidden" : null),
        metric("Blocking time after FCP", tbt, "ms", rate("tbt", tbt), tbt === null ? "unsupported" : null),
        metric(`Longest ${tasks ? "task" : "animation frame"}`, longest, "ms", null, longest === null ? "unsupported" : longest === 0 ? "none ≥ 50 ms" : null),
        metric("Load", loadT, "ms", null), metric("Requests", res.length, "", null),
      ],
      severity: { High: tally("High"), Medium: tally("Medium"), Low: tally("Low") },
      findings: F.slice(0, limit).map((f) => ({ sev: f.sev, title: f.title, tags: ["Measured", f.cat, f.pty && f.pty !== "Unknown" ? f.pty : null].filter(Boolean), evidence: f.evidence, cause: f.cause, fix: f.fix })),
      limitations: lim,
    };
    if (mode !== "quick") {
      d.resources = typeList.filter(([, v]) => v.size || v.unknown).map(([type, v]) => ({ type, count: v.n, bytes: v.size, hidden: v.unknown }));
      d.api = R.filter((x) => x.k === "API").sort((a, b) => b.r.duration - a.r.duration).slice(0, 8).map((x) => ({ name: short(x.r.name) ?? "(name omitted)", ms: round(x.r.duration), wait: x.wait === null ? null : round(x.wait) }));
    }
    if (mode === "deep") {
      d.waterfall = [...R].sort((a, b) => a.r.startTime - b.r.startTime).slice(0, 25).map((x) => ({ name: short(x.r.name) ?? "(name omitted)", type: x.k, start: round(Math.max(0, x.r.startTime - act)), end: round(Math.max(0, x.r.responseEnd - act)) }));
      d.cpu = scripts.slice(0, 10).map((x) => ({ name: `${x.src ?? "(name omitted)"}${x.fn ? ` ${x.fn}()` : ""}`, ms: round(x.d), party: x.p }));
      d.cpuLabel = "Script time in long animation frames (not a CPU profile)";
      d.memory = heap === null ? null : [{ label: "JS heap (Chrome estimate)", bytes: heap }];
      d.run = JSON.parse(JSON.stringify(run, (k, v) => (typeof v === "number" ? +v.toFixed(k === "cls" ? 3 : 0) : v)));
    }
    return d;
  }

  // ---- report ----
  const brand = navigator.userAgentData?.brands?.find((b) => /Chrome|Chromium|Edge/.test(b.brand));
  const L = [`## ⚡ Performance Investigator — ${mode[0].toUpperCase() + mode.slice(1)} Scan`, `\`${location.origin}${location.pathname}\` · browser Performance API, current tab (not a trace) · 1 navigation${brand ? ` · ${brand.brand} ${brand.version}` : ""} · v${V}`, "", "### Performance overview", "| Metric | Value | Rating |", "|---|---|---|"];
  const row = (n, v, r, note) => L.push(`| ${n} | ${v} | ${note ?? (r ? BADGE[r] : "—")} |`);
  const frameNote = hidden ? "⚠️ tab hidden" : null;
  row("TTFB", fmt(ttfb), rate("ttfb", ttfb));
  row("First Contentful Paint", fmt(fcp), rate("fcp", fcp), fcp !== null ? frameNote : null);
  row("Largest Contentful Paint", lcpE === null ? "n/a (unsupported)" : fmt(lcp), rate("lcp", lcp), lcp !== null ? frameNote : null);
  row("Cumulative Layout Shift", lsE === null ? "n/a (unsupported)" : cls.toFixed(3), rate("cls", cls), frameNote);
  row(`Blocking time after FCP${tasks ? "" : " (LoAF)"}`, tbt === null ? "n/a (unsupported)" : fmt(tbt), rate("tbt", tbt));
  row(`Longest ${tasks ? "task" : "animation frame"}`, longest === null ? "n/a (unsupported)" : longest === 0 ? "none ≥ 50 ms" : fmt(longest), null);
  row("DOMContentLoaded / Load", `${fmt(dcl)} / ${fmt(loadT)}`, null);

  const typeList = Object.entries(by).sort((a, b) => b[1].n - a[1].n);
  L.push("", "### Performance signals",
    `- **Requests:** ${res.length} (${typeList.map(([k, v]) => `${k} ${v.n}`).join(" · ") || "none"}) · First-party ${fp} · Third-party ${tp}`,
    `- **Size:** ${typeList.filter(([, v]) => v.size).map(([k, v]) => `${k} ${kb(v.size)}`).join(" · ") || "n/a"}${hiddenSz ? ` · sizes hidden for ${hiddenSz} cross-origin request${hiddenSz === 1 ? "" : "s"}` : ""} · transferred ${kb(bytes + (nav?.transferSize || 0))}`,
    `- **Cache:** ${cacheNote}${sw ? " · page controlled by a service worker (zero-transfer responses may come from it)" : ""}${nav?.type && nav.type !== "navigate" ? ` · navigation type ${nav.type}` : ""}`,
    `- **Protocol:** document ${nav?.nextHopProtocol || "n/a"}${Object.keys(proto).length ? ` · resources ${Object.entries(proto).map(([k, v]) => `${k} ×${v}`).join(", ")}` : ""}`,
    `- **Main thread:** ${tasks ? `${tasks.length} long task${tasks.length === 1 ? "" : "s"}` : "long tasks n/a"} · ${loafE ? `${loafE.length} long animation frame${loafE.length === 1 ? "" : "s"}` : "LoAF n/a"}${Object.keys(partyMs).length ? ` · script time ${Object.entries(partyMs).map(([k, v]) => `${k} ${fmt(v)}`).join(", ")}` : ""}`,
    `- **DOM & memory:** ${nodes} elements · JS heap ${heap === null ? "n/a" : `${kb(heap)} (Chrome estimate)`}`);
  if (mode !== "quick") {
    const max = Math.max(1, ...typeList.map(([, v]) => v.size));
    const bars = typeList.filter(([, v]) => v.size).map(([k, v]) => `${k.padEnd(6)} ${"█".repeat(Math.round((v.size / max) * 20)).padEnd(20, "░")} ${kb(v.size)}`);
    if (bars.length) L.push("", "```", ...bars, "```");
    const slow = R.filter((x) => x.r.duration >= 500).sort((a, b) => b.r.duration - a.r.duration).slice(0, mode === "deep" ? 10 : 5);
    if (slow.length) L.push("", "| Slow request | Type | Party | Duration | Server wait | Size |", "|---|---|---|---|---|---|", ...slow.map((x) => `| ${short(x.r.name) ?? "(name omitted)"} | ${x.k} | ${x.p} | ${fmt(x.r.duration)} | ${x.wait === null ? "hidden" : fmt(x.wait)} | ${x.restricted ? "hidden" : x.fromCache ? "cache" : kb(x.r.encodedBodySize)} |`));
    if (mode === "deep" && scripts.length) L.push("", "| Script in long frames | Party | Invoker | Duration |", "|---|---|---|---|", ...scripts.slice(0, 10).map((s) => `| ${s.src ?? "(name omitted)"}${s.fn ? ` ${s.fn}()` : ""} | ${s.p} | ${s.inv ?? "n/a"} | ${fmt(s.d)} |`));
  }

  L.push("", "### Issues breakdown");
  if (!F.length) L.push("No issues crossed the thresholds in this scan.");
  else if (mode === "quick") L.push(`${F.length} issue${F.length > 1 ? "s" : ""}: 🔴 High ${tally("High")} · 🟡 Medium ${tally("Medium")} · ⚪ Low ${tally("Low")} — ${Object.entries(cats).map(([k, v]) => `${k} ${v.High + v.Medium + v.Low}`).join(" · ")}`);
  else L.push("| Category | 🔴 High | 🟡 Medium | ⚪ Low |", "|---|---|---|---|", ...Object.entries(cats).map(([k, v]) => `| ${k} | ${v.High} | ${v.Medium} | ${v.Low} |`));
  if (F.length) {
    L.push("", `### ${mode === "quick" ? "Top findings" : "Findings"} (${Math.min(limit, F.length)} of ${F.length})`);
    F.slice(0, limit).forEach((f, i) => L.push(`**${i + 1}. ${f.title}** \`${f.sev}\` \`Measured\` \`${f.cat}\`${f.pty && f.pty !== "Unknown" ? ` \`${f.pty}\`` : ""}`, `- Evidence: ${f.evidence}`, `- Likely cause \`Suspected\`: ${f.cause}`, `- Fix: ${f.fix}`, ""));
  }
  L.push(...(L.at(-1) === "" ? [] : [""]), "### Limitations", ...lim.map((x) => `- ${x}`), "", "---", "Powered by Poonel — https://www.poonel.app");
  if (mode === "deep") L.push(`<!-- pi-run ${JSON.stringify(run, (k, v) => typeof v === "number" ? +v.toFixed(k === "cls" ? 3 : 0) : v)} -->`);
  return L.flatMap((l) => l.split("\n")).map((l) => (l.length > 990 ? `${l.slice(0, 989)}…` : l));
})("quick")
