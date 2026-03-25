(() => {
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

  function isSafeUrl(url) {
    if (!url || url === '#') return false;
    try {
      const parsed = new URL(String(url), window.location.origin);
      return parsed.protocol === 'https:' || parsed.protocol === 'http:';
    } catch {
      return false;
    }
  }

  function sanitizeHref(url) {
    return isSafeUrl(url) ? String(url) : '#';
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
    dashboardGrid.textContent = '';
    const fragment = document.createDocumentFragment();
    for (let i = 0; i < 6; i++) {
      const post = document.createElement('div');
      post.className = 'post skeleton';
      const av = document.createElement('div');
      av.className = 'skeleton-avatar';
      const bd = document.createElement('div');
      bd.className = 'post-body';
      bd.style.flex = '1';
      ['short', 'medium', 'long', 'image'].forEach(cls => {
        const line = document.createElement('div');
        line.className = 'skeleton-line ' + cls;
        bd.appendChild(line);
      });
      post.appendChild(av);
      post.appendChild(bd);
      fragment.appendChild(post);
    }
    dashboardGrid.appendChild(fragment);
  }

  function renderStatusCard(title, helpText) {
    if (!dashboardGrid) return;
    dashboardGrid.textContent = '';
    const card = document.createElement('div');
    card.className = 'status-card';
    const titleEl = document.createElement('div');
    titleEl.className = 'status-title';
    titleEl.textContent = title;
    const helpEl = document.createElement('div');
    helpEl.className = 'status-help';
    helpEl.textContent = helpText;
    card.appendChild(titleEl);
    card.appendChild(helpEl);
    dashboardGrid.appendChild(card);
  }

  function renderConnectCard(title, helpText) {
    if (!dashboardGrid) return;
    dashboardGrid.textContent = '';
    const card = document.createElement('div');
    card.className = 'status-card';
    const titleEl = document.createElement('div');
    titleEl.className = 'status-title';
    titleEl.textContent = title;
    const helpEl = document.createElement('div');
    helpEl.className = 'status-help';
    helpEl.textContent = helpText;
    const btnWrap = document.createElement('div');
    btnWrap.style.marginTop = '12px';
    const btn = document.createElement('button');
    btn.id = 'reconnectBtn';
    btn.className = 'btn primary';
    btn.textContent = 'Connect with X';
    btn.addEventListener('click', () => {
      setActiveView('connect');
      setTimeout(() => startConnect().catch(() => {}), 120);
    });
    btnWrap.appendChild(btn);
    card.appendChild(titleEl);
    card.appendChild(helpEl);
    card.appendChild(btnWrap);
    dashboardGrid.appendChild(card);
  }

  function createSvg(pathD) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2');
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', pathD);
    svg.appendChild(path);
    return svg;
  }

  function buildPostElement(item) {
    const href = sanitizeHref(item.url);
    const a = document.createElement('a');
    a.className = 'post';
    a.href = href;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';

    const avatar = document.createElement('div');
    avatar.className = 'post-avatar';
    avatar.textContent = sourceInitial(item.source_name || item.source);

    const body = document.createElement('div');
    body.className = 'post-body';

    // Header: source · country · time
    const header = document.createElement('div');
    header.className = 'post-header';
    const sourceSpan = document.createElement('span');
    sourceSpan.className = 'post-source';
    sourceSpan.textContent = item.source_name || item.source || 'News';
    header.appendChild(sourceSpan);

    const country = item.country_code || item.country || '';
    if (country) {
      const sep1 = document.createElement('span');
      sep1.className = 'post-sep';
      sep1.textContent = ' · ';
      const handle = document.createElement('span');
      handle.className = 'post-handle';
      handle.textContent = country;
      header.appendChild(sep1);
      header.appendChild(handle);
    }

    const time = timeAgo(item.published_at || item.fetched_at);
    if (time) {
      const sep2 = document.createElement('span');
      sep2.className = 'post-sep';
      sep2.textContent = ' · ';
      const timeSpan = document.createElement('span');
      timeSpan.className = 'post-time';
      timeSpan.textContent = time;
      header.appendChild(sep2);
      header.appendChild(timeSpan);
    }

    const titleDiv = document.createElement('div');
    titleDiv.className = 'post-title';
    titleDiv.textContent = item.title || 'Untitled';

    body.appendChild(header);
    body.appendChild(titleDiv);

    // Image
    const rawImage = item.image_url || item.thumbnail_url || null;
    if (rawImage && isSafeUrl(rawImage)) {
      const img = document.createElement('img');
      img.className = 'post-image';
      img.src = rawImage;
      img.alt = '';
      img.loading = 'lazy';
      img.referrerPolicy = 'no-referrer';
      body.appendChild(img);
    }

    // Actions
    const actions = document.createElement('div');
    actions.className = 'post-actions';

    const scoreAction = document.createElement('span');
    scoreAction.className = 'post-action';
    scoreAction.appendChild(createSvg('M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z'));
    scoreAction.appendChild(document.createTextNode(' ' + (Number(item.focus_score || 0) * 100).toFixed(0) + '%'));

    const linkAction = document.createElement('span');
    linkAction.className = 'post-action';
    linkAction.appendChild(createSvg('M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14'));
    linkAction.appendChild(document.createTextNode(' Source'));

    actions.appendChild(scoreAction);
    actions.appendChild(linkAction);
    body.appendChild(actions);

    a.appendChild(avatar);
    a.appendChild(body);
    return a;
  }

  function renderPosts(items, append) {
    if (!dashboardGrid) return;
    if (!items.length && !append) {
      renderStatusCard('No stories found', 'Try refreshing in a minute.');
      return;
    }

    if (!append) dashboardGrid.textContent = '';
    const fragment = document.createDocumentFragment();
    items.forEach(item => fragment.appendChild(buildPostElement(item)));
    dashboardGrid.appendChild(fragment);
  }

  function renderTrending(items) {
    if (!trendingList) return;
    const topItems = items.slice(0, 6);
    trendingList.textContent = '';
    if (!topItems.length) {
      const empty = document.createElement('div');
      empty.style.cssText = 'padding:12px 16px; color:var(--muted); font-size:13px;';
      empty.textContent = 'No trending stories yet';
      trendingList.appendChild(empty);
      return;
    }
    const maxScore = Math.max(...topItems.map(item => Number(item.focus_score || 0)), 0.01);
    topItems.forEach((item, i) => {
      const rawScore = Number(item.focus_score || 0);
      const barWidth = Math.max(8, (rawScore / maxScore) * 100).toFixed(0);
      const url = sanitizeHref(item.url);

      const div = document.createElement('div');
      div.className = 'trending-item';
      if (url !== '#') {
        div.addEventListener('click', () => { window.open(url, '_blank', 'noopener'); });
      }

      const label = document.createElement('span');
      label.className = 'trending-label';
      label.textContent = (i + 1) + ' \u00b7 ' + (item.source_name || item.source || 'News');

      const titleSpan = document.createElement('span');
      titleSpan.className = 'trending-title';
      titleSpan.textContent = (item.title || '').slice(0, 55);

      const barContainer = document.createElement('div');
      barContainer.className = 'trending-score-bar';
      const barFill = document.createElement('div');
      barFill.className = 'trending-score-fill';
      barFill.style.width = barWidth + '%';
      barContainer.appendChild(barFill);

      const count = document.createElement('span');
      count.className = 'trending-count';
      count.textContent = (rawScore * 100).toFixed(0) + '% relevance';

      div.appendChild(label);
      div.appendChild(titleSpan);
      div.appendChild(barContainer);
      div.appendChild(count);
      trendingList.appendChild(div);
    });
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
    const res = await fetch('/v1/news/search?limit=24&page=' + page + '&lang=pt,en', { headers });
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

      if (feedMeta) feedMeta.textContent = '';
      authBlocked = false;
    } catch (error) {
      if (error && error.status === 401) {
        authBlocked = true;
        consecutiveNoopLoads = 3;
        renderConnectCard('Session expired', 'Reconnect your X account to continue.');
        if (feedMeta) feedMeta.textContent = '';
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
      if (feedMeta) feedMeta.textContent = '';
      return;
    }
    authBlocked = false;
    const headers = { Authorization: 'Bearer ' + key };
    if (feedMeta) feedMeta.textContent = '';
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

      // Auto-sync fallback: if user has API key but no X-sourced items, trigger background sync once
      const hasXItems = sorted.some(item => String(item.source || '').startsWith('x:') || String(item.source_name || '').startsWith('@'));
      if (!hasXItems && key) {
        fetch('/v1/profile/sync', {
          method: 'POST',
          headers: { Authorization: 'Bearer ' + key, 'content-type': 'application/json' },
          body: JSON.stringify({ mode: 'x-api' }),
        }).catch(() => {});
      }

      if (feedMeta) feedMeta.textContent = '';
    } catch (error) {
      if (error && error.status === 401) {
        renderConnectCard('Session expired', 'Reconnect your X account to continue.');
        if (feedMeta) feedMeta.textContent = '';
      } else if (error && error.status === 429) {
        renderStatusCard('Rate limited', 'Too many requests. Try again in a few seconds.');
        if (feedMeta) feedMeta.textContent = '';
      } else {
        renderStatusCard('Could not load feed', 'Check service status and try again.');
        if (feedMeta) feedMeta.textContent = '';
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
    if (!isSafeUrl(body.authorize_url)) {
      throw new Error('oauth_unsafe_redirect');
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

  // Feed tab
  const feedTab = document.querySelector('.feed-tab');
  if (feedTab) {
    feedTab.addEventListener('click', () => {
      setActiveView('dashboard');
      refreshDashboard().catch(() => {});
    });
  }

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

  // Brand nav
  document.getElementById('brandNav')?.addEventListener('click', () => {
    const dashBtn = document.querySelector('[data-view=dashboard]');
    if (dashBtn) dashBtn.click();
  });

  // Init
  checkHealth().catch(() => {});
  updateCachedKeyUi();
  refreshDashboard().catch(() => {});
  syncAutoRefresh();
})();
