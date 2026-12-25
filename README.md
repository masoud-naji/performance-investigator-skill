# Performance Investigator Skill

A standalone, local-first skill for Chrome trace capture and deterministic report analysis.

## Claude on the web

1. Open [Claude Plugins](https://claude.ai/customize/plugins).
2. Select **Add → Add marketplace** and enter `masoud-naji/performance-investigator-skill`.
3. Install **Performance Investigator** from the marketplace.
4. In a regular Chat, select the skill from the **+** menu or try `/performance-investigator:performance-investigator`, then attach a Chrome trace and ask:

   ```text
   Analyze the attached Chrome trace with Performance Investigator. Use only data you can actually read, state whether the bundled analyzer ran, and report missing-data limits.
   ```

The plugin supports skills in Claude.ai Chat, but Chat does not automatically provide local Node.js, Chromium, or the plugin's files as an executable filesystem. The skill checks for those capabilities and reports when live capture or deterministic analyzer execution is unavailable. For deterministic results, run the bundled analyzer locally and attach its sanitized report. Live Quick Scan is attempted only if the current Claude surface explicitly supplies Chromium and network access.

## Copilot

Copy `SKILL.md` and the `analyzer` directory into a target workspace.

PowerShell:

```sh
New-Item -ItemType Directory -Force C:\path\to\target-workspace\.github\skills\performance-investigator, C:\path\to\target-workspace\analyzer
Copy-Item C:\path\to\performance-investigator-skill\SKILL.md C:\path\to\target-workspace\.github\skills\performance-investigator\SKILL.md
Copy-Item C:\path\to\performance-investigator-skill\analyzer\report-adapter.js C:\path\to\target-workspace\analyzer\report-adapter.js
```

macOS/Linux:

```sh
mkdir -p /path/to/target-workspace/.github/skills/performance-investigator
mkdir -p /path/to/target-workspace/analyzer
cp /path/to/performance-investigator-skill/SKILL.md /path/to/target-workspace/.github/skills/performance-investigator/SKILL.md
cp /path/to/performance-investigator-skill/analyzer/report-adapter.js /path/to/target-workspace/analyzer/report-adapter.js
```

## Claude Code

PowerShell:

```sh
New-Item -ItemType Directory -Force C:\path\to\target-workspace\.claude\skills\performance-investigator, C:\path\to\target-workspace\analyzer
Copy-Item C:\path\to\performance-investigator-skill\SKILL.md C:\path\to\target-workspace\.claude\skills\performance-investigator\SKILL.md
Copy-Item C:\path\to\performance-investigator-skill\analyzer\report-adapter.js C:\path\to\target-workspace\analyzer\report-adapter.js
```

macOS/Linux:

```sh
mkdir -p /path/to/target-workspace/.claude/skills/performance-investigator
mkdir -p /path/to/target-workspace/analyzer
cp /path/to/performance-investigator-skill/SKILL.md /path/to/target-workspace/.claude/skills/performance-investigator/SKILL.md
cp /path/to/performance-investigator-skill/analyzer/report-adapter.js /path/to/target-workspace/analyzer/report-adapter.js
```

## Analyze

```sh
node ./analyzer/report-adapter.js trace.json --out report.json
```

Sample invocation:

```text
Capture a performance trace for https://example.com and analyze it locally.
Save the raw trace as trace.json, run the bundled analyzer, and summarize only the evidence and missing-data limits.
```

JSON and `.json.gz` traces are supported. The output is sanitized compact evidence plus an optional importable report.

## Privacy

Raw traces and heap snapshots stay local. The analyzer redacts sensitive URL parameters in report text. Review exports before sharing.

## License

See `THIRD_PARTY_NOTICES.md`. The Chrome DevTools MCP package declares BSD-3-Clause upstream licensing.
