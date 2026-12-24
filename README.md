# Performance Investigator Skill

A standalone, local-first skill for Chrome trace capture and deterministic report analysis.

## Copilot

Copy `SKILL.md` and the `analyzer` directory into a target workspace.

PowerShell:

```sh
New-Item -ItemType Directory -Force .github/skills/performance-investigator, analyzer
Copy-Item .\SKILL.md .github/skills/performance-investigator/SKILL.md
Copy-Item .\analyzer\report-adapter.js analyzer/report-adapter.js
```

macOS/Linux:

```sh
mkdir -p .github/skills/performance-investigator analyzer
cp SKILL.md .github/skills/performance-investigator/SKILL.md
cp analyzer/report-adapter.js analyzer/report-adapter.js
```

## Claude Code

PowerShell:

```sh
New-Item -ItemType Directory -Force .claude/skills/performance-investigator, analyzer
Copy-Item .\SKILL.md .claude/skills/performance-investigator/SKILL.md
Copy-Item .\analyzer\report-adapter.js analyzer/report-adapter.js
```

macOS/Linux:

```sh
mkdir -p .claude/skills/performance-investigator analyzer
cp SKILL.md .claude/skills/performance-investigator/SKILL.md
cp analyzer/report-adapter.js analyzer/report-adapter.js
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
