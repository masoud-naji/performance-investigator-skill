#!/usr/bin/env node
import { readFile as et, writeFile as tt } from "node:fs/promises";
import { resolve as Ae, basename as nt } from "node:path";
import { gunzipSync as st } from "node:zlib";
import { pathToFileURL as Vt } from "node:url";
import { realpathSync as Ht } from "node:fs";
function ot(r, s) {
  var T, M, C, P, I, E, _, W, G, y, x, A, O, F, z, j, q, B, Y;
  let i = [];
  if (Array.isArray(r))
    i = r;
  else if (typeof r == "object" && r !== null && "traceEvents" in r && Array.isArray(r.traceEvents))
    i = r.traceEvents;
  else
    throw new Error('Invalid trace format: Expected array of events or object with "traceEvents"');
  if (i.length === 0)
    throw new Error("Trace contains 0 trace events");
  if (i = i.filter((m) => m && typeof m.ts == "number"), i.length === 0)
    throw new Error("Trace has no events with valid timestamps");
  let l = 1 / 0, d = -1 / 0, c = null, t = null, p = null;
  if (typeof r == "object" && r !== null && "metadata" in r) {
    const m = r.metadata;
    if (m && typeof m == "object")
      if ((M = (T = m.modifications) == null ? void 0 : T.initialBreadcrumb) != null && M.window) {
        const S = m.modifications.initialBreadcrumb.window;
        if (typeof S.min == "number" && typeof S.max == "number" && S.max > S.min) {
          const w = S.max - S.min;
          w > 0 && (p = w / 1e3);
        }
      } else typeof m.durationMs == "number" && m.durationMs > 0 ? p = m.durationMs : typeof m.traceDurationMs == "number" && m.traceDurationMs > 0 && (p = m.traceDurationMs);
  }
  const h = /* @__PURE__ */ new Map(), f = /* @__PURE__ */ new Map();
  let g;
  const k = [], b = [];
  for (const m of i) {
    m.ts > 0 && m.ph !== "M" && m.cat !== "__metadata" && m.ts < l && (l = m.ts);
    const S = m.ts + (m.dur || 0);
    if (m.ts > 0 && S > d && (d = S), m.ph === "M" && m.name === "thread_name" && ((C = m.args) != null && C.name) && h.set(`${m.pid}:${m.tid}`, String(m.args.name)), m.name === "TracingStartedInBrowser" && ((I = (P = m.args) == null ? void 0 : P.data) != null && I.frames)) {
      const w = m.args.data.frames;
      if (Array.isArray(w) && w.length > 0) {
        const V = w.find((J) => !J.parent) || w[0];
        V.processId && (g = V.processId), V.url && !c && (c = V.url);
        const H = V.frame || V.frameId;
        H && !t && (t = String(H));
      }
    }
    if (m.name === "CommitLoad" && ((_ = (E = m.args) == null ? void 0 : E.data) != null && _.isMainFrame) && ((G = (W = m.args) == null ? void 0 : W.data) != null && G.url)) {
      c || (c = m.args.data.url), g || (g = m.pid);
      const w = ((x = (y = m.args) == null ? void 0 : y.data) == null ? void 0 : x.frame) || ((O = (A = m.args) == null ? void 0 : A.data) == null ? void 0 : O.frameId);
      w && !t && (t = String(w));
    }
    if (m.name === "FrameCommittedInBrowser" && ((F = m.args) != null && F.data)) {
      const w = m.args.data;
      (w.isOutermostMainFrame || w.isInPrimaryMainFrame || t && w.frame === t) && k.push({ ts: m.ts, frame: w.frame ?? null, pid: w.processId, url: w.url ?? null });
    } else if (m.name === "CommitLoad" && ((j = (z = m.args) == null ? void 0 : z.data) != null && j.isMainFrame)) {
      const w = m.args.data;
      k.push({ ts: m.ts, frame: w.frame ?? ((q = m.args) == null ? void 0 : q.frame) ?? null, pid: m.pid, url: w.url ?? null });
    } else if (m.name === "navigationStart") {
      const w = (B = m.args) == null ? void 0 : B.data;
      b.push({
        ts: m.ts,
        frame: (w == null ? void 0 : w.frame) ?? ((Y = m.args) == null ? void 0 : Y.frame) ?? null,
        pid: m.pid,
        tid: m.tid,
        url: (w == null ? void 0 : w.documentLoaderURL) ?? null,
        main: !!(w != null && w.isLoadingMainFrame || w != null && w.isMainFrame || w != null && w.isOutermostMainFrame)
      });
    }
    f.set(m.pid, (f.get(m.pid) || 0) + 1);
  }
  const R = b.filter(
    (m) => t !== null ? m.frame === t || !m.frame && m.main : m.main
  ).sort((m, S) => S.ts - m.ts), D = (m, S) => {
    if (!m || !S) return !1;
    try {
      const w = new URL(m), V = new URL(S);
      return w.origin === V.origin && w.pathname === V.pathname;
    } catch {
      return m === S;
    }
  }, e = s && R.find((m) => D(m.url, s)) || R[0];
  if (e)
    t = e.frame ?? t, g = e.pid, c = e.url ?? c;
  else {
    const m = k.filter((S) => !t || !S.frame || S.frame === t).sort((S, w) => w.ts - S.ts)[0];
    m && (t = m.frame ?? t, typeof m.pid == "number" && (g = m.pid), c = m.url ?? c);
  }
  const a = [];
  for (const [m, S] of h.entries())
    if (S === "CrRendererMain") {
      const [w, V] = m.split(":"), H = Number(w), J = Number(V), ne = f.get(H) || 0;
      a.push({ pid: H, tid: J, count: ne });
    }
  let n, u;
  if (a.length > 0) {
    if (g) {
      const m = a.find((S) => S.pid === g);
      m && (n = m.pid, u = m.tid), e && n !== e.pid && (n = e.pid, u = e.tid);
    }
    n || (a.sort((m, S) => S.count - m.count), n = a[0].pid, u = a[0].tid);
  }
  if (l === 1 / 0) {
    const m = i.filter((S) => S.ts > 0);
    m.length > 0 ? (l = Math.min(...m.map((S) => S.ts)), d = Math.max(...m.map((S) => S.ts + (S.dur || 0)))) : (l = 0, d = 0);
  }
  const o = d >= l && l !== 1 / 0 ? (d - l) / 1e3 : 0;
  return {
    events: i,
    mainPid: n,
    mainTid: u,
    minTs: l,
    maxTs: d,
    traceDurationMs: p !== null ? p : o,
    url: c,
    mainFrameId: t
  };
}
const rt = [
  "doubleclick.net",
  "google-analytics.com",
  "googletagmanager.com",
  "facebook.net",
  "segment.io",
  "intercom.io",
  "sentry.io",
  "datadoghq-browser-agent.com",
  "cdn.jsdelivr.net",
  "cdnjs.cloudflare.com",
  "unpkg.com",
  "fonts.googleapis.com"
];
function je(r) {
  try {
    const s = new URL(r), i = s.hostname.toLowerCase(), l = i.split("."), d = l.length >= 2 ? l.slice(-2).join(".") : i;
    return {
      origin: s.origin.toLowerCase(),
      hostname: i,
      rootDomain: d
    };
  } catch {
    return null;
  }
}
function qe(r, s) {
  if (!r || r.trim() === "" || r === "unknown" || r === "<anonymous>")
    return {
      source: "unknown",
      reason: "No source file or URL could be determined from trace event"
    };
  const i = r.toLowerCase();
  if (i.startsWith("chrome-extension://") || i.startsWith("moz-extension://"))
    return { source: "browser-extension", reason: "Browser extension URL" };
  for (const c of rt)
    if (i.includes(c))
      return {
        source: "third-party",
        reason: `Loaded from recognized third-party service (${c})`,
        vendorName: c.split(".")[0]
      };
  if (i.includes("node_modules") || i.includes("/vendor/") || i.includes("vendor.js"))
    return {
      source: "third-party",
      reason: "Originates from vendor package or node_modules bundle"
    };
  if (i.startsWith("src/") || i.startsWith("/src/") || i.startsWith("./") || i.includes("/app/") || i.includes("webpack://") || i.includes("vite/"))
    return {
      source: "your-code",
      reason: "Identified within first-party source tree"
    };
  const l = je(r), d = s ? je(s) : null;
  return l ? d ? l.origin === d.origin ? {
    source: "your-code",
    reason: `Same-origin request matching target page (${l.origin})`
  } : l.rootDomain === d.rootDomain ? {
    source: "your-code",
    reason: `First-party subdomain (${l.hostname}) matching target domain (${d.rootDomain})`
  } : {
    source: "third-party",
    reason: `External origin (${l.origin}) differing from target (${d.origin})`
  } : {
    source: "unknown",
    reason: "Target page origin is unconfirmed in trace; cannot reliably distinguish first-party from third-party"
  } : {
    source: "unknown",
    reason: "Unclassified origin reference"
  };
}
const Oe = 50 * 1e3;
function it(r, s, i, l, d, c) {
  var D, e, a;
  const t = [], p = [];
  let h = !1;
  for (const n of r)
    s !== void 0 && n.pid !== s || i !== void 0 && n.tid !== i || (n.ph === "X" && (n.name === "RunTask" || n.name === "ThreadControllerImpl::RunTask") ? (h = !0, t.push(n)) : n.ph === "X" && (n.name === "FunctionCall" || n.name === "EvaluateScript" || n.name === "v8.compile" || n.name === "v8.execute" || n.name === "TimerFire" || n.name === "FireAnimationFrame" || n.name === "Profile" || n.name === "ProfileChunk") && (h = !0, p.push(n)));
  if (t.length === 0)
    for (const n of p)
      (n.dur || 0) >= Oe && t.push(n);
  const f = [], g = /* @__PURE__ */ new Set();
  for (const n of t) {
    const u = n.dur || 0, o = n.ts, v = o + u;
    if (!t.some((M) => {
      if (M === n || M.pid !== n.pid || M.tid !== n.tid) return !1;
      const C = M.dur || 0, P = M.ts, I = P + C;
      return P <= o && I >= v ? P === o && I === v ? M.name === "RunTask" && n.name !== "RunTask" : !0 : !1;
    })) {
      const M = JSON.stringify(n.args ?? {}), C = `${n.pid}:${n.tid}:${n.ts}:${u}:${M}`;
      g.has(C) || (g.add(C), f.push(n));
    }
  }
  const k = f.filter((n) => (n.dur || 0) >= Oe);
  let b = null;
  const R = [];
  for (let n = 0; n < k.length; n++) {
    const u = k[n], o = u.ts, v = u.dur || 0, T = o + v, M = Number((v / 1e3).toFixed(1)), C = v / 1e3, P = Math.max(0, Number((M - 50).toFixed(1)));
    let I = "Capture-wide", E = "Outside the selected navigation window";
    d != null && c != null && o >= d && T <= c ? (I = "Page-load", E = "Within navigationStart to loadEventEnd") : d != null && T < d ? E = "Before the selected navigation" : c != null && o > c && (E = "After loadEventEnd"), (b === null || C > b) && (b = C);
    const _ = p.filter(
      (S) => S.pid === u.pid && S.tid === u.tid && S.ts >= o && S.ts + (S.dur || 0) <= T
    ), W = _.some(
      (S) => {
        var w, V, H;
        return S.name === "Profile" || S.name === "ProfileChunk" || S.name === "v8.compile" || ((H = (V = (w = S.args) == null ? void 0 : w.data) == null ? void 0 : V.functionName) == null ? void 0 : H.toLowerCase().includes("profil"));
      }
    );
    _.sort((S, w) => (w.dur || 0) - (S.dur || 0));
    const G = _[0];
    let y = null, x = null, A = null, O = null;
    if (G) {
      const S = (D = G.args) == null ? void 0 : D.data;
      S && (y = S.functionName || null, x = S.url || S.scriptName || null, A = typeof S.lineNumber == "number" ? S.lineNumber : null, O = typeof S.columnNumber == "number" ? S.columnNumber : null);
    } else (e = u.args) != null && e.data && (y = u.args.data.functionName || null, x = u.args.data.url || null);
    const F = qe(x, l), z = x || y ? {
      filePath: x,
      lineNumber: A,
      columnNumber: O,
      functionName: y ? `${y}()` : null,
      isSourceMapped: !!(x && !x.startsWith("http")),
      kind: "script"
    } : null, j = [];
    for (const S of _.slice(0, 5)) {
      const w = (a = S.args) == null ? void 0 : a.data;
      w != null && w.functionName || w != null && w.url ? j.push(
        `${w.functionName || "<anonymous>"} (${w.url || "inline"}${w.lineNumber ? `:${w.lineNumber}` : ""})`
      ) : S.name && j.push(`${S.name} (${Number(((S.dur || 0) / 1e3).toFixed(1))}ms)`);
    }
    const q = [
      `Main-thread task on PID ${u.pid} / TID ${u.tid} (started at ${(u.ts / 1e3).toFixed(1)}ms) ran continuously for ${M}ms, exceeding the 50ms Long Task threshold by ${P}ms.`,
      `Timing scope: ${I} — ${E}.`
    ];
    W && q.push("Task includes V8 profiler startup / initialization activity."), y && x ? q.push(
      `Top execution slice recorded in function '${y}' at ${x}${A ? `:${A}` : ""}.`
    ) : x ? q.push(`Top execution slice recorded in script ${x}.`) : q.push("The selected execution slice did not identify a function name or script URL.");
    const B = [
      "Expensive synchronous calculations or unoptimized data transformations on the main thread.",
      "Heavy DOM manipulation, style recalculation, or large React/framework component render tree updates.",
      "Long-running third-party or vendor library scripts executing synchronously."
    ], Y = [
      {
        metricName: "Task Duration",
        observedValue: M,
        thresholdValue: 50,
        unit: "ms",
        rawTimings: {
          pid: u.pid,
          tid: u.tid,
          startTimeUs: u.ts,
          startTimeMs: Number((u.ts / 1e3).toFixed(2)),
          durationMs: M,
          exactDurationMs: C,
          totalDuration: M,
          blockingTime: P,
          timingScope: I,
          timingScopeDetail: E,
          hasProfilerStartup: W
        },
        stackSummary: j.length > 0 ? j : null
      }
    ], m = y ? `${y}() ${x ? `- ${x}${A ? `:${A}` : ""}` : ""}`.trim() : x ? `${x}${A ? `:${A}` : ""}` : `Main-thread task (${M}ms, PID ${u.pid} / TID ${u.tid})`;
    R.push({
      id: `issue-lt-${n + 1}`,
      category: "js-execution",
      severity: M >= 200 ? "high" : M >= 100 ? "medium" : "low",
      attribution: F.source,
      attributionDetails: {
        reason: F.reason,
        vendorName: F.vendorName
      },
      title: "JavaScript is blocking the main thread",
      summary: m,
      explanation: `A JavaScript task blocked the main thread for ${M}ms (threshold: 50ms), delaying user input and screen rendering.`,
      observedEvidence: q,
      possibleCauses: B,
      durationMs: M,
      sourceLocation: z,
      evidence: Y,
      actionableSteps: [
        "Break long loops and expensive computations into smaller chunks with scheduler.yield() or requestAnimationFrame().",
        "Offload CPU-intensive operations (parsing, data manipulation, heavy filtering) to a Web Worker.",
        F.source === "third-party" ? "Defer loading non-critical third-party scripts until after core interaction milestones." : "Profile specific execution bottlenecks using DevTools Performance profiler."
      ]
    });
  }
  return R.sort((n, u) => (u.durationMs || 0) - (n.durationMs || 0)), { issues: R, longestTaskMs: b, hadTaskEvents: h };
}
const te = 300, Ve = 500, at = Ve * 1024, ct = /* @__PURE__ */ new Set([
  "ResourceSendRequest",
  "ResourceReceiveResponse",
  "ResourceFinish",
  "ResourceMarkAsCached"
]);
function lt(r, s) {
  var b, R, D;
  const i = /* @__PURE__ */ new Map();
  for (const e of r) {
    if (!ct.has(e.name)) continue;
    const a = (b = e.args) == null ? void 0 : b.data;
    if (!(a != null && a.requestId)) continue;
    const n = String(a.requestId);
    let u = i.get(n);
    if (u || (u = { requestId: n }, i.set(n, u)), a.fromCache && (u.fromCache = !0), a.fromServiceWorker && (u.fromServiceWorker = !0), typeof a.serviceWorkerResponseSource == "string" && (u.serviceWorkerResponseSource = a.serviceWorkerResponseSource), e.name === "ResourceSendRequest")
      u.pid = e.pid, u.tid = e.tid, u.url = a.url || u.url, u.method = a.requestMethod || u.method || "GET", u.priority = a.priority || u.priority, u.sendTs = e.ts;
    else if (e.name === "ResourceReceiveResponse") {
      u.receiveTs = e.ts;
      const o = a.timing;
      o && typeof o.requestTime == "number" && Number.isFinite(o.requestTime) && o.requestTime >= 0 && typeof o.receiveHeadersStart == "number" && Number.isFinite(o.receiveHeadersStart) && o.receiveHeadersStart >= 0 && (u.headersStartTs = o.requestTime * 1e6 + o.receiveHeadersStart * 1e3), u.statusCode = a.statusCode || u.statusCode, u.mimeType = a.mimeType || u.mimeType, a.encodedDataLength !== void 0 && (u.encodedDataLength = a.encodedDataLength);
    } else e.name === "ResourceFinish" ? (u.finishTs = e.ts, typeof a.finishTime == "number" && Number.isFinite(a.finishTime) && a.finishTime > 0 && (u.networkFinishTs = a.finishTime * 1e6), a.encodedDataLength !== void 0 && (u.encodedDataLength = a.encodedDataLength), a.decodedBodyLength !== void 0 && (u.decodedBodyLength = a.decodedBodyLength), a.didFail && (u.statusCode = 0)) : e.name === "ResourceMarkAsCached" && (u.fromCache = !0);
  }
  const l = new Set(r.filter((e) => {
    var a;
    return e.ph === "M" && e.name === "thread_name" && ((a = e.args) == null ? void 0 : a.name) === "ServiceWorker thread";
  }).map((e) => `${e.pid}:${e.tid}`)), d = [...i.values()], c = /* @__PURE__ */ new Map();
  for (const e of d) {
    if (!l.has(`${e.pid}:${e.tid}`) || e.fromServiceWorker || !e.url || e.sendTs === void 0 || e.finishTs === void 0) continue;
    const a = d.filter(
      (n) => n !== e && n.pid === e.pid && n.fromServiceWorker && n.serviceWorkerResponseSource === "network" && !l.has(`${n.pid}:${n.tid}`) && n.url === e.url && n.method === e.method && n.sendTs !== void 0 && n.finishTs !== void 0 && n.sendTs <= e.sendTs && e.sendTs - n.sendTs <= 1e4 && n.finishTs >= e.finishTs && n.finishTs - e.finishTs <= 1e4
    );
    a.length === 1 && c.set(e, a);
  }
  const t = /* @__PURE__ */ new Map();
  for (const [e] of c.values()) t.set(e, (t.get(e) ?? 0) + 1);
  const p = new Set([...c].filter(([, [e]]) => t.get(e) === 1).map(([e]) => e)), h = new Map([...c].filter(([e]) => p.has(e)).map(([e, [a]]) => [a, e])), f = {
    totalRequests: i.size - p.size,
    completeCount: 0,
    partialCount: 0,
    cachedCount: 0,
    serviceWorkerCount: 0,
    totalTransferSizeBytes: 0
  };
  let g = null;
  const k = [];
  for (const e of i.values()) {
    if (p.has(e)) continue;
    const a = Math.max(e.encodedDataLength || ((R = h.get(e)) == null ? void 0 : R.encodedDataLength) || 0, 0);
    if (e.sendTs !== void 0 && e.finishTs !== void 0 ? f.completeCount++ : f.partialCount++, e.fromServiceWorker && f.serviceWorkerCount++, e.fromCache) {
      f.cachedCount++;
      continue;
    }
    if (f.totalTransferSizeBytes += a, !e.url || e.sendTs === void 0) continue;
    const n = e.networkFinishTs !== void 0 && e.finishTs !== void 0 && e.networkFinishTs >= e.sendTs && e.networkFinishTs <= e.finishTs + 1e3 ? e.networkFinishTs : void 0, u = n ?? e.finishTs ?? e.receiveTs;
    if (u === void 0 || u < e.sendTs) continue;
    const o = Math.round((u - e.sendTs) / 1e3), v = e.headersStartTs !== void 0 && e.receiveTs !== void 0 && e.headersStartTs >= e.sendTs && e.headersStartTs <= u && e.headersStartTs <= e.receiveTs + 1e3 ? e.headersStartTs : void 0, T = v !== void 0 ? Math.round((v - e.sendTs) / 1e3) : null, M = v !== void 0 && n !== void 0 ? Math.round((n - v) / 1e3) : null, C = v === void 0 && e.receiveTs !== void 0 && e.receiveTs >= e.sendTs ? Math.round((e.receiveTs - e.sendTs) / 1e3) : null;
    (g === null || o > g) && (g = o);
    const P = o >= te, I = a >= at;
    if (!P && !I) continue;
    const E = qe(e.url, s), _ = e.url.includes("/api/") || ((D = e.mimeType) == null ? void 0 : D.includes("json")) || e.method === "POST", W = Math.round(a / 1024), G = {
      filePath: e.url,
      lineNumber: null,
      columnNumber: null,
      functionName: null,
      isSourceMapped: !1,
      kind: "network"
    }, y = {
      totalDuration: o,
      durationSource: n !== void 0 ? "network finish time" : "trace event time"
    };
    e.fromServiceWorker && (y.serviceWorkerResponseSource = e.serviceWorkerResponseSource ?? "unknown"), T !== null && (y.ttfb = T), M !== null && (y.downloadTime = M), C !== null && (y.responseEventDelay = C), a > 0 && (y.transferSize = `${W} KB`, y.transferSizeBytes = `${a} bytes`);
    const x = [];
    if (P && x.push({
      metricName: "Request Duration",
      observedValue: o,
      thresholdValue: te,
      unit: "ms",
      rawTimings: y
    }), I) {
      const Y = {
        metricName: "Payload Size",
        observedValue: W,
        thresholdValue: Ve,
        unit: "KB",
        rawTimings: y
      };
      _ && P ? x.push(Y) : x.unshift(Y);
    }
    const A = e.url.split("?")[0], O = A.replace(/^https?:\/\/[^/]+/, "") || A, F = _ && P ? "API response is slow" : I ? "Oversized network resource" : "Slow network request", z = [
      n !== void 0 ? `Request initiation to network finish: ${o}ms (threshold: ${te}ms).` : `Request initiation to ${e.finishTs === void 0 ? "response" : "finish"} trace event: ${o}ms (threshold: ${te}ms); event delivery may be delayed.`
    ];
    if (e.fromServiceWorker && z.push(`Response served through a Service Worker${e.serviceWorkerResponseSource ? ` (${e.serviceWorkerResponseSource})` : ""}.`), T !== null) {
      const Y = o > 0 ? ` (${Math.round(T / o * 100)}% of total request time)` : "";
      z.push(`Time to First Byte (TTFB): ${T}ms${Y}.`);
    } else C !== null && z.push(`Response trace event received after ${C}ms; network TTFB was not available.`);
    M !== null && z.push(`Content download time: approximately ${M}ms.`), a > 0 && z.push(`Encoded transfer size: ${W} KB.`), e.finishTs === void 0 && z.push("The trace has no finish event for this request, so the duration covers only the time until the response trace event.");
    const j = [];
    T !== null && T >= 300 && (j.push("Backend server execution latency (e.g. database query, server computations, cold start)."), j.push("Upstream API or third-party service dependency response time."), j.push("Cache miss or absence of reverse-proxy / CDN edge caching."), j.push("Network connection setup latency or routing round-trip delays.")), I && (j.push("Uncompressed payload or missing Gzip/Brotli transfer compression."), j.push("Overly large response payload or non-paginated data structure.")), j.length === 0 && j.push("High network latency or bandwidth congestion during resource transfer.");
    const q = n === void 0 && P ? `Trace events for ${O} span ${o}ms; delayed event delivery may overstate network duration.` : _ && P ? `Request for ${O} took ${o}ms with TTFB of ${T !== null ? `${T}ms` : "N/A"}.` : I ? `Asset ${O} has a large transfer size of ${W} KB.` : `Network request for ${O} took ${o}ms to finish.`, B = [];
    T !== null && T >= 300 && (B.push("Inspect server application logs and APM traces to measure internal backend processing time."), B.push("Verify Server-Timing headers if enabled on the response."), B.push("Evaluate CDN edge caching or HTTP Cache-Control headers (Stale-While-Revalidate).")), I && B.push("Enable Brotli/Gzip compression on the server or optimize asset payload dimensions."), B.push("Audit whether this request blocks initial render and can be deferred or fetched asynchronously."), k.push({
      id: `issue-net-${k.length + 1}`,
      category: "network",
      severity: o >= 1e3 || I ? "high" : "medium",
      attribution: E.source,
      attributionDetails: {
        reason: E.reason,
        vendorName: E.vendorName
      },
      title: F,
      summary: `${e.method || "GET"} ${O} (${o}ms)`,
      explanation: q,
      observedEvidence: z,
      possibleCauses: j,
      durationMs: o,
      sourceLocation: G,
      evidence: x,
      actionableSteps: B
    });
  }
  return k.sort((e, a) => (a.durationMs || 0) - (e.durationMs || 0)), { issues: k, slowestRequestMs: g, networkStats: f };
}
const ut = 0.1, ze = 0.25, dt = 1e3 * 1e3, ft = 5e3 * 1e3;
function mt(r) {
  var h;
  const s = [];
  for (const f of r)
    if (f.name === "LayoutShift" && ((h = f.args) != null && h.data)) {
      const g = f.args.data, k = !!g.had_recent_input;
      if (k) continue;
      const b = Number(g.score) || 0;
      if (b <= 0) continue;
      const R = [], D = [], e = [];
      if (Array.isArray(g.impacted_nodes))
        for (const a of g.impacted_nodes) {
          if (!a || typeof a != "object") continue;
          typeof a.node_id == "number" && R.push(a.node_id);
          const n = a.nodeName || a.node_name || a.tagName || a.tag || a.debug_name || a.debugName || a.raw_node_name || a.name;
          if (n) {
            let u = String(n).trim().toUpperCase();
            const o = a.id, v = a.class || a.className;
            if (o && !u.includes("#")) u += `#${o}`;
            else if (v && !u.includes(".") && !u.includes("#")) {
              const T = String(v).trim().split(/\s+/)[0];
              T && (u += `.${T}`);
            }
            D.push(u);
          }
          (a.previous_rect || a.current_rect || a.old_rect || a.new_rect) && e.push({
            previousRect: a.previous_rect || a.old_rect,
            currentRect: a.current_rect || a.new_rect,
            nodeId: a.node_id
          });
        }
      s.push({
        ts: f.ts,
        score: b,
        hadRecentInput: k,
        nodeId: R[0],
        nodeIds: R,
        nodeDescription: D[0],
        nodeDescriptions: D,
        rectangles: e.length > 0 ? e : void 0
      });
    }
  if (s.length === 0)
    return { sessionWindows: [], maxSessionScore: 0, peakWindow: null };
  s.sort((f, g) => f.ts - g.ts);
  const i = [];
  let l = [], d = 0, c = 0;
  for (const f of s)
    if (l.length === 0)
      l = [f], d = f.ts, c = f.ts;
    else {
      const g = f.ts - c, k = f.ts - d;
      if (g <= dt && k <= ft)
        l.push(f), c = f.ts;
      else {
        const b = l.reduce((D, e) => D + e.score, 0), R = Number(b.toFixed(5));
        i.push({
          startTimeUs: d,
          endTimeUs: c,
          durationMs: Math.round((c - d) / 1e3),
          totalScore: R,
          shifts: l,
          participatingShiftsCount: l.length
        }), l = [f], d = f.ts, c = f.ts;
      }
    }
  if (l.length > 0) {
    const f = l.reduce((k, b) => k + b.score, 0), g = Number(f.toFixed(5));
    i.push({
      startTimeUs: d,
      endTimeUs: c,
      durationMs: Math.round((c - d) / 1e3),
      totalScore: g,
      shifts: l,
      participatingShiftsCount: l.length
    });
  }
  let t = 0, p = null;
  for (const f of i)
    f.totalScore > t && (t = f.totalScore, p = f);
  return {
    sessionWindows: i,
    maxSessionScore: Number(t.toFixed(5)),
    peakWindow: p
  };
}
function pt(r) {
  const { sessionWindows: s, maxSessionScore: i } = mt(r);
  if (s.length === 0)
    return { issues: [], cumulativeLayoutShift: 0 };
  const l = [], d = [...s].sort((c, t) => t.totalScore - c.totalScore);
  for (let c = 0; c < d.length; c++) {
    const t = d[c];
    if (t.totalScore < 0.05) continue;
    const p = t.shifts.length, h = Array.from(
      new Set(
        t.shifts.flatMap((n) => n.nodeIds ?? (n.nodeId !== void 0 ? [n.nodeId] : []))
      )
    ), f = Array.from(
      new Set(
        t.shifts.flatMap((n) => n.nodeDescriptions ?? (n.nodeDescription ? [n.nodeDescription] : []))
      )
    ), g = t.shifts.map((n, u) => {
      let o = `Shift #${u + 1}: score ${n.score.toFixed(3)}`;
      const v = n.nodeDescriptions ?? (n.nodeDescription ? [n.nodeDescription] : []), T = n.nodeIds ?? (n.nodeId !== void 0 ? [n.nodeId] : []);
      return v.length > 0 ? o += ` (${v.join(", ")})` : T.length > 0 && (o += ` (node #${T.join(", #")})`), o;
    }).join(", "), k = [
      `CLS Session Window score: ${t.totalScore.toFixed(3)} (Web Vitals threshold: < 0.1 good, >= 0.25 poor).`,
      `Session window duration: ${t.durationMs}ms containing ${p} layout shift event${p > 1 ? "s" : ""}.`,
      `Individual shift breakdown: ${g}.`
    ];
    f.length > 0 && k.push(`Impacted element(s) recorded in trace: <${f.join(">, <")}>.`), h.length > 0 && k.push(`Impacted DOM Node ID(s) recorded in trace: #${h.join(", #")}.`), f.length === 0 && h.length === 0 && k.push("No stable DOM node references were captured in the shift events.");
    const b = [
      "Images, ad banners, or video players loaded without explicit width and height or aspect-ratio CSS.",
      "Web fonts causing layout adjustments upon swapping from fallback font (FOUT/FOIT).",
      "Dynamic components or notifications rendered above existing content after data fetch completes.",
      "CSS animations using layout-triggering properties (top/left/height) instead of composite-only transform/opacity."
    ], R = [
      {
        metricName: "CLS Session Score",
        observedValue: t.totalScore,
        thresholdValue: ut,
        unit: "score",
        rawTimings: {
          score: t.totalScore,
          sessionWindowDurationMs: t.durationMs,
          shiftCount: p,
          startTimeUs: t.startTimeUs,
          endTimeUs: t.endTimeUs,
          participatingShiftsCount: t.shifts.length,
          participatingShifts: t.shifts.map((n) => ({
            ts: n.ts,
            score: n.score,
            hadRecentInput: n.hadRecentInput,
            nodeIds: n.nodeIds,
            nodeDescriptions: n.nodeDescriptions,
            rectangles: n.rectangles
          })),
          impactedNodeIds: h,
          impactedDescriptions: f
        }
      }
    ], D = t.totalScore >= ze ? "high" : "medium", e = t.totalScore >= ze ? "Severe Layout Instability (High CLS)" : "Unexpected Layout Shift (CLS)", a = f.length > 0 ? `Element(s): ${f.slice(0, 5).join(", ")}${h.length > 0 ? ` (Node ID: #${h.join(", #")})` : ""}` : h.length > 0 ? `DOM Node ID(s): #${h.join(", #")} (CSS selector unavailable in offline trace)` : null;
    if (l.push({
      id: `issue-cls-win-${c + 1}`,
      category: "layout-shift",
      severity: D,
      attribution: "your-code",
      attributionDetails: {
        reason: "Visual instability caused by unsized element insertion or layout recalculation"
      },
      title: e,
      summary: f.length > 0 ? `${p} shift${p > 1 ? "s" : ""} in ${t.durationMs}ms window (${f.slice(0, 3).join(", ")}${f.length > 3 ? "..." : ""}) - Score: ${t.totalScore}` : h.length > 0 ? `${p} shift${p > 1 ? "s" : ""} in ${t.durationMs}ms window (DOM Node #${h[0]}) - Score: ${t.totalScore}` : `${p} shift${p > 1 ? "s" : ""} in ${t.durationMs}ms window - Score: ${t.totalScore}`,
      explanation: `A burst of ${p} layout shift${p > 1 ? "s" : ""} totaling score ${t.totalScore} occurred within a ${t.durationMs}ms session window without user input, degrading visual stability.`,
      observedEvidence: k,
      possibleCauses: b,
      score: t.totalScore,
      domSelector: a,
      evidence: R,
      actionableSteps: [
        "Set explicit width and height or aspect-ratio CSS properties on images and container elements.",
        "Avoid inserting dynamically loaded elements above already-visible viewport content.",
        "Reserve required space using placeholder skeletons or CSS min-height for dynamically rendered components."
      ]
    }), l.length >= 2) break;
  }
  return {
    issues: l,
    cumulativeLayoutShift: i
  };
}
const ht = 5;
function gt(r) {
  let s = 0;
  return r.severity === "high" ? s += 1e3 : r.severity === "medium" ? s += 500 : s += 100, r.durationMs && (r.category === "js-execution" ? s += Math.max(0, r.durationMs - 50) * 2 : r.category === "network" && (s += r.durationMs * 0.8)), r.score && (s += r.score * 6e3), r.attribution === "your-code" && (s *= 1.1), s;
}
function yt(r) {
  const s = r.map((i) => ({
    issue: i,
    score: gt(i)
  }));
  return s.sort((i, l) => l.score - i.score), s.slice(0, ht).map((i, l) => ({
    ...i.issue,
    id: `issue-top-${l + 1}`
  }));
}
const vt = [
  {
    name: "React",
    scriptPatterns: [
      /react\.development\.js/,
      /react\.production\.min\.js/,
      /react-dom\.development\.js/,
      /react-dom\.production\.min\.js/,
      /react\.js/,
      /react-dom\.js/
    ],
    functionPatterns: [
      /^React/,
      /^use/,
      /renderWithHooks/,
      /commitRoot/,
      /performSyncWorkOnRoot/,
      /performConcurrentWorkOnRoot/,
      /workLoop/,
      /beginWork/,
      /completeWork/,
      /commitBeforeMutationEffects/,
      /commitMutationEffects/,
      /commitLayoutEffects/
    ],
    nextJsPatterns: [
      /_next\/static\/chunks/,
      /__nextjs/,
      /next\/router/,
      /next\/navigation/
    ]
  },
  {
    name: "Vue",
    scriptPatterns: [
      /vue\.runtime\.esm-browser\.js/,
      /vue\.global\.prod\.js/,
      /vue\.js/,
      /vue\.runtime\.js/
    ],
    functionPatterns: [
      /^Vue/,
      /createApp/,
      /mount/,
      /patch/,
      /renderComponentRoot/,
      /setupComponent/,
      /updateComponent/,
      /flushPreFlushCbs/,
      /flushPostFlushCbs/
    ],
    nuxtPatterns: [
      /_nuxt/,
      /nuxt\/app/,
      /nuxt\/router/
    ]
  },
  {
    name: "Angular",
    scriptPatterns: [
      /zone\.js/,
      /core\.mjs/,
      /core\.js/,
      /@angular/
    ],
    functionPatterns: [
      /^NgZone/,
      /^ApplicationRef/,
      /^ChangeDetectorRef/,
      /tick/,
      /detectChanges/,
      /ApplicationRef\.tick/,
      /NgZone\.run/,
      /NgZone\.runOutsideAngular/
    ]
  },
  {
    name: "Svelte",
    scriptPatterns: [
      /svelte\/internal/,
      /svelte\.js/
    ],
    functionPatterns: [
      /^Svelte/,
      /create_component/,
      /mount_component/,
      /destroy_component/,
      /flush/,
      /dirty/
    ]
  }
];
function St(r) {
  var f, g, k, b, R, D;
  const s = /* @__PURE__ */ new Set(), i = /* @__PURE__ */ new Set();
  for (const e of r) {
    if (e.name === "ResourceSendRequest" && ((g = (f = e.args) == null ? void 0 : f.data) != null && g.url)) {
      const a = e.args.data.url;
      (a.endsWith(".js") || a.includes(".js?")) && s.add(a);
    }
    if ((b = (k = e.args) == null ? void 0 : k.data) != null && b.functionName && i.add(e.args.data.functionName), (D = (R = e.args) == null ? void 0 : R.data) != null && D.stackTrace) {
      const a = e.args.data.stackTrace;
      if (Array.isArray(a))
        for (const n of a)
          n.functionName && i.add(n.functionName);
    }
  }
  const l = {};
  for (const e of vt) {
    let a = 0;
    const n = [];
    for (const u of s)
      for (const o of e.scriptPatterns)
        if (o.test(u)) {
          a += 3, n.push(`Script URL matches: ${u}`);
          break;
        }
    for (const u of i)
      for (const o of e.functionPatterns)
        if (o.test(u)) {
          a += 2, n.push(`Function name matches: ${u}`);
          break;
        }
    if (e.name === "React") {
      for (const u of s)
        for (const o of e.nextJsPatterns)
          if (o.test(u)) {
            a += 2, n.push(`Next.js pattern: ${u}`);
            break;
          }
    }
    if (e.name === "Vue") {
      for (const u of s)
        for (const o of e.nuxtPatterns)
          if (o.test(u)) {
            a += 2, n.push(`Nuxt pattern: ${u}`);
            break;
          }
    }
    a > 0 && (l[e.name] = { score: a, evidence: n });
  }
  let d = "Unknown", c = 0, t = [];
  for (const [e, a] of Object.entries(l))
    a.score > c && (c = a.score, d = e, t = a.evidence);
  let p = "none";
  c >= 6 ? p = "high" : c >= 3 ? p = "medium" : c > 0 && (p = "low");
  const h = wt(d);
  return {
    name: d,
    confidence: p,
    evidence: t,
    recommendations: h
  };
}
function wt(r) {
  switch (r) {
    case "React":
      return [
        "Use React DevTools Profiler to identify unnecessary re-renders",
        "Memoize expensive computations with useMemo/useCallback",
        "Consider React.memo for components that render frequently with same props",
        "Virtualize long lists with react-window or tanstack-virtual",
        "Check for context providers that cause cascading re-renders"
      ];
    case "Next.js":
      return [
        "Use Next.js built-in Image component for optimized images",
        "Enable static generation (getStaticProps) where possible",
        "Use dynamic imports for code splitting heavy components",
        "Analyze bundle with @next/bundle-analyzer",
        "Consider Edge Runtime for lower latency"
      ];
    case "Vue":
      return [
        "Use Vue DevTools to inspect component render performance",
        "Use v-memo for expensive list rendering",
        "Consider defineAsyncComponent for code splitting",
        "Avoid unnecessary reactive dependencies in computed properties",
        "Use shallowRef/shallowReactive for large objects"
      ];
    case "Nuxt":
      return [
        "Use Nuxt 3 hybrid rendering (SSR/SSG/CSR) strategically",
        "Enable route rules for caching",
        "Use useFetch/useAsyncData with proper keys for deduplication",
        "Analyze bundle with nuxt build --analyze"
      ];
    case "Angular":
      return [
        "Use OnPush change detection strategy",
        "Run change detection manually with ChangeDetectorRef where needed",
        "Use trackBy in *ngFor for list rendering",
        "Lazy load feature modules",
        "Use Angular DevTools profiler"
      ];
    case "Svelte":
      return [
        "Use Svelte DevTools to inspect reactive updates",
        "Avoid unnecessary reactive statements ($:)",
        "Use {#key} for forcing component remount",
        "Consider compile-time optimizations (Svelte 5 runes)"
      ];
    default:
      return [
        "No specific framework detected - general performance practices apply",
        "Profile with Chrome DevTools Performance panel",
        "Check for long tasks blocking the main thread",
        "Optimize images and enable compression",
        "Reduce JavaScript bundle size"
      ];
  }
}
const bt = /* @__PURE__ */ new Set(["(root)", "(idle)"]), Tt = /* @__PURE__ */ new Set(["(program)", "(garbage collector)"]);
function We(r) {
  try {
    const s = new URL(r);
    return s.protocol === "http:" || s.protocol === "https:" ? s.origin : null;
  } catch {
    return null;
  }
}
function Mt(r, s) {
  const i = r.url || "";
  if (i.startsWith("chrome-extension://") || i.startsWith("moz-extension://"))
    return { category: "browser-extension", reason: "Browser extension URL" };
  const l = i.startsWith("native ") || !i && String(r.scriptId) === "0";
  if (i.startsWith("chrome://") || i.startsWith("devtools://") || Tt.has(r.functionName) || l)
    return { category: "browser-internal", reason: "Browser internal or native code" };
  const d = We(i), c = s ? We(s) : null;
  return !d || !c ? { category: "unknown", reason: "Origin cannot be determined" } : d === c ? { category: "application", reason: "Same origin as the page" } : { category: "third-party", reason: `Inferred from a different origin (${d})` };
}
function He(r) {
  var d, c, t, p, h, f;
  const s = /* @__PURE__ */ new Map(), i = /* @__PURE__ */ new Map();
  for (const g of r) {
    if (g.name !== "Profile" && g.name !== "ProfileChunk" || g.id === void 0) continue;
    const k = `${g.pid}:${g.id}`;
    if (g.name === "Profile") {
      const b = s.get(k) ?? [];
      b.push({
        pid: g.pid,
        tid: g.tid,
        ts: g.ts,
        startTime: ((c = (d = g.args) == null ? void 0 : d.data) == null ? void 0 : c.startTime) ?? g.ts
      }), s.set(k, b);
    } else {
      const b = i.get(k) ?? [];
      b.push(g), i.set(k, b);
    }
  }
  const l = [];
  for (const [g, k] of s) {
    const b = k.sort((R, D) => R.ts - D.ts);
    for (let R = 0; R < b.length; R++) {
      const D = b[R], e = ((t = b[R + 1]) == null ? void 0 : t.ts) ?? 1 / 0, a = /* @__PURE__ */ new Map(), n = /* @__PURE__ */ new Map(), u = [];
      let o = D.startTime;
      const v = (i.get(g) ?? []).filter((T) => T.ts >= D.ts && T.ts < e).sort((T, M) => T.ts - M.ts);
      for (const T of v) {
        const M = (p = T.args) == null ? void 0 : p.data;
        for (const E of ((h = M == null ? void 0 : M.cpuProfile) == null ? void 0 : h.nodes) ?? [])
          if (E != null && E.callFrame) {
            a.set(E.id, E), E.parent !== void 0 && n.set(E.id, E.parent);
            for (const _ of E.children ?? []) n.set(_, E.id);
          }
        const C = ((f = M == null ? void 0 : M.cpuProfile) == null ? void 0 : f.samples) ?? [], P = (M == null ? void 0 : M.timeDeltas) ?? [], I = Math.min(C.length, P.length);
        for (let E = 0; E < I; E++)
          o += P[E], u.push({ nodeId: C[E], startUs: o });
      }
      a.size === 0 || u.length === 0 || (u.sort((T, M) => T.startUs - M.startUs), l.push({
        pid: D.pid,
        tid: D.tid,
        nodes: a,
        parents: n,
        // A sample lasts until the next one; the last sample gets zero duration.
        samples: u.map((T, M) => {
          var C;
          return {
            ...T,
            endUs: ((C = u[M + 1]) == null ? void 0 : C.startUs) ?? T.startUs
          };
        })
      }));
    }
  }
  return l;
}
function kt(r, s, i) {
  const l = /* @__PURE__ */ new Map(), d = (c) => {
    const t = c.functionName || "(anonymous)", p = c.url || "", h = c.lineNumber ?? -1, f = c.columnNumber ?? -1, g = JSON.stringify([t, p, h, f]);
    let k = l.get(g);
    if (!k) {
      const { category: b, reason: R } = Mt(c, s);
      k = {
        functionName: t,
        url: p,
        lineNumber: h,
        columnNumber: f,
        selfTimeMs: 0,
        totalTimeMs: 0,
        hitCount: 0,
        attribution: b,
        attributionReason: R
      }, l.set(g, k);
    }
    return { key: g, entry: k };
  };
  for (const c of r)
    for (const t of c.samples) {
      let p = t.endUs - t.startUs, h = !0;
      if (i && (p = Math.max(
        0,
        Math.min(t.endUs, i.endUs) - Math.max(t.startUs, i.startUs)
      ), h = t.startUs >= i.startUs && t.startUs < i.endUs), p === 0 && !h) continue;
      const f = p / 1e3, g = /* @__PURE__ */ new Set(), k = /* @__PURE__ */ new Set();
      let b = t.nodeId;
      for (; b !== void 0 && !g.has(b); ) {
        g.add(b);
        const R = c.nodes.get(b);
        if (!R) break;
        if (!bt.has(R.callFrame.functionName)) {
          const { key: D, entry: e } = d(R.callFrame);
          b === t.nodeId && (e.selfTimeMs += f, h && (e.hitCount += 1)), k.has(D) || (k.add(D), e.totalTimeMs += f);
        }
        b = c.parents.get(b);
      }
    }
  return [...l.values()].filter((c) => c.totalTimeMs > 0).map((c) => ({
    ...c,
    selfTimeMs: Number(c.selfTimeMs.toFixed(2)),
    totalTimeMs: Number(c.totalTimeMs.toFixed(2))
  })).sort((c, t) => t.selfTimeMs - c.selfTimeMs || t.totalTimeMs - c.totalTimeMs);
}
function Ct(r, s, i) {
  const l = He(r).filter((d) => (s === void 0 || d.pid === s) && (i === void 0 || d.tid === i));
  return (s === void 0 || i === void 0) && new Set(l.map((d) => `${d.pid}:${d.tid}`)).size > 1 ? 0 : l.reduce((d, c) => d + c.samples.length, 0);
}
function $t(r, s, i, l, d, c) {
  const t = He(r).filter((p) => p.pid === s && p.tid === i);
  return kt(t, c, { startUs: l, endUs: d });
}
const It = 50, Et = 20, Be = "performance-investigator:memory-cycle:", Nt = 1e5, Rt = 1024 * 1024;
function Z(r) {
  return typeof r == "number" && Number.isFinite(r) ? r : null;
}
function Dt(r, s, i) {
  const l = r.filter(
    (t) => t.ph === "X" && (s === void 0 || t.pid === s) && (i === void 0 || t.tid === i) && typeof t.dur == "number" && t.dur > 0 && (/^(Major|Minor)GC$/i.test(t.name) || /^V8\.GC(?:Scavenger|Compactor|MarkSweepCompact)$/i.test(t.name))
  ).sort((t, p) => t.pid - p.pid || t.tid - p.tid || t.ts - p.ts || (p.dur ?? 0) - (t.dur ?? 0));
  if ((s === void 0 || i === void 0) && new Set(l.map((t) => `${t.pid}:${t.tid}`)).size > 1)
    return { count: 0, majorCount: 0, minorCount: 0, durationMs: 0, ambiguousScope: !0 };
  const d = /* @__PURE__ */ new Map();
  for (const t of l) {
    const p = `${t.pid}:${t.tid}:${t.ts}:${t.dur}`;
    d.has(p) || d.set(p, t);
  }
  const c = [];
  for (const t of d.values()) {
    const p = t.ts + (t.dur ?? 0), h = c[c.length - 1], f = /MajorGC|Compactor|MarkSweepCompact/i.test(t.name), g = /MinorGC|Scavenger/i.test(t.name);
    h && h.pid === t.pid && h.tid === t.tid && t.ts < h.end ? (h.end = Math.max(h.end, p), h.major || (h.major = f), h.minor || (h.minor = g)) : c.push({ pid: t.pid, tid: t.tid, start: t.ts, end: p, major: f, minor: g });
  }
  return {
    count: c.length,
    majorCount: c.filter((t) => t.major).length,
    minorCount: c.filter((t) => !t.major && t.minor).length,
    durationMs: c.reduce((t, p) => t + (p.end - p.start) / 1e3, 0),
    ambiguousScope: !1
  };
}
function ee(r, s, i, l, d) {
  r.push({ kind: s, title: i, summary: l, evidence: d });
}
function xt(r, s, i) {
  var R, D, e, a, n, u;
  if (s === void 0 || i === void 0) return { findings: [], hasComparableCycles: !1 };
  const l = r.filter(
    (o) => o.pid === s && o.tid === i && (o.ph === "I" || o.ph === "R") && o.cat.split(",").includes("blink.user_timing") && o.name.startsWith(Be) && o.name.length > Be.length
  ).sort((o, v) => o.ts - v.ts);
  if (l.length < 4) return { findings: [], hasComparableCycles: !1 };
  const d = r.filter((o) => o.pid === s && o.tid === i), c = d.filter(
    (o) => o.ph === "X" && /^(MajorGC|MinorGC|V8\.GCScavenger|V8\.GCCompactor|V8\.GCMarkSweepCompact)$/i.test(o.name) && typeof o.dur == "number" && o.dur > 0
  ).sort((o, v) => o.ts - v.ts || v.dur - o.dur), t = [];
  for (const o of c) {
    const v = t[t.length - 1], T = /MajorGC|Compactor|MarkSweepCompact/i.test(o.name);
    v && o.ts < v.end ? (v.end = Math.max(v.end, o.ts + o.dur), v.major || (v.major = T)) : t.push({ start: o.ts, end: o.ts + o.dur, major: T });
  }
  const p = d.filter(
    (o) => {
      var v, T;
      return o.name === "UpdateCounters" && Z((T = (v = o.args) == null ? void 0 : v.data) == null ? void 0 : T.jsHeapSizeUsed) !== null;
    }
  ).sort((o, v) => o.ts - v.ts), h = d.filter((o) => o.name === "navigationStart").map((o) => o.ts), f = d.filter((o) => o.name === "loadEventEnd").map((o) => o.ts), g = /* @__PURE__ */ new Map();
  for (const o of l) {
    const v = ((D = (R = o.args) == null ? void 0 : R.data) == null ? void 0 : D.frame) ?? ((e = o.args) == null ? void 0 : e.frame) ?? "", T = `${String(v)}\0${o.name}`, M = g.get(T) ?? [];
    M.push(o), g.set(T, M);
  }
  const k = [];
  let b = !1;
  for (const o of g.values()) {
    if (o.length < 4) continue;
    const v = o[0].ts, T = o[o.length - 1].ts, M = h.filter((I) => I <= v).reduce((I, E) => Math.max(I, E), -1 / 0);
    if (h.some((I) => I > v && I <= T) || M !== -1 / 0 && !f.some((I) => I >= M && I < v)) continue;
    const C = [];
    for (let I = 0; I < o.length; I++) {
      const E = o[I].ts, _ = h.filter((F) => F > E).reduce((F, z) => Math.min(F, z), 1 / 0), W = Math.min(((a = o[I + 1]) == null ? void 0 : a.ts) ?? 1 / 0, _), G = t.find((F) => F.major && F.start >= E && F.end < W);
      if (!G) break;
      const y = G.end, x = t.find((F) => F.start >= y), A = p.find(
        (F) => F.ts >= y && F.ts <= y + Nt && F.ts < W && (!x || F.ts < x.start)
      ), O = Z((u = (n = A == null ? void 0 : A.args) == null ? void 0 : n.data) == null ? void 0 : u.jsHeapSizeUsed);
      if (O === null || O < 0) break;
      C.push(O);
    }
    if (C.length !== o.length) continue;
    b = !0;
    const P = C[C.length - 1] - C[0];
    P < Rt || P < C[0] * 0.1 || !C.every((I, E) => E === 0 || I > C[E - 1]) || ee(
      k,
      "possible-retention",
      "Possible memory retention across repeated interactions",
      `Heap samples rose after major GC across ${C.length} explicitly marked equivalent interaction cycles. This is a signal to investigate, not proof of a leak.`,
      [
        `Post-GC heap samples: ${C.join(", ")} bytes; increase: ${P} bytes.`,
        "Each sample was captured within 100ms after a major GC; allocations between GC and sampling may affect the result."
      ]
    );
  }
  return { findings: k, hasComparableCycles: b };
}
function Ut(r, s, i, l) {
  var W, G;
  let d = r.filter(
    (y) => {
      var x;
      return y.name === "UpdateCounters" && (i === void 0 || y.pid === i) && (l === void 0 || y.tid === l) && ((x = y.args) == null ? void 0 : x.data) && ["jsHeapSizeUsed", "documents", "nodes", "jsEventListeners"].some((A) => {
        var O, F;
        return Z((F = (O = y.args) == null ? void 0 : O.data) == null ? void 0 : F[A]) !== null;
      });
    }
  ).sort((y, x) => y.ts - x.ts);
  (i === void 0 || l === void 0) && new Set(d.map((y) => `${y.pid}:${y.tid}`)).size > 1 && (d = []);
  const c = ((W = d[0]) == null ? void 0 : W.ts) ?? 0, t = d.map((y) => {
    var x, A, O, F, z, j, q, B;
    return {
      elapsedMs: (y.ts - c) / 1e3,
      usedHeapSizeBytes: Z((A = (x = y.args) == null ? void 0 : x.data) == null ? void 0 : A.jsHeapSizeUsed) ?? void 0,
      documents: Z((F = (O = y.args) == null ? void 0 : O.data) == null ? void 0 : F.documents) ?? void 0,
      nodes: Z((j = (z = y.args) == null ? void 0 : z.data) == null ? void 0 : j.nodes) ?? void 0,
      jsEventListeners: Z((B = (q = y.args) == null ? void 0 : q.data) == null ? void 0 : B.jsEventListeners) ?? void 0
    };
  }), p = [...(G = s == null ? void 0 : s.memorySamples) != null && G.length ? s.memorySamples : t].filter((y) => Number.isFinite(y.elapsedMs) && y.elapsedMs >= 0).sort((y, x) => y.elapsedMs - x.elapsedMs), h = s == null ? void 0 : s.memorySnapshotSummary, f = Dt(r, i, l);
  if (!p.length && !(h != null && h.captured) && f.count === 0 && !(s != null && s.memoryCaptureError))
    return null;
  const g = p.map((y) => Z(y.usedHeapSizeBytes)).filter((y) => y !== null), k = g[0] ?? null, b = g[g.length - 1] ?? null, R = g.length >= 2 && k !== null && b !== null ? b - k : null, D = R !== null && k !== null && k > 0 ? R / k * 100 : null, e = p.map((y) => Z(y.nodes)).filter((y) => y !== null), a = e[0] ?? null, n = e[e.length - 1] ?? null, u = e.length >= 2 && a !== null && n !== null ? n - a : null, o = p.map((y) => Z(y.jsEventListeners)).filter((y) => y !== null), v = o[0] ?? null, T = o[o.length - 1] ?? null, M = o.length >= 2 && v !== null && T !== null ? T - v : null, C = [], P = xt(r, i, l);
  C.push(...P.findings);
  const I = [
    ...new Set(
      [s == null ? void 0 : s.memoryCaptureError, ...(s == null ? void 0 : s.recordingWarnings) ?? []].filter(
        (y) => !!y
      )
    )
  ];
  f.ambiguousScope && I.push("GC events from multiple threads were excluded because the main thread could not be identified."), C.some((y) => y.kind === "possible-retention") || I.push(P.hasComparableCycles ? "No qualifying post-GC retention signal was detected for the comparable marked cycles; a leak cannot be ruled out." : "Insufficient evidence to assess memory retention. Analysis requires at least four explicitly marked equivalent interactions and comparable post-major-GC heap samples; a leak cannot be ruled out."), u !== null && u >= It && ee(
    C,
    "dom-node-growth",
    "DOM node count increased",
    `The sampled DOM node count increased by ${u} during this recording.`,
    [`DOM nodes: ${a} â†’ ${n}.`]
  ), M !== null && M >= Et && ee(
    C,
    "event-listener-growth",
    "JavaScript event listeners increased",
    `The sampled JavaScript event listener count increased by ${M} during this recording.`,
    [`Event listeners: ${v} â†’ ${T}.`]
  );
  const E = (h == null ? void 0 : h.detachedDomNodeCount) ?? null;
  E !== null && E > 0 && ee(
    C,
    "detached-dom-nodes",
    "Detached DOM nodes found in heap snapshot",
    `The optional heap snapshot contains ${E} detached DOM node(s).`,
    [`Detached DOM nodes: ${E}.`]
  );
  const _ = Z(s == null ? void 0 : s.durationMs);
  return f.count > 0 && f.durationMs > 50 && _ !== null && _ > 0 && f.durationMs / _ >= 0.05 && ee(
    C,
    "gc-pressure",
    "Garbage collection took a notable share of the recording",
    `Observed garbage collection occupied ${(f.durationMs / _ * 100).toFixed(1)}% of the recording window.`,
    [`Garbage collection: ${f.durationMs.toFixed(1)}ms across ${f.count} event(s).`]
  ), p.length > 0 && g.length === 0 ? I.push("No JavaScript heap size samples were collected; heap growth cannot be calculated.") : g.length === 1 && I.push("Only one heap metric sample was collected; growth cannot be calculated."), {
    status: g.length >= 2 ? "available" : "partial",
    sampleCount: p.length,
    startHeapUsedBytes: k,
    endHeapUsedBytes: b,
    peakHeapUsedBytes: g.length ? g.reduce((y, x) => Math.max(y, x), -1 / 0) : null,
    heapGrowthBytes: R,
    heapGrowthPercent: D !== null ? Number(D.toFixed(1)) : null,
    startDomNodeCount: a,
    endDomNodeCount: n,
    domNodeGrowth: u,
    startJsEventListenerCount: v,
    endJsEventListenerCount: T,
    jsEventListenerGrowth: M,
    garbageCollectionCount: f.count,
    majorGarbageCollectionCount: f.majorCount,
    minorGarbageCollectionCount: f.minorCount,
    garbageCollectionDurationMs: Number(f.durationMs.toFixed(2)),
    detachedDomNodeCount: E,
    allocationTrackingEnabled: (h == null ? void 0 : h.allocationTrackingEnabled) ?? (s == null ? void 0 : s.allocationTrackingEnabled) ?? !1,
    allocationNodeCount: (h == null ? void 0 : h.allocationNodeCount) ?? null,
    findings: C,
    warnings: I
  };
}
const Lt = "1.0.0", Ft = "report-adapter";
function Pt() {
  var r;
  try {
    if (typeof chrome < "u" && ((r = chrome.runtime) != null && r.getManifest))
      return chrome.runtime.getManifest().version ?? null;
  } catch {
  }
  return null;
}
function _t(r, s = {}) {
  var oe, re, ie, ae, ce, le, ue, de, fe, me, pe, he, ge, ye, ve, Se, we, be, Te, Me, ke, Ce, $e, Ie, Ee, Ne, Re, De, xe, Ue, Le, Fe, Pe, _e;
  const { fileName: i = "trace.json", fileSizeBytes: l = null, scenario: d = "page-load", targetUrl: c, rawCapture: t = null } = s, p = ot(r, c), { events: h, mainPid: f, mainTid: g, url: k, mainFrameId: b, traceDurationMs: R } = p, D = c || k || null, e = [];
  for (const $ of h)
    if (!(f !== void 0 && $.pid !== f) && $.name === "navigationStart") {
      const U = ((re = (oe = $.args) == null ? void 0 : oe.data) == null ? void 0 : re.frame) ?? ((ie = $.args) == null ? void 0 : ie.frame) ?? null, N = ((ce = (ae = $.args) == null ? void 0 : ae.data) == null ? void 0 : ce.navigationId) ?? ((le = $.args) == null ? void 0 : le.navigationId) ?? null, L = ((de = (ue = $.args) == null ? void 0 : ue.data) == null ? void 0 : de.documentLoaderURL) ?? null, K = !!((me = (fe = $.args) == null ? void 0 : fe.data) != null && me.isLoadingMainFrame || (he = (pe = $.args) == null ? void 0 : pe.data) != null && he.isMainFrame || b && U && String(U) === String(b));
      e.push({
        ts: $.ts,
        frameId: U !== null ? String(U) : null,
        navigationId: N !== null ? String(N) : null,
        url: L,
        isMainFrame: K
      });
    }
  let a = null;
  e.length > 0 && (e.sort(($, U) => U.ts - $.ts), D && (a = e.find(($) => {
    if (!$.url || b && $.frameId && $.frameId !== b) return !1;
    try {
      const U = new URL($.url), N = new URL(D);
      return U.origin === N.origin && U.pathname === N.pathname;
    } catch {
      return $.url === D;
    }
  }) || null), !a && b && (a = e.find(($) => $.frameId === b && $.url) || e.find(($) => $.frameId === b) || null), a || (a = e.find(($) => $.isMainFrame && $.url) || e.find(($) => $.isMainFrame) || null), a || (a = e[0]));
  const n = a ? a.ts : null, u = a ? a.frameId : null, o = a ? a.navigationId : null;
  let v = null;
  if (a) {
    const $ = [], U = e.filter((N) => N.ts > a.ts && N.frameId === u && N.url).reduce((N, L) => Math.min(N, L.ts), 1 / 0);
    for (const N of h)
      if (!(f !== void 0 && N.pid !== f) && N.name === "loadEventEnd" && N.ts > a.ts && N.ts < U) {
        const L = ((ye = (ge = N.args) == null ? void 0 : ge.data) == null ? void 0 : ye.frame) ?? ((ve = N.args) == null ? void 0 : ve.frame) ?? null, K = ((we = (Se = N.args) == null ? void 0 : Se.data) == null ? void 0 : we.navigationId) ?? ((be = N.args) == null ? void 0 : be.navigationId) ?? null, Je = !!((Me = (Te = N.args) == null ? void 0 : Te.data) != null && Me.isLoadingMainFrame || (Ce = (ke = N.args) == null ? void 0 : ke.data) != null && Ce.isMainFrame || u && L && String(L) === String(u) || b && L && String(L) === String(b));
        $.push({
          ts: N.ts,
          frameId: L !== null ? String(L) : null,
          navigationId: K !== null ? String(K) : null,
          isMainFrame: Je
        });
      }
    if (o) {
      const N = $.filter((L) => L.navigationId === o).sort((L, K) => L.ts - K.ts)[0];
      N && (v = N.ts);
    }
    if (v === null && u) {
      const N = $.filter((L) => L.frameId === u && (!o || !L.navigationId || L.navigationId === o)).sort((L, K) => L.ts - K.ts)[0];
      N && (v = N.ts);
    }
    if (v === null) {
      const N = $.filter((L) => L.isMainFrame && (!u || !L.frameId || L.frameId === u) && (!o || !L.navigationId || L.navigationId === o)).sort((L, K) => L.ts - K.ts)[0];
      N && (v = N.ts);
    }
    v === null && !u && !o && $.length > 0 && (v = $[0].ts);
  }
  const T = n !== null && v !== null && v > n ? (v - n) / 1e3 : null, M = n !== null && v !== null && T !== null ? {
    marker: "loadEventEnd",
    frameId: u,
    navigationId: o,
    timestampUs: v,
    baselineMarker: "navigationStart",
    baselineTimestampUs: n,
    durationMs: T
  } : null;
  let C = null, P = "firstContentfulPaint", I = null, E = null, _ = null, W = null, G = null;
  if (n !== null) {
    const $ = e.filter((U) => U.ts > n && U.frameId === u && U.url).reduce((U, N) => Math.min(U, N.ts), 1 / 0);
    for (const U of h) {
      if (f !== void 0 && U.pid !== f || U.ts >= $) continue;
      const N = ((Ie = ($e = U.args) == null ? void 0 : $e.data) == null ? void 0 : Ie.frame) ?? ((Ee = U.args) == null ? void 0 : Ee.frame) ?? null, L = ((Re = (Ne = U.args) == null ? void 0 : Ne.data) == null ? void 0 : Re.navigationId) ?? ((De = U.args) == null ? void 0 : De.navigationId) ?? null;
      o && L && String(L) !== String(o) || u && N && String(N) !== String(u) || ((U.name === "firstContentfulPaint" || U.name === "MarkFirstContentfulPaint") && U.ts > n && (C === null || U.ts < C) && (C = U.ts, P = U.name, I = N !== null ? String(N) : null, E = L !== null ? String(L) : null), U.name === "largestContentfulPaint::Candidate" && U.ts > n && (_ === null || U.ts > _) && (_ = U.ts, W = N !== null ? String(N) : null, G = L !== null ? String(L) : null));
    }
  }
  const y = C !== null && n !== null ? (C - n) / 1e3 : null, x = _ !== null && n !== null ? (_ - n) / 1e3 : null, A = n !== null && C !== null && y !== null ? {
    marker: P,
    frameId: I || u,
    navigationId: E || o,
    timestampUs: C,
    baselineMarker: "navigationStart",
    baselineTimestampUs: n,
    durationMs: y
  } : null, O = n !== null && _ !== null && x !== null ? {
    marker: "largestContentfulPaint::Candidate",
    frameId: W || u,
    navigationId: G || o,
    timestampUs: _,
    baselineMarker: "navigationStart",
    baselineTimestampUs: n,
    durationMs: x
  } : null;
  let F = 0, z = Ct(h, f, g), j = 0;
  for (const $ of h) {
    if (($.name === "Screenshot" || (xe = $.cat) != null && xe.includes("screenshot")) && F++, $.name === "CpuProfile" && (f === void 0 || $.pid === f) && (g === void 0 || $.tid === g)) {
      const U = (Fe = (Le = (Ue = $.args) == null ? void 0 : Ue.data) == null ? void 0 : Le.cpuProfile) == null ? void 0 : Fe.samples;
      Array.isArray(U) && (z += U.length);
    }
    ($.name === "EventTiming" || (Pe = $.name) != null && Pe.includes("Interaction") || $.name === "InputLatency" || $.cat === "latencyInfo") && j++;
  }
  const q = {
    hasScreenshots: F > 0,
    screenshotCount: F,
    hasCpuProfile: z > 0,
    cpuProfileSampleCount: z,
    hasInteractionTiming: j > 0,
    interactionCount: j
  }, B = it(
    h,
    f,
    g,
    D,
    n,
    v
  ), Y = B.hadTaskEvents, m = h.filter(($) => $.name === "Profile" || $.name === "ProfileChunk");
  if (m.length > 0) {
    let $ = null;
    try {
      const U = new URL(D ?? "");
      (U.protocol === "http:" || U.protocol === "https:") && ($ = U.origin);
    } catch {
      $ = null;
    }
    for (const U of B.issues) {
      const N = U.evidence[0], L = N == null ? void 0 : N.rawTimings;
      if (!L) continue;
      const K = $t(
        m,
        L.pid,
        L.tid,
        L.startTimeUs,
        L.startTimeUs + L.exactDurationMs * 1e3,
        $
      );
      K.length > 0 && (N.cpuProfileEvidence = K.slice(0, 10));
    }
  }
  const S = lt(h, D), w = pt(h), V = St(h), H = [
    ...B.issues,
    ...S.issues,
    ...w.issues
  ], J = yt(H), ne = new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: !0
  }).format(/* @__PURE__ */ new Date()), X = t || (typeof r == "object" && r !== null && "metadata" in r && typeof r.metadata == "object" && ((_e = r.metadata) != null && _e.captureStart) ? r.metadata : null), Ye = X && typeof X.durationMs == "number" && X.durationMs > 0 ? X.durationMs : R, Ze = s.extensionVersion ?? (X == null ? void 0 : X.extensionVersion) ?? Pt() ?? null, Qe = (X == null ? void 0 : X.buildId) ?? Ft;
  return {
    id: `report-${Date.now()}`,
    reportSchemaVersion: Lt,
    metadata: {
      fileName: i,
      fileSizeBytes: l,
      parsedAt: ne,
      scenario: d,
      sourceType: "analyzed-trace",
      url: D,
      rendererPid: f,
      mainTid: g,
      traceDurationMs: Ye,
      rawCapture: X,
      traceFeatures: q,
      extensionVersion: Ze,
      buildId: Qe,
      framework: V
    },
    metrics: {
      totalIssuesCount: H.length,
      allDetectedIssuesCount: H.length,
      totalLoadTimeMs: T,
      firstContentfulPaintMs: y,
      largestContentfulPaintMs: x,
      longestTaskMs: B.longestTaskMs,
      hasTaskData: Y,
      slowestRequestMs: S.slowestRequestMs,
      cumulativeLayoutShift: w.cumulativeLayoutShift,
      loadDetails: M,
      fcpDetails: A,
      lcpDetails: O,
      networkStats: S.networkStats,
      traceFeatures: q,
      memoryAnalysis: Ut(h, X, f, g)
    },
    issues: J,
    allIssues: H
  };
}
function At(r, s) {
  const i = new TextEncoder();
  let l = 0;
  for (; ; ) {
    const d = JSON.stringify(r(l), null, s), c = i.encode(d).byteLength;
    if (c === l) return { json: d, actualExportSizeBytes: l };
    l = c;
  }
}
const jt = [
  "token",
  "auth",
  "key",
  "api_key",
  "apikey",
  "secret",
  "password",
  "code",
  "session",
  "sessionid",
  "access_token",
  "id_token"
];
function Ke(r) {
  let s = r;
  try {
    s = decodeURIComponent(r.replace(/\+/g, " "));
  } catch {
  }
  const i = s.toLowerCase();
  return jt.some((l) => i.includes(l));
}
function Q(r, s = 0) {
  return r.replace(/\b((?:https?|wss?):\/\/)[^/\s@]+@/gi, "$1[REDACTED]@").replace(/([?&#])([^=?&#\s"'<>]+)=([^&#\s"'<>]+)/g, (i, l, d, c) => {
    if (Ke(d)) return `${l}${d}=[REDACTED]`;
    if (s >= 2) return i;
    const t = Q(c, s + 1);
    if (t !== c) return `${l}${d}=${t}`;
    try {
      const p = decodeURIComponent(c), h = Q(p, s + 1);
      if (h !== p) return `${l}${d}=${encodeURIComponent(h)}`;
    } catch {
    }
    return i;
  });
}
function Ot(r) {
  if (!r) return "";
  try {
    const s = new URL(r);
    (s.username || s.password) && (s.username = "[REDACTED]", s.password = "");
    for (const i of Array.from(s.searchParams.keys()))
      if (Ke(i))
        s.searchParams.set(i, "[REDACTED]");
      else {
        const l = s.searchParams.getAll(i), d = l.map((c) => Q(c));
        d.some((c, t) => c !== l[t]) && (s.searchParams.delete(i), d.forEach((c) => s.searchParams.append(i, c)));
      }
    return s.hash = Q(s.hash), s.toString();
  } catch {
    return Q(r);
  }
}
function se(r) {
  if (typeof r == "string") return Ot(r);
  if (Array.isArray(r)) return r.map(se);
  if (r !== null && typeof r == "object") {
    const s = {};
    for (const [i, l] of Object.entries(r)) {
      const d = Q(i);
      if (Object.prototype.hasOwnProperty.call(s, d))
        throw new Error("Report export cannot safely redact duplicate field names.");
      Object.defineProperty(s, d, {
        value: se(l),
        enumerable: !0,
        configurable: !0,
        writable: !0
      });
    }
    return s;
  }
  return r;
}
function Xe(r) {
  return se(r);
}
function zt(r) {
  const s = Xe(r), i = (/* @__PURE__ */ new Date()).toISOString(), { json: l, actualExportSizeBytes: d } = At(
    (c) => ({
      ...s,
      metadata: {
        ...s.metadata,
        exportedAt: i,
        actualExportSizeBytes: c
      }
    }),
    2
  );
  return { json: l, actualExportSizeBytes: d };
}
function Wt(r) {
  const s = Xe(r), { metadata: i, metrics: l } = s;
  return {
    reportSchemaVersion: s.reportSchemaVersion,
    metadata: {
      url: i.url ?? null,
      scenario: i.scenario,
      traceDurationMs: i.traceDurationMs ?? null
    },
    metrics: {
      totalIssuesCount: l.totalIssuesCount,
      allDetectedIssuesCount: l.allDetectedIssuesCount,
      totalLoadTimeMs: l.totalLoadTimeMs,
      firstContentfulPaintMs: l.firstContentfulPaintMs,
      largestContentfulPaintMs: l.largestContentfulPaintMs,
      longestTaskMs: l.longestTaskMs,
      slowestRequestMs: l.slowestRequestMs,
      cumulativeLayoutShift: l.cumulativeLayoutShift,
      traceFeatures: l.traceFeatures,
      memoryAnalysis: l.memoryAnalysis
    },
    issues: s.issues.map((d) => ({
      title: d.title,
      category: d.category,
      severity: d.severity,
      attribution: d.attribution,
      summary: d.summary,
      explanation: d.explanation,
      durationMs: d.durationMs ?? null,
      sourceLocation: d.sourceLocation ?? null,
      observedEvidence: d.observedEvidence ?? [],
      possibleCauses: d.possibleCauses ?? [],
      evidence: d.evidence.map((c) => ({
        metricName: c.metricName,
        observedValue: c.observedValue,
        thresholdValue: c.thresholdValue,
        unit: c.unit,
        cpuProfileEvidence: c.cpuProfileEvidence
      })),
      recommendedActions: d.actionableSteps
    }))
  };
}
const Ge = "Usage: node analyzer/report-adapter.js <trace.json|trace.json.gz> [--out <report.json>] [--scenario page-load|user-interaction] [--target-url <url>]";
function Bt(r) {
  let s, i, l, d = "page-load";
  for (let c = 0; c < r.length; c += 1) {
    const t = r[c];
    if (t === "--help" || t === "-h")
      return console.log(Ge), null;
    if (t === "--out" || t === "-o" || t === "--scenario" || t === "--target-url") {
      const p = r[c + 1];
      if (!p || p.startsWith("--"))
        throw new Error(`Missing value for ${t}.`);
      if (c += 1, t === "--out" || t === "-o")
        i = p;
      else if (t === "--target-url")
        l = p;
      else if (p === "page-load" || p === "user-interaction")
        d = p;
      else
        throw new Error(`Unsupported scenario "${p}".`);
      continue;
    }
    if (t.startsWith("-"))
      throw new Error(`Unknown option "${t}".`);
    if (s)
      throw new Error("Provide exactly one input trace file.");
    s = t;
  }
  if (!s)
    throw new Error(Ge);
  return { inputPath: s, outputPath: i, targetUrl: l, scenario: d };
}
async function Gt() {
  const r = Bt(process.argv.slice(2));
  if (!r) return;
  const s = Ae(r.inputPath), i = r.outputPath ? Ae(r.outputPath) : void 0;
  if (i && s.toLowerCase() === i.toLowerCase())
    throw new Error("The report output path must differ from the input trace path.");
  const l = await et(s), d = s.toLowerCase().endsWith(".gz") ? st(l).toString("utf8") : l.toString("utf8");
  let c;
  try {
    c = JSON.parse(d);
  } catch (h) {
    const f = h instanceof Error ? h.message : String(h);
    throw new Error(`Could not parse trace JSON: ${f}`);
  }
  const t = _t(c, {
    fileName: nt(s),
    fileSizeBytes: l.byteLength,
    scenario: r.scenario,
    targetUrl: r.targetUrl
  }), p = zt(t);
  i && await tt(i, p.json, "utf8"), console.log(
    JSON.stringify(
      {
        summary: Wt(t),
        reportFile: i ?? null,
        actualExportSizeBytes: i ? p.actualExportSizeBytes : void 0
      },
      null,
      2
    )
  );
}
function Jt() {
  try {
    return !!process.argv[1] && import.meta.url === Vt(Ht(process.argv[1])).href;
  } catch {
    return !1;
  }
}
Jt() && Gt().catch((r) => {
  const s = r instanceof Error ? r.message : String(r);
  console.error(`Report analysis failed: ${s}`), process.exitCode = 1;
});
export { _t as analyzeTrace, Xe as sanitizeReport, zt as serializeReport, Wt as summarizeReport, Lt as REPORT_SCHEMA_VERSION };
