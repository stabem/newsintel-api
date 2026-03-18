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

// ── CLI helpers ─────────────────────────────────────────────────────

const DIM = '\x1b[2m';
const BOLD = '\x1b[1m';
const GREEN = '\x1b[32m';
const CYAN = '\x1b[36m';
const YELLOW = '\x1b[33m';
const RED = '\x1b[31m';
const RESET = '\x1b[0m';
const CHECK = `${GREEN}\u2714${RESET}`;
const CROSS = `${RED}\u2718${RESET}`;
const BOLT = `${CYAN}\u26A1${RESET}`;

function hyperlink(url, label) {
  // OSC 8 terminal hyperlink — works in iTerm2, Windows Terminal, most modern terminals
  return `\x1b]8;;${url}\x07${label || url}\x1b]8;;\x07`;
}

const spinnerFrames = ['\u280B', '\u2819', '\u2839', '\u2838', '\u283C', '\u2834', '\u2826', '\u2827', '\u2807', '\u280F'];

function cliHelp() {
  console.log(`
  ${BOLT} ${BOLD}NewsIntel MCP Server${RESET}

  ${BOLD}Usage:${RESET}
    node server.mjs              Start MCP server (stdio transport)
    node server.mjs auth         Authenticate with X and get your API key
    node server.mjs help         Show this help message

  ${BOLD}Auth flow:${RESET}
    1. Run ${CYAN}node server.mjs auth${RESET}
    2. Open the authorization link in your browser
    3. Approve access on X
    4. Your API key appears in the terminal

  ${BOLD}Environment:${RESET}
    NEWSINTEL_API_BASE    API URL (default: https://newsintelapi.com)

  ${BOLD}npm usage:${RESET}
    npx @stabem/newsintel-mcp auth
`);
}

// ── CLI auth command ────────────────────────────────────────────────
async function cliAuth() {
  const redirectUri = `${API_BASE}/oauth/x/callback`;

  console.log(`
  ${BOLT} ${BOLD}NewsIntel${RESET} ${DIM}— Connect with X${RESET}
  `);

  // Step 1: call /oauth/x/start
  let startRes;
  try {
    startRes = await fetch(`${API_BASE}/oauth/x/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ redirect_uri: redirectUri }),
    });
  } catch (err) {
    console.error(`  ${CROSS} Could not reach ${API_BASE}`);
    console.error(`  ${DIM}Check your network or NEWSINTEL_API_BASE env var.${RESET}\n`);
    process.exit(1);
  }

  if (!startRes.ok) {
    let detail = '';
    try { detail = JSON.stringify(await startRes.json()); } catch { detail = await startRes.text(); }
    console.error(`  ${CROSS} API returned ${startRes.status}: ${detail}\n`);
    process.exit(1);
  }

  const { authorize_url, state } = await startRes.json();

  console.log(`  Open this link to authorize with X:\n`);
  console.log(`  ${BOLD}${hyperlink(authorize_url, authorize_url.slice(0, 80) + '...')}${RESET}\n`);
  console.log(`  ${DIM}Or copy the full URL:${RESET}`);
  console.log(`  ${DIM}${authorize_url}${RESET}\n`);

  // Step 2: poll /oauth/x/poll until completed
  const POLL_INTERVAL_MS = 2000;
  const POLL_TIMEOUT_MS = 300_000; // 5 minutes
  const started = Date.now();
  let frame = 0;

  while (Date.now() - started < POLL_TIMEOUT_MS) {
    const elapsed = Math.floor((Date.now() - started) / 1000);
    const spinner = spinnerFrames[frame % spinnerFrames.length];
    frame++;
    process.stdout.write(`\r  ${CYAN}${spinner}${RESET} Waiting for authorization... ${DIM}(${elapsed}s)${RESET}   `);

    await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS));

    try {
      const pollRes = await fetch(`${API_BASE}/oauth/x/poll?state=${encodeURIComponent(state)}`);
      if (!pollRes.ok) continue;
      const data = await pollRes.json();

      if (data.status === 'completed') {
        process.stdout.write('\r' + ' '.repeat(60) + '\r');
        const user = data.username ? `@${data.username}` : 'your account';
        console.log(`  ${CHECK} ${GREEN}Connected as ${BOLD}${user}${RESET}\n`);
        console.log(`  ${DIM}Workspace${RESET}  ${data.workspace_id}`);
        console.log(`  ${DIM}API Key${RESET}    ${YELLOW}${data.api_key}${RESET}\n`);
        console.log(`  ${BOLD}Quick start:${RESET}`);
        console.log(`  ${DIM}$${RESET} export NEWSINTEL_API_KEY="${data.api_key}"`);
        console.log(`  ${DIM}$${RESET} curl -sS "${API_BASE}/v1/briefing?format=digest&limit=5" \\`);
        console.log(`      -H "Authorization: Bearer $NEWSINTEL_API_KEY"\n`);
        return;
      }

      if (data.status === 'error') {
        process.stdout.write('\r' + ' '.repeat(60) + '\r');
        console.error(`  ${CROSS} Authorization failed: ${data.error || 'unknown error'}\n`);
        console.error(`  ${DIM}Try again with: node server.mjs auth${RESET}\n`);
        process.exit(1);
      }
    } catch {
      // Network hiccup — keep polling silently
    }
  }

  process.stdout.write('\r' + ' '.repeat(60) + '\r');
  console.error(`  ${CROSS} Timed out after 5 minutes.\n`);
  console.error(`  ${DIM}The authorization was not completed in time. Try again:${RESET}`);
  console.error(`  ${DIM}$ node server.mjs auth${RESET}\n`);
  process.exit(1);
}

const isMain = process.argv[1] === fileURLToPath(import.meta.url);
if (isMain) {
  const command = process.argv[2];

  if (command === 'auth') {
    await cliAuth();
  } else if (command === 'help' || command === '--help' || command === '-h') {
    cliHelp();
  } else {
    const transport = new StdioServerTransport();
    await server.connect(transport);
  }
}
