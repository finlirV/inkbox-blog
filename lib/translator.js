/**
 * 自动中文简介翻译器
 * 检测英文/外文简介，自动翻译为自然流畅的中文；已有中文则直接保留。
 * 采用多源免费翻译自动降级（Google Translate gtx -> MyMemory），零配置开箱即用。
 */

function cleanGitHubDescription(text = '', repoFullName = '') {
  let clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return '';

  // 去除 GitHub meta description 自带的 "GitHub - owner/repo: ..." 前缀或 " - owner/repo" 后缀
  clean = clean.replace(/^GitHub\s*[-–—]\s*[^:：]+[:：]\s*/i, '');
  if (repoFullName) {
    const escaped = repoFullName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    clean = clean.replace(new RegExp(`\\s*[-–—|·]\\s*${escaped}\\s*$`, 'i'), '');
  }
  clean = clean.replace(/\s*[-–—]\s*Contribute to [^\s]+ development by creating an account on GitHub\.?\s*$/i, '');
  return clean.trim();
}

function isAlreadyChinese(text = '') {
  const str = String(text || '').trim();
  if (!str) return true;
  const cjkMatches = str.match(/[\u4e00-\u9fff]/g) || [];
  const latinMatches = str.match(/[a-zA-Z]/g) || [];
  if (cjkMatches.length >= 8 && cjkMatches.length >= latinMatches.length * 0.15) {
    return true;
  }
  return cjkMatches.length > 0 && latinMatches.length < 12;
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 4500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function translateViaGoogleGtx(text) {
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=zh-CN&dt=t&q=${encodeURIComponent(text)}`;
  const res = await fetchWithTimeout(url, {
    headers: { 'User-Agent': 'Mozilla/5.0' }
  }, 4000);
  if (!res.ok) return '';
  const data = await res.json();
  if (!Array.isArray(data) || !Array.isArray(data[0])) return '';
  return data[0].map((seg) => (Array.isArray(seg) ? seg[0] : '')).join('').trim();
}

async function translateViaMyMemory(text) {
  const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text.slice(0, 480))}&langpair=en|zh-CN`;
  const res = await fetchWithTimeout(url, {}, 4500);
  if (!res.ok) return '';
  const data = await res.json();
  const translated = String(data?.responseData?.translatedText || '').trim();
  if (!translated || /MYMEMORY WARNING/i.test(translated)) return '';
  return translated;
}

/**
 * 将项目/文章简介转为中文
 * @param {string} rawText
 * @param {{ repoFullName?: string }} options
 * @returns {Promise<{ text: string, translated: boolean, original: string }>}
 */
async function ensureChineseDescription(rawText = '', options = {}) {
  const cleaned = cleanGitHubDescription(rawText, options.repoFullName);
  if (!cleaned) {
    return { text: '', translated: false, original: '' };
  }
  if (isAlreadyChinese(cleaned)) {
    return { text: cleaned, translated: false, original: cleaned };
  }

  const providers = [translateViaGoogleGtx, translateViaMyMemory];
  for (const fn of providers) {
    try {
      const zh = await fn(cleaned);
      if (zh && isAlreadyChinese(zh)) {
        return { text: zh, translated: true, original: cleaned };
      }
    } catch {
      // 自动降级到下一个翻译源
    }
  }

  return { text: cleaned, translated: false, original: cleaned };
}

module.exports = {
  cleanGitHubDescription,
  isAlreadyChinese,
  ensureChineseDescription
};
