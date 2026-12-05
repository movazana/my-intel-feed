const STORAGE_KEYS = {
  URL: 'pif_api_url',
  TOKEN: 'pif_api_token',
  CACHE: 'pif_cache_v1'
};

const TABS = [
  { id: 'all', label: 'הכל' },
  { id: 'מניות', label: 'מניות' },
  { id: 'כלכלה', label: 'כלכלה' },
  { id: 'טק ו-AI', label: 'טק ו-AI' },
  { id: 'מדע וחלל', label: 'מדע וחלל' },
  { id: 'בידור ותרבות', label: 'בידור ותרבות' },
  { id: 'saved', label: 'שמורים' },
  { id: 'blocked', label: 'נחסמו בשער' }
];

const state = {
  activeTab: 'all',
  activeTicker: 'ALL',
  unreadOnly: false,
  updatedAt: null,
  tickers: [],
  feed: [],
  blocked: [],
  loading: false
};

// Elements
const tabsBar = document.getElementById('tabsBar');
const tickerBar = document.getElementById('tickerBar');
const feedList = document.getElementById('feedList');
const lastUpdatedEl = document.getElementById('lastUpdated');
const statusBanner = document.getElementById('statusBanner');
const refreshBtn = document.getElementById('refreshBtn');
const unreadToggle = document.getElementById('unreadToggle');
const settingsBtn = document.getElementById('settingsBtn');
const settingsModal = document.getElementById('settingsModal');
const apiUrlInput = document.getElementById('apiUrlInput');
const apiTokenInput = document.getElementById('apiTokenInput');
const saveSettingsBtn = document.getElementById('saveSettingsBtn');
const closeSettingsBtn = document.getElementById('closeSettingsBtn');

// Init
document.addEventListener('DOMContentLoaded', () => {
  registerSW();
  loadFromCache();
  renderAll();

  const hasConfig = getConfig().url && getConfig().token;
  if (hasConfig) {
    fetchFeed();
  } else {
    openSettings();
  }
});

refreshBtn.addEventListener('click', () => fetchFeed());

unreadToggle.addEventListener('click', () => {
  state.unreadOnly = !state.unreadOnly;
  unreadToggle.classList.toggle('active', state.unreadOnly);
  renderFeed();
});

settingsBtn.addEventListener('click', openSettings);
closeSettingsBtn.addEventListener('click', closeSettings);
settingsModal.addEventListener('click', (e) => {
  if (e.target === settingsModal) closeSettings();
});

saveSettingsBtn.addEventListener('click', () => {
  const url = apiUrlInput.value.trim();
  const token = apiTokenInput.value.trim();
  if (!url || !token) {
    showError('נא להזין גם Web App URL וגם API Token.');
    return;
  }
  localStorage.setItem(STORAGE_KEYS.URL, url);
  localStorage.setItem(STORAGE_KEYS.TOKEN, token);
  closeSettings();
  hideError();
  fetchFeed();
});

function getConfig() {
  return {
    url: localStorage.getItem(STORAGE_KEYS.URL) || '',
    token: localStorage.getItem(STORAGE_KEYS.TOKEN) || ''
  };
}

function openSettings() {
  const cfg = getConfig();
  apiUrlInput.value = cfg.url;
  apiTokenInput.value = cfg.token;
  settingsModal.classList.add('open');
}

function closeSettings() {
  settingsModal.classList.remove('open');
}

function loadFromCache() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.CACHE);
    if (!raw) return;
    const data = JSON.parse(raw);
    state.updatedAt = data.updatedAt || null;
    state.tickers = Array.isArray(data.tickers) ? data.tickers : [];
    state.feed = Array.isArray(data.feed) ? data.feed : [];
    state.blocked = Array.isArray(data.blocked) ? data.blocked : [];
  } catch (_) {}
}

function saveToCache() {
  try {
    localStorage.setItem(STORAGE_KEYS.CACHE, JSON.stringify({
      updatedAt: state.updatedAt,
      tickers: state.tickers,
      feed: state.feed,
      blocked: state.blocked
    }));
  } catch (_) {}
}

