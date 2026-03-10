import { FastifyInstance } from 'fastify';

const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>NewsIntel Web Portal</title>
  <style>
    :root {
      --bg: #f5f7fb;
      --panel: #ffffff;
      --muted: #6b7280;
      --text: #111827;
      --line: #e5e7eb;
      --primary: #4f46e5;
      --primary-soft: #eef2ff;
      --success: #16a34a;
      --danger: #dc2626;
      --warning: #d97706;
      --radius: 14px;
      --shadow: 0 10px 26px rgba(15, 23, 42, 0.06);
    }

    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: Inter, ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, Helvetica, Arial, sans-serif;
      background: var(--bg);
      color: var(--text);
    }

    .layout {
      display: grid;
      grid-template-columns: 240px 1fr;
      min-height: 100vh;
    }

    .sidebar {
      background: linear-gradient(180deg, #1e1b4b 0%, #312e81 100%);
      color: #eef2ff;
      padding: 24px 18px;
    }

    .brand { font-size: 20px; font-weight: 700; margin-bottom: 20px; }
    .menu-item {
      padding: 10px 12px;
      border-radius: 10px;
      margin-bottom: 6px;
      font-size: 14px;
      color: #e0e7ff;
      background: rgba(255, 255, 255, 0.08);
    }

    .main { padding: 22px; }
    .topbar {
      background: var(--panel);
      border: 1px solid var(--line);
      border-radius: var(--radius);
      box-shadow: var(--shadow);
      padding: 14px;
      display: grid;
      grid-template-columns: 1fr 1fr auto;
      gap: 10px;
      margin-bottom: 16px;
    }

    .grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(260px, 1fr));
      gap: 14px;
    }

    .card {
      background: var(--panel);
      border: 1px solid var(--line);
      border-radius: var(--radius);
      box-shadow: var(--shadow);
      padding: 16px;
    }

    .card h3 { margin: 0 0 10px 0; font-size: 16px; }
    .card p { margin: 0; color: var(--muted); font-size: 13px; }

    .row { display: grid; gap: 8px; margin-top: 12px; }
    .row.inline { grid-template-columns: 1fr 1fr; }

    input, select, textarea, button {
      width: 100%;
      border-radius: 10px;
      border: 1px solid var(--line);
      padding: 10px;
      background: #fff;
      font: inherit;
    }

    textarea { min-height: 68px; resize: vertical; }

    button {
      background: var(--primary);
      color: #fff;
      border: none;
      font-weight: 600;
      cursor: pointer;
    }

    button.secondary { background: var(--primary-soft); color: #3730a3; }
    button.danger { background: #fee2e2; color: #991b1b; }

    .badge {
      display: inline-block;
      padding: 4px 8px;
      border-radius: 999px;
      font-size: 12px;
      font-weight: 600;
      margin-right: 8px;
      margin-bottom: 8px;
      border: 1px solid transparent;
    }

    .ok { color: #166534; background: #dcfce7; border-color: #bbf7d0; }
    .warn { color: #92400e; background: #fef3c7; border-color: #fde68a; }
    .bad { color: #991b1b; background: #fee2e2; border-color: #fecaca; }

    .keys-list {
      max-height: 180px;
      overflow: auto;
      border: 1px solid var(--line);
      border-radius: 10px;
      padding: 8px;
      background: #fafafa;
      margin-top: 10px;
      font-size: 13px;
    }

    .key-row { display: flex; justify-content: space-between; align-items: center; gap: 8px; padding: 6px 0; border-bottom: 1px dashed #e5e7eb; }
    .key-row:last-child { border-bottom: none; }

    pre {
      margin-top: 10px;
      background: #0b1020;
      color: #d1d5db;
      border-radius: 10px;
      padding: 10px;
      max-height: 180px;
      overflow: auto;
      font-size: 12px;
    }

    @media (max-width: 980px) {
      .layout { grid-template-columns: 1fr; }
      .sidebar { display: none; }
      .topbar { grid-template-columns: 1fr; }
      .grid { grid-template-columns: 1fr; }
    }
  </style>
</head>
<body>
  <div class="layout">
    <aside class="sidebar">
      <div class="brand">NewsIntel</div>
      <div class="menu-item">Dashboard</div>
      <div class="menu-item">API Keys</div>
      <div class="menu-item">OAuth + Sync</div>
      <div class="menu-item">Briefing</div>
    </aside>

    <main class="main">
      <section class="topbar">
        <input id="baseKey" placeholder="Bearer base key (bootstrap)" autocomplete="off" />
        <input id="workspaceId" placeholder="Workspace ID (optional, default)" autocomplete="off" />
        <button id="saveAuth" class="secondary">Save auth</button>
      </section>

      <section class="grid">
        <article class="card">
          <h3>Status</h3>
          <p>Service liveness and readiness.</p>
          <div class="row inline" style="margin-top:12px;">
            <button id="refreshStatus" class="secondary">Refresh status</button>
            <button id="loadProfile" class="secondary">Load profile</button>
          </div>
          <div id="statusBadges" style="margin-top:10px"></div>
          <pre id="profilePreview">Profile preview...</pre>
        </article>

        <article class="card">
          <h3>API Keys</h3>
          <p>Create, list and revoke dynamic keys.</p>
          <div class="row inline">
            <input id="keyName" placeholder="Key name (ex: portal-main)" />
            <button id="createKey">Create key</button>
          </div>
          <div class="row">
            <button id="listKeys" class="secondary">List keys</button>
          </div>
          <div class="keys-list" id="keysList"></div>
          <pre id="keyCreated">No key created yet.</pre>
        </article>

        <article class="card">
          <h3>OAuth (X)</h3>
          <p>Start OAuth flow and open authorize URL.</p>
          <div class="row">
            <input id="redirectUri" placeholder="Redirect URI (optional)" />
            <button id="startOAuth">Start OAuth flow</button>
          </div>
          <pre id="oauthOutput">OAuth output...</pre>
        </article>

        <article class="card">
          <h3>Sync</h3>
          <p>Trigger profile sync and inspect latest job.</p>
          <div class="row inline">
            <select id="syncMode">
              <option value="manual">manual</option>
              <option value="x-browser">x-browser</option>
              <option value="x-api">x-api</option>
            </select>
            <input id="syncUsername" placeholder="x_username (optional)" />
          </div>
          <div class="row">
            <textarea id="syncText" placeholder="free_text (optional)"></textarea>
            <div class="row inline">
              <button id="triggerSync">Trigger sync</button>
              <button id="loadLatestSync" class="secondary">Latest sync</button>
            </div>
          </div>
          <pre id="syncOutput">Sync output...</pre>
        </article>

        <article class="card" style="grid-column: 1 / -1;">
          <h3>Briefing preview</h3>
          <p>Short digest from <code>/briefing</code>.</p>
          <div class="row inline">
            <button id="loadBriefing" class="secondary">Refresh briefing</button>
            <input id="briefingLimit" placeholder="limit (default 6)" />
          </div>
          <pre id="briefingOutput">Briefing preview...</pre>
        </article>
      </section>
    </main>
  </div>

  <script src="/portal.js"></script>
</body>
</html>`;

const js = `(() => {
  const $ = (id) => document.getElementById(id);

  const state = {
    key: localStorage.getItem('ni.portal.key') || '',
    workspace: localStorage.getItem('ni.portal.workspace') || '',
  };

  const out = (id, data) => {
    $(id).textContent = typeof data === 'string' ? data : JSON.stringify(data, null, 2);
  };

  function escapeHtml(value) {
    return String(value ?? '')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#39;');
  }

  function getHeaders(auth = true) {
    const headers = { 'content-type': 'application/json' };
    if (auth && state.key) headers.authorization = 'Bearer ' + state.key;
    if (state.workspace) headers['x-workspace-id'] = state.workspace;
    return headers;
  }

  async function api(path, options = {}) {
    const res = await fetch(path, {
      ...options,
      headers: {
        ...getHeaders(options.auth !== false),
        ...(options.headers || {}),
      },
    });
    const bodyText = await res.text();
    let body = bodyText;
    try { body = JSON.parse(bodyText); } catch {}
    if (!res.ok) throw new Error(typeof body === 'string' ? body : JSON.stringify(body));
    return body;
  }

  async function refreshStatus() {
    const [health, ready] = await Promise.all([fetch('/healthz').then(r => r.json()), fetch('/readyz').then(r => r.json())]);
    const badges = [];
    badges.push('<span class="badge ' + (health?.success ? 'ok' : 'bad') + '">health: ' + escapeHtml(health?.data?.status || 'unknown') + '</span>');
    badges.push('<span class="badge ' + (ready?.success ? 'ok' : 'warn') + '">ready: ' + escapeHtml(ready?.data?.status || 'unknown') + '</span>');
    $('statusBadges').innerHTML = badges.join('');
  }

  async function loadProfile() {
    const data = await api('/profile');
    out('profilePreview', data);
  }

  async function listKeys() {
    const data = await api('/keys');
    const rows = (data.keys || []).map((k) => {
      const status = k.status || 'active';
      return '<div class="key-row">'
        + '<div><strong>' + escapeHtml(k.name || 'unnamed') + '</strong><div style="color:#6b7280">' + escapeHtml(k.id || '-') + ' · ' + escapeHtml(status) + '</div></div>'
        + '<button class="danger" data-revoke="' + escapeHtml(k.id || '') + '">Revoke</button>'
        + '</div>';
    });
    $('keysList').innerHTML = rows.length ? rows.join('') : '<div style="color:#6b7280">No keys found</div>';
  }

  async function createKey() {
    const name = $('keyName').value.trim();
    const data = await api('/keys', { method: 'POST', body: JSON.stringify({ name }) });
    out('keyCreated', data);
    if (data.key) {
      state.key = data.key;
      localStorage.setItem('ni.portal.key', state.key);
      $('baseKey').value = state.key;
    }
    await listKeys();
  }

  async function revokeKey(id) {
    await api('/keys/' + encodeURIComponent(id) + '/revoke', { method: 'POST' });
    await listKeys();
  }

  async function startOAuth() {
    const redirectUri = $('redirectUri').value.trim();
    const payload = redirectUri ? { redirect_uri: redirectUri } : {};
    const data = await api('/oauth/x/start', { method: 'POST', body: JSON.stringify(payload) });
    out('oauthOutput', data);
    if (data.authorize_url) window.open(data.authorize_url, '_blank', 'noopener,noreferrer');
  }

  async function triggerSync() {
    const mode = $('syncMode').value;
    const x_username = $('syncUsername').value.trim();
    const free_text = $('syncText').value.trim();
    const payload = { mode };
    if (x_username) payload.x_username = x_username;
    if (free_text) payload.free_text = free_text;
    const data = await api('/profile/sync', { method: 'POST', body: JSON.stringify(payload) });
    out('syncOutput', data);
  }

  async function latestSync() {
    const jobs = await api('/profile/sync?limit=1');
    const item = jobs?.jobs?.[0];
    if (!item?.id) return out('syncOutput', jobs);
    const full = await api('/profile/sync/' + encodeURIComponent(item.id));
    out('syncOutput', full);
  }

  async function loadBriefing() {
    const limit = Number($('briefingLimit').value || 6);
    const data = await api('/briefing?format=digest&limit=' + (Number.isFinite(limit) ? Math.max(1, Math.min(20, limit)) : 6));
    out('briefingOutput', data.digest_markdown || data);
  }

  function bind() {
    $('baseKey').value = state.key;
    $('workspaceId').value = state.workspace;
    $('redirectUri').value = window.location.origin + '/oauth/x/callback';

    $('saveAuth').addEventListener('click', () => {
      state.key = $('baseKey').value.trim();
      state.workspace = $('workspaceId').value.trim();
      localStorage.setItem('ni.portal.key', state.key);
      localStorage.setItem('ni.portal.workspace', state.workspace);
    });

    $('refreshStatus').addEventListener('click', () => refreshStatus().catch((e) => out('profilePreview', String(e))));
    $('loadProfile').addEventListener('click', () => loadProfile().catch((e) => out('profilePreview', String(e))));
    $('listKeys').addEventListener('click', () => listKeys().catch((e) => out('keysList', String(e))));
    $('createKey').addEventListener('click', () => createKey().catch((e) => out('keyCreated', String(e))));
    $('startOAuth').addEventListener('click', () => startOAuth().catch((e) => out('oauthOutput', String(e))));
    $('triggerSync').addEventListener('click', () => triggerSync().catch((e) => out('syncOutput', String(e))));
    $('loadLatestSync').addEventListener('click', () => latestSync().catch((e) => out('syncOutput', String(e))));
    $('loadBriefing').addEventListener('click', () => loadBriefing().catch((e) => out('briefingOutput', String(e))));

    $('keysList').addEventListener('click', (ev) => {
      const btn = ev.target.closest('[data-revoke]');
      if (!btn) return;
      const id = btn.getAttribute('data-revoke');
      if (id) revokeKey(id).catch((e) => out('keyCreated', String(e)));
    });
  }

  bind();
  refreshStatus().catch(() => {});
})();`;

export async function portalRoutes(app: FastifyInstance) {
  app.get('/portal', async (_, reply) => {
    return reply.type('text/html; charset=utf-8').send(html);
  });

  app.get('/portal.js', async (_, reply) => {
    return reply.type('application/javascript; charset=utf-8').send(js);
  });
}
