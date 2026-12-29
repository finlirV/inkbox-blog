/**
 * URL 与 GitHub 仓库元数据、项目 README 主图及中文简介解析器
 */

const { ensureChineseDescription, cleanGitHubDescription } = require('./translator');

function parseGitHubRepoUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.hostname !== 'github.com' && parsed.hostname !== 'www.github.com') {
      return null;
    }
    const parts = parsed.pathname.split('/').filter(Boolean);
    if (parts.length < 2) return null;

    const owner = parts[0];
    const repo = parts[1].replace(/\.git$/i, '');
    const reserved = new Set([
      'settings', 'notifications', 'explore', 'topics', 'trending',
      'collections', 'events', 'sponsors', 'features', 'pricing',
      'login', 'signup', 'orgs', 'search', 'marketplace'
    ]);
    if (reserved.has(owner.toLowerCase())) return null;

    return {
      owner,
      repo,
      fullName: `${owner}/${repo}`,
      canonicalUrl: `https://github.com/${owner}/${repo}`
    };
  } catch {
    return null;
  }
}

function decodeHtmlEntities(str = '') {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function resolveAbsoluteUrl(candidate, baseUrl) {
  if (!candidate) return '';
  try {
    return new URL(candidate, baseUrl).href;
  } catch {
    return '';
  }
}

/**
 * 过滤掉徽章、统计图、头像、赞助按钮等非项目主图
 */
function isIgnoredShowcaseImage(url = '') {
  const lower = String(url || '').toLowerCase().trim();
  if (!lower || lower.startsWith('data:')) return true;
  const badPatterns = [
    'opengraph.githubassets.com',
    'avatars.githubusercontent.com',
    'img.shields.io',
    'shields.io',
    'badgen.net',
    'badge.svg',
    '/badge',
    'badge.',
    'star-history.com',
    'api.star-history',
    'starchart.cc',
    'komarev.com',
    'visitor-badge',
    'trendshift.io',
    'contrib.rocks',
    'contributors-img',
    'opencollective.com',
    'buymeacoffee.com',
    'ko-fi.com',
    'patreon.com',
    'producthunt.com/widgets',
    'vercel.com/button',
    'netlify.com/img/deploy',
    'codecov.io',
    'coveralls.io',
    'travis-ci',
    'circleci.com',
    'github.com/workflows',
    '/workflows/',
    'hits.seeyoufarm',
    'forthebadge.com',
    'repobeats.axiom.co',
    'gitpod.io/button',
    'codespaces/badge',
    'colab.research.google.com/assets/colab-badge',
    'discord.com/api/guilds',
    '/sponsors/',
    '/partners/',
    'sponsor',
    'standwithukraine',
    'skills.sh/b/',
    'apilayer',
    'square150x150'
  ];
  if (badPatterns.some((p) => lower.includes(p))) return true;
  // 跳过 github.com/<owner>.png 头像链接
  if (/^https?:\/\/github\.com\/[^/]+\.png(\?|$)/i.test(lower)) return true;
  // 跳过纯小徽章 svg（除非文件名明确带有 banner/hero/preview/cover/demo/logo/wall）
  if (/\.svg(\?|$)/i.test(lower) && !/(banner|hero|preview|cover|demo|screenshot|showcase|wall|arch|diagram)/i.test(lower)) {
    return true;
  }
  return false;
}

function resolveGitHubImageUrl(rawSrc, owner, repo, branch = 'main') {
  let src = String(rawSrc || '').trim().replace(/^<|>$/g, '');
  if (!src) return '';

  // 转换 github.com/owner/repo/blob/branch/path -> raw.githubusercontent.com
  const blobMatch = src.match(/^https?:\/\/github\.com\/([^/]+)\/([^/]+)\/blob\/([^/]+)\/(.+)$/i);
  if (blobMatch) {
    return `https://raw.githubusercontent.com/${blobMatch[1]}/${blobMatch[2]}/${blobMatch[3]}/${blobMatch[4]}`;
  }
  if (/^https?:\/\//i.test(src)) {
    return src;
  }
  // 相对路径（如 assets/ip-as-logo-wall.webp 或 ./docs/screenshot.png）
  const cleanPath = src.replace(/^\.?\//, '');
  return `https://raw.githubusercontent.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/${encodeURIComponent(branch)}/${cleanPath}`;
}

function scoreImageCandidate(url, alt = '') {
  const hay = `${url} ${alt}`.toLowerCase();
  let score = 0;
  if (/\.(webp|png|jpg|jpeg|gif)(\?|$)/i.test(url)) score += 4;
  if (/(showcase|preview|demo|screenshot|banner|cover|hero|wall|overview|ui|app)/i.test(hay)) score += 5;
  if (/(assets|images|img|media|docs|screenshots|static)/i.test(hay)) score += 2;
  if (/(logo|icon)/i.test(hay) && !/(wall|showcase|banner|preview)/i.test(hay)) score -= 1;
  return score;
}

function extractHeroImageFromReadme(markdown, owner, repo, branch = 'main') {
  if (!markdown) return '';
  const candidates = [];

  // 1. Markdown 图片 ![alt](url "title")
  const mdRegex = /!\[([^\]]*)\]\(([^)\s]+)(?:\s+["'][^"']*["'])?\)/g;
  let match;
  while ((match = mdRegex.exec(markdown)) !== null) {
    const resolved = resolveGitHubImageUrl(match[2], owner, repo, branch);
    if (resolved && !isIgnoredShowcaseImage(resolved)) {
      candidates.push({ url: resolved, alt: match[1] || '', score: scoreImageCandidate(resolved, match[1]) });
    }
  }

  // 2. HTML <img src="...">
  const htmlRegex = /<img\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/gi;
  while ((match = htmlRegex.exec(markdown)) !== null) {
    const altMatch = match[0].match(/\balt=["']([^"']*)["']/i);
    const widthMatch = match[0].match(/\bwidth=["']?(\d+)["']?/i);
    // 跳过明确标注极小宽度的图标
    if (widthMatch && Number(widthMatch[1]) > 0 && Number(widthMatch[1]) < 140) continue;
    const resolved = resolveGitHubImageUrl(match[1], owner, repo, branch);
    if (resolved && !isIgnoredShowcaseImage(resolved)) {
      candidates.push({ url: resolved, alt: altMatch?.[1] || '', score: scoreImageCandidate(resolved, altMatch?.[1]) });
    }
  }

  if (!candidates.length) return '';
  candidates.sort((a, b) => b.score - a.score);
  return candidates[0].url;
}

function extractMetaFromHtml(html, baseUrl) {
  const getMeta = (attr, value) => {
    const pattern = new RegExp(
      `<meta[^>]+${attr}=["']${value}["'][^>]+content=["']([^"']+)["']|<meta[^>]+content=["']([^"']+)["'][^>]+${attr}=["']${value}["']`,
      'i'
    );
    const match = html.match(pattern);
    return decodeHtmlEntities(match?.[1] || match?.[2] || '');
  };

  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = getMeta('property', 'og:title') || getMeta('name', 'twitter:title') || decodeHtmlEntities(titleMatch?.[1] || '');
  const description = getMeta('property', 'og:description') || getMeta('name', 'description') || getMeta('name', 'twitter:description') || '';
  const rawImage = getMeta('property', 'og:image') || getMeta('property', 'og:image:secure_url') || getMeta('name', 'twitter:image') || '';
  const image = resolveAbsoluteUrl(rawImage, baseUrl);
  const siteName = getMeta('property', 'og:site_name') || '';

  return { title, description, image, siteName };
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

async function fetchGitHubMetadata(owner, repo) {
  try {
    const res = await fetchWithTimeout(
      `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`,
      {
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': 'InkBox-Personal-KB/1.0'
        }
      },
      4500
    );
    if (!res.ok) return null;
    const data = await res.json();
    return {
      owner: data.owner?.login || owner,
      repo: data.name || repo,
      fullName: data.full_name || `${owner}/${repo}`,
      defaultBranch: data.default_branch || 'main',
      stars: Number(data.stargazers_count || 0),
      forks: Number(data.forks_count || 0),
      language: data.language || '',
      topics: Array.isArray(data.topics) ? data.topics : [],
      license: data.license?.spdx_id && data.license.spdx_id !== 'NOASSERTION' ? data.license.spdx_id : '',
      avatarUrl: data.owner?.avatar_url || `https://github.com/${encodeURIComponent(owner)}.png?size=64`,
      homepage: data.homepage || '',
      updatedAt: data.pushed_at || data.updated_at || '',
      description: data.description || ''
    };
  } catch {
    return null;
  }
}

async function fetchGitHubReadmeHeroImage(owner, repo, defaultBranch = 'main') {
  try {
    const res = await fetchWithTimeout(
      `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/readme`,
      {
        headers: {
          Accept: 'application/vnd.github.raw+json',
          'User-Agent': 'InkBox-Personal-KB/1.0'
        }
      },
      4500
    );
    if (res.ok) {
      const md = await res.text();
      const found = extractHeroImageFromReadme(md, owner, repo, defaultBranch);
      if (found) return found;
    }
  } catch {
    // 尝试直连 raw README
  }

  for (const branch of [defaultBranch, 'main', 'master']) {
    try {
      const rawUrl = `https://raw.githubusercontent.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/${encodeURIComponent(branch)}/README.md`;
      const res = await fetchWithTimeout(rawUrl, {}, 3500);
      if (res.ok) {
        const md = await res.text();
        const found = extractHeroImageFromReadme(md, owner, repo, branch);
        if (found) return found;
      }
    } catch {}
  }

  return '';
}

async function fetchWebMetadata(url) {
  try {
    const res = await fetchWithTimeout(
      url,
      {
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; InkBoxBot/1.0)',
          Accept: 'text/html,application/xhtml+xml'
        },
        redirect: 'follow'
      },
      4500
    );
    if (!res.ok) return null;
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('text/html')) return null;

    const text = (await res.text()).slice(0, 90000);
    return extractMetaFromHtml(text, res.url || url);
  } catch {
    return null;
  }
}

