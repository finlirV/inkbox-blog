/**
 * 智能自动分类与标签提取引擎
 * 基于 GitHub 元数据、语言、Topics、标题、摘要与正文关键词自动归类并提取标签。
 */

const CATEGORIES = [
  {
    id: 'ai-llm',
    name: 'AI 与大模型',
    description: '大模型应用、AI Agent、RAG 检索增强、提示词工程与机器学习开源项目',
    accent: '#C85A32',
    keywords: [
      'ai', 'llm', 'gpt', 'claude', 'gemini', 'openai', 'anthropic', 'agent', 'agents',
      'rag', 'embedding', 'vector', 'langchain', 'langgraph', 'llamaindex', 'mcp',
      'model context protocol', 'prompt', 'transformer', 'pytorch', 'tensorflow',
      'diffusion', 'whisper', 'ollama', 'vllm', 'huggingface', 'deep learning',
      'machine learning', 'fine-tune', 'finetune', 'copilot', 'chatgpt', 'deepseek',
      '大模型', '人工智能', '智能体', '机器学习', '深度学习', '提示词', '向量数据库'
    ]
  },
  {
    id: 'frontend-design',
    name: '前端与设计',
    description: '现代 Web 前端框架、CSS 动效、设计系统、可视化与交互体验',
    accent: '#2B6CB0',
    keywords: [
      'react', 'vue', 'svelte', 'next.js', 'nextjs', 'nuxt', 'astro', 'vite',
      'typescript', 'javascript', 'css', 'tailwind', 'html', 'ui', 'ux', 'design',
      'figma', 'animation', 'webgl', 'three.js', 'canvas', 'svg', 'component',
      'shadcn', 'radix', 'browser', 'dom', 'pwa', 'frontend', 'web app',
      '前端', '组件库', '交互', '设计系统', '排版', '样式'
    ]
  },
  {
    id: 'backend-arch',
    name: '后端与架构',
    description: '服务端开发、分布式系统、数据库内核、API 设计与高性能工程',
    accent: '#2F6F5B',
    keywords: [
      'backend', 'api', 'rest', 'graphql', 'grpc', 'microservice', 'distributed',
      'database', 'postgres', 'postgresql', 'mysql', 'sqlite', 'redis', 'mongodb',
      'firestore', 'kafka', 'queue', 'golang', 'go', 'rust', 'java', 'spring',
      'python', 'fastapi', 'django', 'express', 'node.js', 'nodejs', 'nestjs',
      'prisma', 'drizzle', 'orm', 'auth', 'oauth', 'jwt', 'server',
      '后端', '架构', '数据库', '分布式', '高并发', '接口', '缓存'
    ]
  },
  {
    id: 'cloud-devops',
    name: '云原生与运维',
    description: '容器化、Kubernetes、Serverless、自动化部署、Linux 与可观测性',
    accent: '#5B5F97',
    keywords: [
      'docker', 'kubernetes', 'k8s', 'cloud', 'gcp', 'aws', 'azure', 'cloudflare',
      'vercel', 'serverless', 'cloud run', 'terraform', 'ansible', 'helm',
      'ci/cd', 'github actions', 'devops', 'linux', 'nginx', 'caddy', 'proxy',
      'prometheus', 'grafana', 'opentelemetry', 'observability', 'monitor',
      '云原生', '运维', '容器', '部署', '服务器', '监控'
    ]
  },
  {
    id: 'tools-productivity',
    name: '效率与开源工具',
    description: '开发者 CLI 工具、浏览器扩展、知识管理、自动化工作流与效率神器',
    accent: '#B57A1A',
    keywords: [
      'cli', 'terminal', 'shell', 'zsh', 'tmux', 'neovim', 'vim', 'vscode',
      'extension', 'plugin', 'bookmark', 'knowledge', 'obsidian', 'notion',
      'markdown', 'note', 'pkm', 'workflow', 'automation', 'scraper', 'crawler',
      'productivity', 'tool', 'utility', 'self-hosted', 'selfhosted', 'rss',
      '工具', '效率', '插件', '知识库', '笔记', '自动化', '开源神器', '终端'
    ]
  },
  {
    id: 'cs-fundamentals',
    name: '系统与底层基础',
    description: '操作系统、网络协议、编译器、安全攻防、算法与数据结构',
    accent: '#7A4E2D',
    keywords: [
      'algorithm', 'data structure', 'compiler', 'llvm', 'wasm', 'webassembly',
      'kernel', 'os', 'operating system', 'network', 'tcp', 'http', 'dns',
      'security', 'crypto', 'encryption', 'zero-knowledge', 'c++', 'zig', 'ebpf',
      'benchmark', 'performance', 'memory', 'concurrency',
      '算法', '底层', '内核', '编译原理', '网络', '安全', '性能优化'
    ]
  },
  {
    id: 'reading-thinking',
    name: '产品与深度阅读',
    description: '独立开发、产品方法论、技术趋势思考、工程文化与优质长文',
    accent: '#8B4A62',
    keywords: [
      'essay', 'article', 'blog', 'post', 'indie', 'startup', 'product', 'growth',
      'engineering culture', 'management', 'career', 'book', 'writing', 'thinking',
      'architecture', 'guide', 'roadmap', 'handbook', 'awesome', 'curated',
      '思考', '产品', '独立开发', '方法论', '随笔', '总结', '复盘', '经验', '指南'
    ]
  }
];

