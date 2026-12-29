const state = {
  view: 'explore', // 'explore' | 'pinned' | 'kb' | 'extension' | 'admin'
  settings: null,
  overview: null,
  categories: [],
  items: [],
  adminItems: [],
  topics: [],
  filters: {
    categoryId: 'all',
    type: 'all',
    tag: '',
    q: '',
    sort: 'pinned'
  },
  admin: {
    tab: 'items', // 'items' | 'categories'
    q: '',
    categoryId: 'all',
    type: 'all',
    selectedIds: new Set()
  },
  kbSelection: {
    mode: 'topic',
    id: null
  },
  radar: {
    preset: 'trending',
    q: '',
    page: 1,
    items: [],
    hasNext: false,
    loaded: false,
    loading: false,
    coverMap: {}
  },
  activeItem: null,
  lightboxItemId: null
};

const $ = (sel) => document.querySelector(sel);

function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatNumber(n) {
  const num = Number(n || 0);
  if (num >= 1000) return `${(num / 1000).toFixed(1)}K`;
  return String(num);
}

function renderSimpleMarkdown(md = '') {
  const lines = String(md || '').split('\n');
  let html = '';
  let inList = false;

  const inlineFormat = (text) =>
    escapeHtml(text)
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      if (inList) { html += '</ul>'; inList = false; }
      continue;
    }
    if (line.startsWith('### ')) {
      if (inList) { html += '</ul>'; inList = false; }
      html += `<h3>${inlineFormat(line.slice(4))}</h3>`;
    } else if (line.startsWith('## ')) {
      if (inList) { html += '</ul>'; inList = false; }
      html += `<h2>${inlineFormat(line.slice(3))}</h2>`;
    } else if (/^[-*]\s+/.test(line) || /^\d+\.\s+/.test(line)) {
      if (!inList) { html += '<ul>'; inList = true; }
      html += `<li>${inlineFormat(line.replace(/^([-*]|\d+\.)\s+/, ''))}</li>`;
    } else {
      if (inList) { html += '</ul>'; inList = false; }
      html += `<p>${inlineFormat(line)}</p>`;
    }
  }
  if (inList) html += '</ul>';
  return html;
}

function showToast(message, isError = false) {
  const container = $('#toast-container');
  const el = document.createElement('div');
  el.className = `toast${isError ? ' is-error' : ''}`;
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => el.remove(), 2500);
}

