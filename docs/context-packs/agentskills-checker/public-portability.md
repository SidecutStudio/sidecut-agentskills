---
title: Keep public templates portable
applies_when:
  - Editing src/server/scaffold.ts, src/server/sidecut-profile.ts, or plugins/sidecut-agentskills/
  - Adding examples or links to shipped skills and references
tags: [portability, public-repo]
---

# Keep public templates portable

Sidecut Agentskills is a public repository. Keep owner-specific defaults isolated in `src/server/sidecut-profile.ts` so generic scaffolds work for any GitHub owner, and never add private repository links, private hostnames, or local machine paths to shipped skills or templates.

## How to check

Run `npm run style` and `npx vitest run tests/check.test.ts` to verify no `LEAK_LINK` or machine-path findings are introduced.

## Evidence

`README.md` (`## Settings`) and `tests/check.test.ts` (`links to private repos and private sites block in shipped or public files`).
