const DEFAULT_ENDPOINT = 'http://localhost:8080';

let config = { endpoint: DEFAULT_ENDPOINT, token: '' };
let extracted = {
  url: '',
  title: '',
  description: '',
  selection: '',
  siteName: '',
  type: 'article',
  github: null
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
 * 注入到当前激活标签页执行：抓取页面元信息、选中文字以及 GitHub 仓库 DOM 信息
 */
function scrapeActivePage() {
  const url = window.location.href;
  const hostname = window.location.hostname.replace(/^www\./, '');
  const getMeta = (sel) => document.querySelector(sel)?.getAttribute('content')?.trim() || '';
  const abs = (u) => { try { return u ? new URL(u, url).href : ''; } catch { return ''; } };

  const title = getMeta('meta[property="og:title"]') || document.title || url;
  const description = getMeta('meta[property="og:description"]') || getMeta('meta[name="description"]') || '';
  const siteName = getMeta('meta[property="og:site_name"]') || hostname;
  const selection = (window.getSelection?.()?.toString() || '').trim().slice(0, 600);
  let image = abs(getMeta('meta[property="og:image"]') || getMeta('meta[name="twitter:image"]'));
  const favicon = abs(document.querySelector('link[rel*="icon"]')?.getAttribute('href') || '');

  if (!image) {
    const candidate = Array.from(document.querySelectorAll('article img, main img, .markdown-body img'))
      .find((img) => img.naturalWidth >= 360 && img.naturalHeight >= 180 && !/shields\.io|badge|avatar/i.test(img.src));
    if (candidate) image = abs(candidate.src);
  }

  let type = 'article';
  let github = null;

  if (hostname === 'github.com') {
    const parts = window.location.pathname.split('/').filter(Boolean);
    if (parts.length >= 2) {
      type = 'github';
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

      github = {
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
        type,
        github
      };
    }
  }

  return { url, title, description, selection, image, favicon, siteName, type, github };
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
    // 部分受限页面无法注入脚本时，降级使用标签页 URL + Title
    extracted.siteName = new URL(tab.url).hostname.replace(/^www\./, '');
  }

  $('#preview-source').textContent = extracted.siteName || '网页';
  $('#preview-type').textContent = extracted.type === 'github' ? 'GitHub 项目' : '文章帖子';
  $('#clip-title').value = extracted.title;
  $('#preview-url').textContent = extracted.url;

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

  await Promise.all([loadTopicsFromBlog(), fetchAutoClassification()]);
}

async function loadTopicsFromBlog() {
  try {
    const res = await fetch(`${config.endpoint}/api/meta`);
    if (!res.ok) return;
    const data = await res.json();
    const topics = data.topicsSummary || [];
    $('#clip-topic').innerHTML =
      '<option value="">仅加入卡片墙，暂不指定专题</option>' +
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
    $('#predict-category').textContent = cls.category;
    if (!$('#clip-tags').value.trim() && cls.tags?.length) {
      $('#clip-tags').value = cls.tags.slice(0, 4).join(', ');
    }
  } catch {
    $('#predict-category').textContent = '提交后自动分类';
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
    showBanner(resultEl, '尚未配置个人 Clipper Token，请先切到「设置」填写。', true);
    return;
  }

  const btn = $('#save-clip-btn');
  btn.disabled = true;
  btn.textContent = '正在解析并收录…';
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
        tags: tagsRaw ? tagsRaw.split(/[,，]/).map((s) => s.trim()).filter(Boolean) : [],
        notes: $('#clip-notes').value.trim(),
        topicId: $('#clip-topic').value || null,
        source: 'extension'
      })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `收录失败 (${res.status})`);
    }
    showBanner(
      resultEl,
      `已收录并自动归类至 <strong>${data.item.category}</strong>！<a href="${config.endpoint}" target="_blank">打开博客查看 ↗</a>`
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
      showBanner(resEl, '已连上博客服务，但 Clipper Token 不匹配，请重新复制。', true);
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
