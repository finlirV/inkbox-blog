const DEFAULT_ENDPOINT = 'http://localhost:8080';

let config = { endpoint: DEFAULT_ENDPOINT, token: '' };
let blogCategories = [];
let predictedCategoryName = '';
let extracted = {
  url: '',
  title: '',
  description: '',
  selection: '',
  image: '',
  favicon: '',
  siteName: '',
  type: 'article',
  tags: [],
  github: null,
  hint: ''
};

const $ = (sel) => document.querySelector(sel);

function normalizeEndpoint(raw) {
  return String(raw || DEFAULT_ENDPOINT).trim().replace(/\/+$/, '');
}

async function loadConfig() {
  const saved = await chrome.storage.sync.get(['endpoint', 'token']);
  config = {
    endpoint: normalizeEndpoint(saved.endpoint || DEFAULT_ENDPOINT),
    token: String(saved.token || '').trim()
  };
  $('#setting-endpoint').value = config.endpoint;
  $('#setting-token').value = config.token;
  $('#unconfigured-notice').classList.toggle('is-hidden', Boolean(config.token));
}

function showTab(tab) {
  const isClip = tab === 'clip';
  $('#tab-clip').classList.toggle('is-active', isClip);
  $('#tab-settings').classList.toggle('is-active', !isClip);
  $('#panel-clip').classList.toggle('is-hidden', !isClip);
  $('#panel-settings').classList.toggle('is-hidden', isClip);
}

/**
 * 注入到当前激活标签页执行：
 * 1. GitHub 仓库：抓取 README 主图 + Stars/语言/Topics
 * 2. 小红书电脑端：自动识别已打开的笔记模态框 DOM（标题、正文概括、当前封面大图、#话题标签、带 xsec_token 的真实链接）
 * 3. Bilibili：自动抓取视频/专栏标题、简介、封面图、UP 主与标签
 * 4. 通用网页：抓取 OG 元数据、正文大图与划词摘录
 */
