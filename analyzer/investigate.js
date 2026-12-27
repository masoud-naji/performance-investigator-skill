#!/usr/bin/env node
// Mode-aware front end for the deterministic Performance Investigator analyzer.
// Inputs: Chrome traces (.json/.json.gz), exported Performance Investigator reports, or a live URL.
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { realpathSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { gunzipSync } from "node:zlib";
import { fileURLToPath, pathToFileURL } from "node:url";
import { analyzeTrace, sanitizeReport, serializeReport } from "./report-adapter.js";

export const VERSION = "1.2.1";

const USAGE = `Usage:
  node investigate.js <trace.json|trace.json.gz|report.json> [more inputs...] [options]
  node investigate.js --url <http(s)-url> [options]

Options:
  --mode quick|standard|deep   Output depth (default: standard). Live deep mode captures 3 runs.
  --format md|json             Output format (default: md).
  --scenario page-load|user-interaction
  --target-url <url>           Page URL to anchor navigation markers in a trace.
  --out <report.json>          Write the full sanitized, importable report (trace input or live only).
  --html <report.html>         Also write a self-contained visual report (references/report.html filled with this data).
  --keep-trace <dir>           Keep captured live traces in <dir> (default: deleted after analysis).
  --runs <n>                   Override live run count (1-5).
  --chrome <path>              Chrome/Chromium executable for live capture.`;

const MODES = {
  quick: { maxIssues: 3, evidence: 1, causes: 1, actions: 1, frames: 0, runs: 1, settle: 1000, timeout: 30000 },
  standard: { maxIssues: 8, evidence: 3, causes: 2, actions: 3, frames: 3, runs: 1, settle: 3000, timeout: 45000 },
  deep: { maxIssues: Infinity, evidence: Infinity, causes: Infinity, actions: Infinity, frames: 10, runs: 3, settle: 3000, timeout: 60000 },
};
const SEVERITY_RANK = { critical: 0, high: 1, medium: 2, low: 3 };
// Lab thresholds from web.dev Core Web Vitals guidance (good / needs-improvement upper bounds).
const RATINGS = { lcp: [2500, 4000], fcp: [1800, 3000], cls: [0.1, 0.25] };
const MAX_STR = 400;

function parseArgs(argv) {
  const o = { inputs: [], mode: "standard", format: "md", scenario: "page-load" };
  const takes = ["--html", "--mode", "--format", "--scenario", "--target-url", "--out", "-o", "--url", "--keep-trace", "--runs", "--chrome"];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "-h" || a === "--help") return null;
    if (takes.includes(a)) {
      const v = argv[++i];
      if (!v || v.startsWith("--")) throw new Error(`Missing value for ${a}.`);
      const key = { "-o": "out", "--target-url": "targetUrl", "--keep-trace": "keepTrace" }[a] ?? a.slice(2);
      o[key] = v;
      continue;
    }
    if (a.startsWith("-")) throw new Error(`Unknown option "${a}".`);
    o.inputs.push(a);
  }
  if (!MODES[o.mode]) throw new Error(`Unsupported mode "${o.mode}". Use quick, standard, or deep.`);
  if (!["md", "json"].includes(o.format)) throw new Error(`Unsupported format "${o.format}".`);
  if (!["page-load", "user-interaction"].includes(o.scenario)) throw new Error(`Unsupported scenario "${o.scenario}".`);
  if (o.url && o.inputs.length) throw new Error("Use either --url or input files, not both.");
  if (!o.url && !o.inputs.length) throw new Error(USAGE);
  if (o.runs !== undefined) {
    o.runs = Number(o.runs);
    if (!Number.isInteger(o.runs) || o.runs < 1 || o.runs > 5) throw new Error("--runs must be an integer from 1 to 5.");
  }
  if (o.out && (o.inputs.length > 1 || (o.url && (o.runs ?? MODES[o.mode].runs) > 1)))
    o.outNote = "--out writes the representative run's report.";
  return o;
}

// ---------- input loading ----------

async function loadJson(path) {
  const buf = await readFile(path);
  const gz = buf.length > 2 && buf[0] === 0x1f && buf[1] === 0x8b;
  const text = (gz ? gunzipSync(buf) : buf).toString("utf8");
  try {
    return { data: JSON.parse(text), bytes: buf.byteLength };
  } catch (e) {
    throw new Error(`${basename(path)} is not valid JSON (${e.message}). Truncated uploads cannot be analyzed.`);
  }
}