async function api(url, options = {}) {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

function getCategoryAccent(categoryId) {
  return state.categories.find((c) => c.id === categoryId)?.accent || '#161823';
}

/* ==================== 主题切换 ==================== */
function initTheme() {
  const isDark = localStorage.getItem('inkbox_theme') === 'dark';
  document.documentElement.classList.toggle('dark', isDark);
  $('#theme-toggle-label').textContent = isDark ? '浅色模式' : '深色模式';
}

function toggleTheme() {
  const nextDark = !document.documentElement.classList.contains('dark');
  document.documentElement.classList.toggle('dark', nextDark);
  localStorage.setItem('inkbox_theme', nextDark ? 'dark' : 'light');
  $('#theme-toggle-label').textContent = nextDark ? '浅色模式' : '深色模式';
}

/* ==================== 数据加载 ==================== */
function buildItemsQueryUrl() {
  const params = new URLSearchParams();
  if (state.view === 'pinned') params.set('pinnedOnly', 'true');
  if (state.filters.categoryId !== 'all') params.set('categoryId', state.filters.categoryId);
  if (state.filters.type !== 'all') params.set('type', state.filters.type);
  if (state.filters.tag) params.set('tag', state.filters.tag);
  if (state.filters.q.trim()) params.set('q', state.filters.q.trim());
  params.set('sort', state.filters.sort);
  return `/api/items?${params.toString()}`;
}

function buildAdminItemsQueryUrl() {
  const params = new URLSearchParams();
  if (state.admin.categoryId !== 'all') params.set('categoryId', state.admin.categoryId);
  if (state.admin.type !== 'all') params.set('type', state.admin.type);
  if (state.admin.q.trim()) params.set('q', state.admin.q.trim());
  params.set('sort', 'newest');
  return `/api/items?${params.toString()}`;
}

async function loadAll() {
  const [meta, itemsRes, adminItemsRes, topicsRes] = await Promise.all([
    api('/api/meta'),
    api(buildItemsQueryUrl()),
    api(buildAdminItemsQueryUrl()),
    api('/api/topics')
  ]);

  state.settings = meta.settings;
  state.overview = meta.overview;
  state.categories = meta.categories;
  state.items = itemsRes.items;
  state.adminItems = adminItemsRes.items;
  state.topics = topicsRes.topics;

  // 若当前筛选的类别刚被删掉，自动回退到全部
  if (state.filters.categoryId !== 'all' && !state.categories.some((c) => c.id === state.filters.categoryId)) {
    state.filters.categoryId = 'all';
  }
  if (state.admin.categoryId !== 'all' && !state.categories.some((c) => c.id === state.admin.categoryId)) {
    state.admin.categoryId = 'all';
  }

  if (!state.kbSelection.id) {
    if (state.topics.length) state.kbSelection = { mode: 'topic', id: state.topics[0].id };
    else if (state.categories.length) state.kbSelection = { mode: 'category', id: state.categories[0].id };
  }

  // 清理已不存在的批量勾选 ID
  const validIds = new Set(state.adminItems.map((i) => i.id));
  state.admin.selectedIds.forEach((id) => {
    if (!validIds.has(id)) state.admin.selectedIds.delete(id);
  });

  $('#blog-title-nav').textContent = state.settings.blogTitle || '墨匣';
  renderCategoryStrip();
  renderCards();
  renderKnowledgeBase();
  renderExtensionConfig();
  populateFormSelects();
  renderAdmin();
}

async function reloadItemsOnly() {
  const res = await api(buildItemsQueryUrl());
  state.items = res.items;
  renderCards();
}

async function reloadAdminItemsOnly() {
  const res = await api(buildAdminItemsQueryUrl());
  state.adminItems = res.items;
  renderAdminItemsTable();
}

/* ==================== 视图切换 ==================== */
function switchView(viewName) {
  state.view = viewName;
  const isFeed = viewName === 'explore' || viewName === 'pinned';

  document.querySelectorAll('.feed-nav .nav-pill').forEach((btn) => {
    const active = btn.dataset.view === viewName;
    btn.classList.toggle('is-active', active);
    if (active) btn.setAttribute('aria-current', 'page');
    else btn.removeAttribute('aria-current');
  });

  $('#categories-topbar').classList.toggle('is-hidden', !isFeed);
  $('#view-explore').classList.toggle('is-active', isFeed);
  $('#view-radar').classList.toggle('is-active', viewName === 'radar');
  $('#view-kb').classList.toggle('is-active', viewName === 'kb');
  $('#view-extension').classList.toggle('is-active', viewName === 'extension');
  $('#view-admin').classList.toggle('is-active', viewName === 'admin');

  if (isFeed) reloadItemsOnly();
  if (viewName === 'admin') renderAdmin();
  if (viewName === 'radar' && !state.radar.loaded) loadRadar();
  $('#feed-scroll').scrollTo({ top: 0, behavior: 'smooth' });
}

/* ==================== 开源雷达（GitHub 发现） ==================== */
async function loadRadar() {
  if (state.radar.loading) return;
  state.radar.loading = true;
  const grid = $('#radar-grid');
  const statusBox = $('#radar-status-box');
  const statusText = $('#radar-status-text');
  const pager = $('#radar-pager');

  grid.innerHTML = '';
  pager.classList.add('is-hidden');
  statusBox.classList.remove('is-hidden');
  statusText.textContent = '正在发现 GitHub 开源项目…';

  try {
    const params = new URLSearchParams({
      preset: state.radar.preset,
      page: String(state.radar.page)
    });
    if (state.radar.q.trim()) params.set('q', state.radar.q.trim());

    const data = await api(`/api/radar/search?${params.toString()}`);
    state.radar.items = data.items || [];
    state.radar.hasNext = Boolean(data.hasNext);
    state.radar.loaded = true;

    renderRadar();
    hydrateRadarCovers(state.radar.items);
  } catch (err) {
    statusBox.classList.remove('is-hidden');
    statusText.textContent = err.message || '加载失败';
  } finally {
    state.radar.loading = false;
  }
}

function renderRadar() {
  const grid = $('#radar-grid');
  const statusBox = $('#radar-status-box');
  const pager = $('#radar-pager');

  document.querySelectorAll('[data-radar-preset]').forEach((btn) => {
    btn.classList.toggle('is-active', !state.radar.q.trim() && btn.dataset.radarPreset === state.radar.preset);
  });

  if (!state.radar.items.length) {
    grid.innerHTML = '';
    statusBox.classList.remove('is-hidden');
    $('#radar-status-text').textContent = '没有找到匹配项目';
    pager.classList.add('is-hidden');
    return;
  }

  statusBox.classList.add('is-hidden');
  pager.classList.remove('is-hidden');
  $('#radar-page-num').textContent = `第 ${state.radar.page} 页`;
  $('#radar-prev-btn').disabled = state.radar.page <= 1;
  $('#radar-next-btn').disabled = !state.radar.hasNext;

  const starSvg = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" aria-hidden="true"><path d="M12 2.7l2.9 5.88 6.5.94-4.7 4.58 1.11 6.47L12 17.52l-5.81 3.05 1.11-6.47-4.7-4.58 6.5-.94L12 2.7z"/></svg>`;
  const extSvg = `<svg class="ext-link-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M6 3.5h6.5V10M12.5 3.5L5.5 10.5"/></svg>`;
  const catOpts = `<option value="auto">自动分类</option>` +
    state.categories.map((c) => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join('');

  grid.innerHTML = state.radar.items.map((repo) => {
    const cachedCover = state.radar.coverMap[repo.fullName];
    const coverHtml = cachedCover
      ? `<img class="discover-image" src="${escapeHtml(cachedCover)}" alt="${escapeHtml(repo.fullName)}" loading="lazy" referrerpolicy="no-referrer">`
      : `<div class="discover-poster">
           <span class="poster-domain">${escapeHtml(repo.owner)}</span>
           <div class="poster-title">${escapeHtml(repo.repo)}</div>
           <div class="poster-tags">${(repo.topics || []).slice(0, 3).map((t) => `<span class="poster-tag">#${escapeHtml(t)}</span>`).join('')}</div>
         </div>`;

    return `
      <article class="discover-card" data-radar-repo="${escapeHtml(repo.fullName)}">
        <div class="discover-media" data-radar-media="${escapeHtml(repo.fullName)}">
          ${coverHtml}
          <span class="media-badge">${escapeHtml(repo.language || 'GitHub')}</span>
        </div>

        <div class="discover-body">
          <div class="discover-title-row">
            <img class="owner-avatar" src="${escapeHtml(repo.avatarUrl)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.style.display='none'">
            <a class="discover-title-link" href="${escapeHtml(repo.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(repo.fullName)}</a>
            ${extSvg}
          </div>

          <p class="discover-summary">${escapeHtml(repo.description || repo.fullName)}</p>

          <div class="radar-clip-row">
            <div class="radar-clip-controls">
              <select class="radar-cat-select" data-radar-cat="${escapeHtml(repo.fullName)}" aria-label="选择收录类别">${catOpts}</select>
              <button type="button" class="radar-save-btn${repo.alreadySaved ? ' is-saved' : ''}" data-radar-save="${escapeHtml(repo.fullName)}" ${repo.alreadySaved ? 'disabled' : ''}>${repo.alreadySaved ? '已收录 ✓' : '+ 收录'}</button>
            </div>
            <span class="discover-stars">${starSvg}<span>${formatNumber(repo.stars)}</span></span>
          </div>
        </div>
      </article>
    `;
  }).join('');
}

async function hydrateRadarCovers(repos = []) {
  const queue = repos.filter((r) => state.radar.coverMap[r.fullName] === undefined);
  const concurrency = 4;

  async function worker() {
    while (queue.length) {
      const repo = queue.shift();
      if (!repo) break;
      try {
        const res = await api(
          `/api/radar/cover?owner=${encodeURIComponent(repo.owner)}&repo=${encodeURIComponent(repo.repo)}&branch=${encodeURIComponent(repo.defaultBranch || 'main')}`
        );
        const imgUrl = res.image || '';
        state.radar.coverMap[repo.fullName] = imgUrl;
        if (imgUrl && state.view === 'radar') {
          const mediaEl = document.querySelector(`[data-radar-media="${CSS.escape(repo.fullName)}"]`);
          if (mediaEl) {
            const img = document.createElement('img');
            img.className = 'discover-image';
            img.src = imgUrl;
            img.alt = repo.fullName;
            img.loading = 'lazy';
            img.referrerPolicy = 'no-referrer';
            img.addEventListener('load', () => {
              const poster = mediaEl.querySelector('.discover-poster');
              if (poster) poster.replaceWith(img);
            }, { once: true });
          }
        }
      } catch {
        state.radar.coverMap[repo.fullName] = '';
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, queue.length) }, worker));
}

/* ==================== 渲染：顶部胶囊分类条 ==================== */
function renderCategoryStrip() {
  if (!state.categories) return;
  const allBtn = `
    <button type="button" class="cat-pill${state.filters.categoryId === 'all' ? ' is-active' : ''}" data-cat="all" aria-pressed="${state.filters.categoryId === 'all'}">全部</button>
  `;
  const pills = state.categories
    .map((cat) => `
      <button type="button" class="cat-pill${state.filters.categoryId === cat.id ? ' is-active' : ''}" data-cat="${cat.id}" aria-pressed="${state.filters.categoryId === cat.id}">${escapeHtml(cat.name)}</button>
    `)
    .join('');

  $('#category-strip').innerHTML = allBtn + pills;
}

/* ==================== 渲染：封面图画廊卡片 ==================== */
function renderPosterMarkup(item) {
  const tags = (item.tags || []).slice(0, 3)
    .map((t) => `<span class="poster-tag">#${escapeHtml(t)}</span>`)
    .join('');
  return `
    <div class="discover-poster">
      <span class="poster-domain">${escapeHtml(item.siteName || item.domain)}</span>
      <div class="poster-title">${escapeHtml(item.title)}</div>
      <div class="poster-tags">${tags}</div>
    </div>
  `;
}

function renderCards() {
  const grid = $('#cards-grid');
  const empty = $('#cards-empty');
  const filterBar = $('#active-filter-bar');

  if (state.filters.tag) {
    filterBar.classList.remove('is-hidden');
    $('#active-filter-label').textContent = `#${state.filters.tag}`;
  } else {
    filterBar.classList.add('is-hidden');
  }

  if (!state.items.length) {
    grid.innerHTML = '';
    empty.classList.remove('is-hidden');
    return;
  }

  empty.classList.add('is-hidden');

  const starSvg = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" aria-hidden="true"><path d="M12 2.7l2.9 5.88 6.5.94-4.7 4.58 1.11 6.47L12 17.52l-5.81 3.05 1.11-6.47-4.7-4.58 6.5-.94L12 2.7z"/></svg>`;
  const extSvg = `<svg class="ext-link-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M6 3.5h6.5V10M12.5 3.5L5.5 10.5"/></svg>`;

  grid.innerHTML = state.items.map((item) => {
    const isGitHub = item.type === 'github';
    const badgeText = isGitHub ? (item.github?.language || 'GitHub') : (item.siteName || '文章');
    const avatarSrc = item.github?.avatarUrl || item.favicon || '';
    const avatarInitial = escapeHtml((item.title || 'M').slice(0, 1).toUpperCase());
    const summaryText = item.description || item.notes || '';

    const coverHtml = item.image
      ? `<img class="discover-image" src="${escapeHtml(item.image)}" alt="${escapeHtml(item.title)}" loading="lazy" referrerpolicy="no-referrer" data-fallback-poster="${item.id}">`
      : renderPosterMarkup(item);

    const footerRight = isGitHub && item.github?.stars
      ? `<span class="discover-stars">${starSvg}<span>${formatNumber(item.github.stars)}</span></span>`
      : `<span class="discover-stars"><span>${escapeHtml(item.domain || '')}</span></span>`;

    return `
      <article class="discover-card" data-item-id="${item.id}">
        <div class="discover-media" data-lightbox="${item.id}">
          ${coverHtml}
          <span class="media-badge">${escapeHtml(badgeText)}</span>
        </div>

        <div class="discover-body">
          <div class="discover-title-row">
            ${avatarSrc
              ? `<img class="owner-avatar" src="${escapeHtml(avatarSrc)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.style.display='none'">`
              : `<span class="owner-avatar-fallback">${avatarInitial}</span>`}
            <a class="discover-title-link" href="${escapeHtml(item.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(item.title)}</a>
            ${extSvg}
          </div>

          <p class="discover-summary">${escapeHtml(summaryText)}</p>

          <button type="button" class="discover-details-btn" data-open-detail="${item.id}">查看详情</button>

          <div class="discover-meta">
            <button type="button" class="discover-tag" data-filter-cat="${item.categoryId}">${escapeHtml(item.category)}</button>
            ${footerRight}
          </div>
        </div>
      </article>
    `;
  }).join('');

  grid.querySelectorAll('img[data-fallback-poster]').forEach((img) => {
    img.addEventListener('error', () => {
      const id = img.dataset.fallbackPoster;
      const item = state.items.find((i) => i.id === id);
      if (!item || !img.parentElement) return;
      img.outerHTML = renderPosterMarkup(item);
    }, { once: true });
  });
}

/* ==================== 渲染：管理后台 ==================== */
function switchAdminTab(tab) {
  state.admin.tab = tab;
  const isItems = tab === 'items';
  $('#admin-tab-items').classList.toggle('is-active', isItems);
  $('#admin-tab-categories').classList.toggle('is-active', !isItems);
  $('#admin-panel-items').classList.toggle('is-hidden', !isItems);
  $('#admin-panel-categories').classList.toggle('is-hidden', isItems);
  $('#admin-add-item-btn').classList.toggle('is-hidden', !isItems);
  $('#admin-refresh-meta-btn').classList.toggle('is-hidden', !isItems);
  $('#admin-import-top50-btn').classList.toggle('is-hidden', !isItems);
  $('#admin-add-cat-btn').classList.toggle('is-hidden', isItems);
  $('#admin-reclassify-btn').classList.toggle('is-hidden', isItems);
}

function renderAdmin() {
  switchAdminTab(state.admin.tab);
  renderAdminItemsTable();
  renderAdminCategoriesTable();
}

function updateAdminBulkBar() {
  const count = state.admin.selectedIds.size;
  $('#admin-bulk-bar').classList.toggle('is-hidden', count === 0);
  $('#admin-bulk-count').textContent = `已选 ${count} 项`;
  const allChecked = state.adminItems.length > 0 && state.adminItems.every((i) => state.admin.selectedIds.has(i.id));
  $('#admin-select-all').checked = allChecked;
}

function renderAdminItemsTable() {
  const tbody = $('#admin-items-tbody');
  if (!state.adminItems.length) {
    tbody.innerHTML = '<tr><td colspan="5" style="text-align:center;color:var(--ink-60);padding:32px;">暂无匹配内容</td></tr>';
    updateAdminBulkBar();
    return;
  }

  tbody.innerHTML = state.adminItems.map((item) => {
    const checked = state.admin.selectedIds.has(item.id) ? 'checked' : '';
    const catOptions = state.categories
      .map((c) => `<option value="${c.id}" ${c.id === item.categoryId ? 'selected' : ''}>${escapeHtml(c.name)}</option>`)
      .join('');
    const thumb = item.image
      ? `<img class="admin-thumb" src="${escapeHtml(item.image)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.style.display='none'">`
      : `<div class="admin-thumb-placeholder">${item.type === 'github' ? 'GH' : '文'}</div>`;
    const metaLabel = item.type === 'github'
      ? `GitHub${item.github?.stars ? ` · ★${formatNumber(item.github.stars)}` : ''}`
      : (item.domain || '文章');

    return `
      <tr data-row-id="${item.id}">
        <td class="col-check"><input type="checkbox" class="admin-row-check" value="${item.id}" ${checked} aria-label="选择 ${escapeHtml(item.title)}"></td>
        <td>
          <div class="admin-item-cell">
            ${thumb}
            <div class="admin-item-text">
              <div class="admin-item-title">${item.pinned ? '★ ' : ''}${escapeHtml(item.title)}</div>
              <div class="admin-item-url">${escapeHtml(item.url)}</div>
            </div>
          </div>
        </td>
        <td class="col-cat">
          <select class="inline-cat-select" data-inline-cat="${item.id}" aria-label="修改类别">${catOptions}</select>
        </td>
        <td class="col-meta" style="color:var(--ink-60);font-size:12.5px;">${escapeHtml(metaLabel)}</td>
        <td class="col-actions">
          <div class="row-actions">
            <button type="button" class="row-btn${item.pinned ? ' is-pin' : ''}" data-admin-pin="${item.id}">${item.pinned ? '已置顶' : '置顶'}</button>
            <button type="button" class="row-btn" data-admin-edit-item="${item.id}">编辑</button>
            <button type="button" class="row-btn is-danger" data-admin-del-item="${item.id}">删除</button>
          </div>
        </td>
      </tr>
    `;
  }).join('');

  updateAdminBulkBar();
}

function renderAdminCategoriesTable() {
  const tbody = $('#admin-cats-tbody');
  const total = state.categories.length;

  tbody.innerHTML = state.categories.map((cat, idx) => {
    const kws = (cat.keywords || []).slice(0, 8)
      .map((k) => `<span class="kw-pill">${escapeHtml(k)}</span>`)
      .join('');
    const more = (cat.keywords || []).length > 8
      ? `<span class="kw-pill">+${cat.keywords.length - 8}</span>`
      : '';

    return `
      <tr>
        <td class="col-order">
          <div class="order-btns">
            <button type="button" class="order-btn" data-cat-move="up" data-cat-id="${cat.id}" ${idx === 0 ? 'disabled' : ''} title="上移">↑</button>
            <button type="button" class="order-btn" data-cat-move="down" data-cat-id="${cat.id}" ${idx === total - 1 ? 'disabled' : ''} title="下移">↓</button>
          </div>
        </td>
        <td>
          <div class="cat-name-cell">
            <span class="cat-color-dot" style="background:${escapeHtml(cat.accent || '#161823')}"></span>
            <span>${escapeHtml(cat.name)}</span>
          </div>
        </td>
        <td class="col-count">${cat.count || 0}</td>
        <td><div class="kw-list">${kws}${more}</div></td>
        <td class="col-actions">
          <div class="row-actions">
            <button type="button" class="row-btn" data-admin-edit-cat="${cat.id}">编辑</button>
            <button type="button" class="row-btn is-danger" data-admin-del-cat="${cat.id}" ${total <= 1 ? 'disabled' : ''}>删除</button>
          </div>
        </td>
      </tr>
    `;
  }).join('');
}

function openAdminItemModal(item) {
  $('#admin-item-modal-title').textContent = '编辑内容';
  $('#ai-id').value = item.id;
  $('#ai-title').value = item.title || '';
  $('#ai-url').value = item.url || '';
  $('#ai-cat').value = item.categoryId || state.categories[0]?.id || '';
  $('#ai-type').value = item.type || 'article';
  $('#ai-image').value = item.image || '';
  $('#ai-desc').value = item.description || '';
  $('#ai-tags').value = (item.tags || []).join(', ');
  $('#ai-notes').value = item.notes || '';
  $('#ai-pinned').checked = Boolean(item.pinned);
  $('#admin-item-modal').classList.remove('is-hidden');
}

function openCategoryModal(cat = null) {
  const isEdit = Boolean(cat);
  $('#cat-modal-title').textContent = isEdit ? '编辑类别' : '新建类别';
  $('#cat-edit-id').value = isEdit ? cat.id : '';
  $('#cat-name-input').value = cat?.name || '';
  $('#cat-accent-input').value = cat?.accent || '#161823';
  $('#cat-keywords-input').value = (cat?.keywords || []).join(', ');
  $('#cat-desc-input').value = cat?.description || '';
  $('#category-modal').classList.remove('is-hidden');
  $('#cat-name-input').focus();
}

function openDeleteCategoryModal(cat) {
  const others = state.categories.filter((c) => c.id !== cat.id);
  if (!others.length) {
    showToast('至少需要保留一个类别', true);
    return;
  }
  $('#del-cat-id').value = cat.id;
  const count = cat.count || 0;
  $('#del-cat-message').textContent = count > 0
    ? `「${cat.name}」下还有 ${count} 条内容，删除前请选择这些内容的去向：`
    : `确定删除类别「${cat.name}」吗？`;
  $('#del-cat-reassign-wrap').classList.toggle('is-hidden', count === 0);
  $('#del-cat-target').innerHTML = others
    .map((c) => `<option value="${c.id}">${escapeHtml(c.name)}</option>`)
    .join('');
  $('#delete-cat-modal').classList.remove('is-hidden');
}

/* ==================== 灯箱 ==================== */
function openLightbox(itemId) {
  const item = state.items.find((i) => i.id === itemId);
  if (!item) return;
  if (!item.image) {
    openDetailDrawer(itemId);
    return;
  }
  state.lightboxItemId = itemId;
  $('#lightbox-img').src = item.image;
  $('#lightbox-img').alt = item.title;
  $('#lightbox-title').textContent = item.title;
  $('#lightbox-summary').textContent = item.notes || item.description || '';
  $('#lightbox-open-link').href = item.url;
  $('#lightbox-detail-btn').classList.remove('is-hidden');
  $('#cover-lightbox').classList.remove('is-hidden');
}

function closeLightbox() {
  $('#cover-lightbox').classList.add('is-hidden');
  state.lightboxItemId = null;
}

/* ==================== 知识库 & UP主推荐栏目 ==================== */
function renderKnowledgeBase() {
  if (!state.overview) return;

  const videoColumns = state.topics.filter((t) => t.kind === 'video-column');
  const normalTopics = state.topics.filter((t) => t.kind !== 'video-column');

  $('#kb-video-cols-group').classList.toggle('is-hidden', videoColumns.length === 0);
  $('#kb-video-cols-list').innerHTML = videoColumns.map((t) => `
    <button type="button" class="kb-nav-item${state.kbSelection.mode === 'topic' && state.kbSelection.id === t.id ? ' is-active' : ''}" data-kb-mode="topic" data-kb-id="${t.id}">
      <span class="kb-nav-title">▶ ${escapeHtml(t.title)}</span>
      <span class="kb-nav-count">${(t.linkedItemIds || []).length}</span>
    </button>
  `).join('');

  $('#kb-topics-list').innerHTML = normalTopics.map((t) => `
    <button type="button" class="kb-nav-item${state.kbSelection.mode === 'topic' && state.kbSelection.id === t.id ? ' is-active' : ''}" data-kb-mode="topic" data-kb-id="${t.id}">
      <span class="kb-nav-title">${escapeHtml(t.title)}</span>
      <span class="kb-nav-count">${(t.linkedItemIds || []).length}</span>
    </button>
  `).join('');

  $('#kb-categories-list').innerHTML = state.overview.categories.map((cat) => `
    <button type="button" class="kb-nav-item${state.kbSelection.mode === 'category' && state.kbSelection.id === cat.id ? ' is-active' : ''}" data-kb-mode="category" data-kb-id="${cat.id}">
      <span class="kb-nav-title">${escapeHtml(cat.name)}</span>
      <span class="kb-nav-count">${cat.count}</span>
    </button>
  `).join('');

  $('#kb-tag-cloud').innerHTML = state.overview.topTags.slice(0, 12).map((entry) => `
    <button type="button" class="discover-tag" data-kb-tag="${escapeHtml(entry.tag)}">#${escapeHtml(entry.tag)}</button>
  `).join('');

  const canvas = $('#kb-main-canvas');
  if (state.kbSelection.mode === 'topic') {
    const topic = state.topics.find((t) => t.id === state.kbSelection.id) || state.topics[0];
    if (!topic) { canvas.innerHTML = ''; return; }
    const linked = topic.linkedItems || [];

    const videoBannerHtml = topic.videoUrl
      ? `
        <div class="kb-video-banner">
          <div class="kb-video-left">
            ${topic.videoCover ? `<img class="kb-video-thumb" src="${escapeHtml(topic.videoCover)}" alt="" referrerpolicy="no-referrer">` : ''}
            <div class="vc-meta-info">
              ${topic.author ? `<div class="vc-meta-author">UP 主：${escapeHtml(topic.author)}</div>` : ''}
              <div class="vc-meta-vtitle">${escapeHtml(topic.videoTitle || topic.title)}</div>
            </div>
          </div>
          <a href="${escapeHtml(topic.videoUrl)}" target="_blank" rel="noopener noreferrer" class="cta-pill inline-cta">▶ 观看原视频 ↗</a>
        </div>
      `
      : '';

    canvas.innerHTML = `
      <div class="kb-doc-head">
        <div>
          <h2 class="kb-doc-title">${escapeHtml(topic.title)}</h2>
          ${topic.summary ? `<p class="kb-doc-summary">${escapeHtml(topic.summary)}</p>` : ''}
        </div>
        <div class="kb-bar-actions">
          <button type="button" class="pill-btn" id="edit-current-topic-btn">编辑</button>
          <button type="button" class="danger-link" id="delete-current-topic-btn">删除</button>
        </div>
      </div>
      ${videoBannerHtml}
      <div class="kb-prose">${renderSimpleMarkdown(topic.content)}</div>
      ${linked.length ? `<div class="kb-compact-grid">${linked.map(renderCompactCard).join('')}</div>` : ''}
    `;

    $('#edit-current-topic-btn')?.addEventListener('click', () => openTopicModal(topic));
    $('#delete-current-topic-btn')?.addEventListener('click', async () => {
      if (!confirm(`删除「${topic.title}」？`)) return;
      await api(`/api/topics/${topic.id}`, { method: 'DELETE' });
      state.kbSelection = { mode: 'category', id: state.categories[0]?.id || null };
      showToast('已删除');
      await loadAll();
    });
  } else {
    const cat = state.overview.categories.find((c) => c.id === state.kbSelection.id) || state.overview.categories[0];
    if (!cat) return;
    api(`/api/items?categoryId=${encodeURIComponent(cat.id)}&sort=pinned`).then((res) => {
      const domainItems = res.items;
      canvas.innerHTML = `
        <div class="kb-doc-head">
          <h2 class="kb-doc-title">${escapeHtml(cat.name)}</h2>
          <button type="button" class="cta-pill inline-cta" id="synthesize-cat-btn">转为专题</button>
        </div>
        <div class="kb-compact-grid">${domainItems.map(renderCompactCard).join('')}</div>
      `;

      $('#synthesize-cat-btn')?.addEventListener('click', () => {
        const autoDraft = domainItems.slice(0, 6).map((it) => `- **${it.title}**：${it.notes || it.description}`).join('\n');
        openTopicModal({
          title: cat.name,
          categoryId: cat.id,
          summary: '',
          content: autoDraft,
          linkedItemIds: domainItems.map((it) => it.id)
        }, true);
      });
    });
  }
}

function renderCompactCard(item) {
  const thumb = item.image
    ? `<img src="${escapeHtml(item.image)}" alt="" loading="lazy" referrerpolicy="no-referrer">`
    : renderPosterMarkup(item);
  return `
    <div class="compact-card" data-open-detail="${item.id}" tabindex="0">
      <div class="compact-thumb">${thumb}</div>
      <div class="compact-card-title">${escapeHtml(item.title)}</div>
      <div class="compact-card-desc">${escapeHtml(item.description || item.notes)}</div>
    </div>
  `;
}

function renderExtensionConfig() {
  if (!state.settings) return;
  $('#api-endpoint-input').value = window.location.origin;
  $('#clipper-token-input').value = state.settings.clipperToken;
}

function populateFormSelects() {
  const catOptions = state.categories
    .map((c) => `<option value="${c.id}">${escapeHtml(c.name)}</option>`)
    .join('');

  $('#clip-category').innerHTML = `<option value="auto">自动分类</option>${catOptions}`;
  $('#vc-cat-select').innerHTML = `<option value="auto">智能自动分类</option>${catOptions}`;
  $('#drawer-category-select').innerHTML = catOptions;
  $('#topic-category-select').innerHTML = catOptions;
  $('#ai-cat').innerHTML = catOptions;
  $('#admin-bulk-cat').innerHTML = catOptions;
  $('#admin-cat-filter').innerHTML = `<option value="all">全部类别</option>${catOptions}`;
  $('#admin-cat-filter').value = state.admin.categoryId;

  const topicOptions = state.topics
    .map((t) => `<option value="${t.id}">${escapeHtml(t.title)}</option>`)
    .join('');
  $('#clip-topic').innerHTML = `<option value="">不关联专题</option>${topicOptions}`;
}

/* ==================== 详情抽屉 ==================== */
async function openDetailDrawer(itemId) {
  try {
    const { item, related } = await api(`/api/items/${itemId}`);
    state.activeItem = item;

    $('#drawer-meta-badges').innerHTML = `<span class="discover-tag">${escapeHtml(item.category)}</span>`;
    $('#drawer-pin-btn').textContent = item.pinned ? '取消置顶' : '置顶';
    $('#drawer-open-link').href = item.url;
    $('#drawer-title').textContent = item.title;
    $('#drawer-desc').textContent = item.description;

    const coverWrap = $('#drawer-cover-wrap');
    if (item.image) {
      $('#drawer-cover-img').src = item.image;
      coverWrap.classList.remove('is-hidden');
    } else {
      coverWrap.classList.add('is-hidden');
    }

    const ghBar = $('#drawer-github-bar');
    if (item.type === 'github' && item.github) {
      ghBar.classList.remove('is-hidden');
      ghBar.innerHTML = `
        ${item.github.language ? `<span>${escapeHtml(item.github.language)}</span>` : ''}
        <span>★ ${formatNumber(item.github.stars)}</span>
        <span>⑂ ${formatNumber(item.github.forks)}</span>
        ${item.github.license ? `<span>${escapeHtml(item.github.license)}</span>` : ''}
      `;
    } else {
      ghBar.classList.add('is-hidden');
    }

    const selBox = $('#drawer-selection');
    if (item.selection) {
      selBox.classList.remove('is-hidden');
      selBox.textContent = `“${item.selection}”`;
    } else {
      selBox.classList.add('is-hidden');
    }

    $('#drawer-category-select').value = item.categoryId;
    $('#drawer-tags-input').value = (item.tags || []).join(', ');
    $('#drawer-image-input').value = item.image || '';
    $('#drawer-notes-input').value = item.notes || '';

    $('#drawer-topic-links').innerHTML = state.topics.map((t) => {
      const checked = (t.linkedItemIds || []).includes(item.id);
      return `
        <label class="check-row">
          <input type="checkbox" data-link-topic="${t.id}" ${checked ? 'checked' : ''}>
          <span>${escapeHtml(t.title)}</span>
        </label>
      `;
    }).join('');

    $('#drawer-related-list').innerHTML = related.map((r) => `
      <button type="button" class="related-item" data-jump-item="${r.id}">
        <span style="font-weight:600;font-size:13px;">${escapeHtml(r.title)}</span>
        <span style="color:var(--ink-60);font-size:12px;">${escapeHtml(r.category)} →</span>
      </button>
    `).join('');

    $('#detail-drawer').classList.remove('is-hidden');
  } catch (err) {
    showToast(err.message, true);
  }
}

function closeDetailDrawer() {
  $('#detail-drawer').classList.add('is-hidden');
  state.activeItem = null;
}

async function openTopicModal(topic = null, isDraftNew = false) {
  const isEdit = Boolean(topic && topic.id && !isDraftNew);
  $('#topic-modal-title').textContent = isEdit ? '编辑专题' : '新建专题';
  $('#topic-edit-id').value = isEdit ? topic.id : '';
  $('#topic-title-input').value = topic?.title || '';
  $('#topic-category-select').value = topic?.categoryId || state.categories[0]?.id || '';
  $('#topic-summary-input').value = topic?.summary || '';
  $('#topic-content-input').value = topic?.content || '';

  const allItemsRes = await api('/api/items?sort=newest');
  const selectedIds = new Set(topic?.linkedItemIds || []);

  $('#topic-card-picker').innerHTML = allItemsRes.items.map((it) => `
    <label class="check-row">
      <input type="checkbox" value="${it.id}" ${selectedIds.has(it.id) ? 'checked' : ''}>
      <span>${escapeHtml(it.title)}</span>
    </label>
  `).join('');

  $('#topic-modal').classList.remove('is-hidden');
}

/* ==================== 事件绑定 ==================== */
function bindEvents() {
  $('#theme-toggle-btn').addEventListener('click', toggleTheme);

  document.querySelectorAll('[data-view]').forEach((el) => {
    el.addEventListener('click', (e) => {
      e.preventDefault();
      switchView(el.dataset.view);
    });
  });

  let searchTimer;
  $('#search-input').addEventListener('input', (e) => {
    state.filters.q = e.target.value;
    if (state.view !== 'explore' && state.view !== 'pinned') switchView('explore');
    clearTimeout(searchTimer);
    searchTimer = setTimeout(reloadItemsOnly, 180);
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === '/' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)) {
      e.preventDefault();
      $('#search-input').focus();
    }
    if (e.key === 'Escape') {
      $('#clip-modal').classList.add('is-hidden');
      $('#topic-modal').classList.add('is-hidden');
      $('#admin-item-modal').classList.add('is-hidden');
      $('#category-modal').classList.add('is-hidden');
      $('#delete-cat-modal').classList.add('is-hidden');
      closeLightbox();
      closeDetailDrawer();
    }
  });

  document.querySelectorAll('.topbar-right-filters .mini-seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.topbar-right-filters .mini-seg-btn').forEach((b) => b.classList.remove('is-active'));
      btn.classList.add('is-active');
      state.filters.type = btn.dataset.type;
      reloadItemsOnly();
    });
  });

  $('#sort-select').addEventListener('change', (e) => {
    state.filters.sort = e.target.value;
    reloadItemsOnly();
  });

  $('#category-strip').addEventListener('click', (e) => {
    const pill = e.target.closest('[data-cat]');
    if (!pill) return;
    state.filters.categoryId = pill.dataset.cat;
    renderCategoryStrip();
    reloadItemsOnly();
  });

  $('#clear-tag-filter-btn').addEventListener('click', () => {
    state.filters.tag = '';
    reloadItemsOnly();
  });

  $('#cards-grid').addEventListener('click', (e) => {
    const media = e.target.closest('[data-lightbox]');
    if (media) { openLightbox(media.dataset.lightbox); return; }
    const detailBtn = e.target.closest('[data-open-detail]');
    if (detailBtn) { openDetailDrawer(detailBtn.dataset.openDetail); return; }
    const catBtn = e.target.closest('[data-filter-cat]');
    if (catBtn) {
      state.filters.categoryId = catBtn.dataset.filterCat;
      renderCategoryStrip();
      reloadItemsOnly();
    }
  });

  // 灯箱
  $('#lightbox-close-btn').addEventListener('click', closeLightbox);
  $('#cover-lightbox').addEventListener('click', (e) => {
    if (e.target === $('#cover-lightbox')) closeLightbox();
  });
  $('#lightbox-detail-btn').addEventListener('click', () => {
    const id = state.lightboxItemId;
    closeLightbox();
    if (id) openDetailDrawer(id);
  });

  // 收录弹窗
  const openClipModal = () => {
    $('#clip-form').reset();
    $('#clip-modal').classList.remove('is-hidden');
    $('#clip-url').focus();
  };
  $('#open-clip-modal-btn').addEventListener('click', openClipModal);
  $('#empty-add-btn').addEventListener('click', openClipModal);
  $('#admin-add-item-btn').addEventListener('click', openClipModal);
  $('#close-clip-modal-btn').addEventListener('click', () => $('#clip-modal').classList.add('is-hidden'));
  $('#cancel-clip-btn').addEventListener('click', () => $('#clip-modal').classList.add('is-hidden'));

  $('#clip-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = $('#submit-clip-btn');
    btn.disabled = true;
    try {
      const tagsRaw = $('#clip-tags').value.trim();
      const res = await api('/api/clip', {
        method: 'POST',
        body: JSON.stringify({
          url: $('#clip-url').value.trim(),
          title: $('#clip-title').value.trim(),
          image: $('#clip-image').value.trim(),
          categoryId: $('#clip-category').value,
          topicId: $('#clip-topic').value || null,
          tags: tagsRaw ? tagsRaw.split(/[,，]/).map((s) => s.trim()).filter(Boolean) : [],
          notes: $('#clip-notes').value.trim(),
          source: 'web'
        })
      });
      $('#clip-modal').classList.add('is-hidden');
      showToast(`已归入「${res.item.category}」`);
      await loadAll();
    } catch (err) {
      showToast(err.message, true);
    } finally {
      btn.disabled = false;
    }
  });

  /* ==================== 管理后台事件 ==================== */
  document.querySelectorAll('[data-admin-tab]').forEach((btn) => {
    btn.addEventListener('click', () => switchAdminTab(btn.dataset.adminTab));
  });

  let adminSearchTimer;
  $('#admin-search-input').addEventListener('input', (e) => {
    state.admin.q = e.target.value;
    clearTimeout(adminSearchTimer);
    adminSearchTimer = setTimeout(reloadAdminItemsOnly, 160);
  });
  $('#admin-cat-filter').addEventListener('change', (e) => {
    state.admin.categoryId = e.target.value;
    reloadAdminItemsOnly();
  });
  $('#admin-type-filter').addEventListener('change', (e) => {
    state.admin.type = e.target.value;
    reloadAdminItemsOnly();
  });

  $('#admin-select-all').addEventListener('change', (e) => {
    if (e.target.checked) state.adminItems.forEach((i) => state.admin.selectedIds.add(i.id));
    else state.admin.selectedIds.clear();
    renderAdminItemsTable();
  });

  $('#admin-items-tbody').addEventListener('change', async (e) => {
    const chk = e.target.closest('.admin-row-check');
    if (chk) {
      if (chk.checked) state.admin.selectedIds.add(chk.value);
      else state.admin.selectedIds.delete(chk.value);
      updateAdminBulkBar();
      return;
    }
    const sel = e.target.closest('[data-inline-cat]');
    if (sel) {
      await api(`/api/items/${sel.dataset.inlineCat}`, {
        method: 'PATCH',
        body: JSON.stringify({ categoryId: sel.value })
      });
      showToast('已修改类别');
      await loadAll();
    }
  });

  $('#admin-items-tbody').addEventListener('click', async (e) => {
    const pinBtn = e.target.closest('[data-admin-pin]');
    if (pinBtn) {
      const item = state.adminItems.find((i) => i.id === pinBtn.dataset.adminPin);
      if (!item) return;
      await api(`/api/items/${item.id}`, { method: 'PATCH', body: JSON.stringify({ pinned: !item.pinned }) });
      await loadAll();
      return;
    }
    const editBtn = e.target.closest('[data-admin-edit-item]');
    if (editBtn) {
      const item = state.adminItems.find((i) => i.id === editBtn.dataset.adminEditItem);
      if (item) openAdminItemModal(item);
      return;
    }
    const delBtn = e.target.closest('[data-admin-del-item]');
    if (delBtn) {
      const item = state.adminItems.find((i) => i.id === delBtn.dataset.adminDelItem);
      if (!item || !confirm(`删除「${item.title}」？`)) return;
      await api(`/api/items/${item.id}`, { method: 'DELETE' });
      state.admin.selectedIds.delete(item.id);
      showToast('已删除');
      await loadAll();
    }
  });

  // 批量操作
  $('#admin-bulk-move-btn').addEventListener('click', async () => {
    const ids = Array.from(state.admin.selectedIds);
    const categoryId = $('#admin-bulk-cat').value;
    await api('/api/items/bulk', { method: 'POST', body: JSON.stringify({ action: 'move', ids, categoryId }) });
    state.admin.selectedIds.clear();
    showToast(`已移动 ${ids.length} 项`);
    await loadAll();
  });

  $('#admin-bulk-pin-btn').addEventListener('click', async () => {
    const ids = Array.from(state.admin.selectedIds);
    await api('/api/items/bulk', { method: 'POST', body: JSON.stringify({ action: 'pin', ids }) });
    state.admin.selectedIds.clear();
    showToast(`已置顶 ${ids.length} 项`);
    await loadAll();
  });

  $('#admin-bulk-del-btn').addEventListener('click', async () => {
    const ids = Array.from(state.admin.selectedIds);
    if (!confirm(`确定批量删除选中的 ${ids.length} 条内容吗？`)) return;
    await api('/api/items/bulk', { method: 'POST', body: JSON.stringify({ action: 'delete', ids }) });
    state.admin.selectedIds.clear();
    showToast(`已删除 ${ids.length} 项`);
    await loadAll();
  });

  // 后台完整内容编辑弹窗
  $('#close-admin-item-modal').addEventListener('click', () => $('#admin-item-modal').classList.add('is-hidden'));
  $('#cancel-admin-item-btn').addEventListener('click', () => $('#admin-item-modal').classList.add('is-hidden'));
  $('#admin-item-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = $('#ai-id').value;
    const tags = $('#ai-tags').value.split(/[,，]/).map((s) => s.trim()).filter(Boolean);
    try {
      await api(`/api/items/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          title: $('#ai-title').value.trim(),
          url: $('#ai-url').value.trim(),
          categoryId: $('#ai-cat').value,
          type: $('#ai-type').value,
          image: $('#ai-image').value.trim(),
          description: $('#ai-desc').value.trim(),
          tags,
          notes: $('#ai-notes').value,
          pinned: $('#ai-pinned').checked
        })
      });
      $('#admin-item-modal').classList.add('is-hidden');
      showToast('已保存');
      await loadAll();
    } catch (err) {
      showToast(err.message, true);
    }
  });

  // 类别管理事件
  $('#admin-refresh-meta-btn').addEventListener('click', async () => {
    const btn = $('#admin-refresh-meta-btn');
    btn.disabled = true;
    btn.textContent = '刷新中…';
    try {
      const res = await api('/api/items/refresh', { method: 'POST' });
      showToast(`已刷新 ${res.refreshed} 条项目的封面与中文简介`);
      await loadAll();
    } catch (err) {
      showToast(err.message, true);
    } finally {
      btn.disabled = false;
      btn.textContent = '刷新封面与中文';
    }
  });

  $('#admin-add-cat-btn').addEventListener('click', () => openCategoryModal());
  $('#admin-reclassify-btn').addEventListener('click', async () => {
    const res = await api('/api/items/reclassify', { method: 'POST' });
    showToast(`已按当前类别关键词重新归类 ${res.total} 条内容`);
    await loadAll();
  });

  $('#admin-cats-tbody').addEventListener('click', async (e) => {
    const moveBtn = e.target.closest('[data-cat-move]');
    if (moveBtn) {
      await api(`/api/categories/${moveBtn.dataset.catId}`, {
        method: 'PATCH',
        body: JSON.stringify({ move: moveBtn.dataset.catMove })
      });
      await loadAll();
      return;
    }
    const editBtn = e.target.closest('[data-admin-edit-cat]');
    if (editBtn) {
      const cat = state.categories.find((c) => c.id === editBtn.dataset.adminEditCat);
      if (cat) openCategoryModal(cat);
      return;
    }
    const delBtn = e.target.closest('[data-admin-del-cat]');
    if (delBtn) {
      const cat = state.categories.find((c) => c.id === delBtn.dataset.adminDelCat);
      if (cat) openDeleteCategoryModal(cat);
    }
  });

  $('#cat-color-swatches').addEventListener('click', (e) => {
    const sw = e.target.closest('[data-color]');
    if (sw) $('#cat-accent-input').value = sw.dataset.color;
  });

  $('#close-cat-modal-btn').addEventListener('click', () => $('#category-modal').classList.add('is-hidden'));
  $('#cancel-cat-btn').addEventListener('click', () => $('#category-modal').classList.add('is-hidden'));
  $('#category-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const editId = $('#cat-edit-id').value;
    const payload = {
      name: $('#cat-name-input').value.trim(),
      accent: $('#cat-accent-input').value,
      keywords: $('#cat-keywords-input').value.split(/[,，\n]/).map((s) => s.trim()).filter(Boolean),
      description: $('#cat-desc-input').value.trim()
    };
    try {
      if (editId) {
        await api(`/api/categories/${editId}`, { method: 'PATCH', body: JSON.stringify(payload) });
        showToast('类别已更新');
      } else {
        await api('/api/categories', { method: 'POST', body: JSON.stringify(payload) });
        showToast('类别已新建');
      }
      $('#category-modal').classList.add('is-hidden');
      await loadAll();
    } catch (err) {
      showToast(err.message, true);
    }
  });

  $('#close-del-cat-btn').addEventListener('click', () => $('#delete-cat-modal').classList.add('is-hidden'));
  $('#cancel-del-cat-btn').addEventListener('click', () => $('#delete-cat-modal').classList.add('is-hidden'));
  $('#delete-cat-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = $('#del-cat-id').value;
    const target = $('#del-cat-target').value;
    try {
      const res = await api(`/api/categories/${id}?reassignTo=${encodeURIComponent(target)}`, { method: 'DELETE' });
      $('#delete-cat-modal').classList.add('is-hidden');
      showToast(res.movedCount > 0 ? `已删除并将 ${res.movedCount} 条内容迁移至「${res.reassignedTo.name}」` : '类别已删除');
      await loadAll();
    } catch (err) {
      showToast(err.message, true);
    }
  });

  // 详情抽屉
  $('#close-drawer-btn').addEventListener('click', closeDetailDrawer);
  $('#detail-drawer').addEventListener('click', (e) => {
    if (e.target === $('#detail-drawer')) closeDetailDrawer();
  });

  $('#drawer-pin-btn').addEventListener('click', async () => {
    if (!state.activeItem) return;
    const updated = await api(`/api/items/${state.activeItem.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ pinned: !state.activeItem.pinned })
    });
    state.activeItem = updated.item;
    $('#drawer-pin-btn').textContent = updated.item.pinned ? '取消置顶' : '置顶';
    await loadAll();
  });

  $('#drawer-save-btn').addEventListener('click', async () => {
    if (!state.activeItem) return;
    const tags = $('#drawer-tags-input').value.split(/[,，]/).map((t) => t.trim()).filter(Boolean);
    await api(`/api/items/${state.activeItem.id}`, {
      method: 'PATCH',
      body: JSON.stringify({
        categoryId: $('#drawer-category-select').value,
        image: $('#drawer-image-input').value.trim(),
        tags,
        notes: $('#drawer-notes-input').value
      })
    });
    showToast('已保存');
    await loadAll();
    await openDetailDrawer(state.activeItem.id);
  });

  $('#drawer-delete-btn').addEventListener('click', async () => {
    if (!state.activeItem) return;
    if (!confirm(`删除「${state.activeItem.title}」？`)) return;
    await api(`/api/items/${state.activeItem.id}`, { method: 'DELETE' });
    closeDetailDrawer();
    showToast('已删除');
    await loadAll();
  });

  $('#drawer-topic-links').addEventListener('change', async (e) => {
    const input = e.target.closest('[data-link-topic]');
    if (!input || !state.activeItem) return;
    const topicId = input.dataset.linkTopic;
    const topic = state.topics.find((t) => t.id === topicId);
    if (!topic) return;
    const nextIds = new Set(topic.linkedItemIds || []);
    if (input.checked) nextIds.add(state.activeItem.id);
    else nextIds.delete(state.activeItem.id);

    await api(`/api/topics/${topicId}`, {
      method: 'PATCH',
      body: JSON.stringify({ linkedItemIds: Array.from(nextIds) })
    });
    await loadAll();
  });

  $('#drawer-related-list').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-jump-item]');
    if (btn) openDetailDrawer(btn.dataset.jumpItem);
  });

  // 知识库
  $('#view-kb').addEventListener('click', (e) => {
    const navBtn = e.target.closest('[data-kb-mode]');
    if (navBtn) {
      state.kbSelection = { mode: navBtn.dataset.kbMode, id: navBtn.dataset.kbId };
      renderKnowledgeBase();
      return;
    }
    const openItem = e.target.closest('[data-open-detail]');
    if (openItem) { openDetailDrawer(openItem.dataset.openDetail); return; }
    const tagBtn = e.target.closest('[data-kb-tag]');
    if (tagBtn) {
      state.filters.tag = tagBtn.dataset.kbTag;
      state.filters.categoryId = 'all';
      switchView('explore');
      renderCategoryStrip();
    }
  });

  $('#reclassify-btn').addEventListener('click', async () => {
    await api('/api/items/reclassify', { method: 'POST' });
    showToast('已完成归类');
    await loadAll();
  });

  $('#new-topic-btn').addEventListener('click', () => openTopicModal());
  $('#close-topic-modal-btn').addEventListener('click', () => $('#topic-modal').classList.add('is-hidden'));
  $('#cancel-topic-btn').addEventListener('click', () => $('#topic-modal').classList.add('is-hidden'));

  $('#topic-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const editId = $('#topic-edit-id').value;
    const linkedItemIds = Array.from(
      document.querySelectorAll('#topic-card-picker input[type="checkbox"]:checked')
    ).map((el) => el.value);

    const payload = {
      title: $('#topic-title-input').value.trim(),
      categoryId: $('#topic-category-select').value,
      summary: $('#topic-summary-input').value.trim(),
      content: $('#topic-content-input').value,
      linkedItemIds
    };

    const res = editId
      ? await api(`/api/topics/${editId}`, { method: 'PATCH', body: JSON.stringify(payload) })
      : await api('/api/topics', { method: 'POST', body: JSON.stringify(payload) });

    $('#topic-modal').classList.add('is-hidden');
    state.kbSelection = { mode: 'topic', id: res.topic.id };
    showToast('已保存');
    await loadAll();
  });

  // 插件页模拟器
  const updateSimPrediction = async () => {
    const url = $('#sim-url').value.trim();
    const title = $('#sim-title').value.trim();
    const notes = $('#sim-note').value.trim();
    if (!url && !title && !notes) {
      $('#sim-predict-value').textContent = '自动分类';
      return;
    }
    const res = await api('/api/classify-preview', {
      method: 'POST',
      body: JSON.stringify({ url, title, notes, type: url.includes('github.com/') ? 'github' : 'article' })
    });
    $('#sim-predict-value').textContent = `${res.category} · ${res.tags.slice(0, 3).map((t) => `#${t}`).join(' ')}`;
  };

  let simTimer;
  ['#sim-url', '#sim-title', '#sim-note'].forEach((id) => {
    $(id).addEventListener('input', () => {
      clearTimeout(simTimer);
      simTimer = setTimeout(updateSimPrediction, 220);
    });
  });

  document.querySelectorAll('.preset-chip').forEach((btn) => {
    btn.addEventListener('click', () => {
      $('#sim-url').value = btn.dataset.url || '';
      $('#sim-title').value = btn.dataset.title || '';
      $('#sim-note').value = btn.dataset.note || '';
      updateSimPrediction();
    });
  });

  $('#ext-sim-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = $('#sim-submit-btn');
    btn.disabled = true;
    try {
      const res = await api('/api/clip', {
        method: 'POST',
        headers: { 'X-Clipper-Token': state.settings.clipperToken },
        body: JSON.stringify({
          url: $('#sim-url').value.trim(),
          title: $('#sim-title').value.trim(),
          notes: $('#sim-note').value.trim(),
          source: 'extension'
        })
      });
      showToast(`已归入「${res.item.category}」`);
      $('#ext-sim-form').reset();
      $('#sim-predict-value').textContent = '自动分类';
      await loadAll();
    } catch (err) {
      showToast(err.message, true);
    } finally {
      btn.disabled = false;
    }
  });

  $('#copy-endpoint-btn').addEventListener('click', async () => {
    await navigator.clipboard?.writeText($('#api-endpoint-input').value);
    showToast('已复制');
  });

  $('#copy-token-btn').addEventListener('click', async () => {
    await navigator.clipboard?.writeText($('#clipper-token-input').value);
    showToast('已复制');
  });

  $('#rotate-token-btn').addEventListener('click', async () => {
    if (!confirm('重置 Token？')) return;
    const res = await api('/api/settings', { method: 'PATCH', body: JSON.stringify({ rotateToken: true }) });
    state.settings = res.settings;
    renderExtensionConfig();
    showToast('已重置');
  });

  // 开源雷达事件
  $('#radar-preset-strip').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-radar-preset]');
    if (!btn) return;
    state.radar.preset = btn.dataset.radarPreset;
    state.radar.q = '';
    state.radar.page = 1;
    $('#radar-search-input').value = '';
    loadRadar();
  });

  $('#radar-search-form').addEventListener('submit', (e) => {
    e.preventDefault();
    state.radar.q = $('#radar-search-input').value.trim();
    state.radar.page = 1;
    loadRadar();
  });

  $('#radar-prev-btn').addEventListener('click', () => {
    if (state.radar.page <= 1) return;
    state.radar.page -= 1;
    loadRadar();
    $('#feed-scroll').scrollTo({ top: 0, behavior: 'smooth' });
  });

  $('#radar-next-btn').addEventListener('click', () => {
    if (!state.radar.hasNext) return;
    state.radar.page += 1;
    loadRadar();
    $('#feed-scroll').scrollTo({ top: 0, behavior: 'smooth' });
  });

  $('#radar-grid').addEventListener('click', async (e) => {
    const saveBtn = e.target.closest('[data-radar-save]');
    if (saveBtn) {
      const fullName = saveBtn.dataset.radarSave;
      const repo = state.radar.items.find((r) => r.fullName === fullName);
      if (!repo || repo.alreadySaved) return;

      const cardEl = saveBtn.closest('[data-radar-repo]');
      const catSelect = cardEl?.querySelector('[data-radar-cat]');
      const categoryId = catSelect ? catSelect.value : 'auto';

      saveBtn.disabled = true;
      saveBtn.textContent = '收录中…';
      try {
        const res = await api('/api/clip', {
          method: 'POST',
          body: JSON.stringify({
            url: repo.url,
            title: repo.fullName,
            description: repo.description,
            image: state.radar.coverMap[repo.fullName] || '',
            categoryId,
            github: {
              owner: repo.owner,
              repo: repo.repo,
              fullName: repo.fullName,
              stars: repo.stars,
              forks: repo.forks,
              language: repo.language,
              topics: repo.topics,
              license: repo.license,
              avatarUrl: repo.avatarUrl
            },
            source: 'web'
          })
        });
        repo.alreadySaved = true;
        saveBtn.classList.add('is-saved');
        saveBtn.textContent = '已收录 ✓';
        showToast(`已收录至「${res.item.category}」`);
        await loadAll();
      } catch (err) {
        saveBtn.disabled = false;
        saveBtn.textContent = '+ 收录';
        showToast(err.message, true);
      }
      return;
    }

    const media = e.target.closest('[data-radar-media]');
    if (media) {
      const fullName = media.dataset.radarMedia;
      const repo = state.radar.items.find((r) => r.fullName === fullName);
      const cover = state.radar.coverMap[fullName];
      if (repo && cover) {
        state.lightboxItemId = null;
        $('#lightbox-img').src = cover;
        $('#lightbox-img').alt = repo.fullName;
        $('#lightbox-title').textContent = repo.fullName;
        $('#lightbox-summary').textContent = repo.description || '';
        $('#lightbox-open-link').href = repo.url;
        $('#lightbox-detail-btn').classList.add('is-hidden');
        $('#cover-lightbox').classList.remove('is-hidden');
      } else if (repo) {
        window.open(repo.url, '_blank', 'noopener,noreferrer');
      }
    }
  });

  // 2026 GitHub Top 50 一键导入
  $('#admin-import-top50-btn').addEventListener('click', async () => {
    const btn = $('#admin-import-top50-btn');
    btn.disabled = true;
    btn.textContent = '导入中…';
    try {
      const res = await api('/api/presets/import/github-top50-2026', { method: 'POST' });
      showToast(`已导入 2026 Top 50（新增 ${res.added} 条，更新 ${res.updated} 条）`);
      if (res.column?.id) state.kbSelection = { mode: 'topic', id: res.column.id };
      await loadAll();
    } catch (err) {
      showToast(err.message, true);
    } finally {
      btn.disabled = false;
      btn.textContent = '导入 2026 Top50';
    }
  });

  // UP 主视频推荐栏目弹窗
  let lastVideoPreview = null;
  const closeVideoModal = () => $('#video-column-modal').classList.add('is-hidden');
  $('#open-video-col-btn').addEventListener('click', () => {
    lastVideoPreview = null;
    $('#vc-url-input').value = '';
    $('#vc-extra-text').value = '';
    $('#vc-hint-box').classList.add('is-hidden');
    $('#vc-create-form').classList.add('is-hidden');
    $('#video-column-modal').classList.remove('is-hidden');
    $('#vc-url-input').focus();
  });
  $('#close-vc-modal-btn').addEventListener('click', closeVideoModal);
  $('#cancel-vc-btn').addEventListener('click', closeVideoModal);

  $('#vc-parse-btn').addEventListener('click', async () => {
    const btn = $('#vc-parse-btn');
    const url = $('#vc-url-input').value.trim();
    const extraText = $('#vc-extra-text').value.trim();
    if (!url && !extraText) {
      showToast('请先粘贴视频链接或评论区文本', true);
      return;
    }
    btn.disabled = true;
    btn.textContent = '解析中…';
    try {
      const data = await api('/api/video-column/preview', {
        method: 'POST',
        body: JSON.stringify({ url, extraText })
      });
      lastVideoPreview = data;

      const hintBox = $('#vc-hint-box');
      if (data.hint) {
        hintBox.textContent = data.hint;
        hintBox.classList.remove('is-hidden');
      } else {
        hintBox.classList.add('is-hidden');
      }

      $('#vc-meta-card').innerHTML = `
        ${data.videoCover ? `<img class="vc-meta-cover" src="${escapeHtml(data.videoCover)}" alt="" referrerpolicy="no-referrer">` : ''}
        <div class="vc-meta-info">
          <div class="vc-meta-author">UP 主：${escapeHtml(data.author || '未知')}</div>
          <div class="vc-meta-vtitle">${escapeHtml(data.videoTitle || data.videoUrl || '自定义推荐清单')}</div>
        </div>
      `;

      $('#vc-col-title').value = data.suggestedColumnTitle || `《${data.author} 本期推荐》`;
      $('#vc-repos-label').textContent = `识别到的 GitHub 项目 (${data.repos.length})`;
      $('#vc-repos-list').innerHTML = data.repos.length
        ? data.repos.map((r) => `
            <label class="check-row">
              <input type="checkbox" value="${escapeHtml(r.url)}" checked>
              <span style="font-family:var(--font-mono);font-size:12.5px;">${escapeHtml(r.fullName)}</span>
            </label>
          `).join('')
        : '<div style="color:var(--ink-60);font-size:12.5px;padding:6px 2px;">暂未提取到 GitHub 链接，请将 UP 主置顶评论粘贴到上方文本框后再点「解析链接」。</div>';

      $('#vc-create-form').classList.remove('is-hidden');
    } catch (err) {
      showToast(err.message, true);
    } finally {
      btn.disabled = false;
      btn.textContent = '解析链接';
    }
  });

  $('#vc-create-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const checkedUrls = Array.from(
      document.querySelectorAll('#vc-repos-list input[type="checkbox"]:checked')
    ).map((el) => el.value);
    if (!checkedUrls.length) {
      showToast('请至少勾选一个 GitHub 项目', true);
      return;
    }

    const btn = $('#vc-submit-btn');
    btn.disabled = true;
    btn.textContent = `正在抓取 ${checkedUrls.length} 个项目封面与中文简介…`;
    try {
      const res = await api('/api/video-column/create', {
        method: 'POST',
        body: JSON.stringify({
          author: lastVideoPreview?.author || 'UP 主',
          videoUrl: lastVideoPreview?.videoUrl || $('#vc-url-input').value.trim(),
          videoTitle: lastVideoPreview?.videoTitle || '',
          videoCover: lastVideoPreview?.videoCover || '',
          columnTitle: $('#vc-col-title').value.trim(),
          categoryId: $('#vc-cat-select').value,
          repos: checkedUrls
        })
      });
      closeVideoModal();
      state.kbSelection = { mode: 'topic', id: res.topic.id };
      showToast(`已生成栏目「${res.topic.title}」，收录 ${res.importedCount} 个项目`);
      await loadAll();
      switchView('kb');
    } catch (err) {
      showToast(err.message, true);
    } finally {
      btn.disabled = false;
      btn.textContent = '批量抓取封面并生成栏目';
    }
  });
}

document.addEventListener('DOMContentLoaded', () => {
  initTheme();
  bindEvents();
  loadAll().catch((err) => showToast(err.message, true));
});
