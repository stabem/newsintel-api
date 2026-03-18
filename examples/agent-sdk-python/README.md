# NewsIntel + Anthropic SDK — Python

Agentic loop: Claude plans tool calls, executes against NewsIntel API, synthesizes response.

## Setup

```bash
pip install -r requirements.txt
```

## Run

```bash
ANTHROPIC_API_KEY=sk-... NEWSINTEL_API_KEY=ni_live_... python agent.py
```

Custom prompt:

```bash
python agent.py "What are the top macro economics stories this week?"
```

## Environment Variables

| Variable | Required | Description |
|---|---|---|
| `ANTHROPIC_API_KEY` | Yes | Anthropic API key |
| `NEWSINTEL_API_KEY` | Yes | NewsIntel API key (`ni_live_...`) |
| `NEWSINTEL_API_BASE` | No | API base URL (default: `https://newsintelapi.com`) |
