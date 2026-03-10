import { FastifyInstance } from 'fastify';

const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>NewsIntel Portal</title>
  <style>
    :root {
      --bg: #000;
      --panel: #0f0f10;
      --panel-2: #161618;
      --line: #26272b;
      --text: #f5f5f6;
      --muted: #a1a1aa;
      --focus: #1d9bf0;
      --radius: 18px;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      background: var(--bg);
      color: var(--text);
      font-family: Inter, ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, Helvetica, Arial, sans-serif;
      line-height: 1.35;
    }
    a { color: inherit; }
    .app {
      max-width: 1360px;
      margin: 0 auto;
      min-height: 100vh;
      display: grid;
      grid-template-columns: 260px minmax(0, 1fr) 320px;
      gap: 16px;
      padding: 16px;
    }
    .col {
      background: var(--panel);
      border: 1px solid var(--line);
      border-radius: 24px;
      min-height: calc(100vh - 32px);
    }
    .left { padding: 18px 12px; }
    .brand { display:flex; align-items:center; gap:10px; font-weight:700; margin: 2px 8px 14px; }
    .brand svg { width:22px; height:22px; }
    .nav { display:grid; gap:6px; }
    .nav-item {
      display:flex; align-items:center; gap:12px;
      padding: 10px 12px; border-radius: 14px; color: #ddd;
      border: 1px solid transparent;
    }
    .nav-item.active { background:#17181b; border-color:#2a2b31; color:#fff; }
    .nav-item svg { width:18px; height:18px; opacity: .92; }

    .center { padding: 22px; }
    .hero { border:1px solid var(--line); background:var(--panel-2); border-radius:22px; padding:24px; }
    h1 { margin:0 0 8px; font-size: 30px; letter-spacing: -0.01em; }
    .muted { color: var(--muted); font-size: 14px; }

    .cta {
      margin-top: 16px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 10px;
      border: none;
      border-radius: 999px;
      padding: 12px 22px;
      font-size: 15px;
      font-weight: 700;
      background: #fff;
      color: #000;
      cursor: pointer;
    }
    .cta:focus-visible, button:focus-visible { outline: 3px solid var(--focus); outline-offset: 2px; }
    .mini {
      margin-top: 18px;
      display: grid;
      gap: 10px;
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .mini-card {
      border: 1px solid var(--line);
      border-radius: 14px;
      padding: 12px;
      background: #111214;
      font-size: 13px;
      color: #d4d4d8;
    }

    .console {
      margin-top: 14px;
      border: 1px solid var(--line);
      border-radius: 14px;
      background: #090909;
      padding: 12px;
      min-height: 80px;
      color: #d4d4d8;
      white-space: pre-wrap;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 12px;
    }

    .right { padding: 16px; display:grid; gap:12px; }
    .card {
      background: #121316;
      border: 1px solid var(--line);
      border-radius: 16px;
      padding: 14px;
    }
    .card h3 { margin:0 0 6px; font-size: 14px; }
    .card p { margin:0; color:var(--muted); font-size:13px; }
    .status-dot { display:inline-block; width:9px; height:9px; border-radius:999px; margin-right:8px; background:#737373; }
    .status-dot.ok { background:#22c55e; }

    @media (max-width: 1100px) {
      .app { grid-template-columns: 88px minmax(0, 1fr); }
      .right { grid-column: 1 / -1; min-height: auto; }
      .left .label, .brand span { display:none; }
      .nav-item { justify-content:center; }
    }

    @media (max-width: 760px) {
      .app { grid-template-columns: 1fr; padding: 10px; }
      .col { min-height: auto; }
      .left { display:none; }
      .center, .right { padding: 14px; }
      h1 { font-size: 26px; }
      .mini { grid-template-columns: 1fr; }
    }
  </style>
</head>
<body>
  <div class="app">
    <aside class="col left" aria-label="Navigation">
      <div class="brand">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 12h16M12 4v16"/></svg>
        <span>NewsIntel</span>
      </div>
      <nav class="nav">
        <div class="nav-item active">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 10.5 12 3l9 7.5V21H3z"/></svg><span class="label">Portal</span>
        </div>
        <div class="nav-item">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 7h16M4 12h16M4 17h10"/></svg><span class="label">Overview</span>
        </div>
        <div class="nav-item">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 3v18M3 12h18"/></svg><span class="label">Access</span>
        </div>
      </nav>
    </aside>

    <main class="col center">
      <section class="hero">
        <h1>Connect with X</h1>
        <p class="muted">One click: authorize your X account and receive your API key once. No bootstrap bearer required.</p>
        <button id="connectX" class="cta" aria-label="Connect with X">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 2h3l-7.5 8.5L22 22h-6l-4.7-6.2L5.8 22H2l8.1-9.2L2.2 2h6.1l4.2 5.5z"/></svg>
          Connect with X
        </button>
        <div class="mini">
          <div class="mini-card">1) Click connect</div>
          <div class="mini-card">2) Authorize on X</div>
          <div class="mini-card">3) Copy your API key</div>
          <div class="mini-card">4) Use Bearer key in requests</div>
        </div>
        <div id="cachedKeyCard" class="mini-card" style="margin-top:12px; display:none;">
          <div style="font-weight:600; margin-bottom:8px;">Your cached API key (this browser only)</div>
          <div id="cachedKey" style="word-break:break-all; font-family:ui-monospace,SFMono-Regular,Menlo,monospace; font-size:12px;"></div>
          <div style="margin-top:10px; display:flex; gap:8px;">
            <button id="copyCachedKey" class="cta" style="padding:8px 14px; font-size:13px;">Copy key</button>
            <button id="clearCachedKey" class="cta" style="padding:8px 14px; font-size:13px; background:#27272a; color:#fff;">Clear</button>
          </div>
        </div>
        <div id="console" class="console" aria-live="polite">Ready.</div>
      </section>
    </main>

    <aside class="col right">
      <section class="card">
        <h3>Service status</h3>
        <p><span id="healthDot" class="status-dot"></span><span id="healthText">Checking...</span></p>
      </section>
      <section class="card">
        <h3>Sync behavior</h3>
        <p>After connect, your identity is stable and a single active key is maintained per account.</p>
      </section>
      <section class="card">
        <h3>Briefing API</h3>
        <p>Use your key with endpoints like <code>/briefing</code>, <code>/news/search</code>, and <code>/profile</code>.</p>
      </section>
    </aside>
  </div>

  <script src="/portal.js?v=20260310c"></script>
