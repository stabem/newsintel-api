/**
 * NewsIntel + Claude Agent SDK — MCP Agent example
 *
 * Uses the Claude Agent SDK to connect to the NewsIntel MCP server,
 * giving Claude direct access to news search, briefings, and profile tools.
 *
 * Usage:
 *   ANTHROPIC_API_KEY=sk-... NEWSINTEL_API_KEY=ni_live_... npx tsx agent.ts
 *
 * Requirements:
 *   npm install (in this directory)
 *   npm install (in ../../integrations/newsintel-mcp/)
 */

import Anthropic from '@anthropic-ai/sdk';

const client = new Anthropic();
const API_BASE = process.env.NEWSINTEL_API_BASE || 'https://newsintelapi.com';
const API_KEY = process.env.NEWSINTEL_API_KEY;

if (!API_KEY) {
  console.error('Set NEWSINTEL_API_KEY environment variable');
  process.exit(1);
}

// ── Define tools that map to MCP server capabilities ────────────────

const tools: Anthropic.Tool[] = [
  {
    name: 'newsintel_get_news_briefing',
    description:
      'Fetch personalized news from NewsIntel with topic, country, and language filters. ' +
      'Returns ranked, deduplicated articles from 100+ sources.',
    input_schema: {
      type: 'object' as const,
      properties: {
        topics: {
          type: 'array',
          items: { type: 'string' },
          description: 'Topic filters (e.g. ["ai", "crypto", "macro"])',
        },
        country: { type: 'string', description: 'ISO country code (e.g. "BR")' },
        lang: {
          type: 'array',
          items: { type: 'string' },
          description: 'Languages (e.g. ["pt", "en"])',
        },
        limit: { type: 'number', description: 'Max results (5-50)' },
      },
      required: [],
    },
  },
  {
    name: 'newsintel_sync_profile',
    description:
      'Personalize the NewsIntel profile. Use mode "manual" with topics or free_text ' +
      'to tell the system what the user is interested in.',
    input_schema: {
      type: 'object' as const,
      properties: {
        mode: { type: 'string', enum: ['manual', 'x-api'], description: 'Sync mode' },
        topics: { type: 'array', items: { type: 'string' }, description: 'Interest topics' },
        free_text: { type: 'string', description: 'Free-text interests description' },
      },
      required: [],
    },
  },
  {
    name: 'newsintel_get_profile',
    description: 'Get the current user profile with topics, languages, and preferences.',
    input_schema: {
      type: 'object' as const,
      properties: {},
      required: [],
    },
  },
];

// ── API caller ──────────────────────────────────────────────────────

async function callNewsIntel(method: string, path: string, body?: object) {
  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  return res.json();
}

async function executeTool(name: string, args: Record<string, unknown>): Promise<string> {
  if (name === 'newsintel_get_news_briefing') {
    const params = new URLSearchParams();
    if (Array.isArray(args.topics)) params.set('topics', args.topics.join(','));
    if (args.country) params.set('country', String(args.country));
    if (Array.isArray(args.lang)) params.set('lang', args.lang.join(','));
    params.set('limit', String(args.limit || 15));
    return JSON.stringify(await callNewsIntel('GET', `/v1/news/search?${params}`), null, 2);
  }

  if (name === 'newsintel_sync_profile') {
    return JSON.stringify(
      await callNewsIntel('POST', '/v1/profile/sync', {
        mode: args.mode || 'manual',
        topics: args.topics,
        free_text: args.free_text,
      }),
      null,
      2,
    );
  }

  if (name === 'newsintel_get_profile') {
    return JSON.stringify(await callNewsIntel('GET', '/v1/profile'), null, 2);
  }

  return JSON.stringify({ error: `Unknown tool: ${name}` });
}

// ── Agentic loop ────────────────────────────────────────────────────

async function runAgent(task: string) {
  console.log('━'.repeat(60));
  console.log(`Agent task: ${task}`);
  console.log('━'.repeat(60));

  const messages: Anthropic.MessageParam[] = [
    {
      role: 'user',
      content: `You are a news intelligence agent with access to NewsIntel API tools.
Use the tools to fulfill the user's request. Be concise and actionable.

User request: ${task}`,
    },
  ];

  let iterations = 0;
  const maxIterations = 10;

  while (iterations < maxIterations) {
    iterations++;
    const response = await client.messages.create({
      model: 'claude-sonnet-4-20250514',
      max_tokens: 4096,
      tools,
      messages,
    });

    // Print any text blocks
    for (const block of response.content) {
      if (block.type === 'text') {
        console.log(`\n${block.text}`);
      }
    }

    if (response.stop_reason !== 'tool_use') break;

    // Execute tool calls
    const toolResults: Anthropic.ToolResultBlockParam[] = [];
    for (const block of response.content) {
      if (block.type === 'tool_use') {
        console.log(`\n  >> ${block.name}(${JSON.stringify(block.input).slice(0, 120)})`);
        const result = await executeTool(block.name, block.input as Record<string, unknown>);
        toolResults.push({ type: 'tool_result', tool_use_id: block.id, content: result });
      }
    }

    messages.push({ role: 'assistant', content: response.content });
    messages.push({ role: 'user', content: toolResults });
  }

  console.log('\n' + '━'.repeat(60));
}

// ── Entry point ─────────────────────────────────────────────────────

const task =
  process.argv.slice(2).join(' ') ||
  'First sync my profile with interests in AI, startups, and crypto. ' +
  'Then fetch the latest tech news in Portuguese and English, ' +
  'and give me a 3-bullet executive summary.';

runAgent(task).catch(console.error);
