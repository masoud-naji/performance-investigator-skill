---
name: performance-investigator
description: Analyze an uploaded Chrome performance trace or run a bounded live Quick Scan when this Claude surface explicitly provides Chromium and network tools. Use the bundled deterministic analyzer only when local code execution can access it.
---

# Performance Investigator

Use only capabilities actually available in the current Claude surface. Keep evidence-based observations separate from hypotheses, report missing data, and never claim that a tool or analyzer ran unless it did.

## Uploaded traces

When the user attaches a Chrome trace, use the attachment as the authorized input for this conversation. First determine whether the full file is readable and whether this runtime provides local Node.js execution with access to both the attachment and the bundled `analyzer/report-adapter.js`.

- If both are available, run the bundled analyzer on the attachment and report its compact evidence and limitations.
- If the analyzer cannot run but the attachment is readable, provide only a clearly labeled, bounded review of the trace data actually exposed to you. Do not present it as exhaustive or deterministic analysis.
- If the attachment is truncated, unreadable, or too large to inspect reliably, say so and ask the user to run the analyzer locally and attach its sanitized report. Do not infer omitted events or metrics.

The plugin's files are not a local filesystem or a Node.js runtime in Claude.ai Chat. Never imply that the bundled analyzer ran there unless the current surface explicitly provides execution and the run succeeds. Do not send an uploaded trace to another service.

## Bounded live Quick Scan

Only attempt a live scan if this Claude surface explicitly provides both a Chromium-capable browser tool and network access to the requested site. Obtain the user's authorization for the target URL. Use one page-load Quick Scan, with no interaction or source changes, and honor the browser tool's stated time and navigation limits.

If either capability is absent, do not substitute web search, a remote service, local MCP, or an assumed browser. Tell the user that live capture is unavailable in this Chat and offer the uploaded-trace workflow instead. Never claim CDP metrics or a trace capture without actual trace evidence.

## Local capture and deterministic analysis

```sh
npm exec --yes --package=chrome-devtools-mcp@1.17.0 -- chrome-devtools start --sessionId <uuid> --isolated --no-usage-statistics --no-performance-crux --filesystemRoot "<workspace-root>"
node ./analyzer/report-adapter.js <trace.json|trace.json.gz> --out <report.json> --scenario page-load
```

These commands require a local shell, Node.js, and Chrome DevTools MCP; Claude.ai Chat does not provide them just because this plugin is installed. Keep raw traces and reports local, review sanitized reports before sharing, and do not enable external analytics.

## Memory

For optional deep analysis in a local runtime, use the official Chrome DevTools MCP memory tools when available. Keep heap snapshots local and close loaded snapshots after use. Heap growth alone is not proof of a leak; require repeated equivalent cycles and post-major-GC retention evidence before reporting suspected retention.