async function fetchFeed() {
  const { url, token } = getConfig();
  if (!url || !token) {
    openSettings();
    return;
  }

  state.loading = true;
  refreshBtn.classList.add('spinning');
  hideError();

  try {
    const sep = url.includes('?') ? '&' : '?';
    const endpoint = `${url}${sep}action=feed&token=${encodeURIComponent(token)}`;
    const res = await fetch(endpoint, { method: 'GET', redirect: 'follow' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);

    const data = await res.json();
    if (!data.ok) throw new Error(data.error || 'שגיאת אימות (בדוק את ה-API Token)');

    state.updatedAt = data.updatedAt || new Date().toISOString();
    state.tickers = Array.isArray(data.tickers) ? data.tickers : [];
    state.feed = Array.isArray(data.feed) ? data.feed : [];
    state.blocked = Array.isArray(data.blocked) ? data.blocked : [];

    saveToCache();
    renderAll();
  } catch (err) {
    showError('לא ניתן לטעון עדכונים: ' + err.message);
  } finally {
    state.loading = false;
    refreshBtn.classList.remove('spinning');
  }
}

async function syncFlag(id, field, value) {
  const { url, token } = getConfig();
  if (!url || !token) return;

  // Optimistic local update
  const item = state.feed.find(x => String(x.id) === String(id));
  if (item) {
    item[field] = value;
    saveToCache();
    renderAll();
  }

  try {
    const sep = url.includes('?') ? '&' : '?';
    const endpoint = `${url}${sep}action=mark&token=${encodeURIComponent(token)}&id=${encodeURIComponent(id)}&field=${encodeURIComponent(field)}&value=${encodeURIComponent(String(value))}`;
    await fetch(endpoint, { method: 'GET', redirect: 'follow' });
  } catch (err) {
    console.error('Sync flag failed:', err);
  }
}

function renderAll() {
  renderLastUpdated();
  renderTabs();
  renderTickerBar();
  renderFeed();
}

function renderLastUpdated() {
  if (!state.updatedAt) {
    lastUpdatedEl.textContent = '';
    return;
  }
  lastUpdatedEl.textContent = '• ' + formatRelativeTime(state.updatedAt);
}

function renderTabs() {
  tabsBar.innerHTML = TABS.map(t => {
    const count = getTabCount(t.id);
    const active = state.activeTab === t.id ? 'active' : '';
    const countHtml = count > 0 ? `<span class="tab-count">${count}</span>` : '';
    return `<button class="tab ${active}" data-tab="${t.id}">${t.label}${countHtml}</button>`;
  }).join('');

  tabsBar.querySelectorAll('.tab').forEach(btn => {
    btn.addEventListener('click', () => {
      state.activeTab = btn.dataset.tab;
      if (state.activeTab !== 'מניות') state.activeTicker = 'ALL';
      renderAll();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  });
}

function getTabCount(tabId) {
  if (tabId === 'all') return state.feed.length;
  if (tabId === 'saved') return state.feed.filter(x => isTrue(x.is_saved)).length;
  if (tabId === 'blocked') return state.blocked.length;
  if (tabId === 'מניות') {
    return state.feed.filter(x => x.category === 'מניות' || x.category === 'תיק ומעקב' || (x.tickers && String(x.tickers).trim())).length;
  }
  return state.feed.filter(x => x.category === tabId).length;
}

function renderTickerBar() {
  const show = state.activeTab === 'מניות' && state.tickers.length > 0;
  tickerBar.classList.toggle('visible', show);
  if (!show) return;

  const chips = ['ALL', ...state.tickers];
  tickerBar.innerHTML = chips.map(tk => {
    const label = tk === 'ALL' ? 'הכל' : '$' + tk;
    const active = state.activeTicker === tk ? 'active' : '';
    return `<button class="chip ${active}" data-ticker="${tk}">${label}</button>`;
  }).join('');

  tickerBar.querySelectorAll('.chip').forEach(btn => {
    btn.addEventListener('click', () => {
      state.activeTicker = btn.dataset.ticker;
      renderTickerBar();
      renderFeed();
    });
  });
}

function renderFeed() {
  if (state.activeTab === 'blocked') {
    renderBlocked();
    return;
  }

  let items = state.feed.slice();

  if (state.activeTab === 'saved') {
    items = items.filter(x => isTrue(x.is_saved));
  } else if (state.activeTab === 'מניות') {
    items = items.filter(x => x.category === 'מניות' || x.category === 'תיק ומעקב' || (x.tickers && String(x.tickers).trim()));
    if (state.activeTicker !== 'ALL') {
      items = items.filter(x => parseTickers(x.tickers).includes(state.activeTicker));
    }
  } else if (state.activeTab !== 'all') {
    items = items.filter(x => x.category === state.activeTab);
  }

  if (state.unreadOnly) {
    items = items.filter(x => !isTrue(x.is_read));
  }

  if (items.length === 0) {
    feedList.innerHTML = `
      <div class="empty-state">
        <h2>אין אייטמים להצגה כאן כרגע</h2>
        <p>${state.feed.length === 0 ? 'לחץ על "רענן" או בדוק שהטריגרים ב-Apps Script פועלים.' : 'נסה לעבור לטאב אחר או לכבות את הסינון.'}</p>
      </div>`;
    return;
  }

  feedList.innerHTML = items.map(item => {
    const read = isTrue(item.is_read);
    const saved = isTrue(item.is_saved);
    const fb = String(item.feedback || '');
    const tickers = parseTickers(item.tickers);
    const catClass = getCategoryClass(item.category);
    const score = Number(item.importance || 0);
    const timeLabel = formatRelativeTime(item.published_at || item.processed_at);

    return `
      <article class="card ${read ? 'is-read' : ''}" data-id="${escapeHtml(item.id)}">
        <div class="card-meta">
          <div class="badges">
            <span class="badge ${catClass}">${escapeHtml(item.category || 'כללי')}</span>
            ${tickers.map(t => `<span class="badge-ticker">$${escapeHtml(t)}</span>`).join('')}
          </div>
          <div class="card-right-meta">
            ${score ? `<span class="score-pill">${score}/10</span>` : ''}
            <span>${escapeHtml(timeLabel)}</span>
          </div>
        </div>

        <h2 class="card-title">
          <a href="${escapeAttr(item.source_url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(item.headline_he)}</a>
        </h2>

        <p class="card-summary">${escapeHtml(item.summary_he)}</p>

        ${item.why_passed_he ? `<div class="why-box"><strong>למה עבר סינון:</strong> ${escapeHtml(item.why_passed_he)}</div>` : ''}

        <div class="card-footer">
          <a class="source-link" href="${escapeAttr(item.source_url)}" target="_blank" rel="noopener noreferrer">
            ${escapeHtml(item.source_name || 'מקור')} ↗
          </a>
          <div class="card-controls">
            <button class="ctrl-btn ${saved ? 'active-save' : ''}" data-action="save" title="שמור">${saved ? '★ שמור' : '☆ שמור'}</button>
            <button class="ctrl-btn ${read ? 'active-read' : ''}" data-action="read" title="סמן כנקרא">${read ? '✓ נקרא' : 'נקרא'}</button>
            <button class="ctrl-btn ${fb === 'up' ? 'active-up' : ''}" data-action="up" title="רלוונטי">👍</button>
            <button class="ctrl-btn ${fb === 'down' ? 'active-down' : ''}" data-action="down" title="רעש">👎</button>
          </div>
        </div>
      </article>
    `;
  }).join('');

  feedList.querySelectorAll('.card').forEach(card => {
    const id = card.dataset.id;
    const item = state.feed.find(x => String(x.id) === String(id));
    if (!item) return;

    card.querySelector('[data-action="save"]').addEventListener('click', () => {
      syncFlag(id, 'is_saved', !isTrue(item.is_saved));
    });
    card.querySelector('[data-action="read"]').addEventListener('click', () => {
      syncFlag(id, 'is_read', !isTrue(item.is_read));
    });
    card.querySelector('[data-action="up"]').addEventListener('click', () => {
      syncFlag(id, 'feedback', item.feedback === 'up' ? '' : 'up');
    });
    card.querySelector('[data-action="down"]').addEventListener('click', () => {
      syncFlag(id, 'feedback', item.feedback === 'down' ? '' : 'down');
    });
  });
}

function renderBlocked() {
  if (state.blocked.length === 0) {
    feedList.innerHTML = `<div class="empty-state"><h2>אין פריטים חסומים כרגע</h2></div>`;
    return;
  }

  feedList.innerHTML = state.blocked.map(b => `
    <article class="blocked-card">
      <div class="card-meta">
        <div class="badges">
          <span class="badge badge-cat">${escapeHtml(b.source_name || 'מקור')}</span>
          ${b.ticker_hint ? `<span class="badge-ticker">$${escapeHtml(b.ticker_hint)}</span>` : ''}
        </div>
        <span class="meta-time">${escapeHtml(formatRelativeTime(b.blocked_at))}</span>
      </div>
      <p class="blocked-title">${escapeHtml(b.title_raw)}</p>
      <p class="blocked-reason">נחסם: ${escapeHtml(b.reject_reason_he)}</p>
      ${b.source_url ? `<a class="source-link" href="${escapeAttr(b.source_url)}" target="_blank" rel="noopener noreferrer">פתח מקור ↗</a>` : ''}
    </article>
  `).join('');
}

// Helpers
function parseTickers(raw) {
  if (!raw) return [];
  return String(raw).split(/[,;\s]+/).map(s => s.replace('$', '').trim().toUpperCase()).filter(Boolean);
}

function isTrue(val) {
  return val === true || String(val).toUpperCase() === 'TRUE';
}

function getCategoryClass(cat) {
  if (cat === 'מניות' || cat === 'תיק ומעקב') return 'badge-stocks';
  if (cat === 'כלכלה') return 'badge-econ';
  if (cat === 'טק ו-AI') return 'badge-tech';
  if (cat === 'מדע וחלל') return 'badge-science';
  if (cat === 'בידור ותרבות') return 'badge-ent';
  return 'badge-cat';
}

function formatRelativeTime(iso) {
  if (!iso) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (isNaN(diffSec)) return '';
  if (diffSec < 60) return 'עכשיו';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `לפני ${mins} דק'`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `לפני ${hrs} שע'`;
  const days = Math.floor(hrs / 24);
  return `לפני ${days} ימים`;
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function escapeAttr(url) {
  const s = String(url || '').trim();
  if (!/^https?:\/\//i.test(s)) return '#';
  return escapeHtml(s);
}

function showError(msg) {
  statusBanner.textContent = msg;
  statusBanner.classList.add('visible');
}

function hideError() {
  statusBanner.classList.remove('visible');
}

function registerSW() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
}
