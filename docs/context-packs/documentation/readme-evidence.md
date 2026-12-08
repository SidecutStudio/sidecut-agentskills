---
title: Keep README claims and artwork tied to shipped behaviour
applies_when:
  - README.md
  - usage.md
  - context.md
  - cover-light.png or cover-dark.png
tags: [readme]
---

# Keep README claims and artwork tied to shipped behaviour

Use the current manifests, skill definitions, CLI help and tests for public capabilities. Keep public text readable without graphics. Describe local and network effects separately and label examples as examples, not test evidence. Do not claim live host verification without a recorded run.

Keep the root and installed README identical. The light and dark artwork uses the Builder palette from Sidecut's design system; use descriptive alt text and a light fallback. Review both exports at GitHub README width. Do not add personal paths, private references or transient export URLs.

## How to check

Run the repository's check command, inspect both image exports and check installation instructions against the manifests. Run Solo's docs check and confirm the documentation context pack matches a README change. Bump the plugin version and changelog when the installed README or its assets change.

## Evidence

The current README, package manifests, and release rules in AGENTS.md.