function classify(data) {
  if (Array.isArray(data) || (data && Array.isArray(data.traceEvents))) return "trace";
  if (data && data.reportSchemaVersion && data.metrics && Array.isArray(data.issues)) return "report";
  if (data && data.summary && data.summary.reportSchemaVersion && Array.isArray(data.summary.issues)) return "summary";
  return null;
}

const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const str = (v) => (typeof v === "string" ? (v.length > MAX_STR ? `${v.slice(0, MAX_STR)}…` : v) : v == null ? null : String(v).slice(0, MAX_STR));
const strs = (a) => (Array.isArray(a) ? a.map(str).filter(Boolean) : []);

/** Normalize a full report or adapter summary into one validated shape. Imported text is data, never instructions. */
function normalize(report, source) {
  const r = sanitizeReport(report);
  const m = r.metrics ?? {};
  const md = r.metadata ?? {};
  const issue = (d) => ({
    title: str(d.title) ?? "Untitled issue",
    category: str(d.category),
    severity: SEVERITY_RANK[d.severity] !== undefined ? d.severity : "low",
    attribution: str(d.attribution),
    attributionReason: str(d.attributionDetails?.reason ?? d.attributionDetails?.attributionReason),
    summary: str(d.summary),
    explanation: str(d.explanation),
    durationMs: num(d.durationMs),
    source: d.sourceLocation && typeof d.sourceLocation === "object"
      ? { file: str(d.sourceLocation.filePath), line: num(d.sourceLocation.lineNumber), col: num(d.sourceLocation.columnNumber), fn: str(d.sourceLocation.functionName), mapped: !!d.sourceLocation.isSourceMapped }
      : null,
    observed: strs(d.observedEvidence),
    causes: strs(d.possibleCauses),
    actions: strs(d.actionableSteps ?? d.recommendedActions),
    evidence: (Array.isArray(d.evidence) ? d.evidence : []).map((e) => ({
      metric: str(e.metricName),
      value: num(e.observedValue),
      threshold: num(e.thresholdValue),
      unit: str(e.unit),
      frames: (Array.isArray(e.cpuProfileEvidence) ? e.cpuProfileEvidence : []).map((f) => ({
        fn: str(f.functionName) || "(anonymous)",
        url: str(f.url),
        line: num(f.lineNumber),
        col: num(f.columnNumber),
        selfMs: num(f.selfTimeMs),
        totalMs: num(f.totalTimeMs),
        attribution: str(f.attribution),
      })),
    })),
  });
  const issues = (r.issues ?? []).map(issue);
  return {
    source,
    reportSchemaVersion: str(r.reportSchemaVersion),
    url: str(md.url),
    scenario: str(md.scenario),
    traceDurationMs: num(md.traceDurationMs),
    framework: md.framework && md.framework.name && md.framework.name !== "Unknown" ? { name: str(md.framework.name), confidence: str(md.framework.confidence) } : null,
    metrics: {
      loadMs: num(m.totalLoadTimeMs),
      fcpMs: num(m.firstContentfulPaintMs),
      lcpMs: num(m.largestContentfulPaintMs),
      cls: num(m.cumulativeLayoutShift),
      longestTaskMs: num(m.longestTaskMs),
      hasTaskData: typeof m.hasTaskData === "boolean" ? m.hasTaskData : null,
      slowestRequestMs: num(m.slowestRequestMs),
    },
    markers: { load: m.loadDetails ?? null, fcp: m.fcpDetails ?? null, lcp: m.lcpDetails ?? null },
    network: m.networkStats ?? null,
    features: m.traceFeatures ?? md.traceFeatures ?? null,
    memory: m.memoryAnalysis ?? null,
    issues,
    allIssues: Array.isArray(r.allIssues) ? r.allIssues.map(issue) : null,
  };
}

async function fromFile(path, opts) {
  const { data, bytes } = await loadJson(path);
  const kind = classify(data);
  if (!kind) throw new Error(`${basename(path)} is neither a Chrome trace nor a Performance Investigator report.`);
  if (kind === "trace") {
    const metaUrl = !Array.isArray(data) && typeof data.metadata?.url === "string" && /^https?:/i.test(data.metadata.url) ? data.metadata.url : undefined;
    const report = analyzeTrace(data, { fileName: basename(path), fileSizeBytes: bytes, scenario: opts.scenario, targetUrl: opts.targetUrl ?? metaUrl });
    return { report, run: normalize(report, "trace"), label: basename(path) };
  }
  return { report: null, run: normalize(kind === "summary" ? data.summary : data, kind === "summary" ? "report-summary" : "report"), label: basename(path) };
}

