# SmokySignal MCP server

`https://www.smokysignal.app/mcp` is a public, read-only
[Model Context Protocol](https://modelcontextprotocol.io) server. AI
assistants can use it to answer "is Smokey up" and "what flew over me"
questions from live and historical data, and link back to the page.

- Transport: Streamable HTTP, stateless (`mcp-handler` 2.x on
  `@modelcontextprotocol/server` 2.x). Route: `app/mcp/route.ts`.
- No auth, no writes, no sessions. Rate limited per IP: 30 requests a
  minute (`mcp` bucket in `lib/rate-limit.ts`).
- Tools (`lib/mcp/tools.ts`, tests in `lib/mcp/tools.test.ts`):

| Tool | Input | Answers |
| --- | --- | --- |
| `status` | none | Up, down or unknown, how many, last read time. Links `/`. |
| `aircraft` | `airborne_only` (default true) | Name, tail, mission, operator, nearest town, altitude. Links `/plane/<tail>`. Never coordinates. |
| `what_flew_over` | `lat`, `lon`, `when` (ISO 8601 with zone, default now), `window_min` 15/30/60, `radius_mi` 3/5/10 | Same read as `/seen`: closest approach, direction, time, whether it was circling. Links the flight and the `/seen` page. |

`what_flew_over` takes a rider's point. It is rounded to 2 decimals
(about 1 km) before use, read once, and never logged or stored, exactly
as `/api/seen`.

## Add it to a client

Claude (desktop or claude.ai): Settings, Connectors, Add custom connector,
URL `https://www.smokysignal.app/mcp`.

Claude Code:

```sh
claude mcp add --transport http smokysignal https://www.smokysignal.app/mcp
```

Any client that takes a JSON config:

```json
{
  "mcpServers": {
    "smokysignal": { "type": "http", "url": "https://www.smokysignal.app/mcp" }
  }
}
```

## Check it by hand

```sh
curl -s https://www.smokysignal.app/mcp \
  -H 'content-type: application/json' -H 'accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"status","arguments":{}}}'
```

Or the MCP Inspector: `npx @modelcontextprotocol/inspector`, transport
Streamable HTTP, the URL above.
