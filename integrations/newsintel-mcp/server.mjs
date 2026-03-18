import { fileURLToPath } from 'node:url';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';

const API_BASE = process.env.NEWSINTEL_API_BASE || 'https://newsintelapi.com';

async function apiRequest({ apiToken, method = 'GET', path, body }) {
  if (!apiToken || typeof apiToken !== 'string') {
    throw new Error('apiToken is required');
  }

  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${apiToken}`,
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
  });

  const text = await res.text();
  let data;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { raw: text };
  }

  if (!res.ok) {
    throw new Error(`newsintel_api_error ${res.status}: ${JSON.stringify(data).slice(0, 600)}`);
  }

  return data;
}

const server = new Server(
  {
    name: 'newsintel-mcp-server',
    version: '0.1.0',
  },
  {
    capabilities: {
      tools: {},
    },
  },
);

server.setRequestHandler(ListToolsRequestSchema, async () => {
  return {
    tools: [
      {
        name: 'newsintel_sync_profile',
        description: 'Sync/personalize NewsIntel profile dynamically for a user token',
        inputSchema: {
          type: 'object',
          properties: {
            apiToken: { type: 'string', description: 'User API token (ni_live_...)' },
            mode: { type: 'string', enum: ['manual', 'x-browser', 'x-api'], default: 'manual' },
            topics: {
              type: 'array',
              items: { type: 'string' },
              description: 'Optional explicit interests/topics',
            },
            free_text: { type: 'string' },
            x_username: { type: 'string' },
          },
          required: ['apiToken'],
        },
      },
      {
        name: 'newsintel_get_profile',
        description: 'Fetch user profile/interests for a user token',
        inputSchema: {
          type: 'object',
          properties: {
            apiToken: { type: 'string', description: 'User API token (ni_live_...)' },
          },
          required: ['apiToken'],
        },
      },
      {
        name: 'newsintel_get_news_briefing',
        description: 'Fetch personalized news with optional topics/country/language filters',
        inputSchema: {
          type: 'object',
          properties: {
            apiToken: { type: 'string', description: 'User API token (ni_live_...)' },
            topics: { type: 'array', items: { type: 'string' } },
            country: { type: 'string', description: 'Country code, e.g. BR or US' },
            lang: {
              type: 'array',
              items: { type: 'string' },
              description: 'Languages, e.g. ["pt","en"]',
            },
            limit: { type: 'number', minimum: 5, maximum: 50, default: 20 },
          },
          required: ['apiToken'],
        },
      },
    ],
  };
});

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args = {} } = request.params;

  if (name === 'newsintel_sync_profile') {
    const body = {
      mode: args.mode || 'manual',
      topics: Array.isArray(args.topics) ? args.topics : undefined,
      free_text: typeof args.free_text === 'string' ? args.free_text : undefined,
      x_username: typeof args.x_username === 'string' ? args.x_username : undefined,
    };

    const data = await apiRequest({
      apiToken: args.apiToken,
      method: 'POST',
      path: '/v1/profile/sync',
      body,
    });

    return {
      content: [{ type: 'text', text: JSON.stringify(data, null, 2) }],
    };
  }

  if (name === 'newsintel_get_profile') {
    const data = await apiRequest({
      apiToken: args.apiToken,
      method: 'GET',
      path: '/v1/profile',
    });

    return {
      content: [{ type: 'text', text: JSON.stringify(data, null, 2) }],
    };
  }

  if (name === 'newsintel_get_news_briefing') {
    const params = new URLSearchParams();
    params.set('limit', String(Math.max(5, Math.min(50, Number(args.limit || 20)))));

    if (Array.isArray(args.topics) && args.topics.length > 0) {
      params.set('topics', args.topics.join(','));
    }

    if (typeof args.country === 'string' && args.country.trim()) {
      params.set('country', args.country.trim().toUpperCase());
    }

    if (Array.isArray(args.lang) && args.lang.length > 0) {
      params.set('lang', args.lang.join(','));
    }

    const data = await apiRequest({
      apiToken: args.apiToken,
      method: 'GET',
      path: `/v1/news/search?${params.toString()}`,
    });

    return {
      content: [{ type: 'text', text: JSON.stringify(data, null, 2) }],
    };
  }

  throw new Error(`Unknown tool: ${name}`);
});

export { server, apiRequest };

// ── CLI auth command ────────────────────────────────────────────────
async function cliAuth() {
  const redirectUri = `${API_BASE}/oauth/x/callback`;

  console.log('\n  NewsIntel — Connect with X\n');
  console.log('  Starting OAuth flow...\n');

  // Step 1: call /oauth/x/start
  const startRes = await fetch(`${API_BASE}/oauth/x/start`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ redirect_uri: redirectUri }),
  });

  if (!startRes.ok) {
    const err = await startRes.text();
    console.error(`  Error: ${err}`);
    process.exit(1);
  }

  const { authorize_url, state } = await startRes.json();

  console.log('  Open this link in your browser to authorize:\n');
  console.log(`  ${authorize_url}\n`);
  console.log('  Waiting for authorization...');

  // Step 2: poll /oauth/x/poll until completed
  const POLL_INTERVAL_MS = 2000;
  const POLL_TIMEOUT_MS = 300_000; // 5 minutes
  const started = Date.now();

  while (Date.now() - started < POLL_TIMEOUT_MS) {
    await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS));

    try {
      const pollRes = await fetch(`${API_BASE}/oauth/x/poll?state=${encodeURIComponent(state)}`);
      const data = await pollRes.json();

      if (data.status === 'completed') {
        console.log('\n  Authorization successful!\n');
        console.log(`  Username:  @${data.username || 'unknown'}`);
        console.log(`  Workspace: ${data.workspace_id}`);
        console.log(`  API Key:   ${data.api_key}\n`);
        console.log('  Use this key with:');
        console.log(`    export NEWSINTEL_API_KEY="${data.api_key}"\n`);
        return;
      }

      if (data.status === 'error') {
        console.error(`\n  Authorization failed: ${data.error}\n`);
        process.exit(1);
      }
    } catch {
      // Network error, keep polling
    }
  }

  console.error('\n  Timeout — authorization not completed within 5 minutes.\n');
  process.exit(1);
}

const isMain = process.argv[1] === fileURLToPath(import.meta.url);
if (isMain) {
  const command = process.argv[2];

  if (command === 'auth') {
    await cliAuth();
  } else {
    const transport = new StdioServerTransport();
    await server.connect(transport);
  }
}
