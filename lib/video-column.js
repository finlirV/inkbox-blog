/**
 * UP 主视频推荐栏目解析器
 * 支持粘贴 Bilibili / YouTube / 盘点文章链接（以及可选的置顶评论文本），
 * 自动识别 UP 主、视频标题、视频封面与提及的所有 GitHub 项目链接，生成《xx UP 主本期推荐》栏目。
 */

const { parseGitHubRepoUrl } = require('./extractor');

const RESERVED_OWNERS = new Set([
  'settings', 'notifications', 'explore', 'topics', 'trending',
  'collections', 'events', 'sponsors', 'features', 'pricing',
  'login', 'signup', 'orgs', 'search', 'marketplace', 'about',
  'site', 'security', 'enterprise', 'team', 'customer-stories'
]);

function extractGitHubReposFromText(text = '') {
  const input = String(text || '');
  if (!input) return [];

  const found = new Map();
  // 匹配完整 https://github.com/owner/repo 或裸 github.com/owner/repo
  const regex = /(?:https?:\/\/)?(?:www\.)?github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)/gi;
  let match;
  while ((match = regex.exec(input)) !== null) {
    const owner = match[1];
    let repo = match[2].replace(/\.git$/i, '').replace(/[.,;:)）\]】'"。，；！？]+$/g, '');
    if (!owner || !repo) continue;
    if (RESERVED_OWNERS.has(owner.toLowerCase())) continue;
    if (['issues', 'pulls', 'blob', 'tree', 'releases', 'actions', 'wiki'].includes(repo.toLowerCase())) continue;

    const key = `${owner}/${repo}`.toLowerCase();
    if (!found.has(key)) {
      found.set(key, {
        owner,
        repo,
        fullName: `${owner}/${repo}`,
        url: `https://github.com/${owner}/${repo}`
      });
    }
  }
  return Array.from(found.values());
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 7000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function normalizeUrl(raw = '') {
  let u = String(raw || '').trim();
  if (!u) return '';
  if (!/^https?:\/\//i.test(u)) u = `https://${u}`;
  return u;
}

async function resolveShortUrl(url) {
  try {
    const parsed = new URL(url);
    if (/^(b23\.tv|youtu\.be|t\.co)$/i.test(parsed.hostname)) {
      const res = await fetchWithTimeout(url, {
        redirect: 'follow',
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' }
      }, 6000);
      return res.url || url;
    }
  } catch {}
  return url;
}

async function inspectBilibiliVideo(url) {
  const bvMatch = url.match(/\/video\/(BV[0-9A-Za-z]+)/i);
  const avMatch = url.match(/\/video\/av(\d+)/i);
  if (!bvMatch && !avMatch) return null;

  const query = bvMatch ? `bvid=${encodeURIComponent(bvMatch[1])}` : `aid=${encodeURIComponent(avMatch[1])}`;
  const viewRes = await fetchWithTimeout(
    `https://api.bilibili.com/x/web-interface/view?${query}`,
    {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        Referer: 'https://www.bilibili.com/'
      }
    },
    7000
  );

  if (!viewRes.ok) throw new Error(`B站接口请求失败 (${viewRes.status})`);
  const viewJson = await viewRes.json();
  if (viewJson.code !== 0 || !viewJson.data) {
    throw new Error(viewJson.message || '无法读取该 B 站视频信息');
  }

  const d = viewJson.data;
  const author = d.owner?.name || 'B站 UP主';
  const authorAvatar = String(d.owner?.face || '').replace(/^http:/i, 'https:');
  const videoTitle = d.title || '';
  const videoCover = String(d.pic || '').replace(/^http:/i, 'https:');
  const descParts = [d.desc || ''];
  if (Array.isArray(d.desc_v2)) {
    d.desc_v2.forEach((seg) => {
      if (seg?.raw_text) descParts.push(seg.raw_text);
    });
  }
  const fullDesc = descParts.join('\n');

  // 尝试读取 UP 主置顶评论（B 站很多 UP 主把 GitHub 链接放在置顶评论里）
  let pinnedCommentText = '';
  try {
    const replyRes = await fetchWithTimeout(
      `https://api.bilibili.com/x/v2/reply/main?type=1&oid=${encodeURIComponent(d.aid)}&mode=3&ps=5`,
      {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
          Referer: `https://www.bilibili.com/video/${d.bvid}/`
        }
      },
      5000
    );
    if (replyRes.ok) {
      const replyJson = await replyRes.json();
      const topUpper = replyJson?.data?.top?.upper?.content?.message || '';
      const topReplies = Array.isArray(replyJson?.data?.top_replies)
        ? replyJson.data.top_replies.map((r) => r?.content?.message || '').join('\n')
        : '';
      const firstReplies = Array.isArray(replyJson?.data?.replies)
        ? replyJson.data.replies
            .filter((r) => String(r?.mid) === String(d.owner?.mid))
            .map((r) => r?.content?.message || '')
            .join('\n')
        : '';
      pinnedCommentText = [topUpper, topReplies, firstReplies].filter(Boolean).join('\n');
    }
  } catch {
    // 未登录环境下评论区可能受限，允许用户粘贴评论文本补充
  }

  return {
    platform: 'bilibili',
    author,
    authorAvatar,
    videoTitle,
    videoCover,
    videoUrl: `https://www.bilibili.com/video/${d.bvid}/`,
    description: fullDesc,
    pinnedCommentText
  };
}

