import { FastifyInstance } from 'fastify';

const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>NewsIntel Portal</title>
  <style>
    :root {
      --bg: #07080a;
      --panel: #101216;
      --panel-2: #161a20;
      --line: #252b35;
      --text: #f5f7fa;
      --muted: #9aa3b2;
      --focus: #1d9bf0;
      --ok: #22c55e;
      --warn: #f59e0b;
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
      cursor: pointer;
      text-align: left;
      text-decoration: none;
      background: transparent;
      font: inherit;
      width: 100%;
      transition: background-color .18s ease, border-color .18s ease, transform .16s ease;
    }
    .nav-item:hover { background: #141924; transform: translateX(1px); }
    .nav-item.active { background:#171f2d; border-color:#2e3a52; color:#fff; }
    .nav-item svg { width:18px; height:18px; opacity: .95; }

    .main { padding: 18px; }
    .topbar {
      display: flex;
      gap: 12px;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 14px;
    }
    .title { font-size: 24px; font-weight: 750; letter-spacing: -0.01em; }
    .quick {
      display: flex;
      align-items: center;
      gap: 10px;
      border: 1px solid var(--line);
      background: #0d1118;
      border-radius: 999px;
      padding: 7px 12px;
      color: #d7deea;
      font-size: 13px;
    }
    .status-dot { display:inline-block; width:9px; height:9px; border-radius:999px; background:#6b7280; }
    .status-dot.ok { background: var(--ok); }

    .btn {
      border: 1px solid #2d3748;
      border-radius: 999px;
      padding: 9px 14px;
      font-size: 13px;
      font-weight: 700;
      background: #111827;
      color: #f8fafc;
      cursor: pointer;
      transition: transform .18s ease, background-color .2s ease, border-color .2s ease, box-shadow .2s ease;
    }
    .btn:hover {
      transform: translateY(-1px);
      border-color: #41506a;
      box-shadow: 0 10px 22px rgba(2, 8, 18, .28);
    }
    .btn.primary { background: #fff; color: #111; border-color: transparent; }
    .btn.primary:hover { background: #f1f5f9; }
    .btn.ghost { background: transparent; }
    .btn:focus-visible { outline: 3px solid var(--focus); outline-offset: 2px; }

    .view { display: none; }
    .view.active {
      display: block;
      animation: fadeSlideIn .22s ease-out;
    }

    .panel {
      border: 1px solid var(--line);
      border-radius: var(--radius);
      background: var(--panel-2);
      padding: 16px;
      margin-bottom: 12px;
    }

    h1 { margin:0 0 8px; font-size: 30px; letter-spacing: -0.01em; }
    .muted { color: var(--muted); font-size: 14px; }

    .mini {
      margin-top: 16px;
      display: grid;
      gap: 10px;
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .mini-card {
      border: 1px solid var(--line);
      border-radius: 14px;
      padding: 12px;
      background: #11151d;
      font-size: 13px;
      color: #d4d9e2;
    }


    .dashboard-grid {
      column-count: 3;
      column-gap: 14px;
      transition: opacity .2s ease, filter .25s ease;
    }
    .dashboard-grid.status-mode {
      column-count: 1;
    }
    .dashboard-grid.is-swapping {
      opacity: .78;
      filter: blur(1px);
    }
    .dashboard-grid.loading {
      pointer-events: none;
    }
    .news-card {
      position: relative;
      display: flex;
      flex-direction: column;
      justify-content: flex-end;
      border-radius: 18px;
      border: 1px solid #2f3a4c;
      background: #121722;
      overflow: hidden;
      min-height: 130px;
      transition: transform .22s ease, border-color .22s ease, box-shadow .22s ease, opacity .22s ease;
      opacity: 0;
      animation: cardFadeIn .35s ease forwards;
    }
    .news-card:hover {
      transform: translateY(-2px) scale(1.003);
      border-color: #4f6489;
      box-shadow: 0 18px 38px rgba(5, 10, 18, .42);
    }
    .news-card:focus-within {
      border-color: #4f8cff;
      box-shadow: 0 0 0 3px rgba(79, 140, 255, .2);
    }
    .news-card::before {
      content: "";
      position: absolute;
      inset: 0;
      background: linear-gradient(180deg, rgba(5,8,12,0.1) 0%, rgba(5,8,12,0.85) 70%, rgba(5,8,12,0.98) 100%);
      z-index: 1;
      pointer-events: none;
    }
    .news-bg {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      object-fit: cover;
      filter: saturate(0.9) contrast(1.04);
    }
    .news-fallback {
      position: absolute;
      inset: 0;
      display: grid;
      place-items: center;
      color: #8a97ad;
      font-size: 12px;
      background: radial-gradient(circle at 20% 10%, #20304a 0%, #151a22 42%, #0f1319 100%);
    }
    .news-content {
      position: relative;
      z-index: 2;
      padding: 14px;
      display: grid;
      gap: 8px;
    }
    .news-title {
      margin: 0;
      font-size: 15px;
      font-weight: 650;
      letter-spacing: -0.01em;
      line-height: 1.32;
      display: -webkit-box;
      -webkit-line-clamp: 3;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }
    .news-meta {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
      color: #bdc7d9;
      font-size: 12px;
    }
    .news-source {
      opacity: .88;
      font-weight: 500;
    }
    .news-divider {
      opacity: .55;
      font-size: 10px;
    }
    .pill {
      border: 1px solid #344764;
      border-radius: 999px;
      padding: 2px 8px;
      font-size: 11px;
      font-weight: 650;
      color: #e0e8f7;
      background: rgba(18,24,36,.45);
      backdrop-filter: blur(3px);
    }
    .news-card {
      break-inside: avoid;
      margin: 0 0 12px;
      min-height: 170px;
    }
    .news-card.hero { min-height: 520px; }
    .news-card.tall { min-height: 420px; }
    .news-card.medium { min-height: 300px; }
    .news-card.small { min-height: 220px; }

    .news-card.hero .news-title {
      font-size: 28px;
      line-height: 1.12;
      -webkit-line-clamp: 4;
    }

    .news-card.hero .news-content {
      padding: 20px;
    }

    .empty {
      border: 1px dashed #334155;
      border-radius: 16px;
      padding: 22px;
      color: var(--muted);
      text-align: center;
      background: #0f141d;
    }
    .status-card {
      border: 1px dashed #334155;
      border-radius: 16px;
      padding: 22px;
      text-align: center;
      background: linear-gradient(180deg, #0f141d 0%, #0d1219 100%);
      display: grid;
      gap: 8px;
      justify-items: center;
    }
    .status-icon { font-size: 20px; opacity: .95; }
    .status-title { font-size: 15px; font-weight: 650; color: #e5eaf3; }
    .status-help { color: var(--muted); font-size: 13px; max-width: 540px; }

    .feed-loader {
      display: none;
      position: fixed;
      left: 50%;
      bottom: 26px;
      transform: translateX(-50%);
      z-index: 40;
      align-items: center;
      gap: 10px;
      color: #dbe7ff;
      font-size: 13px;
      padding: 11px 16px;
      border: 1px solid #344764;
      border-radius: 999px;
      background: rgba(11, 16, 24, 0.88);
      backdrop-filter: blur(10px);
      box-shadow: 0 14px 30px rgba(2, 8, 20, 0.38);
    }
    .feed-loader.active { display: inline-flex; }
    .feed-loader.done {
      display: inline-flex;
      border-color: #2e4b3a;
      color: #bde8cc;
    }
    .feed-loader .dots { display: inline-flex; gap: 4px; }
    .feed-loader .dot {
      width: 6px;
      height: 6px;
      border-radius: 999px;
      background: #9bb6e5;
      animation: dotPulse 1s ease-in-out infinite;
    }
    .feed-loader .dot:nth-child(2) { animation-delay: .12s; }
    .feed-loader .dot:nth-child(3) { animation-delay: .24s; }

    .news-card.reveal {
      opacity: 0;
      transform: translateY(10px) scale(.995);
      transition: opacity .35s ease, transform .35s ease;
      animation: none;
    }
    .news-card.reveal.in-view {
      opacity: 1;
      transform: translateY(0) scale(1);
    }

    @keyframes dotPulse {
      0%, 80%, 100% { opacity: .35; transform: translateY(0); }
      40% { opacity: 1; transform: translateY(-2px); }
    }
    @keyframes cardFadeIn { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: translateY(0); } }

    .setting-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      border: 1px solid var(--line);
      border-radius: 14px;
      padding: 12px;
      background: #0f141d;
      margin-top: 10px;
    }

    @keyframes fadeSlideIn {
      from { opacity: .0; transform: translateY(4px); }
      to { opacity: 1; transform: translateY(0); }
    }

    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after {
        animation: none !important;
        transition: none !important;
      }
    }

    @media (max-width: 1180px) {
      .app { grid-template-columns: 88px minmax(0, 1fr); }
      .left .label, .brand span { display:none; }
      .nav-item { justify-content:center; }
      .dashboard-grid { column-count: 2; }
    }

    .news-card.skeleton {
      border-color: #263246;
      background: linear-gradient(100deg, #131a25 20%, #1b2433 45%, #131a25 70%);
      background-size: 220% 100%;
      animation: skeletonShimmer 1.2s ease-in-out infinite;
      opacity: 1;
    }
    .news-card.skeleton::after {
      content: '';
      position: absolute;
      inset: auto 14px 14px 14px;
      height: 36%;
      border-radius: 12px;
      background: linear-gradient(to top, rgba(3,8,16,.48), rgba(3,8,16,.18));
    }
    @keyframes skeletonShimmer {
      0% { background-position: 100% 0; }
      100% { background-position: -100% 0; }
    }

    @media (max-width: 760px) {
      .app { grid-template-columns: 1fr; padding: 10px; }
      .shell { min-height: auto; }
      .left { display:none; }
      .main { padding: 14px; }
      .title { font-size: 20px; }
      h1 { font-size: 24px; }
      .mini { grid-template-columns: 1fr; }
      .dashboard-grid { column-count: 1; }
      .news-card { min-height: 200px; }
      .news-content { padding: 13px; }
      .topbar { flex-wrap: wrap; }
    }
  </style>
</head>
<body>
  <div class="app">
    <aside class="shell left" aria-label="Navigation">
      <div class="brand">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 12h16M12 4v16"/></svg>
        <span>NewsIntel</span>
      </div>
      <nav class="nav">
        <button class="nav-item active" data-view="connect">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 12l4 4L20 4"/></svg><span class="label">Connect</span>
        </button>
        <button class="nav-item" data-view="dashboard">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 20V10M12 20V4M20 20v-7"/></svg><span class="label">Feed</span>
        </button>
        <button class="nav-item" data-view="apikey">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m7 14 3-3 7-7a2.1 2.1 0 0 1 3 3l-7 7-3 3-5 1z"/></svg><span class="label">API Key</span>
        </button>
        <a class="nav-item" href="/docs">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5V4.5A2.5 2.5 0 0 1 6.5 2z"/></svg><span class="label">Docs</span>
        </a>
        <button class="nav-item" data-view="settings">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z"/><path d="M3 12h2m14 0h2M12 3v2m0 14v2M5.6 5.6l1.4 1.4m10 10 1.4 1.4M18.4 5.6 17 7m-10 10-1.4 1.4"/></svg><span class="label">Settings</span>
        </button>
      </nav>
    </aside>

    <main class="shell main">
      <header class="topbar">
        <div>
          <div class="title">NewsIntel Portal</div>
          <div class="muted">Masonry feed with infinite scroll, prioritized by focus score.</div>
        </div>
        <div style="display:flex; gap:8px; align-items:center;">
          <div class="quick"><span id="healthDot" class="status-dot"></span><span id="healthText">Checking service...</span></div>
          <button id="refreshBtn" class="btn" aria-label="Refresh feed now">Refresh feed</button>
        </div>
      </header>

      <section id="view-connect" class="view active">
        <div class="panel">
          <h1>Connect your X account</h1>
          <p class="muted">One quick OAuth step: authorize on X, then keep your API key cached in this browser for faster access.</p>
          <button id="connectX" class="btn primary" aria-label="Connect with X" style="margin-top:10px;">
            Connect with X now
          </button>
          <div id="connectTokenCard" class="mini-card" style="margin-top:12px; display:none;">
            <div style="display:flex; justify-content:space-between; gap:10px; align-items:center; flex-wrap:wrap;">
              <strong>Valid token cached in this browser</strong>
              <button id="toggleTokenVisibility" class="btn" type="button">Show token</button>
            </div>
            <div id="connectTokenValue" style="margin-top:10px; word-break:break-all; font-family:ui-monospace,SFMono-Regular,Menlo,monospace; font-size:12px;"></div>
          </div>
          <div class="mini">
            <div class="mini-card">1) Click <strong>Connect with X now</strong></div>
            <div class="mini-card">2) Approve access on X</div>
            <div class="mini-card">3) Copy your local API key</div>
            <div class="mini-card">4) Refresh and explore your feed</div>
          </div>
        </div>
      </section>

      <section id="view-dashboard" class="view">
        <div class="panel">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; margin-bottom:12px;">
            <strong style="font-size:16px; letter-spacing:-0.01em;">News Feed</strong>
            <span id="feedMeta" class="muted">Connect with X to load your feed</span>
          </div>
          <div id="dashboardGrid" class="dashboard-grid" aria-live="polite"></div>
          <div id="scrollSentinel" style="height:1px"></div>
          <div id="feedLoader" class="feed-loader" aria-live="polite">
            <span class="spinner" aria-hidden="true"></span>
            <span>Loading more news...</span>
          </div>
        </div>
      </section>

      <section id="view-apikey" class="view">
        <div class="panel">
          <strong>Cached API key (local only)</strong>
          <div id="cachedKeyCard" class="mini-card" style="margin-top:10px; display:none;">
            <div id="cachedKey" style="word-break:break-all; font-family:ui-monospace,SFMono-Regular,Menlo,monospace; font-size:12px;"></div>
            <div style="margin-top:10px; display:flex; gap:8px; flex-wrap:wrap;">
              <button id="copyCachedKey" class="btn" aria-label="Copy cached API key">Copy API key</button>
              <button id="clearCachedKey" class="btn ghost" aria-label="Clear cached API key">Clear local key</button>
            </div>
          </div>
          <p id="noKeyHint" class="muted" style="margin-top:10px;">No local API key yet. Connect with X first, then return here to copy it.</p>
        </div>
      </section>

      <section id="view-settings" class="view">
        <div class="panel">
          <strong>Settings</strong>
          <div class="setting-row">
            <div>
              <div>Auto-refresh dashboard</div>
              <div class="muted" style="font-size:12px;">When enabled, refreshes every 2 minutes</div>
            </div>
            <label><input id="autoRefresh" type="checkbox" /></label>
          </div>
          <div class="setting-row">
            <div>
              <div>Preferred source endpoint</div>
              <div class="muted" style="font-size:12px;">Try briefing sections first, then fallback to /news/search</div>
            </div>
            <span class="pill">Auto</span>
          </div>
        </div>
      </section>

    </main>
  </div>

  <script src="/portal.js?v=20260310w"></script>
</body>
</html>`;

const js = `(() => {
  const healthDot = document.getElementById('healthDot');
  const healthText = document.getElementById('healthText');
  const dashboardGrid = document.getElementById('dashboardGrid');
  const feedMeta = document.getElementById('feedMeta');
  const autoRefresh = document.getElementById('autoRefresh');
  const feedLoader = document.getElementById('feedLoader');
  const scrollSentinel = document.getElementById('scrollSentinel');

  let refreshTimer = null;

  function log(message) {
    void message;
  }

  function getApiKey() {
    try {
      return localStorage.getItem('newsintel_api_key') || '';
    } catch {
      return '';
    }
  }

  function setActiveView(view) {
    document.querySelectorAll('.nav-item').forEach((item) => {
      const active = item.getAttribute('data-view') === view;
      item.classList.toggle('active', active);
      if (active) item.setAttribute('aria-current', 'page');
      else item.removeAttribute('aria-current');
    });
    document.querySelectorAll('.view').forEach((panel) => panel.classList.remove('active'));
    const panel = document.getElementById('view-' + view);
    if (panel) panel.classList.add('active');
  }

  async function checkHealth() {
    try {
      const res = await fetch('/healthz');
      const body = await res.json();
      const ok = Boolean(body && body.success);
      if (healthDot) healthDot.classList.toggle('ok', ok);
      if (healthText) healthText.textContent = ok ? 'Service online' : 'Service unavailable';
    } catch {
      if (healthText) healthText.textContent = 'Service unavailable';
    }
  }

  let tokenVisible = false;

  function maskToken(token) {
    if (!token) return '';
    if (token.length <= 12) return '••••••';
    return token.slice(0, 8) + '••••••••••••' + token.slice(-4);
  }

  function updateCachedKeyUi() {
    const card = document.getElementById('cachedKeyCard');
    const el = document.getElementById('cachedKey');
    const hint = document.getElementById('noKeyHint');
    const connectCard = document.getElementById('connectTokenCard');
    const connectValue = document.getElementById('connectTokenValue');
    const toggleBtn = document.getElementById('toggleTokenVisibility');

    if (!card || !el || !hint) return;
    const key = getApiKey();

    if (key) {
      card.style.display = 'block';
      el.textContent = key;
      hint.style.display = 'none';

      if (connectCard && connectValue) {
        connectCard.style.display = 'block';
        connectValue.textContent = tokenVisible ? key : maskToken(key);
      }
      if (toggleBtn) {
        toggleBtn.textContent = tokenVisible ? 'Hide token' : 'Show token';
      }
    } else {
      card.style.display = 'none';
      el.textContent = '';
      hint.style.display = 'block';

      if (connectCard) connectCard.style.display = 'none';
      if (connectValue) connectValue.textContent = '';
      if (toggleBtn) toggleBtn.textContent = 'Show token';
      tokenVisible = false;
    }
  }

  let feedItems = [];
  let feedPage = 1;
  let feedHasMore = true;
  let loadingMore = false;
  let authBlocked = false;
  let consecutiveNoopLoads = 0;
  const seenIds = new Set();

  function cardSizeClass(score, index) {
    if (index === 0) return 'hero';
    if (index < 3) return 'tall';
    if (score >= 0.74) return 'tall';
    if (score >= 0.6 || index % 5 === 0) return 'medium';
    return 'small';
  }

  function renderSkeletonCards() {
    if (!dashboardGrid) return;
    dashboardGrid.classList.remove('status-mode');
    dashboardGrid.classList.add('loading');
    dashboardGrid.innerHTML = ['hero','tall','medium','small','medium','small']
      .map((cls) => '<article class="news-card skeleton ' + cls + '"></article>')
      .join('');
  }

  function escapeHtml(input) {
    return String(input || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function renderStatusCard(title, helpText, tone) {
    if (!dashboardGrid) return;
    const role = tone === 'error' ? 'alert' : 'status';
    const live = tone === 'error' ? 'assertive' : 'polite';
    dashboardGrid.classList.remove('loading');
    dashboardGrid.classList.add('status-mode');
    dashboardGrid.innerHTML =
      '<div class="status-card" role="' + role + '" aria-live="' + live + '">' +
        '<div class="status-title">' + escapeHtml(title) + '</div>' +
        '<div class="status-help">' + escapeHtml(helpText) + '</div>' +
      '</div>';
  }

  function renderConnectRequiredCard(title, helpText) {
    if (!dashboardGrid) return;
    dashboardGrid.classList.remove('loading');
    dashboardGrid.classList.add('status-mode');
    dashboardGrid.innerHTML =
      '<div class="status-card" role="alert" aria-live="assertive">' +
        '<div class="status-title">' + escapeHtml(title) + '</div>' +
        '<div class="status-help">' + escapeHtml(helpText) + '</div>' +
        '<div style="margin-top:8px">' +
          '<button id="reconnectXFromStatus" class="btn primary" type="button">Connect with X</button>' +
        '</div>' +
      '</div>';

    const btn = document.getElementById('reconnectXFromStatus');
    if (btn) {
      btn.addEventListener('click', () => {
        setActiveView('connect');
        const connectBtn = document.getElementById('connectX');
        if (connectBtn) {
          connectBtn.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
        setTimeout(() => {
          startConnect().catch(() => {
            renderStatusCard('Could not start X connection', 'Please try again in a few seconds.', 'error');
          });
        }, 120);
      });
    }
  }

  function formatPublishedAt(value) {
    if (!value) return '';
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return '';

    try {
      return new Intl.DateTimeFormat(undefined, {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      }).format(d);
    } catch {
      return d.toLocaleString();
    }
  }

  let cardRevealObserver = null;
  function ensureCardRevealObserver() {
    if (cardRevealObserver || !('IntersectionObserver' in window)) return;
    cardRevealObserver = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          entry.target.classList.add('in-view');
          cardRevealObserver.unobserve(entry.target);
        }
      }
    }, { root: null, rootMargin: '0px 0px -12% 0px', threshold: 0.12 });
  }

  function bindCardReveal() {
    ensureCardRevealObserver();
    if (!dashboardGrid || !cardRevealObserver) return;
    dashboardGrid.querySelectorAll('.news-card:not(.skeleton):not(.in-view)').forEach((el) => {
      el.classList.add('reveal');
      cardRevealObserver.observe(el);
    });
  }

  function smoothSwapGrid(html, append = false) {
    if (!dashboardGrid) return;
    if (append) {
      dashboardGrid.insertAdjacentHTML('beforeend', html);
      requestAnimationFrame(() => bindCardReveal());
      return;
    }

    dashboardGrid.classList.add('is-swapping');
    requestAnimationFrame(() => {
      dashboardGrid.innerHTML = html;
      dashboardGrid.classList.remove('loading');
      requestAnimationFrame(() => {
        dashboardGrid.classList.remove('is-swapping');
        bindCardReveal();
      });
    });
  }

  function renderCards(items, append = false, startIndex = 0) {
    if (!dashboardGrid) return;
    dashboardGrid.classList.remove('status-mode');

    if (!items.length && !append) {
      renderStatusCard(
        'No stories found right now',
        'Try Refresh feed in a minute. If this keeps happening, verify your API key and source availability.',
        'empty'
      );
      return;
    }

    const html = items
      .map((item, localIndex) => {
        const title = escapeHtml(item.title || 'Untitled');
        const source = escapeHtml(item.source_name || item.source || 'News Source');
        const score = Number(item.focus_score || 0);
        const scoreLabel = (score * 100).toFixed(0) + '% focus';
        const image = item.image_url || item.thumbnail_url || null;
        const href = item.url ? String(item.url) : '#';
        const published = formatPublishedAt(item.published_at || item.created_at || item.fetched_at);
        const globalIndex = startIndex + localIndex;
        const sizeClass = cardSizeClass(score, globalIndex);

        const media = image
          ? '<img class="news-bg" src="' + escapeHtml(image) + '" alt="" loading="lazy" referrerpolicy="no-referrer" />'
          : '<div class="news-fallback">No image available</div>';

        return (
          '<article class="news-card ' + sizeClass + '">' +
            media +
            '<a class="news-content" href="' + escapeHtml(href) + '" target="_blank" rel="noopener noreferrer">' +
              '<h3 class="news-title">' + title + '</h3>' +
              '<div class="news-meta">' +
                '<span class="pill">' + scoreLabel + '</span>' +
                '<span class="news-source">' + source + '</span>' +
                (published ? ('<span class="news-divider">•</span><span>' + escapeHtml(published) + '</span>') : '') +
              '</div>' +
            '</a>' +
          '</article>'
        );
      })
      .join('');

    smoothSwapGrid(html, append);
  }

  async function loadFromNews(headers, page = 1) {
    const res = await fetch('/news/search?limit=24&page=' + page + '&lang=pt,en', { headers });
    if (!res.ok) {
      let payload = null;
      try { payload = await res.json(); } catch {}
      const err = new Error((payload && payload.message) || ('news_failed_' + res.status));
      err.status = res.status;
      err.payload = payload;
      throw err;
    }
    const body = await res.json();
    return {
      items: Array.isArray(body && body.items) ? body.items : [],
      count: Number((body && body.count) || 0),
    };
  }

  async function loadMoreNews() {
    if (loadingMore || authBlocked) return;

    const key = getApiKey();
    if (!key) return;
    const headers = { Authorization: 'Bearer ' + key };

    loadingMore = true;
    if (feedLoader) {
      feedLoader.classList.remove('done');
      feedLoader.classList.add('active');
      feedLoader.innerHTML = '<span class="dots"><span class="dot"></span><span class="dot"></span><span class="dot"></span></span><span>Loading more stories...</span>';
    }
    try {
      const page = feedPage + 1;
      const next = await loadFromNews(headers, page);
      const incoming = (next.items || []).filter((item) => {
        const id = String(item && item.id ? item.id : '');
        if (!id || seenIds.has(id)) return false;
        seenIds.add(id);
        return true;
      });

      if (incoming.length === 0) {
        // reached current tail: probe latest page to append newly published stories
        feedPage = 0;
        const latest = await loadFromNews(headers, 1);
        const fresh = (latest.items || []).filter((item) => {
          const id = String(item && item.id ? item.id : '');
          if (!id || seenIds.has(id)) return false;
          seenIds.add(id);
          return true;
        });

        if (fresh.length > 0) {
          consecutiveNoopLoads = 0;
          feedItems = fresh.concat(feedItems);
          renderCards(feedItems, false, 0);
        } else {
          consecutiveNoopLoads += 1;
        }
      } else {
        consecutiveNoopLoads = 0;
        feedPage = page;
        feedItems = feedItems.concat(incoming);
        renderCards(incoming, true, feedItems.length - incoming.length);
      }

      if (feedMeta) {
        const now = new Date();
        feedMeta.textContent = feedItems.length + ' cards • updated ' + now.toLocaleTimeString();
      }
      authBlocked = false;
    } catch (error) {
      if (error && error.status === 401) {
        authBlocked = true;
        consecutiveNoopLoads = 3;
        renderConnectRequiredCard(
          'Your session has expired',
          'Reconnect your X account to continue with your personalized feed.'
        );
        if (feedMeta) feedMeta.textContent = 'Reconnect required';
      } else if (error && error.status === 429 && feedLoader) {
        const msg = String((error.payload && error.payload.message) || 'Too many requests. Please retry shortly.');
        const m = msg.match(/retry in\s+(\d+)\s+seconds?/i);
        const secs = m ? m[1] : null;
        feedLoader.classList.add('done');
        feedLoader.innerHTML = '<span>⏳</span><span>Hold on, syncing your feed. ' + (secs ? ('Try again in ' + secs + 's.') : 'Please retry in a moment.') + '</span>';
      }
      // keep infinite flow alive; next scroll attempt retries
    } finally {
      loadingMore = false;
      if (feedLoader) feedLoader.classList.remove('active');

      if (consecutiveNoopLoads >= 3 && feedLoader) {
        feedLoader.classList.add('done');
        feedLoader.innerHTML = '<span>✔</span><span>You are up to date</span>';
        setTimeout(() => feedLoader.classList.remove('done'), 1800);
      }

      const nearBottom = window.innerHeight + window.scrollY >= document.body.offsetHeight - 900;
      if (nearBottom && consecutiveNoopLoads < 3 && !authBlocked) {
        setTimeout(() => {
          loadMoreNews().catch(() => {});
        }, 180);
      }
    }
  }

  async function refreshDashboard() {
    const key = getApiKey();
    if (!key) {
      authBlocked = true;
      renderConnectRequiredCard(
        'Connect your X account',
        'Connect once to unlock your personalized feed.'
      );
      if (dashboardGrid) dashboardGrid.setAttribute('aria-busy', 'false');
      if (feedMeta) feedMeta.textContent = 'Connect with X first';
      log('No API key found in local cache. Connect with X first.');
      return;
    }

    authBlocked = false;

    const headers = {
      Authorization: 'Bearer ' + key,
    };

    if (feedMeta) feedMeta.textContent = 'Loading feed...';
    if (dashboardGrid) dashboardGrid.setAttribute('aria-busy', 'true');
    renderSkeletonCards();

    try {
      const first = await loadFromNews(headers, 1);
      const sorted = (Array.isArray(first.items) ? first.items : [])
        .filter(Boolean)
        .sort((a, b) => Number(b.focus_score || 0) - Number(a.focus_score || 0));

      feedItems = [];
      feedPage = 1;
      feedHasMore = true;
      consecutiveNoopLoads = 0;
      seenIds.clear();
      for (const item of sorted) {
        if (item && item.id) seenIds.add(String(item.id));
      }
      feedItems = sorted;

      renderCards(feedItems, false, 0);
      if (dashboardGrid) dashboardGrid.setAttribute('aria-busy', 'false');

      if (feedMeta) {
        const now = new Date();
        feedMeta.textContent = feedItems.length + ' cards • updated ' + now.toLocaleTimeString();
      }

      log('Feed refreshed successfully. Scroll down to load more news.');
    } catch (error) {
      if (dashboardGrid) dashboardGrid.setAttribute('aria-busy', 'false');

      if (error && error.status === 429) {
        const msg = String((error.payload && error.payload.message) || 'Rate limit exceeded');
        const m = msg.match(/retry in\s+(\d+)\s+seconds?/i);
        const secs = m ? m[1] : null;
        renderStatusCard(
          'Please wait a moment',
          secs
            ? ('We are receiving many requests right now. Try again in ' + secs + ' seconds.')
            : 'We are receiving many requests right now. Try again in a few seconds.',
          'error'
        );
        if (feedMeta) feedMeta.textContent = 'Waiting for request window';
      } else if (error && error.status === 401) {
        renderConnectRequiredCard(
          'Your session has expired',
          'Reconnect your X account to continue with your personalized feed.'
        );
        if (feedMeta) feedMeta.textContent = 'Reconnect required';
      } else {
        renderStatusCard(
          'We could not load your feed',
          'Check service status and try again.',
          'error'
        );
        if (feedMeta) feedMeta.textContent = 'Feed unavailable';
      }

      log('Could not load dashboard data. Check API key or service status.\\n\\n' + String((error && error.message) || error));
    }
  }

  async function startConnect() {
    const redirectUri = window.location.origin + '/oauth/x/callback';
    log('Starting secure X connection...');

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

    log('Redirecting to X for authorization...');
    window.location.href = body.authorize_url;
  }

  function syncAutoRefresh() {
    if (refreshTimer) {
      clearInterval(refreshTimer);
      refreshTimer = null;
    }

    if (autoRefresh && autoRefresh.checked) {
      refreshTimer = setInterval(() => {
        refreshDashboard().catch(() => {});
      }, 120000);
    }
  }

  document.querySelectorAll('.nav-item').forEach((item) => {
    item.addEventListener('click', () => {
      const view = item.getAttribute('data-view');
      if (!view) return;
      setActiveView(view);
      if (view === 'dashboard') refreshDashboard().catch(() => {});
    });
  });

  document.getElementById('connectX')?.addEventListener('click', () => {
    startConnect().catch((err) => {
      log('Could not start X connection. Please try again.\\n\\n' + String((err && err.message) || err));
    });
  });

  document.getElementById('refreshBtn')?.addEventListener('click', () => {
    refreshDashboard().catch(() => {});
    checkHealth().catch(() => {});
  });

  document.getElementById('copyCachedKey')?.addEventListener('click', async () => {
    const key = getApiKey();
    if (!key) return;
    try {
      await navigator.clipboard.writeText(key);
      log('API key copied to clipboard.');
    } catch {
      log('Could not copy automatically. Select and copy the key manually.');
    }
  });

  document.getElementById('toggleTokenVisibility')?.addEventListener('click', () => {
    tokenVisible = !tokenVisible;
    updateCachedKeyUi();
  });

  document.getElementById('clearCachedKey')?.addEventListener('click', () => {
    try { localStorage.removeItem('newsintel_api_key'); } catch {}
    updateCachedKeyUi();
    renderStatusCard(
      'Local API key removed',
      'Use Connect with X again to create a new local key, then refresh your feed.',
      'empty'
    );
    log('Cached key cleared from this browser.');
  });

  autoRefresh?.addEventListener('change', () => {
    syncAutoRefresh();
    log(autoRefresh.checked ? 'Auto-refresh enabled (2min).' : 'Auto-refresh disabled.');
  });

  if (scrollSentinel && 'IntersectionObserver' in window) {
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (e.isIntersecting) loadMoreNews().catch(() => {});
      }
    }, { root: null, rootMargin: '900px 0px 900px 0px', threshold: 0.01 });
    io.observe(scrollSentinel);
  } else {
    window.addEventListener('scroll', () => {
      const nearBottom = window.innerHeight + window.scrollY >= document.body.offsetHeight - 900;
      if (nearBottom) loadMoreNews().catch(() => {});
    }, { passive: true });
  }

  checkHealth().catch(() => {});
  updateCachedKeyUi();
  refreshDashboard().catch(() => {});
  syncAutoRefresh();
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

  app.get('/favicon.ico', async (_, reply) => {
    return reply.code(204).send();
  });
}
