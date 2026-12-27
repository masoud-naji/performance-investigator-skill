// Runs references/browser-metrics.js in headless Chrome against the fixture site. Skipped without Chrome or Node 22.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { existsSync, readFileSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname, extname } from "node:path";
import { fileURLToPath } from "node:url";
import { withPage } from "../analyzer/capture.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const site = join(root, "test", "fixtures", "site");
const snippet = readFileSync(join(root, "references", "browser-metrics.js"), "utf8");
const chrome = ["/usr/bin/google-chrome", "/usr/bin/chromium", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", process.env.CHROME_PATH].some((p) => p && existsSync(p));
const skip = !chrome || typeof WebSocket === "undefined" ? "needs local Chrome and Node.js 22+" : false;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml" };

// First-party server: fixture site, a 1.2 s API, long cache lifetimes. Third-party server: a script with no Timing-Allow-Origin.
function serve(handler) {
  const s = createServer(handler);
  return new Promise((r) => s.listen(0, "127.0.0.1", () => r(s)));
}
const evaluate = (c, args) =>
  c.send("Runtime.evaluate", { expression: snippet.replace(/\)\("quick"\)\s*$/, `)(${args})`), awaitPromise: true, returnByValue: true }, c.sessionId);
const scanData = (c, mode) => evaluate(c, `${JSON.stringify(mode)}, true, "data"`).then((r) => r.result.value);
const scan = (c, mode, names = true) =>
  evaluate(c, `${JSON.stringify(mode)}, ${names}`)
    .then((r) => {
      if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails));
      const lines = r.result.value;
      assert.ok(Array.isArray(lines) && lines.every((l) => typeof l === "string" && l.length < 1000), "report must be an array of short lines");
      return lines.join("\n");
    });

test("browser scan: findings, attribution, modes, cache and name omission", { skip, timeout: 90000 }, async () => {
  const third = await serve((req, res) => res.writeHead(200, { "content-type": "text/javascript", "cache-control": "max-age=600" })
    .end("(function ad(){const t=performance.now();while(performance.now()-t<300){}})();"));
  const tpUrl = `http://localhost:${third.address().port}/ads/tag.js`;
  const first = await serve((req, res) => {
    const p = new URL(req.url, "http://x").pathname;
    if (p.startsWith("/api/")) return setTimeout(() => res.writeHead(200, { "content-type": "application/json" }).end("{}"), 1200);
    const f = join(site, p);
    if (!f.startsWith(site) || !existsSync(f)) return res.writeHead(404).end();
    let body = readFileSync(f);
    if (p === "/index.html") body = body.toString().replace("</body>", `<script src="${tpUrl}"></script></body>`);
    res.writeHead(200, { "content-type": TYPES[extname(f)], "cache-control": "max-age=600" }).end(body);
  });
  const url = `http://127.0.0.1:${first.address().port}/index.html`;
  try {
    await withPage({ timeout: 80000 }, async (c) => {
      const go = async () => { await c.send("Page.navigate", { url }, c.sessionId); };
      await go();
      const quick = await scan(c, "quick");
      assert.match(quick, /^## ⚡ Performance Investigator — Quick Scan/);
      assert.match(quick, /\| Cumulative Layout Shift \| 0\.1\d\d \| 🟡 Needs improvement \|/);
      assert.match(quick, /\| TTFB \| \d+ ms \| 🟢 Good \|/);
      assert.match(quick, /### Top findings \(3 of \d\)/);
      assert.match(quick, /`Measured` `Layout Shift`/);
      assert.match(quick, /Likely cause `Suspected`/);
      assert.match(quick, /Third-party 1/);
      assert.match(quick, /sizes hidden for 1 cross-origin request/);
      assert.match(quick, /mostly from network/);
      assert.match(quick, /Powered by Poonel — https:\/\/www\.poonel\.app/);
      assert.ok(quick.length < 3000, `quick report too large: ${quick.length}`);
      assert.doesNotMatch(quick, /\?|undefined|NaN/);

      const std = await scan(c, "standard");
      assert.match(std, /\| Category \| 🔴 High \| 🟡 Medium \| ⚪ Low \|/);
      assert.match(std, /API request took ≥ 1 s.*\n- Evidence: slowest API \/…\/slow/);
      assert.match(std, /slow backend response \(server wait/);
      assert.match(std, /Third-party scripts ran for \d+ ms/);
      assert.match(std, /```\n(\w+ +[█░]+ .+\n)+```/);

      const qd = await scanData(c, "quick");
      assert.equal(qd.mode, "quick");
      assert.ok(qd.findings.length === 3 && qd.findings.every((f) => f.tags[0] === "Measured" && f.cause && f.fix));
      assert.equal(qd.metrics.find((m) => m.label === "Cumulative Layout Shift").r, "ni");
      assert.equal(qd.resources, undefined, "quick data stays lightweight");
      const sd = await scanData(c, "standard");
      assert.ok(sd.resources.some((r) => r.type === "JS" && r.hidden === 1));
      const api = sd.api.find((a) => a.name === "/…/slow");
      assert.ok(api.ms >= 1000 && api.wait >= 1000);
      const dd = await scanData(c, "deep");
      assert.ok(dd.waterfall.length >= 5 && dd.waterfall.every((w) => w.end >= w.start));
      assert.ok(dd.cpu.some((x) => x.party === "Third-party") && /not a CPU profile/.test(dd.cpuLabel));
      assert.ok(JSON.stringify(dd).length < 8000 && !/\?/.test(JSON.stringify(dd.waterfall)));
      // Render the visual template with the deep data.
      const dir = mkdtempSync(join(tmpdir(), "pi-html-"));
      const page = join(dir, "r.html");
      writeFileSync(page, readFileSync(join(root, "references", "report.html"), "utf8").replace(">__PI_DATA__<", () => `>${JSON.stringify(dd).replace(/</g, "\\u003c")}<`));
      await c.send("Page.navigate", { url: `file://${page}` }, c.sessionId);
      await new Promise((r) => setTimeout(r, 500));
      const text = (await c.send("Runtime.evaluate", { expression: "document.getElementById('app').innerText", returnByValue: true }, c.sessionId)).result.value;
      rmSync(dir, { recursive: true, force: true });
      for (const h of ["Performance overview", "Issue severity distribution", "Resource breakdown", "API response times", "Network waterfall", "Script time in long animation frames", "Memory", "Findings", "Powered by Poonel"]) assert.ok(text.includes(h), `report missing ${h}`);
      assert.doesNotMatch(text, /Not available: this source has no per-request/);
      await go();

      const anon = await scan(c, "quick", false);
      assert.doesNotMatch(anon, /heavy\.js|tag\.js|\/…\//);
      assert.match(anon, /Resource names omitted/);

      await c.send("Network.setCacheDisabled", { cacheDisabled: false }, c.sessionId);
      await go(); await scan(c, "quick"); // prime the cache
      await go();
      const deep = await scan(c, "deep");
      assert.match(deep, /likely warm cache `Suspected`/);
      assert.match(deep, /\| localhost:\d+\/…\/tag\.js \| Third-party \| classic-script \| 3\d\d ms \|/);
      const run = JSON.parse(deep.match(/<!-- pi-run (.+) -->/)[1]);
      assert.equal(run.warm, true);
      assert.ok(run.cls > 0.1 && run.longest >= 300 && run.requests >= 5);
    });
  } finally {
    first.close(); third.close();
  }
});