async function inspectYouTubeVideo(url) {
  const res = await fetchWithTimeout(
    url,
    {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8'
      }
    },
    8000
  );
  if (!res.ok) throw new Error(`YouTube 页面读取失败 (${res.status})`);
  const html = await res.text();

  let author = 'YouTube 博主';
  let videoTitle = '';
  let videoCover = '';
  let description = '';

  const playerMatch = html.match(/ytInitialPlayerResponse\s*=\s*(\{[\s\S]*?\});\s*(?:var|const|let|<\/script>)/);
  if (playerMatch) {
    try {
      const player = JSON.parse(playerMatch[1]);
      const vd = player.videoDetails || {};
      author = vd.author || author;
      videoTitle = vd.title || '';
      description = vd.shortDescription || '';
      const thumbs = vd.thumbnail?.thumbnails || [];
      videoCover = thumbs[thumbs.length - 1]?.url || '';
    } catch {}
  }

  if (!videoTitle) {
    const t = html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i);
    videoTitle = t?.[1] || '';
  }
  if (!videoCover) {
    const img = html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i);
    videoCover = img?.[1] || '';
  }

  return {
    platform: 'youtube',
    author,
    authorAvatar: '',
    videoTitle,
    videoCover,
    videoUrl: url,
    description,
    pinnedCommentText: ''
  };
}

async function inspectGenericPage(url) {
  const res = await fetchWithTimeout(
    url,
    {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; InkBoxBot/1.0)' },
      redirect: 'follow'
    },
    7000
  );
  if (!res.ok) throw new Error(`页面读取失败 (${res.status})`);
  const html = await res.text();
  const parsed = new URL(res.url || url);
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const imgMatch = html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i);
  const siteMatch = html.match(/<meta[^>]+property=["']og:site_name["'][^>]+content=["']([^"']+)["']/i);

  return {
    platform: 'web',
    author: siteMatch?.[1] || parsed.hostname.replace(/^www\./, ''),
    authorAvatar: '',
    videoTitle: (titleMatch?.[1] || '').replace(/\s+/g, ' ').trim(),
    videoCover: imgMatch?.[1] || '',
    videoUrl: res.url || url,
    description: html.slice(0, 180000), // 供提取正文中的 GitHub 链接
    pinnedCommentText: ''
  };
}

/**
 * 预览解析视频链接 + 可选置顶评论/简介文本中的 GitHub 项目
 */
async function previewVideoColumn({ url = '', extraText = '' } = {}) {
  const cleanUrl = normalizeUrl(url);
  if (!cleanUrl && !String(extraText || '').trim()) {
    throw new Error('请粘贴视频链接或包含 GitHub 链接的简介/置顶评论');
  }

  let info = {
    platform: 'manual',
    author: 'UP 主',
    authorAvatar: '',
    videoTitle: '',
    videoCover: '',
    videoUrl: cleanUrl,
    description: '',
    pinnedCommentText: ''
  };

  if (cleanUrl) {
    const resolvedUrl = await resolveShortUrl(cleanUrl);
    const hostname = new URL(resolvedUrl).hostname.toLowerCase();

    if (hostname.includes('bilibili.com')) {
      const bili = await inspectBilibiliVideo(resolvedUrl);
      if (bili) info = bili;
    } else if (hostname.includes('youtube.com') || hostname.includes('youtu.be')) {
      info = await inspectYouTubeVideo(resolvedUrl);
    } else {
      info = await inspectGenericPage(resolvedUrl);
    }
  }

  const fromDesc = extractGitHubReposFromText(info.description);
  const fromPinned = extractGitHubReposFromText(info.pinnedCommentText);
  const fromExtra = extractGitHubReposFromText(extraText);

  // 合并去重，保持发现顺序
  const repoMap = new Map();
  [...fromDesc, ...fromPinned, ...fromExtra].forEach((r) => {
    const key = r.fullName.toLowerCase();
    if (!repoMap.has(key)) repoMap.set(key, r);
  });

  const repos = Array.from(repoMap.values());
  const suggestedColumnTitle = `《${info.author} 本期推荐》${info.videoTitle ? ` ${info.videoTitle.slice(0, 36)}` : ''}`.trim();

  return {
    platform: info.platform,
    author: info.author,
    authorAvatar: info.authorAvatar,
    videoTitle: info.videoTitle,
    videoCover: info.videoCover,
    videoUrl: info.videoUrl,
    suggestedColumnTitle,
    repos,
    stats: {
      fromDescription: fromDesc.length,
      fromPinnedComment: fromPinned.length,
      fromExtraText: fromExtra.length,
      total: repos.length
    },
    hint:
      repos.length === 0
        ? '视频简介中未直接检测到 GitHub 链接（很多 UP 主会把项目清单放在置顶评论区），把置顶评论内容粘贴到下方文本框再点一次解析即可！'
        : ''
  };
}

module.exports = {
  extractGitHubReposFromText,
  previewVideoColumn
};
