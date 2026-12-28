/**
 * 开源雷达（GitHub Radar）
 * 调用 GitHub 官方公开搜索 API 发现高星/飙升项目，并异步抓取项目 README 实拍主图。
 * 内置 10 分钟内存缓存，避免触发 GitHub 匿名限流。
 */

const { fetchGitHubReadmeHeroImage } = require('./extractor');

const searchCache = new Map();
const coverCache = new Map();
const CACHE_TTL_MS = 10 * 60 * 1000;

function getCache(map, key) {
  const hit = map.get(key);
  if (hit && hit.expiresAt > Date.now()) return hit.value;
  if (hit) map.delete(key);
  return null;
}

function setCache(map, key, value, maxEntries = 200) {
  if (map.size >= maxEntries) {
    const oldestKey = map.keys().next().value;
    if (oldestKey !== undefined) map.delete(oldestKey);
  }
  map.set(key, { value, expiresAt: Date.now() + CACHE_TTL_MS });
}

function daysAgoIso(days) {
  const d = new Date(Date.now() - days * 86400 * 1000);
  return d.toISOString().slice(0, 10);
}

function buildPresetQuery(preset = 'trending') {
  switch (preset) {
    case 'trending':
      return `created:>${daysAgoIso(180)} stars:>500`;
    case 'ai':
      return 'topic:llm stars:>1000';
    case 'frontend':
      return 'topic:ui stars:>1500';
    case 'tools':
      return 'topic:self-hosted stars:>1500';
    case 'hardware':
      return 'topic:robotics stars:>500';
    case 'top':
    default:
      return 'stars:>5000';
  }
}

async function searchGitHubRepos({ q = '', preset = 'trending', sort = 'stars', page = 1 } = {}) {
  const cleanQ = String(q || '').trim().slice(0, 140);
  const safePage = Math.max(1, Math.min(20, Number(page) || 1));
  const safeSort = sort === 'updated' ? 'updated' : 'stars';
  const queryExpr = cleanQ ? `${cleanQ} archived:false` : `${buildPresetQuery(preset)} archived:false`;

  const cacheKey = `${queryExpr}|${safeSort}|${safePage}`;
  const cached = getCache(searchCache, cacheKey);
  if (cached) return cached;

  const apiUrl =
    `https://api.github.com/search/repositories?per_page=18&page=${safePage}` +
    `&sort=${safeSort}&order=desc&q=${encodeURIComponent(queryExpr)}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);

  try {
    const res = await fetch(apiUrl, {
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': 'InkBox-Personal-KB/1.0'
      },
      signal: controller.signal
    });

    if (res.status === 403 || res.status === 429) {
      throw new Error('GitHub 搜索请求过于频繁，请稍等 1 分钟再试');
    }
    if (!res.ok) {
      throw new Error(`GitHub API 返回异常 (${res.status})`);
    }

    const data = await res.json();
    const items = (data.items || []).map((repo) => ({
      fullName: repo.full_name,
      owner: repo.owner?.login || '',
      repo: repo.name || '',
      url: repo.html_url,
      description: repo.description || '',
      stars: Number(repo.stargazers_count || 0),
      forks: Number(repo.forks_count || 0),
      language: repo.language || '',
      topics: Array.isArray(repo.topics) ? repo.topics.slice(0, 6) : [],
      defaultBranch: repo.default_branch || 'main',
      license: repo.license?.spdx_id && repo.license.spdx_id !== 'NOASSERTION' ? repo.license.spdx_id : '',
      avatarUrl: repo.owner?.avatar_url || `https://github.com/${encodeURIComponent(repo.owner?.login || '')}.png?size=64`,
      updatedAt: repo.pushed_at || repo.updated_at || ''
    }));

    const result = {
      items,
      totalCount: Math.min(Number(data.total_count || 0), 360),
      page: safePage,
      hasNext: items.length === 18 && safePage < 20
    };

    setCache(searchCache, cacheKey, result, 120);
    return result;
  } finally {
    clearTimeout(timer);
  }
}

async function getRadarRepoCover(owner, repo, branch = 'main') {
  if (!/^[\w.-]+$/.test(owner || '') || !/^[\w.-]+$/.test(repo || '')) {
    return '';
  }
  const safeBranch = /^[\w./-]+$/.test(branch || '') ? branch : 'main';
  const key = `${owner}/${repo}@${safeBranch}`;
  const cached = getCache(coverCache, key);
  if (cached !== null) return cached;

  const image = await fetchGitHubReadmeHeroImage(owner, repo, safeBranch);
  setCache(coverCache, key, image || '', 400);
  return image || '';
}

module.exports = {
  searchGitHubRepos,
  getRadarRepoCover
};
