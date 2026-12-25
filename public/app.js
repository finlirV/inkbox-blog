const state = {
  view: 'cards',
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
    mode: 'topic', // 'topic' | 'category'
    id: null
  },
  activeItem: null
};

const LANG_COLORS = {
  TypeScript: '#3178C6',
  JavaScript: '#D6A91A',
  Python: '#3572A5',
  Rust: '#B7410E',
  Go: '#00ADD8',
  Java: '#B07219',
  'C++': '#F34B7D',
  CSS: '#563D7C',
  HTML: '#E34C26',
  Shell: '#4E9A06'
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
  if (num >= 1000) return `${(num / 1000).toFixed(num >= 10000 ? 1 : 1)}k`;
  return String(num);
}

function formatRelativeTime(iso) {
  if (!iso) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return '刚刚';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)} 分钟前`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)} 小时前`;
  if (diffSec < 86400 * 30) return `${Math.floor(diffSec / 86400)} 天前`;
  return new Date(iso).toLocaleDateString('zh-CN');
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
      if (inList) {
        html += '</ul>';
        inList = false;
      }
      continue;
    }

    if (line.startsWith('### ')) {
      if (inList) { html += '</ul>'; inList = false; }
      html += `<h3>${inlineFormat(line.slice(4))}</h3>`;
    } else if (line.startsWith('## ')) {
      if (inList) { html += '</ul>'; inList = false; }
      html += `<h2>${inlineFormat(line.slice(3))}</h2>`;
    } else if (/^[-*]\s+/.test(line) || /^\d+\.\s+/.test(line)) {
      if (!inList) {
        html += '<ul>';
        inList = true;
      }
      const itemText = line.replace(/^([-*]|\d+\.)\s+/, '');
      html += `<li>${inlineFormat(itemText)}</li>`;
    } else {
      if (inList) { html += '</ul>'; inList = false; }
      html += `<p>${inlineFormat(line)}</p>`;
    }
  }
  if (inList) html += '</ul>';
  return html || '<p class="empty-desc">暂无正文笔记，点击右上角「编辑专题」开始沉淀你的思考。</p>';
}

function showToast(message, isError = false) {
  const container = $('#toast-container');
  const el = document.createElement('div');
  el.className = `toast${isError ? ' is-error' : ''}`;
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => el.remove(), 3200);
}

async function api(url, options = {}) {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `请求失败 (${res.status})`);
  }
  return data;
}

function getCategoryAccent(categoryId) {
  return state.categories.find((c) => c.id === categoryId)?.accent || '#8A8377';
}

/* ==================== 数据加载 ==================== */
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
    if (state.topics.length) {
      state.kbSelection = { mode: 'topic', id: state.topics[0].id };
    } else if (state.categories.length) {
      state.kbSelection = { mode: 'category', id: state.categories[0].id };
    }
  }

  renderHeader();
  renderCategoryStrip();
  renderCards();
  renderKnowledgeBase();
  renderExtensionConfig();
  populateFormSelects();
}

function buildItemsQueryUrl() {
  const params = new URLSearchParams();
  if (state.filters.categoryId !== 'all') params.set('categoryId', state.filters.categoryId);
  if (state.filters.type !== 'all') params.set('type', state.filters.type);
  if (state.filters.tag) params.set('tag', state.filters.tag);
  if (state.filters.q.trim()) params.set('q', state.filters.q.trim());
  params.set('sort', state.filters.sort);
  return `/api/items?${params.toString()}`;
}

async function reloadItemsOnly() {
  const res = await api(buildItemsQueryUrl());
  state.items = res.items;
  renderCards();
}

/* ==================== 视图切换 ==================== */
function switchView(viewName) {
  state.view = viewName;
  document.querySelectorAll('.nav-tab').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.view === viewName);
  });
  document.querySelectorAll('.view-section').forEach((sec) => {
    sec.classList.toggle('is-active', sec.id === `view-${viewName}`);
  });
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