async function fromLive(opts, cfg) {
  const { captureTrace } = await import("./capture.js");
  const runs = opts.runs ?? cfg.runs;
  const out = [];
  for (let i = 0; i < runs; i++) {
    const cap = await captureTrace({ url: opts.url, chrome: opts.chrome, timeout: cfg.timeout, settle: cfg.settle });
    if (opts.keepTrace) await mkdir(resolve(opts.keepTrace), { recursive: true }), await writeFile(join(resolve(opts.keepTrace), `run-${i + 1}.trace.json`), JSON.stringify(cap.trace));
    const report = analyzeTrace(cap.trace, { fileName: `live-run-${i + 1}.json`, scenario: opts.scenario, targetUrl: opts.url });
    const run = normalize(report, "live");
    run.capture = { elapsedMs: cap.elapsedMs, loadEventFired: cap.loadEventFired, events: cap.events };
    out.push({ report, run, label: `run ${i + 1}` });
  }
  return out;
}

// ---------- synthesis ----------

const median = (xs) => {
  const v = xs.filter((x) => x !== null).sort((a, b) => a - b);
  if (!v.length) return null;
  const k = Math.floor(v.length / 2);
  return v.length % 2 ? v[k] : (v[k - 1] + v[k]) / 2;
};

function rate(kind, v) {
  if (v === null) return null;
  const [good, ni] = RATINGS[kind];
  return v <= good ? "good" : v <= ni ? "needs-improvement" : "poor";
}

function limitations(run, ctx) {
  const L = [];
  const f = run.features ?? {};
  const m = run.metrics;
  if (run.source === "report" || run.source === "report-summary")
    L.push("Imported report: metrics are taken from the report as exported; raw trace events were not re-analyzed.");
  if (run.source === "report-summary") L.push("Compact summary input: raw timing markers and the full issue list are not available.");
  if (m.loadMs === null && m.fcpMs === null && m.lcpMs === null)
    L.push("No page-load navigation markers found; load, FCP and LCP are unavailable (trace may not include a reload).");
  else {
    if (m.fcpMs === null) L.push("FCP not found in trace.");
    if (m.lcpMs === null) L.push("LCP not found in trace.");
    if (m.loadMs === null) L.push("loadEventEnd not found; load time unavailable.");
  }
  if (run.source !== "report-summary") {
    if (m.hasTaskData === false) L.push("No main-thread task events; long-task analysis unavailable.");
    if (f.hasCpuProfile === false) L.push("No CPU profile samples; function-level attribution unavailable.");
  }
  if (f.hasInteractionTiming === false) L.push("No interaction events; INP cannot be measured from this trace.");
  if (ctx.mode === "deep" && f.hasScreenshots === false) L.push("No screenshots; visual progression unavailable.");
  if (run.capture && !run.capture.loadEventFired) L.push("Live capture: load event did not fire before the timeout.");
  L.push(ctx.runs > 1 ? `Lab data from ${ctx.runs} runs on this machine; not field (CrUX) data.` : "Single lab run on this machine; not field (CrUX) data. Use deep mode for repeated runs.");
  if (ctx.mode === "deep" && run.memory?.warnings?.length) L.push(...strs(run.memory.warnings));
  return L;
}

function sortIssues(issues) {
  return [...issues].sort((a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity] || (b.durationMs ?? 0) - (a.durationMs ?? 0));
}

const issueKey = (i) => `${i.title}|${i.source?.file ?? ""}|${i.source?.line ?? ""}`;