const LANGUAGE_CATEGORY_HINTS = {
  typescript: 'frontend-design',
  javascript: 'frontend-design',
  css: 'frontend-design',
  html: 'frontend-design',
  vue: 'frontend-design',
  svelte: 'frontend-design',
  python: 'ai-llm',
  'jupyter notebook': 'ai-llm',
  go: 'backend-arch',
  java: 'backend-arch',
  kotlin: 'backend-arch',
  'c#': 'backend-arch',
  php: 'backend-arch',
  ruby: 'backend-arch',
  rust: 'cs-fundamentals',
  c: 'cs-fundamentals',
  'c++': 'cs-fundamentals',
  zig: 'cs-fundamentals',
  shell: 'cloud-devops',
  dockerfile: 'cloud-devops',
  hcl: 'cloud-devops'
};

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function scoreKeyword(text, keyword) {
  const kw = keyword.toLowerCase();
  if (/^[a-z0-9.+#/-]+$/i.test(kw)) {
    const regex = new RegExp(`(^|[^a-z0-9])${escapeRegExp(kw)}([^a-z0-9]|$)`, 'i');
    return regex.test(text) ? 1 : 0;
  }
  return text.includes(kw) ? 1 : 0;
}

/**
 * 自动分类单个收藏项
 * @param {object} input
 * @returns {{ category: string, categoryId: string, tags: string[], confidence: number, matchedKeywords: string[] }}
 */
function classifyItem(input = {}) {
  const title = String(input.title || '');
  const description = String(input.description || '');
  const notes = String(input.notes || '');
  const url = String(input.url || '');
  const language = String(input.github?.language || input.language || '').trim();
  const repoTopics = Array.isArray(input.github?.topics) ? input.github.topics : [];
  const manualTags = Array.isArray(input.tags) ? input.tags : [];

  const titleLower = title.toLowerCase();
  const topicsLower = repoTopics.join(' ').toLowerCase();
  const bodyLower = `${description} ${notes} ${url}`.toLowerCase();

  let bestCategory = CATEGORIES[CATEGORIES.length - 1]; // 默认归入「产品与深度阅读」
  let bestScore = 0;
  let bestMatches = [];

  for (const cat of CATEGORIES) {
    let score = 0;
    const matches = [];

    for (const kw of cat.keywords) {
      const inTitle = scoreKeyword(titleLower, kw);
      const inTopics = scoreKeyword(topicsLower, kw);
      const inBody = scoreKeyword(bodyLower, kw);

      if (inTitle || inTopics || inBody) {
        score += inTitle * 3 + inTopics * 2.5 + inBody * 1.2;
        if (matches.length < 6) {
          matches.push(kw);
        }
      }
    }

    if (language && LANGUAGE_CATEGORY_HINTS[language.toLowerCase()] === cat.id) {
      score += 1.5;
    }

    if (score > bestScore) {
      bestScore = score;
      bestCategory = cat;
      bestMatches = matches;
    }
  }

  // 如果完全没命中关键词，但它是 GitHub 项目，默认归入「效率与开源工具」
  if (bestScore === 0 && input.type === 'github') {
    bestCategory = CATEGORIES.find((c) => c.id === 'tools-productivity') || bestCategory;
  }

  // 合成并去重标签
  const tagSet = new Set();
  const pushTag = (raw) => {
    const clean = String(raw || '').trim().replace(/^#/, '');
    if (clean && clean.length <= 28) {
      tagSet.add(clean);
    }
  };

  manualTags.forEach(pushTag);
  if (language) pushTag(language);
  repoTopics.slice(0, 5).forEach(pushTag);
  bestMatches.slice(0, 4).forEach((kw) => {
    // 规范常见英文缩写大小写
    const normalized = kw.length <= 3 && /^[a-z]+$/i.test(kw) ? kw.toUpperCase() : kw;
    pushTag(normalized);
  });

  if (input.type === 'github') {
    pushTag('开源项目');
  } else if (tagSet.size === 0) {
    pushTag('精选阅读');
  }

  const confidence = Math.min(0.98, Math.max(0.45, Number((0.45 + bestScore * 0.08).toFixed(2))));

  return {
    categoryId: bestCategory.id,
    category: bestCategory.name,
    tags: Array.from(tagSet).slice(0, 8),
    confidence,
    matchedKeywords: bestMatches
  };
}

/**
 * 计算与目标卡片最相关的知识卡片（用于知识库关联图谱）
 */
function findRelatedItems(targetItem, allItems, limit = 4) {
  if (!targetItem) return [];
  const targetTags = new Set((targetItem.tags || []).map((t) => t.toLowerCase()));

  return allItems
    .filter((item) => item.id !== targetItem.id)
    .map((item) => {
      let score = 0;
      if (item.categoryId === targetItem.categoryId) score += 2;
      if (item.github?.language && item.github.language === targetItem.github?.language) score += 1.5;

      const sharedTags = [];
      for (const tag of item.tags || []) {
        if (targetTags.has(tag.toLowerCase())) {
          score += 2.5;
          sharedTags.push(tag);
        }
      }

      return { item, score, sharedTags };
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ item, sharedTags }) => ({
      id: item.id,
      title: item.title,
      type: item.type,
      category: item.category,
      url: item.url,
      sharedTags
    }));
}

module.exports = {
  CATEGORIES,
  classifyItem,
  findRelatedItems
};
