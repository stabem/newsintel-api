# NewsIntel + Anthropic SDK Examples

Two ways to integrate NewsIntel with Claude:

## 1. Tool Use (simple)

Direct function calling with the Anthropic SDK. Claude decides when to call NewsIntel tools.

```bash
ANTHROPIC_API_KEY=sk-... NEWSINTEL_API_KEY=ni_live_... npx tsx tool-use.ts
```

Custom prompt:

```bash
npx tsx tool-use.ts "What are the top crypto news today?"
```

## 2. Agent (autonomous)

Full agentic loop — Claude plans, executes tools, and synthesizes results autonomously.

```bash
ANTHROPIC_API_KEY=sk-... NEWSINTEL_API_KEY=ni_live_... npx tsx agent.ts
```

Custom task:

```bash
npx tsx agent.ts "Sync my profile for macro economics, then brief me on Brazil market news"
```

## Setup

```bash
npm install
```

## Environment Variables

| Variable | Required | Description |
|---|---|---|
| `ANTHROPIC_API_KEY` | Yes | Anthropic API key (`sk-ant-...`) |
| `NEWSINTEL_API_KEY` | Yes | NewsIntel API key (`ni_live_...`) |
| `NEWSINTEL_API_BASE` | No | API base URL (default: `https://newsintelapi.com`) |

## Available Tools

| Tool | Description |
|---|---|
| `search_news` / `newsintel_get_news_briefing` | Search ranked news with filters |
| `get_briefing` | Get markdown digest briefing |
| `get_profile` / `newsintel_get_profile` | View user profile and interests |
| `sync_profile` / `newsintel_sync_profile` | Update interests and personalization |

## How It Works

```
User Prompt
    |
    v
Claude (Anthropic SDK)
    |
    +--> search_news("ai, crypto")  --> NewsIntel API --> ranked articles
    +--> get_profile()              --> NewsIntel API --> user interests
    +--> sync_profile(topics:[...]) --> NewsIntel API --> updated profile
    |
    v
Claude synthesizes final response
```