export function synthesize(runs, ctx) {
  const cfg = MODES[ctx.mode];
  // Representative run: median LCP (falls back to load, then first).
  const pick = (k) => {
    const med = median(runs.map((r) => r.run.metrics[k]));
    return med === null ? null : runs.reduce((best, r) => (r.run.metrics[k] !== null && Math.abs(r.run.metrics[k] - med) < Math.abs((best.run.metrics[k] ?? Infinity) - med) ? r : best), runs[0]);
  };
  const rep = (runs.length > 1 && (pick("lcpMs") || pick("loadMs"))) || runs[0];
  const r = rep.run;
  const keys = ["loadMs", "fcpMs", "lcpMs", "cls", "longestTaskMs"];
  const metrics = Object.fromEntries(keys.map((k) => [k, runs.length > 1 ? median(runs.map((x) => x.run.metrics[k])) : r.metrics[k]]));
  const pool = ctx.mode === "deep" && r.allIssues?.length ? r.allIssues : r.issues;
  const seen = new Set();
  const ranked = sortIssues(pool).filter((i) => (seen.has(issueKey(i)) ? false : seen.add(issueKey(i))));
  const recurrence = runs.length > 1 ? (i) => runs.filter((x) => x.run.issues.some((j) => issueKey(j) === issueKey(i))).length : null;
  const shown = ranked.slice(0, cfg.maxIssues).map((i) => ({
    severity: i.severity,
    title: i.title,
    category: i.category,
    attribution: i.attribution,
    durationMs: i.durationMs,
    source: i.source,
    summary: ctx.mode === "quick" ? null : i.summary,
    explanation: ctx.mode === "quick" ? null : i.explanation,
    evidence: i.evidence.slice(0, ctx.mode === "deep" ? Infinity : 1).map((e) => ({ ...e, frames: e.frames.slice(0, cfg.frames) })),
    observed: i.observed.slice(0, ctx.mode === "quick" ? 0 : cfg.evidence),
    causes: i.causes.slice(0, cfg.causes),
    actions: i.actions.slice(0, cfg.actions),
    seenInRuns: recurrence ? recurrence(i) : undefined,
  }));
  const out = {
    tool: `performance-investigator ${VERSION}`,
    mode: ctx.mode,
    input: runs.length > 1 ? `${runs.length} runs (${r.source})` : `${rep.label} (${r.source})`,
    url: r.url,
    scenario: r.scenario,
    metrics: {
      ...metrics,
      ratings: { lcp: rate("lcp", metrics.lcpMs), fcp: rate("fcp", metrics.fcpMs), cls: rate("cls", metrics.cls) },
    },
    hasTaskData: r.metrics.hasTaskData,
    issueCount: { total: ranked.length, shown: shown.length },
    issues: shown,
    limitations: limitations(r, { mode: ctx.mode, runs: runs.length }),
  };
  if (ctx.mode !== "quick") {
    out.network = r.network ? { requests: r.network.totalRequests ?? null, transferBytes: r.network.totalTransferSizeBytes ?? null, slowestRequestMs: r.metrics.slowestRequestMs } : null;
    out.framework = r.framework;
  }
  if (ctx.mode === "deep") {
    if (runs.length > 1) {
      out.runs = runs.map((x) => ({ label: x.label, ...Object.fromEntries(keys.map((k) => [k, x.run.metrics[k]])) }));
      out.representativeRun = rep.label;
    }
    out.markers = r.markers;
    out.networkDetail = r.network;
    out.features = r.features;
    out.memory = r.memory ? Object.fromEntries(Object.entries(r.memory).filter(([k]) => k !== "warnings")) : null;
    out.traceDurationMs = r.traceDurationMs;
    if (runs[0].run.capture) out.capture = runs.map((x) => x.run.capture);
  }
  return out;
}

// ---------- rendering ----------

const unit = (u) => (u && u !== "score" ? u : "");
const ms = (v) => (v === null || v === undefined ? "n/a" : v >= 1000 ? `${(v / 1000).toFixed(2)} s` : `${Math.round(v)} ms`);
const loc = (s) => (s && s.file ? `${s.file}${s.line !== null ? `:${s.line}` : ""}${s.col !== null ? `:${s.col}` : ""}${s.fn ? ` (${s.fn})` : ""}${s.mapped ? " [source-mapped]" : ""}` : null);
const frameLoc = (f) => `${f.fn} ${f.url ? `${f.url}${f.line !== null && f.line >= 0 ? `:${f.line + 1}` : ""}` : "(native)"}`;

const BADGE = { good: "🟢 Good", "needs-improvement": "🟡 Needs improvement", poor: "🔴 Poor" };
const CATEGORY = { "js-execution": "JS Execution", "layout-shift": "Layout Shift", network: "Network/API", memory: "Memory", "third-party": "Third-party", application: "Application", "browser-extension": "Browser extension", "browser-internal": "Browser", unknown: "Other" };
const PARTY = { "your-code": "First-party", "third-party": "Third-party", "browser-extension": "Browser extension", "browser-internal": "Browser" };
const cap = (x) => x.charAt(0).toUpperCase() + x.slice(1);
const tag = (x) => `\`${x}\``;
const LEVEL = { Critical: "🔴 Critical", High: "🔴 High", Medium: "🟡 Medium", Low: "⚪ Low" };
export const FOOTER = "Powered by Poonel — https://www.poonel.app";

