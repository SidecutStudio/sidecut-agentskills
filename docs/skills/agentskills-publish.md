# Publish

## What it does

Releases a new version of your plugin to its marketplace, with the version, CHANGELOG and both host listings in step. It proves the release arrived before calling it done.

## When to reach for it

- "ship the notes plugin"
- "release 1.2.0 of my plugin"
- "my plugin still doesn't show up in codex"

Not for checking a plugin is ready to ship: that's `agentskills-review`.

## It's working if

- It confirms the tag, ZIP and checksum on GitHub instead of assuming the merge released them.
- A plugin that signs in is signed in through each host before release, or the host left unproven is named.
- A new session shows the plugin at the new version.
