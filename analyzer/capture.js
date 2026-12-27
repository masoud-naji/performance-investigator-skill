#!/usr/bin/env node
// Zero-dependency page-load trace capture for a locally installed Chrome/Chromium.
// Requires Node.js 22+ (global WebSocket). Uses a fresh temporary profile that is deleted afterwards.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { realpathSync } from "node:fs";

const USAGE =
  "Usage: node capture.js <http(s)-url> --out <trace.json> [--chrome <path>] [--timeout <ms>] [--settle <ms>] [--headed]";

const CATEGORIES = [
  "-*",
  "devtools.timeline",
  "disabled-by-default-devtools.timeline",
  "disabled-by-default-devtools.timeline.frame",
  "disabled-by-default-devtools.timeline.stack",
  "disabled-by-default-devtools.screenshot",
  "blink.user_timing",
  "loading",
  "latencyInfo",
  "v8.execute",
  "disabled-by-default-v8.cpu_profiler",
  "disabled-by-default-lighthouse",
];

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  "/usr/bin/google-chrome",
  "/usr/bin/google-chrome-stable",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, "Google\\Chrome\\Application\\chrome.exe"),
].filter(Boolean);

function parseArgs(argv) {
  const o = { timeout: 45000, settle: 3000, headed: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "-h" || a === "--help") return null;
    if (a === "--headed") { o.headed = true; continue; }
    if (["--out", "-o", "--chrome", "--timeout", "--settle"].includes(a)) {
      const v = argv[++i];
      if (!v || v.startsWith("--")) throw new Error(`Missing value for ${a}.`);
      if (a === "--out" || a === "-o") o.out = v;
      else if (a === "--chrome") o.chrome = v;
      else o[a.slice(2)] = Number(v);
      continue;
    }
    if (a.startsWith("-")) throw new Error(`Unknown option "${a}".`);
    if (o.url) throw new Error("Provide exactly one URL.");
    o.url = a;
  }
  if (!o.url || !o.out) throw new Error(USAGE);
  const u = new URL(o.url);
  if (u.protocol !== "http:" && u.protocol !== "https:") throw new Error("Only http(s) URLs are supported.");
  return o;
}

async function waitForPort(profile, chrome, deadline) {
  const file = join(profile, "DevToolsActivePort");
  while (Date.now() < deadline) {
    if (chrome.spawnError) throw new Error(`Could not start Chrome: ${chrome.spawnError.message}`);
    if (chrome.exitCode !== null) throw new Error(`Chrome exited early (code ${chrome.exitCode}).`);
    try {
      const [port, path] = (await readFile(file, "utf8")).trim().split("\n");
      if (port && path) return `ws://127.0.0.1:${port}${path}`;
    } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("Timed out waiting for Chrome DevTools endpoint.");
}

function cdp(ws) {
  let id = 0;
  const pending = new Map();
  const listeners = [];
  ws.addEventListener("message", (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const { res, rej } = pending.get(msg.id);
      pending.delete(msg.id);
      msg.error ? rej(new Error(`${msg.error.message}`)) : res(msg.result);
    } else if (msg.method) listeners.forEach((l) => l(msg));
  });
  return {
    send(method, params = {}, sessionId) {
      const mid = ++id;
      ws.send(JSON.stringify({ id: mid, method, params, sessionId }));
      return new Promise((res, rej) => pending.set(mid, { res, rej }));
    },
    on(fn) { listeners.push(fn); },
  };
}

/**
 * Launch Chrome with a fresh temporary profile, open one blank tab and run fn({ send, on, sessionId, deadline }).
 * The cache is disabled; the profile is deleted afterwards.
 */
