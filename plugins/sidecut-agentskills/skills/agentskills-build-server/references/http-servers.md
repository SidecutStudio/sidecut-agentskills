# HTTP servers

Read this when a plugin needs a new MCP server that speaks Streamable HTTP, on this machine or deployed, or new tools on one its own repo owns. The server is an app of its own; the plugin only carries its URL.

## Pick the placement

Pick the smallest one that serves who uses the server:

| Placement | Who reaches it | Who keeps it running | Fits |
| --- | --- | --- | --- |
| Stdio, bundled | The host that started it | The host, per session | Tools that read or change the user's machine: files, Git, `gh`, local apps, the open project |
| Localhost HTTP | Apps on this machine (Claude Code, Codex, Antigravity) | The user, or a launch agent | One process several hosts share, a warm cache or state kept between sessions, or a server you're building before it's deployed |
| Public hosted | Every host, cloud connectors in claude.ai and ChatGPT, and other people | The deploy | Shared data, docs or a web API anyone but the user needs, or a fix that should reach everyone with no plugin release |

A URL in `.mcp.json` starts nothing. A localhost server the user forgot to start makes every tool fail, so its README says how to start it and the status skill says so when it doesn't answer. A plugin can carry several servers under different keys, such as stdio for machine work and HTTP for shared data.

## The transport

Streamable HTTP at MCP revision [2026-07-28](https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http):

- One endpoint path, `/mcp`, that takes POST. Each JSON-RPC message is its own POST.
- A request is answered with one JSON body, or an SSE stream for that request alone when the tool sends progress first. SSE replies carry `X-Accel-Buffering: no`.
- No sessions and no GET stream: ignore `Mcp-Session-Id`, and answer GET and DELETE with 405 and `Allow: POST`.
- A tool that needs input from the user or the model returns an input request in its result, and the client calls again with the answer. Servers never send their own requests.
- Check `Origin` on every request and answer a foreign one with 403. Hosts such as Claude Code and Codex send none.
- `MCP-Protocol-Version`, `Mcp-Method` and `Mcp-Name` must match the body; a mismatch is 400 with JSON-RPC error `-32020`.
- Never the HTTP+SSE transport from 2024-11-05, which is deprecated.

`createMcpHandler` from `@modelcontextprotocol/server` does the protocol part: it builds a fresh server per request from one factory, serves 2026-07-28 and still answers 2025-era clients without sessions. It does no Origin or token checks, so put those in front of it.

## Build it

1. Start the app from Home's `mcp-server` starter with `create_project`: TanStack Start on Bun, the endpoint as the server route `src/routes/mcp.ts`. It runs on `127.0.0.1` with `bun run start` on its own port from Home's `local-services` recipe, and Nitro builds it for Vercel when it's deployed. It goes in its own repo, or in an `app/` folder of the plugin repo listed under `sidecut.keep` with its reason.
2. Design each tool with [tool-design.md](tool-design.md), the same as for a local one. Register it in the factory in `src/mcp/server.ts`, with an output schema and all four hints. A tool that calls another web service sets `openWorldHint: true`.
3. Give the server a `get_status` tool that returns its name and version, so the plugin's `<key>-status` skill works unchanged.
4. Keep only what a request needs. A short in-memory cache of fetched pages is fine; a copy of upstream docs or data committed to the repo is the drift a hosted server is meant to avoid.
5. Read secrets from the host's environment, never from the repo. A server that acts for a user signs them in with OAuth through the host; the [Claude connector authentication guide](https://claude.com/docs/connectors/building/authentication) lists the clients to accept.

## Test it

- The app's tests start the built server with Bun on `127.0.0.1` and drive `/mcp` with `@modelcontextprotocol/client` over Streamable HTTP: list the tools, call each one and check its structured result.
- Raw `fetch` checks prove 405 on GET and DELETE, 403 on a foreign Origin and 400 with `-32020` on a header that disagrees with the body.
- A tool that reads a live upstream gets a test behind an environment flag, run by a scheduled CI job, so a change upstream shows as a red job instead of a wrong answer.

## Connect the plugin

1. Put the URL in the plugin: `"type": "http"` and `"url"` under the same key in `.mcp.json` and `mcp.json`, `http://127.0.0.1:<port>/mcp` on this machine or the deployed https URL. A new plugin gets this from `scaffold_plugin` with `hostedUrl`. Moving from localhost to public later is a new URL and a plugin release, nothing else.
2. A plugin with no local server has no `src/server/` and no bundle; `npm run build` then builds only subagent profiles.
3. Check each host as step 3 of the skill says: `claude --plugin-dir plugins/<plugin-id>` and `/mcp`, then an isolated Codex profile, each ending in a tool call that works.
