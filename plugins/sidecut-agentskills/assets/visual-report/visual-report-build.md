# Build a visual report

Read this only when [visual-reports.md](../../references/visual-reports.md) says the result is an HTML report, from the loaded plugin's `assets/visual-report/` folder. The sibling `visual-report.html` and `visual-report.css` provide an adaptable layout and tokens. Bundled Latin Geist fonts keep typography available offline.

## Build the report

1. Lead with the answer or recommendation and its reason. For blind bakeoffs, lead with the brief and ranking instructions without revealing a favorite.
2. Choose a composition from the Match the material table in [visual-reports.md](../../references/visual-reports.md). Adapt the example's sections to the material; don't keep its instructional copy or illustrative drafts.
3. Use real screenshots, crops, diagrams or data where available. Caption observed screens, proposed designs and illustrative examples accurately.
4. Put useful material above the fold: the decision, a readable comparison or the most important finding. Avoid a cover screen with no work visible.
5. Keep each claim near its source. Preserve versions, observation dates, units, sample counts, uncertainty and untested states when relevant.
6. Keep implementation details in native disclosures. Leave decisions, severity, blockers and essential limitations visible.
7. Save a standalone HTML file in the host's artifact folder or a task-owned output folder. For read-only work, save artifacts outside the reviewed repository and leave its files unchanged.
8. Inline the stylesheet and embed required images. Embed the bundled Geist fonts as data URLs and preserve their accompanying license notices in the HTML source.
9. Make the report useful without scripts, storage or network access. Add interaction only when it helps compare, inspect or understand the material.
10. Render the saved file before sharing it. Check narrow, tablet and desktop layouts, both themes, keyboard focus, zoom and print output.
11. Check every interaction, source link and image. Reload the file to check that required content survives; avoid relying on browser storage.
12. Show the report where the user already is, with a short chat answer. In Claude Code, publish it with the Artifact tool or open it in the desktop app's built-in browser; in Codex, open it in the in-app browser; in Gemini/Antigravity, save it in the artifact directory and share its clickable file link or open it in a browser view. Keep private data, such as usage, in the local browser view unless the user asks to share it. Never hand over a file the user has to download and open. With no view at all, give the path and name that gap.

## Use the shared design

The packaged stylesheet, `visual-report.css`, holds the report's role tokens. It needs no source checkout or other installed plugin.

When updating the stylesheet, keep its role names and light/dark pairs; don't invent a separate report palette.

Use warm paper, ink, restrained orange, fine rules and generous space. Geist is the main face; Geist Mono labels sources and metadata.

Use orange for an accent or focus, not paragraphs or tiny low-contrast labels. Use accent ink for text and inverse ink for primary actions.

Use a strong heading, a readable lede and varied sections. Cards need meaningful grouping; don't turn every paragraph into a tile.

Avoid gradients, glows, ornamental charts, stock dashboard chrome and giant empty hero areas. Let screenshots and diagrams occupy meaningful space.

Keep the report frame in the packaged design. Preserve the reviewed product's own tokens, voice and original screenshots inside it.

Support device theme preference and reduced motion. Give images useful alternative text, tables headers and controls visible keyboard focus.

For print, keep required content visible, including disclosure contents. Ensure long labels wrap and only wide tables scroll horizontally.

## Use the shared voice

Lead with what someone can decide or do. Be direct, human and quietly confident. Let specific work earn the conclusion.

Write descriptive headings and short sentences. Explain technical terms when the reader needs them. Buttons name what happens.

Don't add slogans, hype, stock phrases, fragment pairs or a studio "we". Don't impersonate the user or invent quotes.

State a necessary limitation once beside the affected claim. Don't bury it in fine print or stack disclaimers at the bottom.

## Verify the result

A finished report has readable visuals, working links, honest claims and a clear next action. A page existing on disk isn't a visual check.

Use the owning skill's method to validate the underlying work. A beautiful report doesn't replace research, functional checks or design observation.
