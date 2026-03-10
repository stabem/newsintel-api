import { FastifyInstance } from 'fastify';

const endpointCards = [
  {
    method: 'GET',
    path: '/healthz',
    purpose: 'Service liveness check',
    auth: 'No',
    sample: `curl -s https://newsintelapi.com/healthz`,
  },
  {
    method: 'GET',
    path: '/news/search?limit=24&page=1&lang=pt,en',
    purpose: 'Fetch ranked news cards for feed',
    auth: 'Bearer API key',
    sample: `curl -s -H "Authorization: Bearer <API_KEY>" "https://newsintelapi.com/news/search?limit=24&page=1&lang=pt,en"`,
  },
  {
    method: 'GET',
    path: '/briefing?format=digest',
    purpose: 'Generate briefing digest',
    auth: 'Bearer API key',
    sample: `curl -s -H "Authorization: Bearer <API_KEY>" "https://newsintelapi.com/briefing?format=digest"`,
  },
  {
    method: 'POST',
    path: '/profile/sync',
    purpose: 'Sync personalization profile',
    auth: 'Bearer API key',
    sample: `curl -s -X POST -H "Authorization: Bearer <API_KEY>" -H "content-type: application/json" \\
  -d '{"mode":"manual","free_text":"crypto macro AI"}' https://newsintelapi.com/profile/sync`,
  },
  {
    method: 'POST',
    path: '/oauth/x/start',
    purpose: 'Start X OAuth PKCE flow',
    auth: 'No',
    sample: `curl -s -X POST -H "content-type: application/json" \\
  -d '{"redirect_uri":"https://newsintelapi.com/oauth/x/callback"}' https://newsintelapi.com/oauth/x/start`,
  },
];

function renderDocsHtml() {
  const cards = endpointCards
    .map(
      (e) => `
      <article class="card endpoint">
        <div class="row">
          <span class="method">${e.method}</span>
          <code>${e.path}</code>
        </div>
        <p>${e.purpose}</p>
        <div class="meta">Auth: <strong>${e.auth}</strong></div>
        <pre>${e.sample}</pre>
      </article>
    `,
    )
    .join('');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>NewsIntel API Docs</title>
  <style>
    :root { color-scheme: dark; }
    body { margin: 0; background: radial-gradient(circle at 20% 0%, #121c2c 0%, #0b1019 45%, #070b13 100%); color: #e8edf7; font-family: Inter, system-ui, sans-serif; }
    .wrap { max-width: 980px; margin: 36px auto; padding: 0 16px; }
    .hero { background: #0f1624; border: 1px solid #26344b; border-radius: 20px; padding: 22px; margin-bottom: 14px; }
    h1 { margin: 0 0 6px; font-size: 32px; }
    p { color: #b7c3d9; }
    .links { display: flex; gap: 8px; flex-wrap: wrap; }
    .btn { border: 1px solid #385172; color: #dbe7ff; text-decoration: none; border-radius: 999px; padding: 8px 13px; font-weight: 600; }
    .grid { display: grid; gap: 10px; }
    .card { background: #0f1624; border: 1px solid #26344b; border-radius: 16px; padding: 14px; }
    .row { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; margin-bottom: 6px; }
    .method { padding: 2px 8px; border-radius: 999px; background: #1f7aed; color: #fff; font-size: 12px; font-weight: 700; }
    code { background: #0a111d; border: 1px solid #2f425d; border-radius: 8px; padding: 2px 6px; }
    pre { background: #0a111d; border: 1px solid #2f425d; border-radius: 12px; padding: 10px; overflow: auto; color: #dbe7ff; }
    .meta { color: #9fb0ca; font-size: 13px; margin-bottom: 8px; }
  </style>
</head>
<body>
  <div class="wrap">
    <section class="hero">
      <h1>NewsIntel API Docs</h1>
      <p>LLM-friendly endpoint docs with copy/paste examples. Use this page as the canonical quick reference.</p>
      <div class="links">
        <a class="btn" href="/openapi.json">OpenAPI JSON</a>
        <a class="btn" href="/portal">Portal</a>
      </div>
    </section>
    <section class="grid">
      ${cards}
    </section>
  </div>
</body>
</html>`;
}

export async function docsRoutes(app: FastifyInstance) {
  app.get('/docs', async (_, reply) => reply.type('text/html; charset=utf-8').send(renderDocsHtml()));
}
