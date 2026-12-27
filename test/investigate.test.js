// Run: npm test   (npm run test:live, or PI_LIVE=1, to include the live Chrome capture test)
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync, existsSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join, dirname, extname } from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const cli = join(root, "analyzer", "investigate.js");
const fixture = join(root, "test", "fixtures", "fixture-page-load.trace.json.gz");
const tmp = mkdtempSync(join(tmpdir(), "pi-test-"));
process.on("exit", () => rmSync(tmp, { recursive: true, force: true }));

function run(...args) {
  const r = spawnSync(process.execPath, [cli, ...args], { encoding: "utf8", timeout: 120000 });
  return { code: r.status, out: r.stdout, err: r.stderr };
}
const json = (...args) => JSON.parse(run(...args, "--format", "json").out);

test("modes produce distinct, bounded output from the same trace", () => {
  const q = run(fixture, "--mode", "quick");
  const s = run(fixture, "--mode", "standard");
  const d = run(fixture, "--mode", "deep");
  for (const r of [q, s, d]) assert.equal(r.code, 0, r.err);
  assert.ok(q.out.length < 2000, `quick too large: ${q.out.length}`);
  assert.ok(q.out.length < s.out.length && s.out.length < d.out.length);
  assert.doesNotMatch(q.out, /CPU:/);
  assert.match(q.out, /`High` `Measured` `JS Execution` `First-party`/);
  assert.match(q.out, /Likely cause `Suspected`/);
  assert.match(q.out, /\| Cumulative Layout Shift \| 0\.178 \| 🟡 Needs improvement \|/);
  for (const r of [q, s, d]) assert.match(r.out, /Powered by Poonel — https:\/\/www\.poonel\.app/);
  assert.match(s.out, /\| Category \| 🔴 High \| 🟡 Medium \| ⚪ Low \|/);
  assert.match(s.out, /Likely cause/);
  assert.match(s.out, /CPU: busy/);
  assert.match(d.out, /### Memory/);
  assert.match(d.out, /Trace features/);
});

test("deterministic findings match the fixture page", () => {
  const o = json(fixture, "--mode", "standard");
  assert.equal(o.url, "http://127.0.0.1:8765/index.html");
  const titles = o.issues.map((i) => i.title);
  assert.ok(titles.includes("JavaScript is blocking the main thread"));
  assert.ok(titles.some((t) => /Layout Shift/.test(t)));
  const js = o.issues.find((i) => i.category === "js-execution");
  assert.equal(js.severity, "high");
  assert.equal(js.attribution, "your-code");
  assert.match(js.source.file, /heavy\.js$/);
  assert.ok(js.durationMs > 350 && js.durationMs < 500);
  assert.equal(js.evidence[0].frames[0].fn, "busy");
  assert.ok(o.metrics.cls > 0.1 && o.metrics.cls < 0.25);
  assert.equal(o.metrics.ratings.cls, "needs-improvement");
  assert.ok(o.metrics.lcpMs > 0 && o.metrics.fcpMs > 0 && o.metrics.loadMs > 0);
  // Same input, same result.
  const again = json(fixture, "--mode", "standard");
  delete o.analysisMs; delete again.analysisMs;
  assert.deepEqual(again, o);
});

test("exported reports and adapter summaries are accepted and labeled", () => {
  const reportPath = join(tmp, "report.json");
  assert.equal(run(fixture, "--out", reportPath).code, 0);
  const fromReport = json(reportPath, "--mode", "standard");
  const fromTrace = json(fixture, "--mode", "standard");
  assert.deepEqual(fromReport.metrics, fromTrace.metrics);
  assert.deepEqual(fromReport.issues.map((i) => i.title), fromTrace.issues.map((i) => i.title));
  assert.match(fromReport.limitations[0], /Imported report/);
  assert.match(run(reportPath, "--mode", "quick").out, /`Imported`/);

  const summaryPath = join(tmp, "summary.json");
  const adapter = spawnSync(process.execPath, [join(root, "analyzer", "report-adapter.js"), fixture], { encoding: "utf8" });
  writeFileSync(summaryPath, adapter.stdout);
  const fromSummary = json(summaryPath, "--mode", "quick");
  assert.equal(fromSummary.issueCount.total, fromTrace.issueCount.total);
  assert.ok(fromSummary.limitations.some((l) => /Compact summary/.test(l)));
});

test("--html writes a self-contained visual report from measured data", () => {
  const out = join(tmp, "deep.html");
  assert.equal(run(fixture, "--mode", "deep", "--html", out).code, 0);
  const html = readFileSync(out, "utf8");
  assert.doesNotMatch(html, />__PI_DATA__</);
  const data = JSON.parse(html.match(/<script id="pi-data" type="application\/json">(.*?)<\/script>/s)[1]);
  assert.equal(data.mode, "deep");
  assert.equal(data.metrics.find((m) => m.label === "Cumulative Layout Shift").r, "ni");
  assert.equal(data.cpu[0].name, "busy heavy.js");
  assert.equal(data.resources, undefined, "traces have no per-request data; none is invented");
  assert.match(html, /Powered by Poonel/);
  assert.doesNotMatch(html, /https?:\/\/(?!www\.w3\.org|www\.poonel\.app|127\.0\.0\.1)/, "no external resources");
});

test("sensitive URL parameters are redacted", () => {
  const text = gunzipSync(readFileSync(fixture)).toString("utf8").replaceAll("heavy.js", "heavy.js?access_token=SECRET123");
  const p = join(tmp, "secret.trace.json");
  writeFileSync(p, text);
  const r = run(p, "--mode", "deep");
  assert.equal(r.code, 0, r.err);
  assert.doesNotMatch(r.out, /SECRET123/);
  const out = join(tmp, "secret.report.json");
  run(p, "--out", out);
  assert.doesNotMatch(readFileSync(out, "utf8"), /SECRET123/);
});

test("invalid inputs fail clearly without fabricated output", () => {
  const trunc = join(tmp, "trunc.json");
  writeFileSync(trunc, gunzipSync(readFileSync(fixture)).subarray(0, 5000));
  let r = run(trunc);
  assert.equal(r.code, 1);
  assert.match(r.err, /not valid JSON.*Truncated/);
  assert.equal(r.out, "");
  const other = join(tmp, "other.json");
  writeFileSync(other, '{"hello":1}');
  assert.match(run(other).err, /neither a Chrome trace nor/);
  assert.match(run(fixture, "--mode", "turbo").err, /Unsupported mode/);
  assert.match(run("--url", "file:///etc/passwd").err, /Only http\(s\)/);
  assert.match(run("--url", "https://example.com", "--chrome", join(tmp, "missing-chrome")).err, /Chrome not found/);
  const empty = join(tmp, "empty.json");
  writeFileSync(empty, '{"traceEvents":[]}');
  assert.match(run(empty).err, /0 trace events/);
});

const chromeAvailable = ["/usr/bin/google-chrome", "/usr/bin/chromium", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", process.env.CHROME_PATH].some((p) => p && existsSync(p));

test("live capture of the fixture site (PI_LIVE=1)", { skip: process.env.PI_LIVE !== "1" || !chromeAvailable }, async () => {
  const site = join(root, "test", "fixtures", "site");
  const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml" };
  const server = createServer((req, res) => {
    const f = join(site, new URL(req.url, "http://x").pathname);
    if (!f.startsWith(site) || !existsSync(f)) return res.writeHead(404).end();
    res.writeHead(200, { "content-type": types[extname(f)] ?? "application/octet-stream" }).end(readFileSync(f));
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const url = `http://127.0.0.1:${server.address().port}/index.html`;
  try {
    const r = await new Promise((resolve) => {
      const p = spawn(process.execPath, [cli, "--url", url, "--mode", "quick", "--format", "json"]);
      let out = "", err = "";
      p.stdout.on("data", (d) => (out += d));
      p.stderr.on("data", (d) => (err += d));
      p.on("close", (code) => resolve({ code, out, err }));
    });
    assert.equal(r.code, 0, r.err);
    const o = JSON.parse(r.out);
    assert.ok(o.issues.some((i) => i.category === "js-execution"));
    assert.ok(o.metrics.lcpMs > 0);
  } finally {
    server.close();
  }
});