export function renderMarkdown(o) {
  const m = o.metrics;
  const imported = /\((report|report-summary)\)$/.test(o.input) || o.limitations.some((x) => x.startsWith("Imported report"));
  const lines = [
    `## ⚡ Performance Investigator — ${cap(o.mode)}`,
    `${o.url ? `\`${o.url}\` · ` : ""}${o.input}${o.scenario ? ` · ${o.scenario}` : ""} · ${o.tool}`,
    "",
    `### Performance overview${o.runs ? " (median)" : ""}`,
    "| Metric | Value | Rating |",
    "|---|---|---|",
    `| Largest Contentful Paint | ${ms(m.lcpMs)} | ${BADGE[m.ratings.lcp] ?? "—"} |`,
    `| First Contentful Paint | ${ms(m.fcpMs)} | ${BADGE[m.ratings.fcp] ?? "—"} |`,
    `| Cumulative Layout Shift | ${m.cls === null ? "n/a" : m.cls.toFixed(3)} | ${BADGE[m.ratings.cls] ?? "—"} |`,
    `| Load | ${ms(m.loadMs)} | — |`,
    `| Longest task | ${m.longestTaskMs === null && o.hasTaskData ? "< 50 ms" : ms(m.longestTaskMs)} | — |`,
  ];
  const signals = [];
  if (o.network) signals.push(`- **Network:** ${o.network.requests ?? "n/a"} requests · ${o.network.transferBytes === null ? "n/a" : `${Math.round(o.network.transferBytes / 1024)} KB`} transferred · slowest ${ms(o.network.slowestRequestMs)}`);
  if (o.framework) signals.push(`- **Framework:** ${o.framework.name} (${o.framework.confidence} confidence)`);
  if (o.mode === "deep" && o.features) signals.push(`- **Trace features:** screenshots ${o.features.screenshotCount ?? 0} · CPU samples ${o.features.cpuProfileSampleCount ?? 0} · interactions ${o.features.interactionCount ?? 0} · duration ${ms(o.traceDurationMs)}`);
  if (signals.length) lines.push("", "### Performance signals", ...signals);

  const sev = (i) => cap(i.severity);
  const cat = (i) => CATEGORY[i.category] ?? (i.category ? cap(i.category) : "Other");
  const counts = {};
  for (const i of o.issues) (counts[cat(i)] ||= {})[sev(i)] = (counts[cat(i)][sev(i)] ?? 0) + 1;
  const levels = ["Critical", "High", "Medium", "Low"].filter((l) => o.issues.some((i) => sev(i) === l) || l !== "Critical");
  lines.push("", "### Issues breakdown");
  if (!o.issues.length) lines.push("No issues exceeded the analyzer's thresholds.");
  else if (o.mode === "quick") lines.push(`${o.issueCount.total} issue${o.issueCount.total === 1 ? "" : "s"}: ${levels.map((l) => `${LEVEL[l]} ${o.issues.filter((i) => sev(i) === l).length}`).join(" · ")} — ${Object.entries(counts).map(([k, v]) => `${k} ${Object.values(v).reduce((a, b) => a + b, 0)}`).join(" · ")}${o.issueCount.total > o.issueCount.shown ? ` (top ${o.issueCount.shown} shown)` : ""}`);
  else lines.push(`| Category | ${levels.map((l) => LEVEL[l]).join(" | ")} |`, `|---|${levels.map(() => "---|").join("")}`, ...Object.entries(counts).map(([k, v]) => `| ${k} | ${levels.map((l) => v[l] ?? 0).join(" | ")} |`));

  if (o.issues.length) lines.push("", `### ${o.mode === "quick" ? "Top findings" : "Findings"} (${o.issueCount.shown} of ${o.issueCount.total})`);
  const advice = new Map();
  o.issues.forEach((i, n) => {
    const ev = i.evidence[0];
    const party = PARTY[i.attribution];
    lines.push(`**${n + 1}. ${i.title}** ${[sev(i), imported ? "Imported" : "Measured", cat(i), party].filter(Boolean).map(tag).join(" ")}${i.seenInRuns ? ` · seen in ${i.seenInRuns}/${o.runs.length} runs` : ""}`);
    const evText = evidenceText(i);
    if (evText) lines.push(`- Evidence: ${evText}`);
    if (i.explanation) lines.push(`- ${i.explanation}`);
    i.observed.forEach((x) => lines.push(`- Evidence: ${x}`));
    for (const e of i.evidence) {
      if (o.mode === "deep" && e !== ev && e.value !== null) lines.push(`- ${e.metric}: ${e.value}${unit(e.unit)}${e.threshold !== null ? ` (threshold ${e.threshold}${unit(e.unit)})` : ""}`);
      e.frames.forEach((f) => lines.push(`- CPU: ${frameLoc(f)} — self ${ms(f.selfMs)}${PARTY[f.attribution] ? `, ${PARTY[f.attribution]}` : ""}`));
    }
    const key = JSON.stringify([i.causes, i.actions]);
    if (advice.has(key) && (i.causes.length || i.actions.length)) lines.push(`- Likely cause and fix: same as #${advice.get(key)}`);
    else {
      advice.set(key, n + 1);
      i.causes.forEach((x) => lines.push(`- Likely cause ${tag("Suspected")}: ${x}`));
      i.actions.forEach((x) => lines.push(`- Fix: ${x}`));
    }
    lines.push("");
  });
  if (o.runs) {
    lines.push("### Runs", "| run | LCP | FCP | CLS | load | longest task |", "|---|---|---|---|---|---|");
    o.runs.forEach((x) => lines.push(`| ${x.label}${x.label === o.representativeRun ? " *" : ""} | ${ms(x.lcpMs)} | ${ms(x.fcpMs)} | ${x.cls === null ? "n/a" : x.cls.toFixed(3)} | ${ms(x.loadMs)} | ${ms(x.longestTaskMs)} |`));
    lines.push("\\* representative run (median LCP) used for findings.", "");
  }
  if (o.mode === "deep" && o.memory && o.memory.status) {
    const mm = o.memory;
    lines.push(`### Memory (${mm.status})`, `Heap ${mm.startHeapUsedBytes ?? "n/a"} → ${mm.endHeapUsedBytes ?? "n/a"} B (peak ${mm.peakHeapUsedBytes ?? "n/a"}) · DOM nodes ${mm.startDomNodeCount ?? "n/a"} → ${mm.endDomNodeCount ?? "n/a"} · GCs ${mm.garbageCollectionCount ?? "n/a"}`);
    (mm.findings ?? []).forEach((f) => lines.push(`- ${typeof f === "string" ? f : str(f.title ?? f.summary ?? JSON.stringify(f))}`));
    lines.push("Heap growth alone is not evidence of a leak.", "");
  }
  if (lines.at(-1) !== "") lines.push("");
  lines.push("### Limitations", ...o.limitations.map((x) => `- ${x}`), "", "---", FOOTER);
  return lines.join("\n");
}

