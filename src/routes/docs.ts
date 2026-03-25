import type { FastifyInstance } from 'fastify';

type EndpointDoc = {
  method: 'GET' | 'POST' | 'DELETE';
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
  -d '{"redirect_uri":"https://newsintelapi.com/oauth/x/callback"}' https://newsintelapi.com/oauth/x/start`,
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

function escapeHtml(s: string) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function chips(values?: string[]) {
  if (!values || values.length === 0) return '<span class="muted">—</span>';
  return values.map((v) => `<span class="chip">${escapeHtml(v)}</span>`).join(' ');
}

function docsPage() {
  const cards = endpointDocs
    .map(
      (e) => `
      <article class="endpoint-card" id="ep-${e.path.replace(/[^a-z0-9]/gi, '-')}">
        <div class="endpoint-top">
          <span class="method ${e.method.toLowerCase()}">${e.method}</span>
          <code class="endpoint-path">${escapeHtml(e.path)}</code>
        </div>
        <p class="purpose">${escapeHtml(e.purpose)}</p>
        <div class="meta-row"><span class="meta-label">Auth</span><div>${escapeHtml(e.auth)}</div></div>
        ${e.query ? `<div class="meta-row"><span class="meta-label">Query</span><div>${chips(e.query)}</div></div>` : ''}
        ${e.body ? `<div class="meta-row"><span class="meta-label">Body</span><div>${chips(e.body)}</div></div>` : ''}
        <div class="meta-row"><span class="meta-label">Response</span><div>${chips(e.response)}</div></div>
        <pre class="code-block">${escapeHtml(e.sample)}</pre>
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
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet" />
  <style>
    :root {
      --bg: #0d1117;
      --surface: #161b22;
      --elevated: #1c2128;
      --line: #30363d;
      --text: #e6edf3;
      --muted: #8b949e;
      --focus: #1d9bf0;
      --focus-hover: #1a8cd8;
      --ok: #3fb950;
      --hover: rgba(255, 255, 255, 0.04);
      --card-radius: 12px;
    }
    * { box-sizing: border-box; margin: 0; }
    body {
      background: var(--bg);
      color: var(--text);
      font-family: 'Inter', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      line-height: 1.5;
      -webkit-font-smoothing: antialiased;
    }
    a { color: var(--focus); text-decoration: none; }
    a:hover { color: var(--focus-hover); }

    /* Layout */
    .app {
      max-width: 1265px;
      margin: 0 auto;
      min-height: 100vh;
      display: grid;
      grid-template-columns: 260px minmax(0, 1fr);
    }

    /* Left sidebar */
    .left {
      position: sticky;
      top: 0;
      height: 100vh;
      display: flex;
      flex-direction: column;
      padding: 8px 12px 20px;
      overflow-y: auto;
      scrollbar-width: none;
      -ms-overflow-style: none;
      border-right: 1px solid var(--line);
    }
    .left::-webkit-scrollbar { display: none; }

    .brand {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 12px;
      font-weight: 700;
      font-size: 17px;
      border-radius: var(--card-radius);
      width: fit-content;
      cursor: pointer;
      transition: background-color .2s;
    }
    .brand:hover { background: var(--hover); }
    .brand svg { width: 26px; height: 26px; flex-shrink: 0; }

    .nav { display: flex; flex-direction: column; gap: 4px; margin-top: 8px; flex: 1; }
    .nav-item {
      display: inline-flex;
      align-items: center;
      gap: 14px;
      padding: 10px 14px;
      border-radius: var(--card-radius);
      border: none;
      background: transparent;
      color: var(--muted);
      font-size: 15px;
      font-weight: 500;
      cursor: pointer;
      text-align: left;
      text-decoration: none;
      font-family: inherit;
      width: auto;
      transition: background-color .2s, color .2s;
    }
    .nav-item:hover { background: var(--hover); color: var(--text); }
    .nav-item.active { color: var(--text); font-weight: 600; background: var(--surface); }
    .nav-item svg { width: 22px; height: 22px; stroke-width: 2; }
    .nav-item .icon-wrap {
      width: 36px;
      height: 36px;
      border-radius: 50%;
      background: var(--surface);
      display: grid;
      place-items: center;
      flex-shrink: 0;
      transition: background-color .2s;
    }
    .nav-item .icon-wrap svg { width: 18px; height: 18px; }
    .nav-item.active .icon-wrap { background: rgba(29, 155, 240, 0.15); }
    .nav-item.active .icon-wrap svg { color: var(--focus); }

    /* Main content */
    .main {
      padding: 24px 32px;
      max-width: 900px;
    }

    /* Hero */
    .hero {
      background: var(--surface);
      border: 1px solid var(--line);
      border-radius: var(--card-radius);
      padding: 24px;
      margin-bottom: 16px;
    }
    .hero h1 { font-size: 24px; font-weight: 700; margin-bottom: 8px; }
    .hero p { color: var(--muted); font-size: 15px; }
    .hero-links { display: flex; gap: 10px; flex-wrap: wrap; margin-top: 16px; }
    .btn {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      border: 1px solid var(--line);
      border-radius: 8px;
      padding: 8px 16px;
      font-size: 13px;
      font-weight: 600;
      background: var(--elevated);
      color: var(--text);
      text-decoration: none;
      transition: border-color .2s, background .2s;
    }
    .btn:hover { border-color: var(--focus); background: rgba(29, 155, 240, 0.08); color: var(--text); }
    .btn.primary { background: var(--focus); border-color: var(--focus); color: #fff; }
    .btn.primary:hover { background: var(--focus-hover); }

    /* Endpoint cards */
    .docs-grid { display: grid; gap: 12px; }
    .endpoint-card {
      background: var(--surface);
      border: 1px solid var(--line);
      border-radius: var(--card-radius);
      padding: 20px;
      transition: border-color .2s;
    }
    .endpoint-card:hover { border-color: var(--muted); }
    .endpoint-top {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
      margin-bottom: 10px;
    }
    .method {
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.04em;
      border-radius: 6px;
      padding: 3px 10px;
      text-transform: uppercase;
    }
    .method.get { background: rgba(63, 185, 80, 0.15); color: var(--ok); }
    .method.post { background: rgba(29, 155, 240, 0.15); color: var(--focus); }
    .method.delete { background: rgba(248, 81, 73, 0.15); color: #f85149; }
    .endpoint-path {
      background: var(--elevated);
      border: 1px solid var(--line);
      border-radius: 6px;
      padding: 3px 10px;
      font-size: 14px;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      color: var(--text);
    }
    .purpose { color: var(--muted); margin-bottom: 14px; font-size: 14px; }

    .meta-row {
      display: grid;
      grid-template-columns: 80px 1fr;
      gap: 8px;
      margin-bottom: 8px;
      align-items: start;
      font-size: 13px;
    }
    .meta-label {
      color: var(--muted);
      font-size: 11px;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      padding-top: 2px;
    }
    .chip {
      display: inline-block;
      background: var(--elevated);
      border: 1px solid var(--line);
      color: var(--text);
      border-radius: 6px;
      padding: 2px 8px;
      font-size: 12px;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      margin: 2px 4px 2px 0;
    }
    .muted { color: var(--muted); }

    .code-block {
      margin: 12px 0 0;
      background: var(--bg);
      border: 1px solid var(--line);
      border-radius: 8px;
      padding: 12px 14px;
      overflow: auto;
      color: var(--text);
      white-space: pre-wrap;
      word-break: break-word;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 12px;
      line-height: 1.6;
    }

    /* LLM summary */
    .llm-section { margin-bottom: 16px; }
    .llm-section h2 { font-size: 16px; font-weight: 600; margin-bottom: 12px; }

    /* Responsive */
    @media (max-width: 768px) {
      .app { grid-template-columns: 1fr; }
      .left {
        position: static;
        height: auto;
        border-right: none;
        border-bottom: 1px solid var(--line);
        flex-direction: row;
        overflow-x: auto;
        padding: 8px;
        gap: 8px;
      }
      .brand { display: none; }
      .nav { flex-direction: row; gap: 4px; }
      .nav-item { font-size: 14px; padding: 8px 12px; white-space: nowrap; }
      .nav-item .icon-wrap { width: 28px; height: 28px; }
      .nav-item .icon-wrap svg { width: 14px; height: 14px; }
      .main { padding: 16px; }
    }
  </style>
</head>
<body>
  <div class="app">
    <aside class="left" aria-label="Navigation">
      <a class="brand" href="/portal">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/></svg>
        <span>NewsIntel</span>
      </a>
      <nav class="nav">
        <a class="nav-item" href="/portal">
          <div class="icon-wrap"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-4 0a1 1 0 01-1-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 01-1 1h-2z"/></svg></div>
          <span>Portal</span>
        </a>
        <a class="nav-item active" href="/docs">
          <div class="icon-wrap"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/></svg></div>
          <span>API Docs</span>
        </a>
        <a class="nav-item" href="/openapi.json">
          <div class="icon-wrap"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4"/></svg></div>
          <span>OpenAPI</span>
        </a>
      </nav>
    </aside>

    <main class="main">
      <section class="hero">
        <h1>API Documentation</h1>
        <p>Complete endpoint reference. All examples are copy/paste ready.</p>
        <div class="hero-links">
          <a class="btn primary" href="/openapi.json">OpenAPI JSON</a>
          <a class="btn" href="/portal">Open Portal</a>
        </div>
      </section>

      <section class="hero llm-section">
        <h2>LLM-friendly summary</h2>
        <pre class="code-block">${escapeHtml(llmFriendly)}</pre>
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
  app.get('/docs', async (_, reply) => {
    reply.header('cache-control', 'no-store');
    return reply.type('text/html; charset=utf-8').send(docsPage());
  });
}
