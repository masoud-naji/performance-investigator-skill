# Performance Investigator Skill

**Build with AI. Understand what you built.**

AI tools make it easy to ship a working page quickly. They don't tell you why it takes four seconds to show anything, why the layout jumps as it loads, or which script is blocking the main thread. Performance Investigator is a skill for Claude that answers those questions with measurements instead of guesses.

Give it a Chrome performance trace, a report exported from the Performance Investigator Chrome extension, or a URL. It returns a short report covering:
- the key page-load metrics (LCP, FCP, CLS and more), each rated against web.dev thresholds;
- the problems found, ranked by severity, with the evidence that triggered each one;
- whether each problem comes from your code, a third party or the browser;
- the likely cause and a concrete fix for each problem.

A bundled deterministic analyzer does the measuring, so the same input gives the same result. Claude reads the analyzer's compact summary, not a raw trace, and every number in the report comes from the data. Where the data can't support a conclusion, the report says so in its Limitations section instead of filling the gap.

No API keys, paid services, servers or npm dependencies.

## Quick start: Claude on the web and desktop (Chat)

1. Open [Claude → Customize → Plugins](https://claude.ai/customize/plugins), select **Add → Add marketplace**, enter `masoud-naji/performance-investigator-skill`, and install **Performance Investigator**.
2. In a chat, attach a trace or an exported report, or give a URL, and ask for an analysis. For example:
   - `Run a quick performance check of https://example.com`
   - `Analyze this trace in standard mode` (with a `.json` or `.json.gz` trace attached)
   - `Deep-analyze this exported report`

**Live URL scans need a browser tool.** Installing the skill does not give Claude access to a browser. To scan a URL from Chat, you also need browser tooling such as Claude in Chrome connected to that chat. Without it, the skill can still analyze files you attach, and it will tell you that it can't run a live investigation.

What happens depends on the tools that chat has. The skill checks and tells you which path it used:
- With code execution and Node.js available, it runs the bundled analyzer.
- Without code execution, it reads an exported report directly, or does a clearly labeled partial manual review of a trace that is fully readable. Truncated or very large traces are refused rather than guessed at.
- For a live URL with Claude in Chrome, the skill runs the browser-based Quick Scan described below.

For deeper or more accurate analysis (CPU profiles, interactions, recorded traces), use the [Performance Investigator Chrome extension](https://chromewebstore.google.com/detail/performance-investigator/nocddiececffmflnmdaecfplnclheohc) and attach its exported report. The skill works without the extension. It reads the extension's exported reports, but it can't detect or control the extension.

## Modes

| Mode | Output | Live capture |
|---|---|---|
| `quick` | Metrics + top 3 findings, one cause and fix each (~1.5 KB) | 1 cold run, or one browser tab |
| `standard` (default) | All ranked findings with evidence, likely causes, top CPU frames, 3 fixes (~3–5 KB) | 1 cold run |
| `deep` | Every detected issue, full evidence, 10 CPU frames, timing markers, network detail, memory, trace features | 3 cold runs, medians, per-finding recurrence |

Reports from every path share one layout: a performance overview with ratings, performance signals, an issues breakdown, tagged findings (evidence, suspected cause, fix) and limitations.

### Visual reports

When the host can display one, the skill also produces a visual report without being asked:
- **Claude Code:** an HTML file from `investigate.js --html pi-report.html`.
- **Claude Chat:** an HTML artifact built from `references/report.html` and the browser scan's `"data"` output.

What the visual report shows depends on the mode:
- **Quick:** metric cards, ratings and the top 3 findings.
- **Standard:** adds resource, API response-time and severity charts.
- **Deep:** adds the network waterfall, CPU/script-time and memory charts, and a run comparison.

Charts use only measured data, and a chart the source can't support shows "Not available". If the host can't display visuals, you get the Markdown report instead.

## Install in Claude Code

Node.js 18+ is required for analysis (tested on 22). Live capture also needs Node.js 22+ and a local Chrome or Chromium.

### Plugin marketplace from GitHub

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

### Single project, no plugin

Copy the whole folder so the analyzer stays next to `SKILL.md`:

```sh
git clone https://github.com/masoud-naji/performance-investigator-skill .claude/skills/performance-investigator
```

## GitHub Copilot (VS Code agent skills)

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

In ordinary Claude Chat with Claude in Chrome, the scan needs no Node.js, MCP server or API key. The skill opens one tab, navigates once, runs `references/browser-metrics.js` in a single JavaScript call, prints the report and closes the tab. The script reads the page's own Performance API buffers and builds the report itself, so the findings are computed by the script, not written by the model. It reports:

- TTFB, FCP, LCP, CLS, DOMContentLoaded and load, rated against web.dev thresholds.
- Long tasks and long animation frames: longest task, blocking time after FCP, top scripts with first-/third-party attribution.
- Requests by type, JS/CSS/image/font sizes, slow API calls with server wait vs total time, render-blocking resources, protocol, cache and service-worker indicators, DOM size and JS heap.
- Findings tagged by severity, `Measured`/`Suspected`, category and party.

The scan has these limits:
- The data comes from the Performance API in one tab, not from a trace.
- If the tab is in the background, paint metrics are unreliable. They are shown but not rated.
- Cross-origin resources sent without a `Timing-Allow-Origin` header hide their size and server timing.
- The scan doesn't clear the cache, so repeat visits are flagged as likely warm-cache results.

## Limits

- Lab data from your machine. It is not field (CrUX) data, and INP is not measured.
- Findings are only as complete as the trace: no CPU profile means no function-level attribution, and no reload means no load, FCP or LCP. The output lists what is missing.
- Imported reports are presented as exported. They are not re-derived from raw events.
- Heap growth alone is not reported as a leak.

## Privacy

Where your data goes depends on how you run the skill:

- **Local analysis (Claude Code or the command line):** the analyzer runs on your machine. Raw traces, captured traces and heap snapshots stay on disk; the skill does not upload them anywhere. When Claude runs the analyzer, Claude reads its text summary, so that summary is sent to Claude as part of the conversation. If you run the command line yourself, nothing is sent to Claude.
- **Files you attach in Claude Chat:** attaching a trace or report uploads it to Claude like any other chat attachment, under your Claude account's data settings. The skill itself sends it nowhere else.
- **Browser scans:** the script runs inside the page in your browser and returns only its report to the chat. It reads data the page already exposes and does not bypass browser security restrictions.

In every output and exported report, sensitive URL parameters (tokens, keys, session IDs) and credentials embedded in URLs are redacted. Review reports before sharing them.

## Development

```sh
npm test            # fixture tests; the browser-scan test also runs when local Chrome and Node 22+ are present
npm run test:live   # also captures the fixture site with local Chrome
```

## License

MIT; see `LICENSE`. Third-party notices are in `THIRD_PARTY_NOTICES.md`.
