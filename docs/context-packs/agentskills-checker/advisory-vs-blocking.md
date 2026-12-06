---
title: Keep wording rules advisory
applies_when:
  - Adding or modifying rules in src/server/check/
  - Changing check severity in src/server/check/core/report.ts
tags: [checker, severity, ux]
---

# Keep wording rules advisory

Block delivery only on objective breaks (won't load, stale bundle, broken links, leaked private URLs, hard-coded home paths, version mismatch). Keep subjective wording, sentence length, README opening style, and machinery-word heuristics as advisories.

## How to check

Run `npx vitest run tests/check.test.ts` and confirm the `"trustworthy blocking vs warning checks"` suite passes.

## Evidence

`tests/check.test.ts` (`trustworthy blocking vs warning checks`) enforces that wording and phrasing checks warn without blocking delivery.