export async function withPage({ chrome: chromePath, timeout = 45000, headed = false } = {}, fn) {
  if (typeof WebSocket === "undefined") throw new Error("Node.js 22+ is required (global WebSocket).");
  const exe = chromePath || CHROME_CANDIDATES.find((p) => existsSync(p));
  if (!exe || !existsSync(exe)) throw new Error(exe ? `Chrome not found at ${exe}.` : "No Chrome/Chromium found. Pass --chrome <path> or set CHROME_PATH.");
  const deadline = Date.now() + timeout;
  const profile = await mkdtemp(join(tmpdir(), "pi-capture-"));
  const chrome = spawn(exe, [
    ...(headed ? [] : ["--headless=new"]),
    "--remote-debugging-port=0",
    `--user-data-dir=${profile}`,
    "--no-first-run", "--no-default-browser-check", "--disable-extensions",
    "--disable-background-networking", "--disable-sync", "--metrics-recording-only",
    "--disable-component-update", "--password-store=basic", "--use-mock-keychain",
    "--window-size=1350,940", "about:blank",
  ], { stdio: "ignore" });
  chrome.on("error", (e) => (chrome.spawnError = e));
  try {
    const ws = new WebSocket(await waitForPort(profile, chrome, deadline));
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error("CDP connection failed.")); });
    const c = cdp(ws);
    const { targetId } = await c.send("Target.createTarget", { url: "about:blank" });
    const { sessionId } = await c.send("Target.attachToTarget", { targetId, flatten: true });
    await c.send("Page.enable", {}, sessionId);
    await c.send("Network.enable", {}, sessionId);
    await c.send("Network.setCacheDisabled", { cacheDisabled: true }, sessionId);
    try { return await fn({ ...c, sessionId, deadline }); } finally { ws.close(); }
  } finally {
    chrome.kill();
    await new Promise((r) => (chrome.exitCode !== null || chrome.spawnError ? r() : (chrome.once("exit", r), setTimeout(r, 5000).unref())));
    await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => {});
  }
}

/** Capture one cold page-load trace. Returns { trace, durationMs, loadEventFired, elapsedMs }. */
export async function captureTrace({ url, chrome, timeout = 45000, settle = 3000, headed = false }) {
  const u = new URL(url);
  if (u.protocol !== "http:" && u.protocol !== "https:") throw new Error("Only http(s) URLs are supported.");
  const started = Date.now();
  return withPage({ chrome, timeout, headed }, async (c) => {
    const events = [];
    let traceDone, loadFired;
    const traceComplete = new Promise((r) => (traceDone = r));
    const loaded = new Promise((r) => (loadFired = r));
    c.on((m) => {
      if (m.method === "Tracing.dataCollected") events.push(...m.params.value);
      else if (m.method === "Tracing.tracingComplete") traceDone();
      else if (m.method === "Page.loadEventFired") loadFired();
    });
    await c.send("Tracing.start", {
      transferMode: "ReportEvents",
      traceConfig: { recordMode: "recordAsMuchAsPossible", includedCategories: CATEGORIES.filter((x) => x !== "-*"), excludedCategories: ["*"] },
    });
    const navAt = Date.now();
    const nav = await c.send("Page.navigate", { url }, c.sessionId);
    if (nav.errorText) throw new Error(`Navigation failed: ${nav.errorText}`);
    const remaining = Math.max(1000, c.deadline - Date.now() - 5000);
    const loadOk = await Promise.race([loaded.then(() => true), new Promise((r) => setTimeout(() => r(false), remaining).unref())]);
    await new Promise((r) => setTimeout(r, settle));
    await c.send("Tracing.end");
    await Promise.race([traceComplete, new Promise((_, rej) => setTimeout(() => rej(new Error("Timed out collecting trace.")), 15000).unref())]);
    const durationMs = Date.now() - navAt;
    const trace = {
      traceEvents: events,
      metadata: { source: "performance-investigator-capture", captureStart: new Date(navAt).toISOString(), durationMs, url, loadEventFired: loadOk },
    };
    return { trace, events: events.length, durationMs, loadEventFired: loadOk, elapsedMs: Date.now() - started };
  });
}

async function main() {
  const o = parseArgs(process.argv.slice(2));
  if (!o) return console.log(USAGE);
  const { trace, ...info } = await captureTrace(o);
  await writeFile(resolve(o.out), JSON.stringify(trace));
  console.log(JSON.stringify({ trace: resolve(o.out), ...info }));
}

function isMain() {
  try { return !!process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href; } catch { return false; }
}

if (isMain()) main().catch((e) => {
  console.error(`Capture failed: ${e instanceof Error ? e.message : e}`);
  process.exitCode = 1;
});
