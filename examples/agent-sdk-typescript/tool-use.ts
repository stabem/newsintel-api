/**
 * NewsIntel + Anthropic SDK — Tool Use example
 *
 * Shows how to use Claude as an AI layer on top of NewsIntel API
 * using the standard Anthropic SDK tool use (function calling).
 *
 * Usage:
 *   ANTHROPIC_API_KEY=sk-... NEWSINTEL_API_KEY=ni_live_... npx tsx tool-use.ts
 */

import Anthropic from '@anthropic-ai/sdk';

const client = new Anthropic();
const API_BASE = process.env.NEWSINTEL_API_BASE || 'https://newsintelapi.com';
const API_KEY = process.env.NEWSINTEL_API_KEY;

if (!API_KEY) {
  console.error('Set NEWSINTEL_API_KEY environment variable');
  process.exit(1);
}

// ── Tool definitions ────────────────────────────────────────────────

const tools: Anthropic.Tool[] = [
  {
    name: 'search_news',
    description:
      'Search NewsIntel for ranked, deduplicated news articles. ' +
      'Returns items with title, summary, source, bias label, and relevance score.',
    input_schema: {
      type: 'object' as const,
      properties: {
        topics: {
          type: 'string',
          description: 'Comma-separated topics (e.g. "ai,crypto,macro")',
        },
        country: {
          type: 'string',
          description: 'ISO country code (e.g. "BR", "US")',
        },
        lang: {
          type: 'string',
          description: 'Comma-separated languages (e.g. "pt,en")',
        },
        limit: {
          type: 'integer',
          description: 'Number of results (5-50, default 15)',
        },
      },
      required: [],
    },
  },
  {
    name: 'get_briefing',
    description:
      'Get a personalized news briefing digest. ' +
      'Returns a markdown-formatted summary of top stories.',
    input_schema: {
      type: 'object' as const,
      properties: {
        format: {
          type: 'string',
          enum: ['json', 'digest'],
          description: 'Output format (default: digest)',
        },
        country: { type: 'string', description: 'ISO country code' },
        topics: { type: 'string', description: 'Comma-separated topics' },
        limit: { type: 'integer', description: 'Number of items (5-30)' },
      },
      required: [],
    },
  },
  {
    name: 'get_profile',
    description: 'Get the current user profile with topics, languages, and bias spectrum.',
    input_schema: {
      type: 'object' as const,
      properties: {},
      required: [],
    },
  },
  {
    name: 'sync_profile',
    description:
      'Sync/update the user profile with new interests. ' +
      'Use mode "manual" with free_text for quick personalization.',
    input_schema: {
      type: 'object' as const,
      properties: {
        mode: {
          type: 'string',
          enum: ['manual', 'x-browser', 'x-api'],
          description: 'Sync mode (default: manual)',
        },
        free_text: {
          type: 'string',
          description: 'Free-text interests (e.g. "AI, startups, Brazil macro")',
        },
        topics: {
          type: 'string',
          description: 'Comma-separated topic tags',
        },
      },
      required: [],
    },
  },
];

// ── Tool handlers ───────────────────────────────────────────────────

async function callApi(method: string, path: string, body?: object) {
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

async function handleTool(name: string, input: Record<string, unknown>): Promise<string> {
  switch (name) {
    case 'search_news': {
      const params = new URLSearchParams();
      if (input.topics) params.set('topics', String(input.topics));
      if (input.country) params.set('country', String(input.country));
      if (input.lang) params.set('lang', String(input.lang));
      if (input.limit) params.set('limit', String(input.limit));
      const data = await callApi('GET', `/v1/news/search?${params}`);
      return JSON.stringify(data, null, 2);
    }
    case 'get_briefing': {
      const params = new URLSearchParams();
      params.set('format', String(input.format || 'digest'));
      if (input.country) params.set('country', String(input.country));
      if (input.topics) params.set('topics', String(input.topics));
      if (input.limit) params.set('limit', String(input.limit));
      const data = await callApi('GET', `/v1/briefing?${params}`);
      return JSON.stringify(data, null, 2);
    }
    case 'get_profile':
      return JSON.stringify(await callApi('GET', '/v1/profile'), null, 2);
    case 'sync_profile':
      return JSON.stringify(
        await callApi('POST', '/v1/profile/sync', {
          mode: input.mode || 'manual',
          free_text: input.free_text,
          topics: input.topics ? String(input.topics).split(',') : undefined,
        }),
        null,
        2,
      );
    default:
      return JSON.stringify({ error: `Unknown tool: ${name}` });
  }
}

// ── Agent loop ──────────────────────────────────────────────────────

async function run(userPrompt: string) {
  console.log(`\n> ${userPrompt}\n`);

  const messages: Anthropic.MessageParam[] = [{ role: 'user', content: userPrompt }];

  while (true) {
    const response = await client.messages.create({
      model: 'claude-sonnet-4-20250514',
      max_tokens: 2048,
      tools,
      messages,
    });

    if (response.stop_reason === 'tool_use') {
      const toolResults: Anthropic.ToolResultBlockParam[] = [];

      for (const block of response.content) {
        if (block.type === 'tool_use') {
          console.log(`  [tool] ${block.name}(${JSON.stringify(block.input).slice(0, 100)}...)`);
          const result = await handleTool(block.name, block.input as Record<string, unknown>);
          toolResults.push({ type: 'tool_result', tool_use_id: block.id, content: result });
        }
      }

      messages.push({ role: 'assistant', content: response.content });
      messages.push({ role: 'user', content: toolResults });
    } else {
      const text = response.content.find((b) => b.type === 'text');
      if (text && text.type === 'text') console.log(text.text);
      break;
    }
  }
}

// ── Main ────────────────────────────────────────────────────────────

const prompt = process.argv.slice(2).join(' ') || 'Check my profile first, then get a personalized news briefing based on my topics and languages.';
run(prompt).catch(console.error);