/* ==================== 渲染：头部与统计 ==================== */
function renderHeader() {
  if (!state.settings || !state.overview) return;
  $('#blog-title-nav').textContent = state.settings.blogTitle;
  $('#blog-title-hero').textContent = state.settings.blogTitle;
  $('#blog-subtitle-hero').textContent = state.settings.blogSubtitle;

  const ov = state.overview;
  $('#hero-metrics').innerHTML = `
    <div class="metric-item"><span class="metric-value">${ov.totalItems}</span><span class="metric-label">总收录卡片</span></div>
    <div class="metric-item"><span class="metric-value">${ov.githubCount}</span><span class="metric-label">GitHub 项目</span></div>
    <div class="metric-item"><span class="metric-value">${ov.articleCount}</span><span class="metric-label">文章帖子</span></div>
    <div class="metric-item"><span class="metric-value">${ov.topicCount}</span><span class="metric-label">知识专题</span></div>
  `;
}

function renderCategoryStrip() {
  if (!state.overview) return;
  const allChip = `
    <button type="button" class="cat-chip${state.filters.categoryId === 'all' ? ' is-active' : ''}" data-cat="all">
      <span>全部领域</span>
      <span class="cat-count">${state.overview.totalItems}</span>
    </button>
  `;

  const chips = state.overview.categories
    .map((cat) => `
      <button type="button" class="cat-chip${state.filters.categoryId === cat.id ? ' is-active' : ''}" data-cat="${cat.id}">
        <span class="cat-dot" style="background:${cat.accent}"></span>
        <span>${escapeHtml(cat.name)}</span>
        <span class="cat-count">${cat.count}</span>
      </button>
    `)
    .join('');

  $('#category-strip').innerHTML = allChip + chips;
}

/* ==================== 渲染：卡片墙 ==================== */
function renderCards() {
  const grid = $('#cards-grid');
  const empty = $('#cards-empty');
  const filterBar = $('#active-filter-bar');

  if (state.filters.tag) {
    filterBar.classList.remove('is-hidden');
    $('#active-filter-label').textContent = `当前按标签筛选：#${state.filters.tag}`;
  } else {
    filterBar.classList.add('is-hidden');
  }

  if (!state.items.length) {
    grid.innerHTML = '';
    empty.classList.remove('is-hidden');
    return;
  }

  empty.classList.add('is-hidden');
  grid.innerHTML = state.items.map((item) => {
    const isGitHub = item.type === 'github';
    const accent = getCategoryAccent(item.categoryId);
    const langColor = LANG_COLORS[item.github?.language] || '#2F6F5B';

    const sourceIcon = isGitHub
      ? `<svg class="source-icon" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M8 0C3.58 0 0 3.58 0 8a8 8 0 005.47 7.59c.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82a7.5 7.5 0 014 0c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8 8 0 0016 8c0-4.42-3.58-8-8-8z"/></svg>`
      : `<svg class="source-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M3 2.5h10v11H3z"/><path d="M5.5 6h5M5.5 9h5M5.5 11.5h3"/></svg>`;

    const githubMetaHtml = isGitHub
      ? `
        <div class="repo-meta-row">
          ${item.github?.language ? `<span class="repo-stat"><span class="lang-dot" style="background:${langColor}"></span>${escapeHtml(item.github.language)}</span>` : ''}
          ${item.github?.stars ? `<span class="repo-stat">★ ${formatNumber(item.github.stars)}</span>` : ''}
          ${item.github?.forks ? `<span class="repo-stat">⑂ ${formatNumber(item.github.forks)}</span>` : ''}
          ${item.github?.license ? `<span class="repo-stat">${escapeHtml(item.github.license)}</span>` : ''}
        </div>
      `
      : '';

    const noteHtml = item.notes
      ? `<div class="card-note-preview">${escapeHtml(item.notes)}</div>`
      : '';

    const tagsHtml = (item.tags || [])
      .slice(0, 4)
      .map((t) => `<button type="button" class="tag-pill" data-tag="${escapeHtml(t)}">#${escapeHtml(t)}</button>`)
      .join('');

    return `
      <article class="blog-card" data-item-id="${item.id}" tabindex="0">
        <div class="card-top">
          <div class="card-source">
            ${sourceIcon}
            <span class="source-name">${escapeHtml(item.siteName || item.domain)}</span>
          </div>
          <div class="card-badges">
            ${item.pinned ? '<span class="mini-badge is-pin">置顶</span>' : ''}
            ${item.source === 'extension' ? '<span class="mini-badge is-ext">插件收录</span>' : ''}
            <span>${formatRelativeTime(item.createdAt)}</span>
          </div>
        </div>

        <h3 class="card-title${isGitHub ? ' is-repo' : ''}">${escapeHtml(item.title)}</h3>
        <p class="card-desc">${escapeHtml(item.description)}</p>
        ${githubMetaHtml}
        ${noteHtml}

        <div class="card-footer">
          <span class="cat-label">
            <span class="cat-dot" style="background:${accent}"></span>
            ${escapeHtml(item.category)}
          </span>
          <div class="card-tags">${tagsHtml}</div>
        </div>
      </article>
    `;
  }).join('');
}