</body>
</html>`;

const js = `(() => {
  const out = document.getElementById('console');
  const healthDot = document.getElementById('healthDot');
  const healthText = document.getElementById('healthText');

  function log(message) {
    out.textContent = String(message || '');
  }

  async function checkHealth() {
    try {
      const res = await fetch('/healthz');
      const body = await res.json();
      const ok = Boolean(body && body.success);
      healthDot.classList.toggle('ok', ok);
      healthText.textContent = ok ? 'Online' : 'Unavailable';
    } catch {
      healthText.textContent = 'Unavailable';
    }
  }

  function updateCachedKeyUi() {
    const card = document.getElementById('cachedKeyCard');
    const el = document.getElementById('cachedKey');
    if (!card || !el) return;
    const k = localStorage.getItem('newsintel_api_key') || '';
    if (k) {
      card.style.display = 'block';
      el.textContent = k;
    } else {
      card.style.display = 'none';
      el.textContent = '';
    }
  }

  async function startConnect() {
    const redirectUri = window.location.origin + '/oauth/x/callback';
    log('Starting OAuth flow...');

    const res = await fetch('/oauth/x/start', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ redirect_uri: redirectUri }),
    });

    const bodyText = await res.text();
    let body = null;
    try { body = JSON.parse(bodyText); } catch {}

    if (!res.ok || !(body && body.authorize_url)) {
      throw new Error((body && body.error) || bodyText || 'oauth_start_failed');
    }

    log('Redirecting to X authorization...');
    window.location.href = body.authorize_url;
  }

  document.getElementById('connectX').addEventListener('click', () => {
    startConnect().catch((err) => {
      log('Failed to start OAuth. Please try again.\\n\\n' + String((err && err.message) || err));
    });
  });

  document.getElementById('copyCachedKey')?.addEventListener('click', async () => {
    const key = localStorage.getItem('newsintel_api_key') || '';
    if (!key) return;
    try {
      await navigator.clipboard.writeText(key);
      log('Cached key copied.');
    } catch {
      log('Could not copy key automatically.');
    }
  });

  document.getElementById('clearCachedKey')?.addEventListener('click', () => {
    localStorage.removeItem('newsintel_api_key');
    updateCachedKeyUi();
    log('Cached key cleared from this browser.');
  });

  checkHealth().catch(() => {});
  updateCachedKeyUi();
})();`;

export async function portalRoutes(app: FastifyInstance) {
  app.get('/portal', async (_, reply) => {
    reply.header('cache-control', 'no-store');
    return reply.type('text/html; charset=utf-8').send(html);
  });

  app.get('/portal.js', async (_, reply) => {
    reply.header('cache-control', 'no-store');
    return reply.type('application/javascript; charset=utf-8').send(js);
  });
}
