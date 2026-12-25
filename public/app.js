const state = {
  view: 'explore', // 'explore' | 'pinned' | 'kb' | 'extension'
  settings: null,
  overview: null,
  categories: [],
  items: [],
  topics: [],
  filters: {
    categoryId: 'all',
    type: 'all',
    tag: '',
    q: '',
    sort: 'pinned'
  },
  kbSelection: {
    mode: 'topic',
    id: null
  },
  activeItem: null,
  lightboxItemId: null
};

const POSTER_TINTS = {
  'ai-llm': '#f6efe9',
  'frontend-design': '#edf3f8',
  'backend-arch': '#ecf4f0',
  'cloud-devops': '#efeff7',
  'tools-productivity': '#f7f3e8',
  'cs-fundamentals': '#f4efea',
  'reading-thinking': '#f6eef2'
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

/* ==================== 主题切换 ==================== */
function initTheme() {
  const saved = localStorage.getItem('inkbox_theme');
  const isDark = saved === 'dark';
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

async function loadAll() {
  const [meta, itemsRes, topicsRes] = await Promise.all([
    api('/api/meta'),
    api(buildItemsQueryUrl()),
    api('/api/topics')
  ]);

  state.settings = meta.settings;
  state.overview = meta.overview;
  state.categories = meta.categories;
  state.items = itemsRes.items;
  state.topics = topicsRes.topics;

  if (!state.kbSelection.id) {
    if (state.topics.length) state.kbSelection = { mode: 'topic', id: state.topics[0].id };
    else if (state.categories.length) state.kbSelection = { mode: 'category', id: state.categories[0].id };
  }

  $('#blog-title-nav').textContent = state.settings.blogTitle || '墨匣';
  renderCategoryStrip();
  renderCards();
  renderKnowledgeBase();
  renderExtensionConfig();
  populateFormSelects();
}

async function reloadItemsOnly() {
  const res = await api(buildItemsQueryUrl());
  state.items = res.items;
  renderCards();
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
  $('#view-kb').classList.toggle('is-active', viewName === 'kb');
  $('#view-extension').classList.toggle('is-active', viewName === 'extension');

  if (isFeed) {
    reloadItemsOnly();
  }
  $('#feed-scroll').scrollTo({ top: 0, behavior: 'smooth' });
}

/* ==================== 渲染：分类胶囊条 ==================== */
function renderCategoryStrip() {
  if (!state.overview) return;
  const allBtn = `
    <button type="button" class="cat-pill${state.filters.categoryId === 'all' ? ' is-active' : ''}" data-cat="all" aria-pressed="${state.filters.categoryId === 'all'}">全部</button>
  `;
  const pills = state.overview.categories
    .map((cat) => `
      <button type="button" class="cat-pill${state.filters.categoryId === cat.id ? ' is-active' : ''}" data-cat="${cat.id}" aria-pressed="${state.filters.categoryId === cat.id}">${escapeHtml(cat.name)}</button>
    `)
    .join('');

  $('#category-strip').innerHTML = allBtn + pills;
}

/* ==================== 渲染：封面图画廊卡片 ==================== */
function renderPosterMarkup(item) {
  const tint = POSTER_TINTS[item.categoryId] || '#f1f1f2';
  const tags = (item.tags || []).slice(0, 3)
    .map((t) => `<span class="poster-tag">#${escapeHtml(t)}</span>`)
    .join('');
  return `
    <div class="discover-poster" style="--poster-bg:${tint}">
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
      ? `<img class="discover-image" src="${escapeHtml(item.image)}" alt="${escapeHtml(item.title)}" loading="lazy" data-fallback-poster="${item.id}">`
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
              ? `<img class="owner-avatar" src="${escapeHtml(avatarSrc)}" alt="" loading="lazy" onerror="this.style.display='none'">`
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

  // 若外链封面加载失败，优雅切换为排版海报，不留破图
  grid.querySelectorAll('img[data-fallback-poster]').forEach((img) => {
    img.addEventListener('error', () => {
      const id = img.dataset.fallbackPoster;
      const item = state.items.find((i) => i.id === id);
      if (!item || !img.parentElement) return;
      img.outerHTML = renderPosterMarkup(item);
    }, { once: true });
  });
}

/* ==================== 封面灯箱 ==================== */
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
  $('#cover-lightbox').classList.remove('is-hidden');
}

function closeLightbox() {
  $('#cover-lightbox').classList.add('is-hidden');
  state.lightboxItemId = null;
}

/* ==================== 渲染：知识库 ==================== */
function renderKnowledgeBase() {
  if (!state.overview) return;

  $('#kb-topics-list').innerHTML = state.topics.map((t) => `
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
    const topic = state.topics.find((t) => t.id === state.kbSelection.id);
    if (!topic) { canvas.innerHTML = ''; return; }
    const linked = topic.linkedItems || [];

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
    const cat = state.overview.categories.find((c) => c.id === state.kbSelection.id);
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
        const autoDraft = domainItems
          .slice(0, 6)
          .map((it) => `- **${it.title}**：${it.notes || it.description}`)
          .join('\n');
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
    ? `<img src="${escapeHtml(item.image)}" alt="" loading="lazy">`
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
  $('#drawer-category-select').innerHTML = catOptions;
  $('#topic-category-select').innerHTML = catOptions;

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
      closeLightbox();
      closeDetailDrawer();
    }
  });

  document.querySelectorAll('.mini-seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.mini-seg-btn').forEach((b) => b.classList.remove('is-active'));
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

  // 卡片墙点击：封面进灯箱，查看详情进抽屉，分类胶囊直接筛选
  $('#cards-grid').addEventListener('click', (e) => {
    const media = e.target.closest('[data-lightbox]');
    if (media) {
      openLightbox(media.dataset.lightbox);
      return;
    }
    const detailBtn = e.target.closest('[data-open-detail]');
    if (detailBtn) {
      openDetailDrawer(detailBtn.dataset.openDetail);
      return;
    }
    const catBtn = e.target.closest('[data-filter-cat]');
    if (catBtn) {
      state.filters.categoryId = catBtn.dataset.filterCat;
      renderCategoryStrip();
      reloadItemsOnly();
    }
  });

  // 灯箱事件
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
}

document.addEventListener('DOMContentLoaded', () => {
  initTheme();
  bindEvents();
  loadAll().catch((err) => showToast(err.message, true));
});