function scrapeActivePage() {
  const url = window.location.href;
  const hostname = window.location.hostname.replace(/^www\./, '');
  const getMeta = (sel) => document.querySelector(sel)?.getAttribute('content')?.trim() || '';
  const abs = (u) => {
    if (!u) return '';
    if (u.startsWith('//')) return `${window.location.protocol}${u}`;
    try { return new URL(u, url).href; } catch { return ''; }
  };

  const title = getMeta('meta[property="og:title"]') || document.title || url;
  const description = getMeta('meta[property="og:description"]') || getMeta('meta[name="description"]') || '';
  const siteName = getMeta('meta[property="og:site_name"]') || hostname;
  const selection = (window.getSelection?.()?.toString() || '').trim().slice(0, 600);
  let image = abs(getMeta('meta[property="og:image"]') || getMeta('meta[name="twitter:image"]') || getMeta('meta[itemprop="image"]'));
  const favicon = abs(document.querySelector('link[rel*="icon"]')?.getAttribute('href') || '');

  // ==================== 1. 小红书（支持桌面端模态框直接抓取） ====================
  if (hostname.includes('xiaohongshu.com')) {
    const modal =
      document.querySelector('#noteContainer') ||
      document.querySelector('.note-detail-mask .note-container') ||
      document.querySelector('.note-detail-mask') ||
      document.querySelector('.note-detail-page');

    if (modal) {
      const noteTitle =
        modal.querySelector('#detail-title')?.textContent?.trim() ||
        modal.querySelector('.note-content .title')?.textContent?.trim() ||
        modal.querySelector('[class*="title"]')?.textContent?.trim() ||
        '';

      const descEl = modal.querySelector('#detail-desc') || modal.querySelector('.note-content .desc');
      const rawDesc = descEl?.innerText?.trim() || '';

      // 提取小红书 #话题标签
      const xhsTags = Array.from(modal.querySelectorAll('#hash-tag, a.tag, [class*="tag"]'))
        .map((el) => el.textContent.trim().replace(/^#/, ''))
        .filter((t) => t && t.length <= 24);

      // 清理正文末尾重复的话题串，保留干净概括
      const cleanDesc = rawDesc
        .replace(/#[^\s#]+(?:\[话题\]#?)?/g, '')
        .replace(/\s+/g, ' ')
        .trim();

      const author =
        modal.querySelector('.author-wrapper .username')?.textContent?.trim() ||
        modal.querySelector('.username')?.textContent?.trim() ||
        '';

      const authorAvatar = abs(
        modal.querySelector('.author-wrapper img.avatar, .author-wrapper img')?.src || ''
      );

      // 优先抓取模态框里当前正在看的大图（而非作者头像）
      const activeSlideImg =
        modal.querySelector('.swiper-slide-active img[src*="xhscdn"]') ||
        modal.querySelector('.media-container img[src*="xhscdn"]') ||
        modal.querySelector('.note-slider-img img') ||
        Array.from(modal.querySelectorAll('img')).find((img) => {
          const src = img.currentSrc || img.src || '';
          const rect = img.getBoundingClientRect();
          return src && !/avatar/i.test(img.className + src) && (rect.width >= 200 || img.naturalWidth >= 260);
        });

      const coverImg = abs(activeSlideImg?.currentSrc || activeSlideImg?.src || image);
      const finalTitle = noteTitle || cleanDesc.slice(0, 42) || title.replace(/\s*-\s*小红书\s*$/, '');
      const finalDesc = cleanDesc || noteTitle || description;

      return {
        url: window.location.href, // 保留 xsec_token，方便日后直达原笔记
        title: finalTitle,
        description: finalDesc.slice(0, 320),
        selection,
        image: coverImg,
        favicon: authorAvatar || favicon,
        siteName: author ? `小红书 · ${author}` : '小红书',
        type: 'article',
        tags: Array.from(new Set(['小红书', ...xhsTags])).slice(0, 6),
        github: null,
        hint: ''
      };
    }

    return {
      url,
      title: title.replace(/\s*-\s*小红书\s*$/, ''),
      description,
      selection,
      image,
      favicon,
      siteName: '小红书',
      type: 'article',
      tags: ['小红书'],
      github: null,
      hint: '当前未检测到打开的笔记弹窗：点开一条小红书笔记再点插件，就能直接抓取该笔记的封面图与正文。'
    };
  }

  // ==================== 2. Bilibili（视频 / 专栏） ====================
  if (hostname.includes('bilibili.com')) {
    const biliTitle =
      document.querySelector('h1.video-title')?.textContent?.trim() ||
      document.querySelector('h1.title')?.textContent?.trim() ||
      title.replace(/_哔哩哔哩_bilibili$/i, '').trim();

    const biliDesc =
      document.querySelector('.basic-desc-info .desc-info-text')?.textContent?.trim() ||
      document.querySelector('.article-content')?.innerText?.trim()?.slice(0, 260) ||
      description;

    const upName =
      document.querySelector('.up-name')?.textContent?.trim() ||
      document.querySelector('.up-info--right .up-name')?.textContent?.trim() ||
      '';

    const biliTags = Array.from(document.querySelectorAll('.tag-link, .video-tag-container a'))
      .map((a) => a.textContent.trim())
      .filter((t) => t && t.length <= 20)
      .slice(0, 5);

    const biliCover = abs(
      getMeta('meta[itemprop="image"]') ||
      getMeta('meta[property="og:image"]') ||
      document.querySelector('.article-content img')?.src ||
      ''
    );

    return {
      url: url.split('&spm_id_from=')[0].split('?spm_id_from=')[0],
      title: biliTitle,
      description: biliDesc.replace(/\s+/g, ' ').trim().slice(0, 320),
      selection,
      image: biliCover,
      favicon,
      siteName: upName ? `Bilibili · ${upName}` : 'Bilibili',
      type: 'article',
      tags: Array.from(new Set(['Bilibili', ...biliTags])).slice(0, 6),
      github: null,
      hint: ''
    };
  }

  // ==================== 3. GitHub 仓库 ====================
  if (hostname === 'github.com') {
    const parts = window.location.pathname.split('/').filter(Boolean);
    if (parts.length >= 2) {
      const starText =
        document.querySelector('#repo-stars-counter-star')?.getAttribute('title') ||
        document.querySelector('#repo-stars-counter-star')?.textContent ||
        '0';
      const stars = parseInt(starText.replace(/[^0-9]/g, ''), 10) || 0;
      const topics = Array.from(document.querySelectorAll('a.topic-tag'))
        .map((a) => a.textContent.trim())
        .filter(Boolean);
      const language =
        document.querySelector('[itemprop="programmingLanguage"]')?.textContent?.trim() ||
        document.querySelector('.BorderGrid-cell .color-fg-default.text-bold')?.textContent?.trim() ||
        '';
      const repoDesc = document.querySelector('p.f4.my-3')?.textContent?.trim() || description;

      const isBadImg = (src = '') =>
        /opengraph\.githubassets\.com|avatars\.githubusercontent\.com|shields\.io|badgen\.net|badge|star-history|starchart|komarev|contrib\.rocks|opencollective|buymeacoffee|producthunt|trendshift/i.test(src) ||
        (/\.svg(\?|$)/i.test(src) && !/(banner|hero|preview|cover|demo|wall|showcase)/i.test(src));

      const readmeImgs = Array.from(document.querySelectorAll('article.markdown-body img, .markdown-body img'))
        .map((img) => ({
          src: abs(img.getAttribute('data-canonical-src') || img.currentSrc || img.src || ''),
          w: img.naturalWidth || Number(img.getAttribute('width') || 0),
          h: img.naturalHeight || Number(img.getAttribute('height') || 0)
        }))
        .filter((it) => it.src && !isBadImg(it.src) && (it.w === 0 || it.w >= 260) && (it.h === 0 || it.h >= 120));

      const customOg = image && !isBadImg(image) ? image : '';
      const repoCover = readmeImgs[0]?.src || customOg || '';

      const github = {
        owner: parts[0],
        repo: parts[1],
        fullName: `${parts[0]}/${parts[1]}`,
        stars,
        language,
        topics,
        avatarUrl: `https://github.com/${parts[0]}.png?size=64`
      };
      return {
        url: `https://github.com/${parts[0]}/${parts[1]}`,
        title: `${parts[0]}/${parts[1]}`,
        description: repoDesc,
        selection,
        image: repoCover,
        favicon: github.avatarUrl,
        siteName: 'GitHub',
        type: 'github',
        tags: [],
        github,
        hint: ''
      };
    }
  }

  // ==================== 4. 通用网页 / 帖子 ====================
  if (!image) {
    const candidate = Array.from(document.querySelectorAll('article img, main img, .markdown-body img'))
      .find((img) => img.naturalWidth >= 320 && img.naturalHeight >= 160 && !/shields\.io|badge|avatar/i.test(img.src));
    if (candidate) image = abs(candidate.src);
  }

  return { url, title, description, selection, image, favicon, siteName, type: 'article', tags: [], github: null, hint: '' };
}

function renderCategorySelect() {
  const sel = $('#clip-category');
  const prev = sel.value || 'auto';
  const autoLabel = predictedCategoryName ? `自动（${predictedCategoryName}）` : '智能自动分类';
  sel.innerHTML =
    `<option value="auto">${autoLabel}</option>` +
    blogCategories.map((c) => `<option value="${c.id}">${c.name}</option>`).join('');
  if (prev === 'auto' || blogCategories.some((c) => c.id === prev)) {
    sel.value = prev;
  }
}

async function inspectCurrentTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id || !tab.url || /^chrome|^edge|^about/i.test(tab.url)) {
    $('#preview-source').textContent = '非网页标签';
    $('#preview-url').textContent = tab?.url || '';
    $('#clip-title').value = tab?.title || '';
    return;
  }

  extracted.url = tab.url;
  extracted.title = tab.title || '';

  try {
    const [injection] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: scrapeActivePage
    });
    if (injection?.result) {
      extracted = injection.result;
    }
  } catch {
    extracted.siteName = new URL(tab.url).hostname.replace(/^www\./, '');
  }

  $('#preview-source').textContent = extracted.siteName || '网页';
  $('#preview-type').textContent = extracted.type === 'github' ? 'GitHub 项目' : '文章帖子';
  $('#clip-title').value = extracted.title;
  $('#preview-url').textContent = extracted.url;

  if (extracted.image) {
    $('#cover-preview-img').src = extracted.image;
    $('#cover-preview-wrap').classList.remove('is-hidden');
  } else {
    $('#cover-preview-wrap').classList.add('is-hidden');
  }

  if (extracted.hint) {
    $('#site-hint-notice').textContent = extracted.hint;
    $('#site-hint-notice').classList.remove('is-hidden');
  } else {
    $('#site-hint-notice').classList.add('is-hidden');
  }

  if (extracted.github) {
    const stats = [];
    if (extracted.github.language) stats.push(extracted.github.language);
    if (extracted.github.stars) stats.push(`★ ${extracted.github.stars.toLocaleString()}`);
    if (extracted.github.topics?.length) stats.push(extracted.github.topics.slice(0, 3).map((t) => `#${t}`).join(' '));
    if (stats.length) {
      $('#preview-gh-stats').textContent = stats.join(' · ');
      $('#preview-gh-stats').classList.remove('is-hidden');
    }
  }

  if (extracted.selection) {
    $('#selection-preview').textContent = `摘录：“${extracted.selection}”`;
    $('#selection-preview').classList.remove('is-hidden');
  }

  if (extracted.tags?.length && !$('#clip-tags').value.trim()) {
    $('#clip-tags').value = extracted.tags.join(', ');
  }

  await Promise.all([loadMetaFromBlog(), fetchAutoClassification()]);
}

