# Changelog

## 1.2.1

- Automatic visual reports: new self-contained `references/report.html` (purple Performance Investigator theme, "Powered by Poonel — www.poonel.app"; no external resources; values inserted as text, never as HTML). Quick shows metric cards, ratings and the top 3 findings; Standard adds resource breakdown, API response-time and issue-severity charts; Deep adds the network waterfall, CPU/script-time and memory charts and run comparison. Sections without source data say "Not available" instead of estimating.
- `investigate.js --html <file>` fills the template from the same analysis (no extra model tokens). Markdown output is unchanged.
- Browser scan: new `format` argument; `"data"` returns a compact chart-ready object (measured values only; unsupported, not observed and background-tab values are marked) instead of Markdown lines, so one scan feeds the visual report.
- SKILL.md: workflow priority (reuse a supplied extension report or trace first; browser scan in Claude Chat instead of a Node capture; local capture in Claude Code), automatic visual report rules with Markdown fallback, no automatic repeat scans, and a recommendation (not detection) of the Performance Investigator Chrome extension when deeper analysis is needed.


## 1.2.0

- Browser scan (`references/browser-metrics.js`) rewritten for ordinary Claude Chat with Claude in Chrome: one tab, one navigation, one script call that waits for load itself (bounded, ~12 s max) and returns the finished Markdown report as an array of lines (Claude in Chrome cuts strings at 1,000 characters and does not await a returned promise, so the call is prefixed with `await`).
- New signals: TTFB with redirect/DNS/connect/server-wait breakdown, buffered long tasks and long animation frames, blocking time after FCP, longest task, first-/third-party script time, requests and sizes by type, slow API calls with server wait, render-blocking resources, LCP sub-parts, protocol, cache and service-worker indicators, DOM size and JS heap. Unsupported metrics are shown as `n/a (unsupported)`, distinct from measured zero; cross-origin resources with hidden timing are counted, never guessed.
- Deterministic in-page findings with tags (`High`/`Medium`/`Low`, `Measured`, `Suspected`, category, `First-party`/`Third-party`). Slow API calls are attributed to the backend only when server wait dominates; request count alone, heap size and zero-transfer responses are never reported as problems; likely warm cache is labeled `Suspected`. Background (hidden) tabs are detected and their paint metrics are not rated.
- One report layout for traces, imported reports, live captures and the browser scan: performance overview with 🟢/🟡/🔴 ratings, performance signals, issues breakdown, tagged findings with evidence, suspected cause and fix, limitations, and a "Powered by Poonel" footer. Quick mode now includes one likely cause per finding.
- `analyzer/capture.js` exports `withPage()` (fresh-profile headless Chrome session), reused by live capture and the new browser-scan test.


## 1.1.0

- New `analyzer/investigate.js`: Quick, Standard and Deep modes with distinct output depth (about 1 KB, 3 KB and full detail), Markdown or JSON output, computed limitations, and lab ratings for LCP, FCP and CLS.
- Accepts exported Performance Investigator reports and analyzer summary JSON as well as `.json`/`.json.gz` traces; imported data is labeled as such.
- Multiple traces or live Deep runs give medians, a representative run, and per-finding recurrence.
- New `analyzer/capture.js`: zero-dependency cold page-load capture with a local Chrome (Node.js 22+), using a temporary profile that is deleted afterwards.
- New `references/browser-metrics.js` for hosts with a JavaScript-only browser tool.
- Analyzer fixes (applied directly to the bundled v1.0.0 `report-adapter.js`, not rebuilt from source): URL-less placeholder navigations no longer cut off FCP/LCP/load windows; a mis-encoded em dash in evidence text is fixed; the module can now be imported without running its CLI.
- SKILL.md rewritten around capability detection, mode selection and compact reporting.
- Tests with a 48 KB sanitized fixture trace; optional live test.
- Installation docs for Claude Code (plugin marketplace and project skill), Claude Chat, and Copilot agent skills.

## 1.0.0

- Initial public skill with bundled report adapter.