/* ==================== 渲染：知识库视图 ==================== */
function renderKnowledgeBase() {
  if (!state.overview) return;

  $('#kb-topics-list').innerHTML = state.topics.length
    ? state.topics.map((t) => `
        <button type="button" class="kb-nav-item${state.kbSelection.mode === 'topic' && state.kbSelection.id === t.id ? ' is-active' : ''}" data-kb-mode="topic" data-kb-id="${t.id}">
          <span class="kb-nav-title">${escapeHtml(t.title)}</span>
          <span class="kb-nav-count">${(t.linkedItemIds || []).length}</span>
        </button>
      `).join('')
    : '<p class="empty-desc">还没有自定义知识专题</p>';

  $('#kb-categories-list').innerHTML = state.overview.categories.map((cat) => `
    <button type="button" class="kb-nav-item${state.kbSelection.mode === 'category' && state.kbSelection.id === cat.id ? ' is-active' : ''}" data-kb-mode="category" data-kb-id="${cat.id}">
      <span class="kb-nav-title">
        <span class="cat-dot" style="display:inline-block;margin-right:6px;background:${cat.accent}"></span>
        ${escapeHtml(cat.name)}
      </span>
      <span class="kb-nav-count">${cat.count}</span>
    </button>
  `).join('');

  $('#kb-tag-cloud').innerHTML = state.overview.topTags.map((entry) => `
    <button type="button" class="tag-pill" data-kb-tag="${escapeHtml(entry.tag)}">#${escapeHtml(entry.tag)} · ${entry.count}</button>
  `).join('');

  const canvas = $('#kb-main-canvas');
  if (state.kbSelection.mode === 'topic') {
    const topic = state.topics.find((t) => t.id === state.kbSelection.id);
    if (!topic) {
      canvas.innerHTML = '<div class="empty-state"><p class="empty-title">选择一个知识专题或自动分类查看</p></div>';
      return;
    }
    const cat = state.categories.find((c) => c.id === topic.categoryId);
    const linked = topic.linkedItems || [];

    canvas.innerHTML = `
      <div class="kb-doc-head">
        <div>
          <span class="mini-badge">${escapeHtml(cat?.name || '知识专题')} · 更新于 ${formatRelativeTime(topic.updatedAt)}</span>
          <h3 class="kb-doc-title">${escapeHtml(topic.title)}</h3>
          ${topic.summary ? `<p class="kb-doc-summary">${escapeHtml(topic.summary)}</p>` : ''}
        </div>
        <div class="kb-header-actions">
          <button type="button" class="btn btn-secondary btn-sm" id="edit-current-topic-btn">编辑专题</button>
          <button type="button" class="btn btn-danger-ghost btn-sm" id="delete-current-topic-btn">删除</button>
        </div>
      </div>

      <div class="kb-prose">${renderSimpleMarkdown(topic.content)}</div>

      <div class="kb-linked-section">
        <h4 class="kb-subhead">关联参考卡片 (${linked.length})</h4>
        ${linked.length ? `
          <div class="kb-compact-grid">
            ${linked.map(renderCompactCard).join('')}
          </div>
        ` : '<p class="empty-desc">暂未关联卡片，可在「编辑专题」或任意卡片详情中挂载。</p>'}
      </div>
    `;

    $('#edit-current-topic-btn')?.addEventListener('click', () => openTopicModal(topic));
    $('#delete-current-topic-btn')?.addEventListener('click', async () => {
      if (!confirm(`确定删除知识专题「${topic.title}」吗？（不会删除已收藏的卡片）`)) return;
      await api(`/api/topics/${topic.id}`, { method: 'DELETE' });
      state.kbSelection = { mode: 'category', id: state.categories[0]?.id || null };
      showToast('专题已删除');
      await loadAll();
    });
  } else {
    const cat = state.overview.categories.find((c) => c.id === state.kbSelection.id);
    if (!cat) return;
    const catItems = state.items.filter((i) => i.categoryId === cat.id);
    // 确保即便卡片墙有筛选条件，也从全库获取该分类全部条目
    api(`/api/items?categoryId=${encodeURIComponent(cat.id)}&sort=pinned`).then((res) => {
      const domainItems = res.items;
      canvas.innerHTML = `
        <div class="kb-doc-head">
          <div>
            <span class="mini-badge">自动知识领域 · ${domainItems.length} 条沉淀</span>
            <h3 class="kb-doc-title">${escapeHtml(cat.name)}</h3>
            <p class="kb-doc-summary">${escapeHtml(cat.description)}</p>
          </div>
          <button type="button" class="btn btn-primary btn-sm" id="synthesize-cat-btn">将本领域整理为新专题</button>
        </div>

        ${cat.topTags.length ? `
          <div style="margin-bottom:1.4rem;display:flex;flex-wrap:wrap;gap:0.45rem;align-items:center;">
            <span class="field-label" style="margin:0 0.25rem 0 0;">高频核心主题：</span>
            ${cat.topTags.map((t) => `<button type="button" class="tag-pill" data-kb-tag="${escapeHtml(t.tag)}">#${escapeHtml(t.tag)} (${t.count})</button>`).join('')}
          </div>
        ` : ''}

        <div class="kb-linked-section" style="border-top:0;padding-top:0;">
          <h4 class="kb-subhead">该领域全部收藏 (${domainItems.length})</h4>
          ${domainItems.length ? `<div class="kb-compact-grid">${domainItems.map(renderCompactCard).join('')}</div>` : '<p class="empty-desc">该分类下暂时还没有收藏内容。</p>'}
        </div>
      `;

      $('#synthesize-cat-btn')?.addEventListener('click', () => {
        const autoDraft = [
          `## ${cat.name} 核心沉淀`,
          '',
          cat.description,
          '',
          '## 关键项目与文章提炼',
          ...domainItems.slice(0, 6).map((it) => `- **${it.title}**：${it.notes || it.description}`)
        ].join('\n');
        openTopicModal({
          title: `${cat.name} 知识梳理`,
          categoryId: cat.id,
          summary: `汇总 ${domainItems.length} 条「${cat.name}」领域收藏形成的体系化笔记。`,
          content: autoDraft,
          linkedItemIds: domainItems.map((it) => it.id)
        }, true);
      });
    });
  }
}

