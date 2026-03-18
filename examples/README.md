# Examples

Integration examples for building AI applications with NewsIntel.

## Anthropic SDK

| Example | Language | Pattern | Description |
|---------|----------|---------|-------------|
| [`agent-sdk-typescript/agent.ts`](./agent-sdk-typescript/agent.ts) | TypeScript | Agentic loop | Claude plans, calls tools, synthesizes response |
| [`agent-sdk-typescript/tool-use.ts`](./agent-sdk-typescript/tool-use.ts) | TypeScript | Tool calling | Simple function calling with Anthropic SDK |
| [`agent-sdk-python/agent.py`](./agent-sdk-python/agent.py) | Python | Agentic loop | Same as TS agent, in Python |

## MCP Server

For MCP integration (Claude Desktop, Cursor, Windsurf), see [`integrations/newsintel-mcp/`](../integrations/newsintel-mcp/).

## Quick Run

```bash
# TypeScript agent
cd agent-sdk-typescript && npm install
ANTHROPIC_API_KEY=sk-... NEWSINTEL_API_KEY=ni_live_... npx tsx agent.ts

# Python agent
cd agent-sdk-python && pip install -r requirements.txt
ANTHROPIC_API_KEY=sk-... NEWSINTEL_API_KEY=ni_live_... python agent.py

# Custom prompt
npx tsx agent.ts "Brief me on AI news this week"
python agent.py "What are the top macro economics stories?"
```

## Environment Variables

| Variable | Required | Description |
|----------|----------|-------------|
| `ANTHROPIC_API_KEY` | Yes | Anthropic API key |
| `NEWSINTEL_API_KEY` | Yes | NewsIntel API key (`ni_live_...`) |
| `NEWSINTEL_API_BASE` | No | API URL (default: `https://newsintelapi.com`) |
