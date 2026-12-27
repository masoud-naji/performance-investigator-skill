# Performance Investigator Skill

A standalone, local-first skill for investigating web page performance. It analyzes Chrome performance traces, exported Performance Investigator reports, or a live URL, and reports metrics, findings, evidence, severity, source attribution and fixes. A bundled deterministic analyzer does the work, so results are reproducible and the model reads a compact summary instead of a raw trace.

No API keys, paid services, servers or npm dependencies. Node.js 18+ for analysis (tested on 22); Node.js 22+ and a local Chrome/Chromium for live capture.

## Modes

| Mode | Output | Live capture |
|---|---|---|
| `quick` | Metrics + top 3 findings, one cause and fix each (~1.5 KB) | 1 cold run, or one browser tab |
| `standard` (default) | All ranked findings with evidence, likely causes, top CPU frames, 3 fixes (~3–5 KB) | 1 cold run |
| `deep` | Every detected issue, full evidence, 10 CPU frames, timing markers, network detail, memory, trace features | 3 cold runs, medians, per-finding recurrence |

## Install

### Claude Code (plugin marketplace from GitHub)

```text
/plugin marketplace add masoud-naji/performance-investigator-skill
/plugin install performance-investigator@performance-investigator-marketplace
```

Or from a shell:

```sh
claude plugin marketplace add masoud-naji/performance-investigator-skill
claude plugin install performance-investigator@performance-investigator-marketplace
```

Then ask, for example: `Run a quick performance check of http://localhost:3000` or `Deep-analyze ./trace.json.gz`.

Reports from every path share one layout: performance overview with ratings, performance signals, issues breakdown, tagged findings (evidence, suspected cause, fix), limitations.

### Visual reports

When the host can show them, the skill also produces a visual report without being asked: in Claude Code via `investigate.js --html pi-report.html`, in Claude Chat as an HTML artifact built from `references/report.html` and the browser scan's `"data"` output. Quick shows metric cards, ratings and the top 3 findings; Standard adds resource, API response-time and severity charts; Deep adds the network waterfall, CPU/script-time and memory charts and run comparison. Charts use only measured data; a chart the source cannot support shows "Not available". Without a visual capability, the Markdown report is the fallback.

For deeper or more accurate analysis (CPU profiles, interactions, recorded traces), use the Performance Investigator Chrome extension and attach its exported report. The skill reads such reports; it does not detect or control the extension.

### Claude Code (single project, no plugin)

Copy the whole folder so the analyzer stays next to `SKILL.md`:

```sh
git clone https://github.com/masoud-naji/performance-investigator-skill .claude/skills/performance-investigator
```

### Claude on the web and desktop (Chat)

1. Open [Claude → Customize → Plugins](https://claude.ai/customize/plugins), select **Add → Add marketplace**, enter `masoud-naji/performance-investigator-skill`, and install **Performance Investigator**.
2. In a chat, attach a trace or an exported report and ask for a quick, standard or deep analysis.

What happens depends on the tools that chat has. The skill checks and tells you which path it used:
- With code execution and Node.js available, it runs the bundled analyzer.
- Without code execution, it reads an exported report directly, or does a clearly labeled partial manual review of a trace that is fully readable. Truncated or very large traces are refused rather than guessed at.
- Live URLs need a browser tool. With Claude in Chrome, the skill runs the browser-based Quick Scan below. Without a browser tool, it says live investigation is unavailable.

### GitHub Copilot (VS Code agent skills)

Copilot discovers skills in `.github/skills/<name>/SKILL.md`. Copy the whole folder:

```sh
git clone https://github.com/masoud-naji/performance-investigator-skill .github/skills/performance-investigator
```

PowerShell:

```powershell
git clone https://github.com/masoud-naji/performance-investigator-skill .github\skills\performance-investigator
```

Agent skills must be enabled in your Copilot settings. These instructions follow Copilot's documented skill layout but were not tested with Copilot for this release.

## Command line

```sh
node analyzer/investigate.js trace.json.gz --mode quick
node analyzer/investigate.js run1.json run2.json run3.json --mode deep
node analyzer/investigate.js exported-report.json --mode standard
node analyzer/investigate.js --url https://example.com --mode deep --keep-trace ./traces
node analyzer/investigate.js trace.json --out report.json --format json
node analyzer/investigate.js trace.json.gz --mode deep --html pi-report.html
node analyzer/capture.js https://example.com --out page.trace.json
```

`report-adapter.js` is the underlying analyzer with its original CLI and output, kept for compatibility.

Live capture starts Chrome headless with a fresh temporary profile, disables the cache, records one page load, and deletes the profile afterwards. Use `--chrome <path>` or `CHROME_PATH` if Chrome is not found.

### Browser-based Quick Scan (Claude in Chrome)

In ordinary Claude Chat with Claude in Chrome, no Node.js, MCP server or API key is needed. The skill opens one tab, navigates once, runs `references/browser-metrics.js` in a single JavaScript call, prints the report and closes the tab. The script reads the page's own Performance API buffers and returns the report itself, so the findings are deterministic rather than written by the model:

- TTFB, FCP, LCP, CLS, DOMContentLoaded and load, rated against web.dev thresholds.
- Long tasks and long animation frames: longest task, blocking time after FCP, top scripts with first-/third-party attribution.
- Requests by type, JS/CSS/image/font sizes, slow API calls with server wait vs total time, render-blocking resources, protocol, cache and service-worker indicators, DOM size and JS heap.
- Findings tagged by severity, `Measured`/`Suspected`, category and party.

It is Performance API data from one tab, not a trace. A background tab makes paint metrics unreliable (they are shown but not rated), cross-origin resources without `Timing-Allow-Origin` hide their size and server timing, and the scan does not clear the cache, so repeat visits are flagged as likely warm.

## Limits

- Lab data from your machine. It is not field (CrUX) data, and INP is not measured.
- Findings are only as complete as the trace: no CPU profile means no function-level attribution, and no reload means no load, FCP or LCP. The output lists what is missing.
- Imported reports are presented as exported. They are not re-derived from raw events.
- Heap growth alone is not reported as a leak.

## Privacy

Raw traces and heap snapshots stay local. Sensitive URL parameters (tokens, keys, session IDs) and URL credentials are redacted in every output and exported report. Review reports before sharing.

## Development

```sh
npm test            # fixture tests; the browser-scan test also runs when local Chrome and Node 22+ are present
npm run test:live   # also captures the fixture site with local Chrome
```

## License

MIT; see `LICENSE`. Third-party notices are in `THIRD_PARTY_NOTICES.md`.