async function loadMetaFromBlog() {
  try {
    const res = await fetch(`${config.endpoint}/api/meta`);
    if (!res.ok) return;
    const data = await res.json();
    blogCategories = Array.isArray(data.categories) ? data.categories : [];
    renderCategorySelect();

    const topics = data.topicsSummary || [];
    $('#clip-topic').innerHTML =
      '<option value="">暂不指定</option>' +
      topics.map((t) => `<option value="${t.id}">${t.title}</option>`).join('');
  } catch {
    // 博客离线时静默忽略
  }
}

async function fetchAutoClassification() {
  try {
    const res = await fetch(`${config.endpoint}/api/classify-preview`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...extracted,
        title: $('#clip-title').value.trim() || extracted.title,
        notes: $('#clip-notes').value.trim()
      })
    });
    if (!res.ok) throw new Error();
    const cls = await res.json();
    predictedCategoryName = cls.category || '';
    renderCategorySelect();
    if (!$('#clip-tags').value.trim() && cls.tags?.length) {
      $('#clip-tags').value = cls.tags.slice(0, 4).join(', ');
    }
  } catch {
    predictedCategoryName = '';
    renderCategorySelect();
  }
}

function showBanner(el, html, isError = false) {
  el.innerHTML = html;
  el.classList.toggle('is-error', isError);
  el.classList.remove('is-hidden');
}

