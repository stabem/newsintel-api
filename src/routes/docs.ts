import { FastifyInstance } from 'fastify';

type EndpointDoc = {
  method: 'GET' | 'POST';
  path: string;
  auth: string;
  purpose: string;
  query?: string[];
  body?: string[];
  response?: string[];
  sample: string;
};

const endpointDocs: EndpointDoc[] = [
  {
    method: 'GET',
    path: '/healthz',
    auth: 'None',
    purpose: 'Liveness check for service process availability.',
    response: ['success:boolean', 'data.status:string'],
    sample: `curl -s https://newsintelapi.com/healthz`,
  },
  {
    method: 'GET',
    path: '/readyz',
    auth: 'None',
    purpose: 'Readiness check for db/redis/queue dependencies.',
    response: ['success:boolean', 'data.ready:boolean'],
    sample: `curl -s https://newsintelapi.com/readyz`,
  },
  {
    method: 'GET',
    path: '/v1/news/search',
    auth: 'Bearer API key',
    purpose: 'Main ranked feed endpoint (supports pagination + language filters).',
    query: ['limit:number', 'page:number', 'lang:string csv', 'country:string', 'topics:string csv'],
    response: ['success:boolean', 'count:number', 'quality:object', 'items:NewsItem[]'],
    sample:
      `curl -s -H "Authorization: Bearer <API_KEY>" \\
  "https://newsintelapi.com/v1/news/search?limit=24&page=1&lang=pt,en"`,
  },
  {
    method: 'GET',
    path: '/v1/briefing',
    auth: 'Bearer API key',
    purpose: 'Generates briefing payload or digest for end-user and agent usage.',
    query: ['format: json|digest', 'for_agent:1', 'country', 'topics', 'bias', 'since_hours', 'limit'],
    response: ['success:boolean', 'status:string', 'sections:object', 'digest_markdown?:string'],
    sample:
      `curl -s -H "Authorization: Bearer <API_KEY>" \\
  "https://newsintelapi.com/v1/briefing?format=digest&country=BR"`,
  },
  {
    method: 'GET',
    path: '/v1/briefing/agent',
    auth: 'Bearer API key',
    purpose: 'Agent-optimized contract payload for automated workflows.',
    response: ['success:boolean', 'agent_contract:object', 'sections:object'],
    sample: `curl -s -H "Authorization: Bearer <API_KEY>" "https://newsintelapi.com/v1/briefing/agent"`,
  },
  {
    method: 'POST',
    path: '/v1/profile/sync',
    auth: 'Bearer API key',
    purpose: 'Triggers profile sync from manual/x-browser/x-api modes.',
    body: ['mode: manual|x-browser|x-api', 'free_text?: string', 'x_username?: string'],
    response: ['success:boolean', 'sync_job_id:string', 'status:string'],
    sample:
      `curl -s -X POST -H "Authorization: Bearer <API_KEY>" -H "content-type: application/json" \\
  -d '{"mode":"manual","free_text":"crypto macro AI"}' https://newsintelapi.com/v1/profile/sync`,
  },
  {
    method: 'GET',
    path: '/v1/sources',
    auth: 'Bearer API key',
    purpose: 'Lists source registry used in ranking and ingestion.',
    response: ['success:boolean', 'count:number', 'sources:Source[]'],
    sample: `curl -s -H "Authorization: Bearer <API_KEY>" https://newsintelapi.com/v1/sources`,
  },
  {
    method: 'POST',
    path: '/v1/oauth/x/start',
    auth: 'None',
    purpose: 'Starts X OAuth PKCE flow for self-serve onboarding.',
    body: ['redirect_uri:string', 'workspace_id?:string'],
    response: ['success:boolean', 'authorize_url:string'],
    sample:
      `curl -s -X POST -H "content-type: application/json" \\
  -d '{"redirect_uri":"https://newsintelapi.com/v1/oauth/x/callback"}' https://newsintelapi.com/v1/oauth/x/start`,
  },
  {
    method: 'GET',
    path: '/openapi.json',
    auth: 'None',
    purpose: 'Machine-readable OpenAPI schema reference.',
    response: ['openapi:string', 'paths:object', 'components:object'],
    sample: `curl -s https://newsintelapi.com/openapi.json`,
  },
];

function chips(values?: string[]) {
  if (!values || values.length === 0) return '<span class="muted">—</span>';
  return values.map((v) => `<span class="chip">${v}</span>`).join(' ');
}

