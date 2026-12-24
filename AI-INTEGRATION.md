# AI Integration Onboarding

1. Install Node.js and Chrome.
2. Install the skill into a supported coding-agent workspace.
3. Start Chrome DevTools MCP with a fresh isolated session.
4. Disable usage statistics and CrUX.
5. Ask the agent to capture a trace and save it outside source control.
6. Run the local analyzer:
   `node ./analyzer/report-adapter.js trace.json --out report.json`
7. Review evidence, missing-data limits, and redactions before sharing.

Do not send raw traces or heap snapshots to an external AI service unless the user explicitly enables an approved integration.
