import type { FastifyInstance } from 'fastify';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { clearPortalSessionCookie, getPortalSessionToken, isValidSessionToken } from '../lib/portalSession';

const publicDir = join(process.cwd(), 'public');
const css = readFileSync(join(publicDir, 'portal.css'), 'utf-8');
const js = readFileSync(join(publicDir, 'portal-app.js'), 'utf-8');
const _assetVersion = Date.now().toString(36);

const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>NewsIntel</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link rel="stylesheet" href="/portal.css?v=\${assetVersion}" />
</head>
<body>
  <div class="app">
    <aside class="left" aria-label="Navigation">
      <div class="brand" onclick="document.querySelector('[data-view=dashboard]').click()">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/></svg>
        <span>NewsIntel</span>
      </div>
      <nav class="nav">
        <button class="nav-item" data-view="dashboard">
          <div class="icon-wrap"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-4 0a1 1 0 01-1-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 01-1 1h-2z"/></svg></div>
          <span class="label">Home</span>
        </button>
        <button class="nav-item" data-view="connect">
          <div class="icon-wrap"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1"/></svg></div>
          <span class="label">Connect</span>
        </button>
        <button class="nav-item" data-view="apikey">
          <div class="icon-wrap"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M15 7a2 2 0 012 2m4 0a6 6 0 01-7.743 5.743L11 17H9v2H7v2H4a1 1 0 01-1-1v-2.586a1 1 0 01.293-.707l5.964-5.964A6 6 0 1121 9z"/></svg></div>
          <span class="label">API Key</span>
        </button>
        <a class="nav-item" href="/docs">
          <div class="icon-wrap"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/></svg></div>
          <span class="label">Docs</span>
        </a>
        <button class="nav-item" data-view="settings">
          <div class="icon-wrap"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.066 2.573c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.573 1.066c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.066-2.573c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z"/><path d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/></svg></div>
          <span class="label">Settings</span>
        </button>
      </nav>
      <button id="refreshBtn" class="nav-action" aria-label="Refresh feed">Refresh Feed</button>
    </aside>

    <main class="main">
      <header class="feed-header">
        <div class="progress-bar" id="progressBar"></div>
        <div class="feed-header-top">
          <span class="feed-header-title">NewsIntel</span>
          <div class="feed-header-status">
            <span id="healthDot" class="status-dot"></span>
            <span id="healthText">Checking...</span>
          </div>
        </div>
        <div class="feed-tabs">
          <button class="feed-tab active" data-tab="foryou">Feed</button>
        </div>
      </header>
      <div id="feedMeta" class="feed-meta" style="display:none"></div>

      <section id="view-dashboard" class="view active">
        <div id="dashboardGrid" class="post-list" aria-live="polite"></div>
        <div id="scrollSentinel" style="height:1px"></div>
        <div id="feedLoader" class="feed-loader" aria-live="polite"></div>
      </section>

      <section id="view-connect" class="view">
        <div class="panel">
          <h1>Connect your X account</h1>
          <p class="muted">One quick OAuth step: authorize on X to start your session.</p>
          <div style="margin-top:16px;">
            <button id="connectX" class="btn primary" aria-label="Connect with X">Connect with X now</button>
          </div>
          <div id="connectTokenCard" class="token-card" style="display:none;">
            <strong>Active session</strong>
            <div id="connectTokenValue" class="token-mono"></div>
          </div>
          <div class="mini" style="margin-top:20px; border: 1px solid var(--line); border-radius: 16px; overflow: hidden;">
            <div class="mini-card">1) Click <strong>Connect with X now</strong></div>
            <div class="mini-card">2) Approve access on X</div>
            <div class="mini-card">3) Session starts automatically</div>
            <div class="mini-card">4) Refresh and explore your feed</div>
          </div>
        </div>
      </section>

      <section id="view-apikey" class="view">
        <div class="panel">
          <h1>Session</h1>
          <p class="muted">Managed securely by the server.</p>
          <div id="cachedKeyCard" class="token-card" style="margin-top:12px; display:none;">
            <div id="cachedKey" class="token-mono"></div>
            <div style="margin-top:12px; display:flex; gap:8px; flex-wrap:wrap;">
              <button id="clearCachedKey" class="btn" style="font-size:13px; padding:8px 16px;" aria-label="Clear session">Clear session</button>
            </div>
          </div>
          <p id="noKeyHint" class="muted" style="margin-top:12px;">No active session. Connect with X first.</p>
        </div>
      </section>

      <section id="view-settings" class="view">
        <div class="panel">
          <h1>Settings</h1>
          <div class="setting-row">
            <div>
              <div class="setting-label">Auto-refresh dashboard</div>
              <div class="setting-desc">Refreshes every 2 minutes when enabled</div>
            </div>
            <label><input id="autoRefresh" type="checkbox" /></label>
          </div>
          <div class="setting-row">
            <div>
              <div class="setting-label">Preferred source endpoint</div>
              <div class="setting-desc">Uses briefing sections first, fallback to /news/search</div>
            </div>
            <span class="pill">Auto</span>
          </div>
        </div>
      </section>
    </main>

    <aside class="right" aria-label="Trending and search">
      <div class="search-box" style="position:relative;">
        <span class="search-icon">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/></svg>
        </span>
        <input id="searchInput" type="text" placeholder="Search news" />
      </div>
      <div id="trendingPanel" class="trending-panel">
        <h2>Trending</h2>
        <div id="trendingList"></div>
      </div>
      <div class="footer-links">
        <a href="/legal/terms">Terms</a> · <a href="/legal/privacy">Privacy</a> · <a href="/docs">Docs</a> · <a href="https://github.com/stabem/newsintel-api">GitHub</a>
        <div style="margin-top:4px;">&copy; 2026 NewsIntel</div>
      </div>
    </aside>
  </div>

  <nav class="mobile-nav" aria-label="Mobile navigation">
    <button data-view="dashboard">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-4 0h-2v-4h2v4z"/></svg>
      Home
    </button>
    <button data-view="connect">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1"/></svg>
      Connect
    </button>
    <button data-view="apikey">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M15 7a2 2 0 012 2m4 0a6 6 0 01-7.743 5.743L11 17H9v2H7v2H4a1 1 0 01-1-1v-2.586a1 1 0 01.293-.707l5.964-5.964A6 6 0 1121 9z"/></svg>
      Key
    </button>
    <button data-view="settings">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.066 2.573c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.573 1.066c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.066-2.573c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z"/><circle cx="12" cy="12" r="3"/></svg>
      Settings
    </button>
  </nav>

  <script src="/portal.js?v=\${assetVersion}"></script>
</body>
</html>`;

export async function portalRoutes(app: FastifyInstance) {
  app.get('/portal', async (_, reply) => {
    reply.header('cache-control', 'no-store');
    return reply.type('text/html; charset=utf-8').send(html);
  });

  app.get('/portal.css', async (_, reply) => {
    reply.header('cache-control', 'no-cache');
    return reply.type('text/css; charset=utf-8').send(css);
  });

  app.get('/portal.js', async (_, reply) => {
    reply.header('cache-control', 'no-store');
    return reply.type('application/javascript; charset=utf-8').send(js);
  });

  app.get('/portal/session', async (request, _reply) => {
    const token = getPortalSessionToken(request);
    if (!token) return { authenticated: false };
    const valid = await isValidSessionToken(token);
    return { authenticated: valid };
  });

  app.post('/portal/session/clear', async (request, reply) => {
    clearPortalSessionCookie(reply, request);
    return { success: true };
  });

  app.get('/favicon.ico', async (_, reply) => {
    return reply.code(204).send();
  });
}