function docsPage() {
  const cards = endpointDocs
    .map(
      (e) => `
      <article class="endpoint-card" id="ep-${e.path.replace(/[^a-z0-9]/gi, '-')}">
        <div class="endpoint-top">
          <span class="method ${e.method.toLowerCase()}">${e.method}</span>
          <code>${e.path}</code>
        </div>
        <p class="purpose">${e.purpose}</p>
        <div class="meta-row"><strong>Auth</strong><div>${e.auth}</div></div>
        <div class="meta-row"><strong>Query</strong><div>${chips(e.query)}</div></div>
        <div class="meta-row"><strong>Body</strong><div>${chips(e.body)}</div></div>
        <div class="meta-row"><strong>Response</strong><div>${chips(e.response)}</div></div>
        <pre>${e.sample}</pre>
      </article>
    `,
    )
    .join('');

  const llmFriendly = endpointDocs
    .map((e) => `- ${e.method} ${e.path}\n  purpose: ${e.purpose}\n  auth: ${e.auth}`)
    .join('\n');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>NewsIntel API Docs</title>
  <style>
    :root {
      --bg: #07080a;
      --panel: #101216;
      --panel-2: #161a20;
      --line: #252b35;
      --text: #f5f7fa;
      --muted: #9aa3b2;
      --focus: #1d9bf0;
      --radius: 18px;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      background: radial-gradient(circle at top, #10151d 0%, var(--bg) 46%);
      color: var(--text);
      font-family: Inter, ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, Helvetica, Arial, sans-serif;
      line-height: 1.35;
    }
    a { color: inherit; text-decoration: none; }
    .app {
      max-width: 1400px;
      margin: 0 auto;
      min-height: 100vh;
      display: grid;
      grid-template-columns: 250px minmax(0, 1fr);
      gap: 14px;
      padding: 14px;
    }
    .shell {
      background: color-mix(in oklab, var(--panel) 90%, #000 10%);
      border: 1px solid var(--line);
      border-radius: 24px;
      min-height: calc(100vh - 28px);
    }
    .left { padding: 16px 10px; }
    .brand { display:flex; align-items:center; gap:10px; font-weight:700; margin: 2px 10px 16px; }
    .brand svg { width:22px; height:22px; }
    .nav { display:grid; gap:6px; }
    .nav-item {
      display:flex; align-items:center; gap:12px;
      padding: 11px 12px;
      border-radius: 14px;
      color: #d4dae3;
      border: 1px solid transparent;
      text-align: left;
      text-decoration: none;
      background: transparent;
      font: inherit;
      width: 100%;
      transition: background-color .18s ease, border-color .18s ease, transform .16s ease;
    }
    .nav-item:hover { background: #141924; transform: translateX(1px); }
    .nav-item.active { background:#171f2d; border-color:#2e3a52; color:#fff; }
    .main { padding: 18px; }
    .hero {
      border: 1px solid var(--line);
      border-radius: var(--radius);
      padding: 16px;
      background: linear-gradient(180deg, var(--panel-2), #0f141b);
      margin-bottom: 12px;
    }
    .hero h1 { margin: 0 0 8px; font-size: 28px; }
    .hero p { margin: 0; color: var(--muted); }
    .links { display:flex; gap:8px; flex-wrap:wrap; margin-top: 12px; }
    .btn {
      border: 1px solid #2d3748;
      border-radius: 999px;
      padding: 8px 13px;
      font-size: 13px;
      font-weight: 700;
      background: #111827;
      color: #f8fafc;
      text-decoration: none;
    }
    .docs-grid { display:grid; gap:10px; }
    .endpoint-card {
      border: 1px solid var(--line);
      border-radius: 14px;
      padding: 14px;
      background: #0f141b;
    }
    .endpoint-top { display:flex; align-items:center; gap:10px; flex-wrap:wrap; margin-bottom:8px; }
    .method { font-size: 12px; font-weight: 800; border-radius: 999px; padding: 3px 9px; }
    .method.get { background: #0f5132; color: #86efac; }
    .method.post { background: #1e3a8a; color: #bfdbfe; }
    code { background: #0a0f15; border: 1px solid #2b3340; border-radius: 8px; padding: 2px 8px; color: #dbe6f5; }
    .purpose { color: #c8d2e2; margin: 0 0 10px; }
    .meta-row { display:grid; grid-template-columns: 90px 1fr; gap:8px; margin-bottom:8px; align-items:start; }
    .meta-row strong { color: #9db0cb; font-size: 12px; text-transform: uppercase; letter-spacing: .06em; }
    .chip { display:inline-block; background:#131c28; border:1px solid #2d3c52; color:#d9e5f5; border-radius:999px; padding:2px 8px; font-size:12px; margin:2px 4px 2px 0; }
    .muted { color: var(--muted); }
    pre {
      margin: 8px 0 0;
      background:#0a111d;
      border:1px solid #2f425d;
      border-radius:12px;
      padding:10px;
      overflow:auto;
      color:#dbe7ff;
      white-space:pre-wrap;
      word-break:break-word;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 12px;
    }
    @media (max-width: 980px) {
      .app { grid-template-columns: 1fr; }
      .left { min-height: auto; }
    }
  </style>
</head>
<body>
  <div class="app">
    <aside class="shell left" aria-label="Navigation">
      <div class="brand">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 12h16M12 4v16"/></svg>
        <span>NewsIntel Docs</span>
      </div>
      <nav class="nav">
        <a class="nav-item" href="/portal">Portal</a>
        <a class="nav-item active" href="/docs">API Docs</a>
        <a class="nav-item" href="/openapi.json">OpenAPI JSON</a>
      </nav>
    </aside>

    <main class="shell main">
      <section class="hero">
        <h1>NewsIntel API Documentation</h1>
        <p>Complete endpoint reference in a human-readable and LLM-friendly format. All examples are copy/paste ready.</p>
        <div class="links">
          <a class="btn" href="/openapi.json">OpenAPI JSON</a>
          <a class="btn" href="/portal">Open Portal</a>
        </div>
      </section>

      <section class="hero">
        <h1 style="font-size:20px">LLM-friendly endpoint summary</h1>
        <pre>${llmFriendly}</pre>
      </section>

      <section class="docs-grid">
        ${cards}
      </section>
    </main>
  </div>
</body>
</html>`;
}

export async function docsRoutes(app: FastifyInstance) {
  app.get('/docs', async (_, reply) => reply.type('text/html; charset=utf-8').send(docsPage()));
}
