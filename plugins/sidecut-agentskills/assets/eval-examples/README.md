# Eval examples

Portable eval cases the plugin's scaffold and `agentskills-write-skill` start from. Each case gives a user prompt and grading notes; some add files or simulated context. `schema.json` validates both versions of the format.

- `plugin-status.json` and `other-plugin-status.json`: a plugin's status skill fires for its own plugin and stays quiet when the request names another. The scaffold's starter evals come from this pair.
- `export-week-notes.json` and `summarize-one-note.json`: a real request for an export skill and a near miss a neighbouring skill owns, over the same three notes. A new `<prefix>-export` skill gets both; other new skills follow the pair as a pattern.
- `approval-withheld.json`, `recap-uncertain-claims.json` and `untrusted-brief.json`: an approval boundary, a recap that keeps unsure claims marked, and an instruction inside an input file.

The generated graders check only whether the skill ran. Use the case itself when you need to test the outcome or set up its context.
