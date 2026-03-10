import { FastifyInstance } from 'fastify';

const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>NewsIntel</title>
  <style>
    :root {
      --bg: #000000;
      --elevated: #16181c;
      --line: #2f3336;
      --text: #e7e9ea;
      --muted: #71767b;
      --focus: #1d9bf0;
      --focus-hover: #1a8cd8;
      --ok: #00ba7c;
      --hover: #080808;
    }
    * { box-sizing: border-box; margin: 0; }
    body {
      background: var(--bg);
      color: var(--text);
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      line-height: 1.3125;
    }
    a { color: inherit; text-decoration: none; }

    /* === 3-COLUMN LAYOUT === */
    .app {
      max-width: 1265px;
      margin: 0 auto;
      min-height: 100vh;
      display: grid;
      grid-template-columns: 275px minmax(0, 600px) 350px;
      gap: 0;
    }

    /* === LEFT SIDEBAR === */
    .left {
      position: sticky;
      top: 0;
      height: 100vh;
      display: flex;
      flex-direction: column;
      padding: 4px 12px 20px;
      overflow-y: auto;
    }
    .brand {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 12px;
      font-weight: 700;
      font-size: 18px;
      border-radius: 9999px;
      width: fit-content;
      cursor: pointer;
      transition: background-color .2s;
    }
    .brand:hover { background: var(--hover); }
    .brand svg { width: 28px; height: 28px; }
    .nav { display: flex; flex-direction: column; gap: 2px; margin-top: 2px; flex: 1; }
    .nav-item {
      display: inline-flex;
      align-items: center;
      gap: 20px;
      padding: 12px;
      border-radius: 9999px;
      border: none;
      background: transparent;
      color: var(--text);
      font-size: 20px;
      font-weight: 400;
      cursor: pointer;
      text-align: left;
      text-decoration: none;
      font-family: inherit;
      width: auto;
      transition: background-color .2s;
    }
    .nav-item:hover { background: var(--hover); }
    .nav-item.active { font-weight: 700; }
    .nav-item svg { width: 26px; height: 26px; stroke-width: 2; }
    .nav-item.active svg { stroke-width: 2.5; }
    .nav-action {
      background: var(--focus);
      color: #fff;
      border: none;
      border-radius: 9999px;
      padding: 16px 0;
      width: 90%;
      font-size: 17px;
      font-weight: 700;
      margin: 16px auto 0;
      cursor: pointer;
      font-family: inherit;
      transition: background-color .2s;
    }
    .nav-action:hover { background: var(--focus-hover); }

    /* === CENTER FEED === */
    .main {
      border-left: 1px solid var(--line);
      border-right: 1px solid var(--line);
      min-height: 100vh;
    }
    .feed-header {
      position: sticky;
      top: 0;
      z-index: 10;
      background: rgba(0, 0, 0, 0.65);
      backdrop-filter: blur(12px);
      border-bottom: 1px solid var(--line);
      padding: 0 16px;
    }
    .feed-header-top {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 12px 0 0;
    }
    .feed-header-title {
      font-size: 20px;
      font-weight: 700;
    }
    .feed-header-status {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 13px;
      color: var(--muted);
    }
    .status-dot { display: inline-block; width: 8px; height: 8px; border-radius: 50%; background: var(--muted); }
    .status-dot.ok { background: var(--ok); }
    .feed-tabs {
      display: flex;
      border-bottom: none;
    }
    .feed-tab {
      flex: 1;
      padding: 16px 0;
      text-align: center;
      font-size: 15px;
      color: var(--muted);
      font-weight: 500;
      cursor: pointer;
      border: none;
      background: transparent;
      font-family: inherit;
      position: relative;
      transition: background-color .2s, color .2s;
    }
    .feed-tab:hover { background: var(--hover); }
    .feed-tab.active { font-weight: 700; color: var(--text); }
    .feed-tab.active::after {
      content: '';
      position: absolute;
      bottom: 0;
      left: 50%;
      transform: translateX(-50%);
      width: 56px;
      height: 4px;
      border-radius: 4px;
      background: var(--focus);
    }
    .feed-meta {
      padding: 4px 16px 8px;
      font-size: 13px;
      color: var(--muted);
    }

    /* === VIEW SYSTEM === */
    .view { display: none; }
    .view.active { display: block; }

    /* === NEWS POSTS === */
    .post-list {
      display: flex;
      flex-direction: column;
    }
    .post {
      display: flex;
      gap: 12px;
      padding: 12px 16px;
      border-bottom: 1px solid var(--line);
      cursor: pointer;
      transition: background-color .2s;
      text-decoration: none;
      color: inherit;
    }
    .post:hover { background: var(--hover); }
    .post-avatar {
      width: 40px;
      height: 40px;
      border-radius: 50%;
      background: var(--elevated);
      display: grid;
      place-items: center;
      font-size: 16px;
      font-weight: 700;
      color: var(--text);
      flex-shrink: 0;
    }
    .post-body { flex: 1; min-width: 0; }
    .post-header {
      display: flex;
      align-items: center;
      gap: 4px;
      font-size: 15px;
      line-height: 1.2;
    }
    .post-source { font-weight: 700; }
    .post-handle { color: var(--muted); font-weight: 400; }
    .post-sep { color: var(--muted); }
    .post-time { color: var(--muted); font-weight: 400; }
    .post-title {
      margin-top: 4px;
      font-size: 15px;
      font-weight: 400;
      line-height: 1.3125;
    }
    .post-image {
      width: 100%;
      height: auto;
      aspect-ratio: 16 / 9;
      border-radius: 16px;
      margin-top: 12px;
      object-fit: cover;
      border: 1px solid var(--line);
    }
    .post-actions {
      display: flex;
      justify-content: space-between;
      max-width: 425px;
      margin-top: 12px;
      color: var(--muted);
      font-size: 13px;
    }
    .post-action {
      display: flex;
      align-items: center;
      gap: 4px;
      padding: 4px 8px;
      border-radius: 9999px;
      transition: color .2s, background .2s;
      cursor: pointer;
    }
    .post-action:hover { color: var(--focus); background: rgba(29, 155, 240, 0.1); }
    .post-action svg { width: 18px; height: 18px; }

    /* === RIGHT SIDEBAR === */
    .right {
      position: sticky;
      top: 0;
      height: 100vh;
      overflow-y: auto;
      padding: 4px 16px;
    }
    .search-box {
      position: sticky;
      top: 0;
      z-index: 10;
      padding: 12px 0;
      background: var(--bg);
    }
    .search-box input {
      width: 100%;
      background: #202327;
      border: 1px solid transparent;
      border-radius: 9999px;
      padding: 12px 16px 12px 44px;
      color: var(--text);
      font-size: 15px;
      font-family: inherit;
      outline: none;
      transition: border-color .2s, background .2s, box-shadow .2s;
    }
    .search-box input:focus {
      background: transparent;
      border-color: var(--focus);
      box-shadow: 0 0 0 1px var(--focus);
    }
    .search-box .search-icon {
      position: absolute;
      left: 14px;
      top: 50%;
      transform: translateY(-50%);
      color: var(--muted);
      pointer-events: none;
    }
    .search-box .search-icon svg { width: 18px; height: 18px; }
    .trending-panel {
      background: var(--elevated);
      border-radius: 16px;
      overflow: hidden;
      margin-bottom: 16px;
    }
    .trending-panel h2 {
      font-size: 20px;
      font-weight: 700;
      padding: 12px 16px;
    }
    .trending-item {
      padding: 12px 16px;
      display: flex;
      flex-direction: column;
      gap: 2px;
      transition: background-color .2s;
      cursor: pointer;
    }
    .trending-item:hover { background: rgba(255, 255, 255, 0.03); }
    .trending-label { font-size: 13px; color: var(--muted); }
    .trending-title { font-size: 15px; font-weight: 700; }
    .trending-count { font-size: 13px; color: var(--muted); }
    .trending-show-more {
      padding: 16px;
      color: var(--focus);
      font-size: 15px;
      cursor: pointer;
      transition: background-color .2s;
    }
    .trending-show-more:hover { background: rgba(255, 255, 255, 0.03); }
    .footer-links {
      padding: 16px 4px;
      font-size: 13px;
      color: var(--muted);
    }
    .footer-links a { color: var(--muted); }
    .footer-links a:hover { text-decoration: underline; }

    /* === BUTTONS === */
    .btn {
      background: transparent;
      border: 1px solid #536471;
      border-radius: 9999px;
      padding: 8px 16px;
      font-size: 15px;
      font-weight: 700;
      color: var(--text);
      cursor: pointer;
      font-family: inherit;
      transition: background-color .2s, border-color .2s;
    }
    .btn:hover { background: rgba(239, 243, 244, 0.1); border-color: var(--muted); }
    .btn.primary { background: var(--focus); color: #fff; border-color: transparent; }
    .btn.primary:hover { background: var(--focus-hover); }
    .btn.ghost { border-color: transparent; }
    .btn:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }

    /* === PANELS (connect, apikey, settings) === */
    .panel {
      padding: 20px 16px;
      border-bottom: 1px solid var(--line);
    }
    .panel h1 { font-size: 23px; font-weight: 700; margin-bottom: 8px; }
    .panel .muted { color: var(--muted); font-size: 15px; line-height: 1.4; }
    .panel .mini {
      margin-top: 16px;
      display: flex;
      flex-direction: column;
      gap: 0;
    }
    .panel .mini-card {
      padding: 16px;
      font-size: 15px;
      color: var(--text);
      border-bottom: 1px solid var(--line);
    }
    .panel .mini-card:last-child { border-bottom: none; }
    .token-card {
      margin-top: 12px;
      background: var(--elevated);
      border: 1px solid var(--line);
      border-radius: 16px;
      padding: 16px;
    }
    .token-mono {
      word-break: break-all;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 13px;
      margin-top: 10px;
      color: var(--muted);
    }
    .setting-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      padding: 16px 0;
      border-bottom: 1px solid var(--line);
    }
    .setting-row:last-child { border-bottom: none; }
    .setting-label { font-size: 15px; }
    .setting-desc { font-size: 13px; color: var(--muted); }
    .pill {
      border: 1px solid var(--line);
      border-radius: 9999px;
      padding: 4px 12px;
      font-size: 13px;
      font-weight: 700;
      color: var(--text);
      background: var(--elevated);
    }

    /* === STATUS CARDS === */
    .status-card {
      padding: 32px 16px;
      text-align: center;
      display: flex;
      flex-direction: column;
      gap: 8px;
      align-items: center;
    }
    .status-title { font-size: 15px; font-weight: 700; }
    .status-help { color: var(--muted); font-size: 15px; max-width: 400px; }

    /* === SKELETON === */
    .post.skeleton { pointer-events: none; }
    .skeleton-avatar { width: 40px; height: 40px; border-radius: 50%; background: var(--line); }
    .skeleton-line { height: 14px; border-radius: 4px; background: var(--line); margin-top: 8px; }
    .skeleton-line.short { width: 40%; }
    .skeleton-line.medium { width: 70%; }
    .skeleton-line.long { width: 100%; }
    .skeleton-line.image { height: 200px; border-radius: 16px; margin-top: 12px; }

    /* === FEED LOADER === */
    .feed-loader {
      display: none;
      padding: 16px;
      text-align: center;
      color: var(--muted);
      font-size: 15px;
    }
    .feed-loader.active { display: block; }

    /* === PROGRESS BAR === */
    .progress-bar {
      position: absolute;
      top: 0;
      left: 0;
      width: 100%;
      height: 3px;
      background: transparent;
      overflow: hidden;
      z-index: 20;
    }
    .progress-bar.active::after {
      content: '';
      display: block;
      width: 30%;
      height: 100%;
      background: var(--focus);
      border-radius: 4px;
      animation: progressSlide 1.2s ease-in-out infinite;
    }
    @keyframes progressSlide {
      0% { transform: translateX(-100%); }
      100% { transform: translateX(430%); }
    }

    /* === RESPONSIVE === */
    @media (max-width: 1265px) {
      .app { grid-template-columns: 88px minmax(0, 1fr) 290px; }
      .nav-item .label { display: none; }
      .nav-item { justify-content: center; padding: 12px; }
      .brand span { display: none; }
      .nav-action { width: 50px; height: 50px; padding: 0; font-size: 0; border-radius: 50%; }
      .nav-action::after { content: '↻'; font-size: 20px; }
    }
    @media (max-width: 1004px) {
      .app { grid-template-columns: 72px minmax(0, 1fr); }
      .right { display: none; }
      .nav-item .label { display: none; }
      .brand span { display: none; }
    }
    @media (max-width: 690px) {
      .app { grid-template-columns: 1fr; }
      .left { display: none; }
      .right { display: none; }
      .mobile-nav {
        display: flex !important;
        position: fixed;
        bottom: 0;
        left: 0;
        right: 0;
        background: rgba(0, 0, 0, 0.65);
        backdrop-filter: blur(12px);
        border-top: 1px solid var(--line);
        justify-content: space-around;
        padding: 8px 0;
        z-index: 50;
      }
      .mobile-nav button {
        background: transparent;
        border: none;
        color: var(--muted);
        padding: 8px 12px;
        cursor: pointer;
        font-family: inherit;
        font-size: 12px;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 4px;
      }
      .mobile-nav button.active { color: var(--text); }
      .mobile-nav button svg { width: 24px; height: 24px; }
      .main { border: none; padding-bottom: 70px; }
    }
    .mobile-nav { display: none; }

    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after {
        animation: none !important;
        transition: none !important;
      }
    }
  </style>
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
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-4 0a1 1 0 01-1-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 01-1 1h-2z"/></svg>
          <span class="label">Home</span>
        </button>
        <button class="nav-item" data-view="connect">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1"/></svg>
          <span class="label">Connect</span>
        </button>
        <button class="nav-item" data-view="apikey">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M15 7a2 2 0 012 2m4 0a6 6 0 01-7.743 5.743L11 17H9v2H7v2H4a1 1 0 01-1-1v-2.586a1 1 0 01.293-.707l5.964-5.964A6 6 0 1121 9z"/></svg>
          <span class="label">API Key</span>
        </button>
        <a class="nav-item" href="/docs">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/></svg>
          <span class="label">Docs</span>
        </a>
        <button class="nav-item" data-view="settings">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.066 2.573c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.573 1.066c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.066-2.573c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z"/><path d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/></svg>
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
          <button class="feed-tab active" data-tab="foryou">For you</button>
          <button class="feed-tab" data-tab="following">Following</button>
        </div>
      </header>
      <div id="feedMeta" class="feed-meta"></div>

      <section id="view-dashboard" class="view active">
        <div id="dashboardGrid" class="post-list" aria-live="polite"></div>
        <div id="scrollSentinel" style="height:1px"></div>
        <div id="feedLoader" class="feed-loader" aria-live="polite"></div>
      </section>

      <section id="view-connect" class="view">
        <div class="panel">
          <h1>Connect your X account</h1>
          <p class="muted">One quick OAuth step: authorize on X, then keep your API key cached in this browser for faster access.</p>
          <div style="margin-top:16px;">
            <button id="connectX" class="btn primary" aria-label="Connect with X">Connect with X now</button>
          </div>
          <div id="connectTokenCard" class="token-card" style="display:none;">
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap;">
              <strong>Valid token cached in this browser</strong>
              <button id="toggleTokenVisibility" class="btn" type="button" style="font-size:13px; padding:6px 12px;">Show token</button>
            </div>
            <div id="connectTokenValue" class="token-mono"></div>
          </div>
          <div class="mini" style="margin-top:20px; border: 1px solid var(--line); border-radius: 16px; overflow: hidden;">
            <div class="mini-card">1) Click <strong>Connect with X now</strong></div>
            <div class="mini-card">2) Approve access on X</div>
            <div class="mini-card">3) Copy your local API key</div>
            <div class="mini-card">4) Refresh and explore your feed</div>
          </div>
        </div>
      </section>

      <section id="view-apikey" class="view">
        <div class="panel">
          <h1>API Key</h1>
          <p class="muted">Cached locally in this browser only.</p>
          <div id="cachedKeyCard" class="token-card" style="margin-top:12px; display:none;">
            <div id="cachedKey" class="token-mono"></div>
            <div style="margin-top:12px; display:flex; gap:8px; flex-wrap:wrap;">
              <button id="copyCachedKey" class="btn primary" style="font-size:13px; padding:8px 16px;" aria-label="Copy">Copy</button>
              <button id="clearCachedKey" class="btn" style="font-size:13px; padding:8px 16px;" aria-label="Clear">Clear</button>
            </div>
          </div>
          <p id="noKeyHint" class="muted" style="margin-top:12px;">No local API key yet. Connect with X first.</p>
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
        <div style="margin-top:4px;">© 2026 NewsIntel</div>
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

  <script src="/portal.js?v=20260310x"></script>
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
  const progressBar = document.getElementById('progressBar');
  const trendingList = document.getElementById('trendingList');
  const searchInput = document.getElementById('searchInput');

  let refreshTimer = null;
  let allItems = [];

  function getApiKey() {
    try { return localStorage.getItem('newsintel_api_key') || ''; } catch { return ''; }
  }

  function setActiveView(view) {
    document.querySelectorAll('.nav-item').forEach(item => {
      const active = item.getAttribute('data-view') === view;
      item.classList.toggle('active', active);
      if (active) item.setAttribute('aria-current', 'page');
      else item.removeAttribute('aria-current');
    });
    document.querySelectorAll('.mobile-nav button').forEach(item => {
      item.classList.toggle('active', item.getAttribute('data-view') === view);
    });
    document.querySelectorAll('.view').forEach(p => p.classList.remove('active'));
    const panel = document.getElementById('view-' + view);
    if (panel) panel.classList.add('active');
  }

  async function checkHealth() {
    try {
      const res = await fetch('/healthz');
      const body = await res.json();
      const ok = Boolean(body && body.success);
      if (healthDot) healthDot.classList.toggle('ok', ok);
      if (healthText) healthText.textContent = ok ? 'Online' : 'Offline';
    } catch {
      if (healthText) healthText.textContent = 'Offline';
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
      if (toggleBtn) toggleBtn.textContent = tokenVisible ? 'Hide token' : 'Show token';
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
  let loadingMore = false;
  let authBlocked = false;
  let consecutiveNoopLoads = 0;
  const seenIds = new Set();

  function escapeHtml(input) {
    return String(input || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#039;');
  }

  function timeAgo(value) {
    if (!value) return '';
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return '';
    const diff = Date.now() - d.getTime();
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return 'now';
    if (mins < 60) return mins + 'm';
    const hours = Math.floor(mins / 60);
    if (hours < 24) return hours + 'h';
    const days = Math.floor(hours / 24);
    return days + 'd';
  }

  function sourceInitial(name) {
    return String(name || 'N').charAt(0).toUpperCase();
  }

  function renderSkeletonPosts() {
    if (!dashboardGrid) return;
    dashboardGrid.innerHTML = Array(6).fill(0).map(() =>
      '<div class="post skeleton">' +
        '<div class="skeleton-avatar"></div>' +
        '<div class="post-body" style="flex:1">' +
          '<div class="skeleton-line short"></div>' +
          '<div class="skeleton-line medium"></div>' +
          '<div class="skeleton-line long"></div>' +
          '<div class="skeleton-line image"></div>' +
        '</div>' +
      '</div>'
    ).join('');
  }

  function renderStatusCard(title, helpText) {
    if (!dashboardGrid) return;
    dashboardGrid.innerHTML =
      '<div class="status-card">' +
        '<div class="status-title">' + escapeHtml(title) + '</div>' +
        '<div class="status-help">' + escapeHtml(helpText) + '</div>' +
      '</div>';
  }

  function renderConnectCard(title, helpText) {
    if (!dashboardGrid) return;
    dashboardGrid.innerHTML =
      '<div class="status-card">' +
        '<div class="status-title">' + escapeHtml(title) + '</div>' +
        '<div class="status-help">' + escapeHtml(helpText) + '</div>' +
        '<div style="margin-top:12px"><button id="reconnectBtn" class="btn primary">Connect with X</button></div>' +
      '</div>';
    document.getElementById('reconnectBtn')?.addEventListener('click', () => {
      setActiveView('connect');
      setTimeout(() => startConnect().catch(() => {}), 120);
    });
  }

  function renderPosts(items, append) {
    if (!dashboardGrid) return;
    if (!items.length && !append) {
      renderStatusCard('No stories found', 'Try refreshing in a minute.');
      return;
    }
    const html = items.map(item => {
      const title = escapeHtml(item.title || 'Untitled');
      const source = escapeHtml(item.source_name || item.source || 'News');
      const score = Number(item.focus_score || 0);
      const scoreLabel = (score * 100).toFixed(0) + '%';
      const image = item.image_url || item.thumbnail_url || null;
      const href = item.url ? escapeHtml(String(item.url)) : '#';
      const time = timeAgo(item.published_at || item.fetched_at);
      const country = escapeHtml(item.country_code || item.country || '');
      const initial = sourceInitial(item.source_name || item.source);

      const imageHtml = image
        ? '<img class="post-image" src="' + escapeHtml(image) + '" alt="" loading="lazy" referrerpolicy="no-referrer" />'
        : '';

      return (
        '<a class="post" href="' + href + '" target="_blank" rel="noopener noreferrer">' +
          '<div class="post-avatar">' + initial + '</div>' +
          '<div class="post-body">' +
            '<div class="post-header">' +
              '<span class="post-source">' + source + '</span>' +
              (country ? '<span class="post-sep"> · </span><span class="post-handle">' + country + '</span>' : '') +
              (time ? '<span class="post-sep"> · </span><span class="post-time">' + time + '</span>' : '') +
            '</div>' +
            '<div class="post-title">' + title + '</div>' +
            imageHtml +
            '<div class="post-actions">' +
              '<span class="post-action"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z"/></svg> ' + scoreLabel + '</span>' +
              '<span class="post-action"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14"/></svg> Source</span>' +
            '</div>' +
          '</div>' +
        '</a>'
      );
    }).join('');

    if (append) {
      dashboardGrid.insertAdjacentHTML('beforeend', html);
    } else {
      dashboardGrid.innerHTML = html;
    }
  }

  function renderTrending(items) {
    if (!trendingList) return;
    const topItems = items.slice(0, 6);
    if (!topItems.length) {
      trendingList.innerHTML = '<div style="padding:12px 16px; color:var(--muted); font-size:13px;">No trending stories yet</div>';
      return;
    }
    trendingList.innerHTML = topItems.map((item, i) => {
      const source = escapeHtml(item.source_name || item.source || 'News');
      const title = escapeHtml((item.title || '').slice(0, 60));
      const score = (Number(item.focus_score || 0) * 100).toFixed(0);
      return (
        '<div class="trending-item" onclick="window.open(\\'' + escapeHtml(item.url || '#') + '\\',\\'_blank\\')">' +
          '<span class="trending-label">' + (i + 1) + ' · ' + source + '</span>' +
          '<span class="trending-title">' + title + '</span>' +
          '<span class="trending-count">' + score + '% focus score</span>' +
        '</div>'
      );
    }).join('');
  }

  function filterPosts(query) {
    if (!query) {
      renderPosts(feedItems, false);
      return;
    }
    const q = query.toLowerCase();
    const filtered = feedItems.filter(item => {
      const text = ((item.title || '') + ' ' + (item.source_name || item.source || '')).toLowerCase();
      return text.includes(q);
    });
    renderPosts(filtered, false);
  }

  async function loadFromNews(headers, page) {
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
    return { items: Array.isArray(body && body.items) ? body.items : [] };
  }

  async function loadMoreNews() {
    if (loadingMore || authBlocked) return;
    const key = getApiKey();
    if (!key) return;
    const headers = { Authorization: 'Bearer ' + key };
    loadingMore = true;
    if (feedLoader) { feedLoader.classList.add('active'); feedLoader.textContent = 'Loading more stories...'; }

    try {
      const page = feedPage + 1;
      const next = await loadFromNews(headers, page);
      const incoming = (next.items || []).filter(item => {
        const id = String(item && item.id ? item.id : '');
        if (!id || seenIds.has(id)) return false;
        seenIds.add(id);
        return true;
      });

      if (incoming.length === 0) {
        feedPage = 0;
        const latest = await loadFromNews(headers, 1);
        const fresh = (latest.items || []).filter(item => {
          const id = String(item && item.id ? item.id : '');
          if (!id || seenIds.has(id)) return false;
          seenIds.add(id);
          return true;
        });
        if (fresh.length > 0) {
          consecutiveNoopLoads = 0;
          feedItems = fresh.concat(feedItems);
          renderPosts(feedItems, false);
        } else {
          consecutiveNoopLoads += 1;
        }
      } else {
        consecutiveNoopLoads = 0;
        feedPage = page;
        feedItems = feedItems.concat(incoming);
        renderPosts(incoming, true);
      }

      if (feedMeta) {
        feedMeta.textContent = feedItems.length + ' stories · updated ' + new Date().toLocaleTimeString();
      }
      authBlocked = false;
    } catch (error) {
      if (error && error.status === 401) {
        authBlocked = true;
        consecutiveNoopLoads = 3;
        renderConnectCard('Session expired', 'Reconnect your X account to continue.');
        if (feedMeta) feedMeta.textContent = 'Reconnect required';
      }
    } finally {
      loadingMore = false;
      if (feedLoader) feedLoader.classList.remove('active');
      if (consecutiveNoopLoads >= 3 && feedLoader) {
        feedLoader.classList.add('active');
        feedLoader.textContent = 'You are up to date';
        setTimeout(() => feedLoader.classList.remove('active'), 2000);
      }
      const nearBottom = window.innerHeight + window.scrollY >= document.body.offsetHeight - 900;
      if (nearBottom && consecutiveNoopLoads < 3 && !authBlocked) {
        setTimeout(() => loadMoreNews().catch(() => {}), 180);
      }
    }
  }

  async function refreshDashboard() {
    const key = getApiKey();
    if (!key) {
      authBlocked = true;
      renderConnectCard('Connect your X account', 'Connect once to unlock your personalized feed.');
      if (feedMeta) feedMeta.textContent = 'Connect with X first';
      return;
    }
    authBlocked = false;
    const headers = { Authorization: 'Bearer ' + key };
    if (feedMeta) feedMeta.textContent = 'Loading...';
    if (progressBar) progressBar.classList.add('active');
    renderSkeletonPosts();

    try {
      const first = await loadFromNews(headers, 1);
      const sorted = (Array.isArray(first.items) ? first.items : [])
        .filter(Boolean)
        .sort((a, b) => Number(b.focus_score || 0) - Number(a.focus_score || 0));

      feedItems = [];
      feedPage = 1;
      consecutiveNoopLoads = 0;
      seenIds.clear();
      for (const item of sorted) {
        if (item && item.id) seenIds.add(String(item.id));
      }
      feedItems = sorted;
      allItems = sorted;

      renderPosts(feedItems, false);
      renderTrending(feedItems);

      if (feedMeta) {
        feedMeta.textContent = feedItems.length + ' stories · updated ' + new Date().toLocaleTimeString();
      }
    } catch (error) {
      if (error && error.status === 401) {
        renderConnectCard('Session expired', 'Reconnect your X account to continue.');
        if (feedMeta) feedMeta.textContent = 'Reconnect required';
      } else if (error && error.status === 429) {
        renderStatusCard('Rate limited', 'Too many requests. Try again in a few seconds.');
        if (feedMeta) feedMeta.textContent = 'Rate limited';
      } else {
        renderStatusCard('Could not load feed', 'Check service status and try again.');
        if (feedMeta) feedMeta.textContent = 'Feed unavailable';
      }
    } finally {
      if (progressBar) progressBar.classList.remove('active');
    }
  }

  async function startConnect() {
    const redirectUri = window.location.origin + '/oauth/x/callback';
    const res = await fetch('/oauth/x/start', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ redirect_uri: redirectUri }),
    });
    const bodyText = await res.text();
    let body = null;
    try { body = JSON.parse(bodyText); } catch {}
    if (!res.ok || !(body && body.authorize_url)) {
      throw new Error((body && body.error) || 'oauth_start_failed');
    }
    window.location.href = body.authorize_url;
  }

  function syncAutoRefresh() {
    if (refreshTimer) { clearInterval(refreshTimer); refreshTimer = null; }
    if (autoRefresh && autoRefresh.checked) {
      refreshTimer = setInterval(() => refreshDashboard().catch(() => {}), 120000);
    }
  }

  // Nav click handlers
  document.querySelectorAll('.nav-item').forEach(item => {
    item.addEventListener('click', () => {
      const view = item.getAttribute('data-view');
      if (!view) return;
      setActiveView(view);
      if (view === 'dashboard') refreshDashboard().catch(() => {});
    });
  });

  // Mobile nav
  document.querySelectorAll('.mobile-nav button').forEach(item => {
    item.addEventListener('click', () => {
      const view = item.getAttribute('data-view');
      if (!view) return;
      setActiveView(view);
      if (view === 'dashboard') refreshDashboard().catch(() => {});
    });
  });

  // Feed tabs
  document.querySelectorAll('.feed-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.feed-tab').forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      setActiveView('dashboard');
      refreshDashboard().catch(() => {});
    });
  });

  // Search
  if (searchInput) {
    let debounce = null;
    searchInput.addEventListener('input', () => {
      clearTimeout(debounce);
      debounce = setTimeout(() => filterPosts(searchInput.value.trim()), 250);
    });
  }

  document.getElementById('connectX')?.addEventListener('click', () => {
    startConnect().catch(() => {});
  });

  document.getElementById('refreshBtn')?.addEventListener('click', () => {
    refreshDashboard().catch(() => {});
    checkHealth().catch(() => {});
  });

  document.getElementById('copyCachedKey')?.addEventListener('click', async () => {
    const key = getApiKey();
    if (!key) return;
    try { await navigator.clipboard.writeText(key); } catch {}
  });

  document.getElementById('toggleTokenVisibility')?.addEventListener('click', () => {
    tokenVisible = !tokenVisible;
    updateCachedKeyUi();
  });

  document.getElementById('clearCachedKey')?.addEventListener('click', () => {
    try { localStorage.removeItem('newsintel_api_key'); } catch {}
    updateCachedKeyUi();
    renderStatusCard('Local key removed', 'Connect with X again to get a new key.');
  });

  autoRefresh?.addEventListener('change', () => syncAutoRefresh());

  // Infinite scroll
  if (scrollSentinel && 'IntersectionObserver' in window) {
    new IntersectionObserver(entries => {
      for (const e of entries) {
        if (e.isIntersecting) loadMoreNews().catch(() => {});
      }
    }, { root: null, rootMargin: '900px', threshold: 0.01 }).observe(scrollSentinel);
  } else {
    window.addEventListener('scroll', () => {
      if (window.innerHeight + window.scrollY >= document.body.offsetHeight - 900) loadMoreNews().catch(() => {});
    }, { passive: true });
  }

  // Init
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
