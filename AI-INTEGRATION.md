# AI Integration Onboarding

## Claude on the web

Install the GitHub marketplace from **Claude → Customize → Plugins → Add → Add marketplace** using `masoud-naji/performance-investigator-skill`, then install **Performance Investigator**.

In Chat, attach a Chrome trace and invoke the skill. Claude Chat may read the supplied attachment, but the plugin does not grant local shell, Node.js, or Chromium access. The skill must disclose when it cannot run the deterministic adapter or capture a live trace. For deterministic analysis, run the local workflow below and attach only the sanitized report you intend to share.

## Local capture and analysis

1. Install Node.js and Chrome.
2. Install the skill into a supported coding-agent workspace.
3. Start Chrome DevTools MCP with a fresh isolated session.
4. Disable usage statistics and CrUX.
5. Capture only an explicitly authorized target and save the raw trace locally, outside source control.
6. Run the bundled analyzer: `node ./analyzer/report-adapter.js trace.json --out report.json`.
7. Review evidence, missing-data limits, and redactions before sharing.

Do not send raw traces or heap snapshots to an external AI service unless the user explicitly enables an approved integration.