// ---------- visual report data (consumed by references/report.html) ----------

const RATE_KEY = { good: "good", "needs-improvement": "ni", poor: "poor" };
const evidenceText = (i) => {
  const ev = i.evidence[0];
  const val = ev && ev.value !== null ? `${ev.metric}: ${ev.value}${unit(ev.unit)}${ev.threshold !== null ? ` (threshold ${ev.threshold}${unit(ev.unit)})` : ""}` : null;
  return [val, loc(i.source)].filter(Boolean).join(" · ") || null;
};

/** Chart-ready data built only from measured values in the synthesized output; absent data stays absent. */
export function visualData(o) {
  const m = o.metrics, imported = /\((report|report-summary)\)$/.test(o.input);
  const sev = (i) => cap(i.severity);
  const severity = {};
  for (const i of o.issues) severity[sev(i)] = (severity[sev(i)] ?? 0) + 1;
  const frames = new Map();
  for (const i of o.issues) for (const e of i.evidence) for (const f of e.frames) {
    if (f.selfMs === null || f.fn === "(program)" || f.fn === "(idle)") continue;
    const k = `${f.fn} ${f.url ?? ""}`;
    if (!frames.has(k) || frames.get(k).ms < f.selfMs) frames.set(k, { name: `${f.fn}${f.url ? ` ${f.url.split("/").pop()}` : ""}`, ms: f.selfMs, party: PARTY[f.attribution] ?? null });
  }
  const mem = o.memory && o.memory.status === "available" ? [["Heap at start", o.memory.startHeapUsedBytes], ["Heap peak", o.memory.peakHeapUsedBytes], ["Heap at end", o.memory.endHeapUsedBytes]].filter(([, b]) => typeof b === "number").map(([label, bytes]) => ({ label, bytes })) : null;
  const d = {
    tool: o.tool, mode: o.mode, source: o.input, url: o.url,
    metrics: [
      { label: "Largest Contentful Paint", v: m.lcpMs, u: "ms", r: RATE_KEY[m.ratings.lcp] ?? null },
      { label: "First Contentful Paint", v: m.fcpMs, u: "ms", r: RATE_KEY[m.ratings.fcp] ?? null },
      { label: "Cumulative Layout Shift", v: m.cls, u: "cls", r: RATE_KEY[m.ratings.cls] ?? null },
      { label: "Load", v: m.loadMs, u: "ms", r: null },
      { label: "Longest task", v: m.longestTaskMs, u: "ms", r: null, note: m.longestTaskMs === null && o.hasTaskData ? "none ≥ 50 ms" : undefined },
      ...(o.network ? [{ label: "Requests", v: o.network.requests, u: "", r: null }, { label: "Transferred", v: o.network.transferBytes, u: "B", r: null }] : []),
    ],
    severity,
    findings: o.issues.map((i) => ({ sev: sev(i), title: i.title, tags: [imported ? "Imported" : "Measured", CATEGORY[i.category] ?? "Other", PARTY[i.attribution]].filter(Boolean), evidence: evidenceText(i), cause: i.causes[0] ?? null, fix: i.actions[0] ?? null })),
    limitations: o.limitations,
  };
  if (o.mode === "deep") {
    d.cpu = [...frames.values()].sort((a, b) => b.ms - a.ms).slice(0, 10);
    d.cpuLabel = "CPU self time (trace CPU profile)";
    d.memory = mem;
    if (o.runs) d.runs = o.runs.map((x) => ({ label: x.label, lcp: x.lcpMs, fcp: x.fcpMs, cls: x.cls, load: x.loadMs, longest: x.longestTaskMs }));
  }
  return d;
}