async function handleClipSubmit() {
  const resultEl = $('#clip-result');
  if (!config.token) {
    showBanner(resultEl, '尚未配置 Clipper Token，请先切到「设置」填写。', true);
    return;
  }

  const btn = $('#save-clip-btn');
  btn.disabled = true;
  btn.textContent = '收录中…';
  resultEl.classList.add('is-hidden');

  try {
    const tagsRaw = $('#clip-tags').value.trim();
    const res = await fetch(`${config.endpoint}/api/clip`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Clipper-Token': config.token
      },
      body: JSON.stringify({
        ...extracted,
        title: $('#clip-title').value.trim() || extracted.title,
        categoryId: $('#clip-category').value || 'auto',
        tags: tagsRaw ? tagsRaw.split(/[,，]/).map((s) => s.trim()).filter(Boolean) : extracted.tags || [],
        notes: $('#clip-notes').value.trim(),
        topicId: $('#clip-topic').value || null,
        source: 'extension'
      })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `收录失败 (${res.status})`);
    showBanner(
      resultEl,
      `已收录至 <strong>${data.item.category}</strong>！<a href="${config.endpoint}" target="_blank">查看博客 ↗</a>`
    );
  } catch (err) {
    showBanner(resultEl, `收录失败：${err.message}`, true);
  } finally {
    btn.disabled = false;
    btn.textContent = '一键收录到我的博客';
  }
}

async function handleSaveSettings() {
  const endpoint = normalizeEndpoint($('#setting-endpoint').value);
  const token = $('#setting-token').value.trim();
  await chrome.storage.sync.set({ endpoint, token });
  await loadConfig();
  await loadMetaFromBlog();
  showBanner($('#settings-result'), '配置已保存！');
}

async function handleTestConnection() {
  const endpoint = normalizeEndpoint($('#setting-endpoint').value);
  const token = $('#setting-token').value.trim();
  const resEl = $('#settings-result');
  try {
    const res = await fetch(`${endpoint}/api/health`, {
      headers: token ? { 'X-Clipper-Token': token } : {}
    });
    const data = await res.json();
    if (!res.ok || !data.ok) throw new Error('接口响应异常');
    if (token && data.tokenValid === false) {
      showBanner(resEl, '已连上服务，但 Clipper Token 不匹配。', true);
    } else {
      showBanner(resEl, `连接成功！已接入「${data.blogTitle}」。`);
    }
  } catch (err) {
    showBanner(resEl, `无法连接到 ${endpoint}（${err.message}）`, true);
  }
}

document.addEventListener('DOMContentLoaded', async () => {
  $('#tab-clip').addEventListener('click', () => showTab('clip'));
  $('#tab-settings').addEventListener('click', () => showTab('settings'));
  $('#goto-settings-btn').addEventListener('click', () => showTab('settings'));
  $('#save-clip-btn').addEventListener('click', handleClipSubmit);
  $('#save-settings-btn').addEventListener('click', handleSaveSettings);
  $('#test-conn-btn').addEventListener('click', handleTestConnection);

  await loadConfig();
  await inspectCurrentTab();
});