function renderCompactCard(item) {
  const starBadge = item.type === 'github' && item.github?.stars
    ? ` · ★ ${formatNumber(item.github.stars)}`
    : '';
  return `
    <div class="compact-card" data-open-item="${item.id}" tabindex="0">
      <div class="compact-card-title">${escapeHtml(item.title)}</div>
      <div class="compact-card-meta">${escapeHtml(item.siteName || item.domain)}${starBadge}</div>
      <div class="compact-card-desc">${escapeHtml(item.notes || item.description)}</div>
    </div>
  `;
}

/* ==================== 渲染：插件配置页 ==================== */
function renderExtensionConfig() {
  if (!state.settings) return;
  $('#api-endpoint-input').value = window.location.origin;
  $('#clipper-token-input').value = state.settings.clipperToken;
}

function populateFormSelects() {
  const catOptions = state.categories
    .map((c) => `<option value="${c.id}">${escapeHtml(c.name)}</option>`)
    .join('');

  $('#clip-category').innerHTML = `<option value="auto">智能自动分类（推荐）</option>${catOptions}`;
  $('#drawer-category-select').innerHTML = catOptions;
  $('#topic-category-select').innerHTML = catOptions;

  const topicOptions = state.topics
    .map((t) => `<option value="${t.id}">${escapeHtml(t.title)}</option>`)
    .join('');
  $('#clip-topic').innerHTML = `<option value="">暂不加入专题</option>${topicOptions}`;
}

