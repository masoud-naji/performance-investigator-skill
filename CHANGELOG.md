# Changelog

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
