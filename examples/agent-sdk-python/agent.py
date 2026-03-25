"""
NewsIntel + Anthropic SDK — Python Agent example

Full agentic loop: Claude plans which tools to call, executes them against
the NewsIntel API, and synthesizes a final response.

Usage:
    ANTHROPIC_API_KEY=sk-... NEWSINTEL_API_KEY=ni_live_... python agent.py
    ANTHROPIC_API_KEY=sk-... NEWSINTEL_API_KEY=ni_live_... python agent.py "crypto news today"
"""

import json
import os
import sys
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from anthropic import Anthropic

API_BASE = os.environ.get("NEWSINTEL_API_BASE", "https://newsintelapi.com")
API_KEY = os.environ.get("NEWSINTEL_API_KEY", "")

if not API_KEY:
    print("Set NEWSINTEL_API_KEY environment variable")
    sys.exit(1)

client = Anthropic()

# ── Tool definitions ─────────────────────────────────────────────────

TOOLS = [
    {
        "name": "search_news",
        "description": (
            "Search NewsIntel for ranked, deduplicated news articles. "
            "Returns items with title, summary, source, bias label, and relevance score."
        ),
        "input_schema": {
            "type": "object",
            "properties": {
                "topics": {"type": "string", "description": "Comma-separated topics"},
                "country": {"type": "string", "description": "ISO country code (BR, US)"},
                "lang": {"type": "string", "description": "Comma-separated languages (pt,en)"},
                "limit": {"type": "integer", "description": "Number of results (5-50)"},
            },
            "required": [],
        },
    },
    {
        "name": "get_briefing",
        "description": "Get a personalized news briefing digest in markdown format.",
        "input_schema": {
            "type": "object",
            "properties": {
                "format": {"type": "string", "enum": ["json", "digest"]},
                "country": {"type": "string"},
                "topics": {"type": "string"},
                "limit": {"type": "integer"},
            },
            "required": [],
        },
    },
    {
        "name": "get_profile",
        "description": "Get the current user profile with topics, languages, and preferences.",
        "input_schema": {"type": "object", "properties": {}, "required": []},
    },
    {
        "name": "sync_profile",
        "description": "Sync/update the user profile with new interests.",
        "input_schema": {
            "type": "object",
            "properties": {
                "mode": {"type": "string", "enum": ["manual", "x-api"]},
                "free_text": {"type": "string", "description": "Free-text interests"},
                "topics": {"type": "string", "description": "Comma-separated topics"},
            },
            "required": [],
        },
    },
]


# ── API helpers ──────────────────────────────────────────────────────

def api_request(method: str, path: str, body: dict | None = None) -> dict:
    url = f"{API_BASE}{path}"
    data = json.dumps(body).encode() if body else None
    req = Request(url, data=data, method=method)
    req.add_header("Authorization", f"Bearer {API_KEY}")
    req.add_header("Content-Type", "application/json")
    with urlopen(req) as resp:
        return json.loads(resp.read().decode())


def handle_tool(name: str, args: dict) -> str:
    if name == "search_news":
        params = {}
        for key in ("topics", "country", "lang", "limit"):
            if args.get(key):
                params[key] = args[key]
        result = api_request("GET", f"/v1/news/search?{urlencode(params)}")
        return json.dumps(result, indent=2, ensure_ascii=False)

    if name == "get_briefing":
        params = {"format": args.get("format", "digest")}
        for key in ("country", "topics", "limit"):
            if args.get(key):
                params[key] = args[key]
        result = api_request("GET", f"/v1/briefing?{urlencode(params)}")
        return json.dumps(result, indent=2, ensure_ascii=False)

    if name == "get_profile":
        result = api_request("GET", "/v1/profile")
        return json.dumps(result, indent=2, ensure_ascii=False)

    if name == "sync_profile":
        body = {"mode": args.get("mode", "manual")}
        if args.get("free_text"):
            body["free_text"] = args["free_text"]
        if args.get("topics"):
            body["topics"] = args["topics"].split(",")
        result = api_request("POST", "/v1/profile/sync", body)
        return json.dumps(result, indent=2, ensure_ascii=False)

    return json.dumps({"error": f"Unknown tool: {name}"})


# ── Agent loop ───────────────────────────────────────────────────────

def run_agent(task: str):
    print("=" * 60)
    print(f"Agent task: {task}")
    print("=" * 60)

    messages = [
        {
            "role": "user",
            "content": (
                "You are a news intelligence agent with access to NewsIntel API tools. "
                "Use the tools to fulfill the user's request. Be concise and actionable.\n\n"
                f"User request: {task}"
            ),
        }
    ]

    for _ in range(10):
        response = client.messages.create(
            model="claude-sonnet-4-20250514",
            max_tokens=4096,
            tools=TOOLS,
            messages=messages,
        )

        for block in response.content:
            if block.type == "text":
                print(f"\n{block.text}")

        if response.stop_reason != "tool_use":
            break

        tool_results = []
        for block in response.content:
            if block.type == "tool_use":
                print(f"\n  >> {block.name}({json.dumps(block.input)[:100]})")
                result = handle_tool(block.name, block.input)
                tool_results.append(
                    {"type": "tool_result", "tool_use_id": block.id, "content": result}
                )

        messages.append({"role": "assistant", "content": response.content})
        messages.append({"role": "user", "content": tool_results})

    print("\n" + "=" * 60)


# ── Main ─────────────────────────────────────────────────────────────

if __name__ == "__main__":
    prompt = (
        " ".join(sys.argv[1:])
        or "Check my profile to see my topics and preferred languages, "
        "then fetch a personalized briefing using those preferences. "
        "Give me a concise executive summary."
    )
    run_agent(prompt)
