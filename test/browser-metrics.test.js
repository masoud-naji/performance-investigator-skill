// Runs references/browser-metrics.js in headless Chrome against the fixture site. Skipped without Chrome or Node 22.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { existsSync, readFileSync } from "node:fs";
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
const scan = (c, mode, names = true) =>
  c.send("Runtime.evaluate", { expression: snippet.replace(/\)\("quick"\)\s*$/, `)(${JSON.stringify(mode)}, ${names})`), awaitPromise: true, returnByValue: true }, c.sessionId)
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