/* ==================== 卡片详情抽屉 ==================== */
async function openDetailDrawer(itemId) {
  try {
    const { item, related } = await api(`/api/items/${itemId}`);
    state.activeItem = item;

    $('#drawer-meta-badges').innerHTML = `
      <span class="mini-badge">${item.type === 'github' ? 'GitHub 项目' : '文章帖子'}</span>
      <span class="mini-badge">${escapeHtml(item.category)}${item.autoClassified ? ' · 自动归类' : ''}</span>
    `;
    $('#drawer-pin-btn').textContent = item.pinned ? '取消置顶' : '置顶';
    $('#drawer-open-link').href = item.url;
    $('#drawer-title').textContent = item.title;
    $('#drawer-desc').textContent = item.description;

    const ghBar = $('#drawer-github-bar');
    if (item.type === 'github' && item.github) {
      ghBar.classList.remove('is-hidden');
      ghBar.innerHTML = `
        <span>仓库：${escapeHtml(item.github.fullName)}</span>
        ${item.github.language ? `<span>语言：${escapeHtml(item.github.language)}</span>` : ''}
        <span>★ ${formatNumber(item.github.stars)}</span>
        <span>⑂ ${formatNumber(item.github.forks)}</span>
        ${item.github.license ? `<span>协议：${escapeHtml(item.github.license)}</span>` : ''}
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
    $('#drawer-notes-input').value = item.notes || '';

    // 知识专题挂载列表
    $('#drawer-topic-links').innerHTML = state.topics.length
      ? state.topics.map((t) => {
          const checked = (t.linkedItemIds || []).includes(item.id);
          return `
            <label class="check-row">
              <input type="checkbox" data-link-topic="${t.id}" ${checked ? 'checked' : ''}>
              <span>${escapeHtml(t.title)}</span>
            </label>
          `;
        }).join('')
      : '<p class="empty-desc">暂无知识专题，可在「知识库」中新建。</p>';

    // 相关关联内容
    $('#drawer-related-list').innerHTML = related.length
      ? related.map((r) => `
          <button type="button" class="related-item" data-jump-item="${r.id}">
            <div>
              <div style="font-weight:600;font-size:0.89rem;">${escapeHtml(r.title)}</div>
              <div style="font-size:0.78rem;color:var(--ink-muted);">${escapeHtml(r.category)}${r.sharedTags.length ? ` · 共同标签：${r.sharedTags.map((t) => `#${t}`).join(' ')}` : ''}</div>
            </div>
            <span style="color:var(--ink-muted);">→</span>
          </button>
        `).join('')
      : '<p class="empty-desc">随着你收录更多内容，系统会自动发现相关联的项目与帖子。</p>';

    $('#detail-drawer').classList.remove('is-hidden');
  } catch (err) {
    showToast(err.message, true);
  }
}

function closeDetailDrawer() {
  $('#detail-drawer').classList.add('is-hidden');
  state.activeItem = null;
}

/* ==================== 专题弹窗 ==================== */
async function openTopicModal(topic = null, isDraftNew = false) {
  const isEdit = Boolean(topic && topic.id && !isDraftNew);
  $('#topic-modal-title').textContent = isEdit ? '编辑知识专题' : '新建知识专题';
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
      <span><strong>${escapeHtml(it.title)}</strong> <small style="color:var(--ink-muted);">(${escapeHtml(it.category)})</small></span>
    </label>
  `).join('');

  $('#topic-modal').classList.remove('is-hidden');
}

/* ==================== 事件绑定 ==================== */
function bindEvents() {
  // 导航切换
  document.querySelectorAll('[data-view]').forEach((el) => {
    el.addEventListener('click', (e) => {
      e.preventDefault();
      switchView(el.dataset.view);
    });
  });

  // 搜索与快捷键
  let searchTimer;
  $('#search-input').addEventListener('input', (e) => {
    state.filters.q = e.target.value;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(reloadItemsOnly, 180);
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === '/' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)) {
      e.preventDefault();
      switchView('cards');
      $('#search-input').focus();
    }
    if (e.key === 'Escape') {
      $('#clip-modal').classList.add('is-hidden');
      $('#topic-modal').classList.add('is-hidden');
      closeDetailDrawer();
    }
  });

  // 类型筛选
  document.querySelectorAll('.seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.seg-btn').forEach((b) => b.classList.remove('is-active'));
      btn.classList.add('is-active');
      state.filters.type = btn.dataset.type;
      reloadItemsOnly();
    });
  });

  // 排序
  $('#sort-select').addEventListener('change', (e) => {
    state.filters.sort = e.target.value;
    reloadItemsOnly();
  });

  // 分类条点击
  $('#category-strip').addEventListener('click', (e) => {
    const chip = e.target.closest('[data-cat]');
    if (!chip) return;
    state.filters.categoryId = chip.dataset.cat;
    renderCategoryStrip();
    reloadItemsOnly();
  });

  // 清除标签筛选
  $('#clear-tag-filter-btn').addEventListener('click', () => {
    state.filters.tag = '';
    reloadItemsOnly();
  });

  // 卡片墙点击（卡片详情 or 标签筛选）
  $('#cards-grid').addEventListener('click', (e) => {
    const tagBtn = e.target.closest('[data-tag]');
    if (tagBtn) {
      e.stopPropagation();
      state.filters.tag = tagBtn.dataset.tag;
      reloadItemsOnly();
      return;
    }
    const card = e.target.closest('[data-item-id]');
    if (card) {
      openDetailDrawer(card.dataset.itemId);
    }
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
    btn.textContent = '正在解析并分类…';
    try {
      const tagsRaw = $('#clip-tags').value.trim();
      const res = await api('/api/clip', {
        method: 'POST',
        body: JSON.stringify({
          url: $('#clip-url').value.trim(),
          title: $('#clip-title').value.trim(),
          categoryId: $('#clip-category').value,
          topicId: $('#clip-topic').value || null,
          tags: tagsRaw ? tagsRaw.split(/[,，]/).map((s) => s.trim()).filter(Boolean) : [],
          notes: $('#clip-notes').value.trim(),
          source: 'web'
        })
      });
      $('#clip-modal').classList.add('is-hidden');
      showToast(
        res.deduplicated
          ? `链接已存在，已自动合并更新到「${res.item.category}」`
          : `已自动归类至「${res.item.category}」并加入卡片墙`
      );
      await loadAll();
    } catch (err) {
      showToast(err.message, true);
    } finally {
      btn.disabled = false;
      btn.textContent = '解析并收录';
    }
  });

  // 详情抽屉操作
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
    showToast(updated.item.pinned ? '已置顶显示' : '已取消置顶');
    await loadAll();
  });

  $('#drawer-save-btn').addEventListener('click', async () => {
    if (!state.activeItem) return;
    const tags = $('#drawer-tags-input').value
      .split(/[,，]/)
      .map((t) => t.trim())
      .filter(Boolean);
    await api(`/api/items/${state.activeItem.id}`, {
      method: 'PATCH',
      body: JSON.stringify({
        categoryId: $('#drawer-category-select').value,
        tags,
        notes: $('#drawer-notes-input').value
      })
    });
    showToast('卡片与笔记已保存');
    await loadAll();
    await openDetailDrawer(state.activeItem.id);
  });

  $('#drawer-delete-btn').addEventListener('click', async () => {
    if (!state.activeItem) return;
    if (!confirm(`确定删除「${state.activeItem.title}」吗？`)) return;
    await api(`/api/items/${state.activeItem.id}`, { method: 'DELETE' });
    closeDetailDrawer();
    showToast('已删除该收藏卡片');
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
    showToast(input.checked ? `已挂载到专题「${topic.title}」` : `已从专题「${topic.title}」移除`);
    await loadAll();
  });

  $('#drawer-related-list').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-jump-item]');
    if (btn) openDetailDrawer(btn.dataset.jumpItem);
  });

  // 知识库视图事件
  $('#view-kb').addEventListener('click', (e) => {
    const navBtn = e.target.closest('[data-kb-mode]');
    if (navBtn) {
      state.kbSelection = { mode: navBtn.dataset.kbMode, id: navBtn.dataset.kbId };
      renderKnowledgeBase();
      return;
    }
    const openItem = e.target.closest('[data-open-item]');
    if (openItem) {
      openDetailDrawer(openItem.dataset.openItem);
      return;
    }
    const tagBtn = e.target.closest('[data-kb-tag]');
    if (tagBtn) {
      state.filters.tag = tagBtn.dataset.kbTag;
      state.filters.categoryId = 'all';
      switchView('cards');
      renderCategoryStrip();
      reloadItemsOnly();
    }
  });

  $('#reclassify-btn').addEventListener('click', async () => {
    const res = await api('/api/items/reclassify', { method: 'POST' });
    showToast(`已完成全库 ${res.total} 条内容的智能重新归类`);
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
    showToast(editId ? '知识专题已更新' : '新知识专题已创建');
    await loadAll();
  });

  // 浏览器插件模拟弹窗与凭证复制
  const updateSimPrediction = async () => {
    const url = $('#sim-url').value.trim();
    const title = $('#sim-title').value.trim();
    const notes = $('#sim-note').value.trim();
    if (!url && !title && !notes) {
      $('#sim-predict-value').textContent = '输入链接或笔记后实时识别';
      return;
    }
    const res = await api('/api/classify-preview', {
      method: 'POST',
      body: JSON.stringify({
        url,
        title,
        notes,
        type: url.includes('github.com/') ? 'github' : 'article'
      })
    });
    $('#sim-predict-value').textContent = `${res.category}（标签：${res.tags.slice(0, 4).map((t) => `#${t}`).join(' ')}）`;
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
    btn.textContent = '插件推送中…';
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
      showToast(`插件模拟收录成功！已自动归入「${res.item.category}」`);
      $('#ext-sim-form').reset();
      $('#sim-predict-value').textContent = '已入库，可切回「卡片墙」查看';
      await loadAll();
    } catch (err) {
      showToast(err.message, true);
    } finally {
      btn.disabled = false;
      btn.textContent = '一键收录到我的博客';
    }
  });

  $('#copy-endpoint-btn').addEventListener('click', async () => {
    await navigator.clipboard?.writeText($('#api-endpoint-input').value);
    showToast('博客地址已复制');
  });

  $('#copy-token-btn').addEventListener('click', async () => {
    await navigator.clipboard?.writeText($('#clipper-token-input').value);
    showToast('Clipper Token 已复制');
  });

  $('#rotate-token-btn').addEventListener('click', async () => {
    if (!confirm('重置密钥后，需要在浏览器插件设置里填入新密钥。确定重置吗？')) return;
    const res = await api('/api/settings', {
      method: 'PATCH',
      body: JSON.stringify({ rotateToken: true })
    });
    state.settings = res.settings;
    renderExtensionConfig();
    showToast('已生成新的 Clipper Token');
  });
}

document.addEventListener('DOMContentLoaded', () => {
  bindEvents();
  loadAll().catch((err) => showToast(`初始化失败：${err.message}`, true));
});
