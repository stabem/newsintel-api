# Integrations

Official integrations for connecting NewsIntel to AI platforms and tools.

## Available Integrations

| Integration | Type | Description |
|-------------|------|-------------|
| [`newsintel-mcp/`](./newsintel-mcp/) | MCP Server | Model Context Protocol server for Claude Desktop, Cursor, Windsurf |

## Quick Setup

### MCP Server (recommended for AI agents)

```bash
npx @stabem/newsintel-mcp auth    # Get your API key
npx @stabem/newsintel-mcp         # Start server
```

See [`newsintel-mcp/README.md`](./newsintel-mcp/README.md) for Claude Desktop, Cursor, and Windsurf config examples.

## SDK Examples

For building custom integrations with the Anthropic SDK, see [`examples/`](../examples/).

## Building New Integrations

NewsIntel exposes a standard REST API with OpenAPI schema at `GET /openapi.json`. Any HTTP client can integrate — the MCP server is just a thin proxy.

Key endpoints for integrations:
- `POST /oauth/x/start` + `GET /oauth/x/poll` — programmatic auth flow
- `GET /v1/news/search` — ranked news with filters
- `GET /v1/briefing` — personalized briefing digest
- `GET /v1/profile` — user profile and preferences
- `POST /v1/profile/sync` — update personalization
