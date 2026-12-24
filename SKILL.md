---
name: performance-investigator
description: Capture and analyze Chrome performance traces with Chrome DevTools MCP and a local deterministic report adapter.
---

# Performance Investigator

Use the official Chrome DevTools MCP/CLI for an explicitly authorized local browser capture. Analyze the result with the local analyzer bundle. Keep traces and reports on the user's machine.

## Capture

```sh
npm exec --yes --package=chrome-devtools-mcp@1.17.0 -- chrome-devtools start --sessionId <uuid> --isolated --no-usage-statistics --no-performance-crux --filesystemRoot "<workspace-root>"
```

Do not target unrelated profiles or enable external analytics. Save raw traces locally.

## Analyze

```sh
node ./analyzer/report-adapter.js <trace.json|trace.json.gz> --out <report.json> --scenario page-load
```

Use the compact JSON summary for evidence. Preserve the distinction between observed evidence and hypotheses. Never claim a leak from heap growth alone.

## Memory

For deep optional analysis, start MCP with `--memoryDebugging` and use its heap snapshot summary, comparison, detached-DOM, retaining-path, and snapshot cleanup tools. Keep `.heapsnapshot` files local and close loaded snapshots after use.