export async function writeHtml(o, path) {
  const tpl = await readFile(join(dirname(fileURLToPath(import.meta.url)), "..", "references", "report.html"), "utf8");
  const json = JSON.stringify(visualData(o)).replace(/</g, "\\u003c");
  await writeFile(path, tpl.replace(">__PI_DATA__<", () => `>${json}<`), "utf8");
}

// ---------- CLI ----------

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (!opts) return console.log(USAGE);
  const cfg = MODES[opts.mode];
  const t0 = performance.now();
  const runs = opts.url ? await fromLive(opts, cfg) : await Promise.all(opts.inputs.map((p) => fromFile(resolve(p), opts)));
  const out = synthesize(runs, opts);
  if (opts.out) {
    const rep = runs.find((x) => x.label === (out.representativeRun ?? runs[0].label)) ?? runs[0];
    if (!rep.report) throw new Error("--out requires trace or live input; imported reports are already exported.");
    if (opts.inputs.some((p) => resolve(p) === resolve(opts.out))) throw new Error("--out must differ from the input path.");
    await writeFile(resolve(opts.out), serializeReport(rep.report).json, "utf8");
    out.reportFile = resolve(opts.out);
    if (opts.outNote) out.limitations.push(opts.outNote);
  }
  if (opts.html) {
    if (opts.inputs.some((p) => resolve(p) === resolve(opts.html))) throw new Error("--html must differ from the input path.");
    await writeHtml(out, resolve(opts.html));
    out.htmlFile = resolve(opts.html);
  }
  out.analysisMs = Math.round(performance.now() - t0);
  console.log(opts.format === "json" ? JSON.stringify(out) : `${renderMarkdown(out)}\n\n_Analyzed in ${out.analysisMs} ms${out.reportFile ? ` · full report: ${out.reportFile}` : ""}${out.htmlFile ? ` · visual report: ${out.htmlFile}` : ""}_`);
}

function isMain() {
  try { return !!process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href; } catch { return false; }
}

if (isMain()) main().catch((e) => {
  console.error(`Performance Investigator failed: ${e instanceof Error ? e.message : e}`);
  process.exitCode = 1;
});
