/**
 * URL 与 GitHub 仓库元数据及首页封面图智能解析器
 */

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

    const text = (await res.text()).slice(0, 80000);
    return extractMetaFromHtml(text, res.url || url);
  } catch {
    return null;
  }
}

async function enrichClipPayload(payload = {}) {
  const rawUrl = String(payload.url || '').trim();
  if (!rawUrl) {
    throw new Error('缺少有效的 URL 链接');
  }

  let normalizedUrl = rawUrl;
  if (!/^https?:\/\//i.test(normalizedUrl)) {
    normalizedUrl = `https://${normalizedUrl}`;
  }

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
  let siteName = String(payload.siteName || domain).trim();
  let favicon = String(payload.favicon || '').trim();
  let github = payload.github ? { ...payload.github } : null;

  if (isGitHub) {
    const [liveGh, ghPageMeta] = await Promise.all([
      fetchGitHubMetadata(ghInfo.owner, ghInfo.repo),
      image ? Promise.resolve(null) : fetchWebMetadata(ghInfo.canonicalUrl)
    ]);

    github = {
      owner: liveGh?.owner || github?.owner || ghInfo.owner,
      repo: liveGh?.repo || github?.repo || ghInfo.repo,
      fullName: liveGh?.fullName || github?.fullName || ghInfo.fullName,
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
    if (!description) {
      description = liveGh?.description || `GitHub 开源项目 ${github.fullName}`;
    }
    if (!image) {
      image = ghPageMeta?.image || `https://opengraph.githubassets.com/1/${encodeURIComponent(github.owner)}/${encodeURIComponent(github.repo)}`;
    }
    favicon = github.avatarUrl;
    siteName = 'GitHub';
  } else {
    if (!title || !description || !image) {
      const webMeta = await fetchWebMetadata(normalizedUrl);
      if (webMeta) {
        if (!title && webMeta.title) title = webMeta.title;
        if (!description && webMeta.description) description = webMeta.description;
        if (!image && webMeta.image) image = webMeta.image;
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
    description = payload.selection
      ? String(payload.selection).slice(0, 220)
      : `收录自 ${siteName}`;
  }

  return {
    url: isGitHub ? ghInfo.canonicalUrl : normalizedUrl,
    type: isGitHub ? 'github' : (payload.type || 'article'),
    title: title.slice(0, 180),
    description: description.slice(0, 500),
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
  enrichClipPayload
};