async function enrichClipPayload(payload = {}) {
  const rawUrl = String(payload.url || '').trim();
  if (!rawUrl) throw new Error('缺少有效的 URL 链接');

  let normalizedUrl = rawUrl;
  if (!/^https?:\/\//i.test(normalizedUrl)) normalizedUrl = `https://${normalizedUrl}`;

  let parsedUrl;
  try {
    parsedUrl = new URL(normalizedUrl);
  } catch {
    throw new Error('URL 格式无效，请输入完整的网页地址');
  }

  const ghInfo = parseGitHubRepoUrl(normalizedUrl);
  const domain = parsedUrl.hostname.replace(/^www\./, '');
  const isGitHub = Boolean(ghInfo);

  let title = String(payload.title || '').trim();
  let description = String(payload.description || '').trim();
  let image = resolveAbsoluteUrl(String(payload.image || '').trim(), normalizedUrl);
  // 如果传入的是 GitHub 自动生成的文字头像卡片图，丢弃掉以便抓取真正的项目主图
  if (isIgnoredShowcaseImage(image)) image = '';

  let siteName = String(payload.siteName || domain).trim();
  let favicon = String(payload.favicon || '').trim();
  let github = payload.github ? { ...payload.github } : null;

  if (isGitHub) {
    const liveGh = await fetchGitHubMetadata(ghInfo.owner, ghInfo.repo);
    const defaultBranch = liveGh?.defaultBranch || 'main';

    const [readmeHero, ghPageMeta] = await Promise.all([
      image ? Promise.resolve('') : fetchGitHubReadmeHeroImage(ghInfo.owner, ghInfo.repo, defaultBranch),
      image ? Promise.resolve(null) : fetchWebMetadata(ghInfo.canonicalUrl)
    ]);

    github = {
      owner: liveGh?.owner || github?.owner || ghInfo.owner,
      repo: liveGh?.repo || github?.repo || ghInfo.repo,
      fullName: liveGh?.fullName || github?.fullName || ghInfo.fullName,
      defaultBranch,
      stars: liveGh?.stars ?? Number(github?.stars || 0),
      forks: liveGh?.forks ?? Number(github?.forks || 0),
      language: liveGh?.language || github?.language || '',
      topics: (liveGh?.topics?.length ? liveGh.topics : github?.topics) || [],
      license: liveGh?.license || github?.license || '',
      avatarUrl: liveGh?.avatarUrl || github?.avatarUrl || `https://github.com/${encodeURIComponent(ghInfo.owner)}.png?size=64`,
      homepage: liveGh?.homepage || github?.homepage || '',
      updatedAt: liveGh?.updatedAt || github?.updatedAt || ''
    };

    if (!title || title.toLowerCase().includes('github -')) {
      title = github.fullName;
    }

    const rawDesc = liveGh?.description || cleanGitHubDescription(description, github.fullName);
    description = rawDesc || `开源项目 ${github.fullName}`;

    // 封面优先级：1. 用户/插件抓取的项目主图 -> 2. README 主图 -> 3. 仓库自定义社交封面（绝不用 opengraph 头像卡片）
    if (!image) {
      if (readmeHero) {
        image = readmeHero;
      } else if (ghPageMeta?.image && !isIgnoredShowcaseImage(ghPageMeta.image)) {
        image = ghPageMeta.image;
      }
    }

    favicon = github.avatarUrl;
    siteName = 'GitHub';
  } else {
    const isAuthWalledSpa = domain.includes('xiaohongshu.com');
    if ((!title || !description || !image) && !(isAuthWalledSpa && title)) {
      const webMeta = await fetchWebMetadata(normalizedUrl);
      if (webMeta) {
        if (!title && webMeta.title) title = webMeta.title;
        if (!description && webMeta.description) description = webMeta.description;
        if (!image && webMeta.image && !isIgnoredShowcaseImage(webMeta.image)) image = webMeta.image;
        if (webMeta.siteName) siteName = webMeta.siteName;
      }
    }
    if (!favicon) {
      favicon = `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=64`;
    }
  }

  if (!title) {
    title = isGitHub ? ghInfo.fullName : `${domain}${parsedUrl.pathname !== '/' ? parsedUrl.pathname : ''}`;
  }
  if (!description) {
    description = payload.selection ? String(payload.selection).slice(0, 220) : `收录自 ${siteName}`;
  }

  // 自动将英文/外文简介转为自然流畅的中文
  const zhResult = await ensureChineseDescription(description, {
    repoFullName: isGitHub ? github.fullName : ''
  });

  return {
    url: isGitHub ? ghInfo.canonicalUrl : normalizedUrl,
    type: isGitHub ? 'github' : (payload.type || 'article'),
    title: title.slice(0, 180),
    description: (zhResult.text || description).slice(0, 500),
    originalDescription: zhResult.original || description,
    selection: String(payload.selection || '').trim().slice(0, 1200),
    notes: String(payload.notes || '').trim().slice(0, 5000),
    image,
    favicon,
    siteName,
    domain,
    github
  };
}

module.exports = {
  parseGitHubRepoUrl,
  isIgnoredShowcaseImage,
  extractHeroImageFromReadme,
  fetchGitHubReadmeHeroImage,
  enrichClipPayload
};
