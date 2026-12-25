/**
 * 数据持久层（抽象异步接口）
 * 当前使用本地 JSON 原子持久化（./data/kb-store.json），
 * 后续绑定 Google Cloud 结算后可无缝切换为 Firestore 实现。
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { CATEGORIES, classifyItem } = require('./classifier');

const DATA_DIR = path.join(__dirname, '..', 'data');
const DATA_FILE = path.join(DATA_DIR, 'kb-store.json');

function generateId(prefix = 'item') {
  return `${prefix}_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`;
}

function hydrateCoverDefaults(item) {
  const next = { ...item };
  if (next.type === 'github' && next.github?.owner && next.github?.repo) {
    if (!next.image) {
      next.image = `https://opengraph.githubassets.com/1/${encodeURIComponent(next.github.owner)}/${encodeURIComponent(next.github.repo)}`;
    }
    if (!next.github.avatarUrl) {
      next.github = {
        ...next.github,
        avatarUrl: `https://github.com/${encodeURIComponent(next.github.owner)}.png?size=64`
      };
    }
    if (!next.favicon) {
      next.favicon = next.github.avatarUrl;
    }
  } else if (!next.favicon && next.domain) {
    next.favicon = `https://www.google.com/s2/favicons?domain=${encodeURIComponent(next.domain)}&sz=64`;
  }
  return next;
}

function createInitialSeed() {
  const token = process.env.CLIPPER_TOKEN || `inkbox_${crypto.randomBytes(12).toString('hex')}`;
  const now = Date.now();

  const rawItems = [
    {
      id: 'item_seed_01',
      type: 'github',
      url: 'https://github.com/modelcontextprotocol/servers',
      title: 'modelcontextprotocol/servers',
      description: 'Model Context Protocol (MCP) 官方参考实现集合，让 AI Agent 安全连接文件系统、数据库、GitHub 与各类外部工具。',
      notes: '非常适合作为个人知识库 Agent 的工具接入标准，后续可以给墨匣博客写一个 MCP Server，直接在 IDE 里检索我的收藏。',
      selection: '',
      image: 'https://opengraph.githubassets.com/1/modelcontextprotocol/servers',
      favicon: 'https://github.com/modelcontextprotocol.png?size=64',
      siteName: 'GitHub',
      domain: 'github.com',
      pinned: true,
      source: 'extension',
      github: {
        owner: 'modelcontextprotocol',
        repo: 'servers',
        fullName: 'modelcontextprotocol/servers',
        stars: 34200,
        forks: 3900,
        language: 'TypeScript',
        topics: ['mcp', 'ai', 'agent', 'llm', 'tools'],
        license: 'MIT',
        avatarUrl: 'https://github.com/modelcontextprotocol.png?size=64'
      },
      createdAt: new Date(now - 1000 * 60 * 60 * 3).toISOString(),
      updatedAt: new Date(now - 1000 * 60 * 60 * 3).toISOString()
    },
    {
      id: 'item_seed_02',
      type: 'github',
      url: 'https://github.com/karakeep-app/karakeep',
      title: 'karakeep-app/karakeep',
      description: '开源自托管的「稍后阅读」与 AI 自动打标签书签应用，支持网页快照、全文检索与浏览器一键收藏。',
      notes: '交互参考价值很高：卡片密度适中、收藏后自动分类和打标签的体验非常顺滑。',
      selection: '',
      image: 'https://opengraph.githubassets.com/1/karakeep-app/karakeep',
      favicon: 'https://github.com/karakeep-app.png?size=64',
      siteName: 'GitHub',
      domain: 'github.com',
      pinned: true,
      source: 'extension',
      github: {
        owner: 'karakeep-app',
        repo: 'karakeep',
        fullName: 'karakeep-app/karakeep',
        stars: 14800,
        forks: 760,
        language: 'TypeScript',
        topics: ['bookmark', 'self-hosted', 'knowledge', 'ai', 'productivity'],
        license: 'AGPL-3.0',
        avatarUrl: 'https://github.com/karakeep-app.png?size=64'
      },
      createdAt: new Date(now - 1000 * 60 * 60 * 14).toISOString(),
      updatedAt: new Date(now - 1000 * 60 * 60 * 14).toISOString()
    },
    {
      id: 'item_seed_03',
      type: 'github',
      url: 'https://github.com/s1dashu/ip-as-logo-skill',
      title: 's1dashu/ip-as-logo-skill',
      description: '极简圆润微拟物 IP 吉祥物与现代 2.5D 应用图标生成 Agent Skill，小尺寸依然具备极强辨识度。',
      notes: '墨匣的小猫 Logo 就是按这套 Style 1 规范生成的。',
      selection: '',
      image: 'https://opengraph.githubassets.com/1/s1dashu/ip-as-logo-skill',
      favicon: 'https://github.com/s1dashu.png?size=64',
      siteName: 'GitHub',
      domain: 'github.com',
      pinned: false,
      source: 'extension',
      github: {
        owner: 's1dashu',
        repo: 'ip-as-logo-skill',
        fullName: 's1dashu/ip-as-logo-skill',
        stars: 7000,
        forks: 420,
        language: 'Design',
        topics: ['design', 'ui', 'logo', 'agent', 'skill'],
        license: 'MIT',
        avatarUrl: 'https://github.com/s1dashu.png?size=64'
      },
      createdAt: new Date(now - 1000 * 60 * 60 * 20).toISOString(),
      updatedAt: new Date(now - 1000 * 60 * 60 * 20).toISOString()
    },
    {
      id: 'item_seed_04',
      type: 'github',
      url: 'https://github.com/biomejs/biome',
      title: 'biomejs/biome',
      description: '用 Rust 编写的高性能前端工具链，一个工具同时替代 ESLint 与 Prettier，格式化和静态检查速度极快。',
      notes: '中小型全栈项目直接用 Biome 配置极简，零插件冲突。',
      selection: '',
      image: 'https://opengraph.githubassets.com/1/biomejs/biome',
      favicon: 'https://github.com/biomejs.png?size=64',
      siteName: 'GitHub',
      domain: 'github.com',
      pinned: false,
      source: 'web',
      github: {
        owner: 'biomejs',
        repo: 'biome',
        fullName: 'biomejs/biome',
        stars: 17900,
        forks: 580,
        language: 'Rust',
        topics: ['frontend', 'linter', 'formatter', 'typescript', 'javascript'],
        license: 'MIT',
        avatarUrl: 'https://github.com/biomejs.png?size=64'
      },
      createdAt: new Date(now - 1000 * 60 * 60 * 48).toISOString(),
      updatedAt: new Date(now - 1000 * 60 * 60 * 48).toISOString()
    },
    {
      id: 'item_seed_05',
      type: 'github',
      url: 'https://github.com/caddyserver/caddy',
      title: 'caddyserver/caddy',
      description: '开箱即用自动签发 HTTPS 证书的现代 Web 服务器与反向代理，配置语法清晰优雅。',
      notes: '部署个人博客和自托管服务时，比手写 Nginx + Certbot 省心太多。',
      selection: '',
      image: 'https://opengraph.githubassets.com/1/caddyserver/caddy',
      favicon: 'https://github.com/caddyserver.png?size=64',
      siteName: 'GitHub',
      domain: 'github.com',
      pinned: false,
      source: 'extension',
      github: {
        owner: 'caddyserver',
        repo: 'caddy',
        fullName: 'caddyserver/caddy',
        stars: 62500,
        forks: 4200,
        language: 'Go',
        topics: ['caddy', 'reverse-proxy', 'https', 'devops', 'server'],
        license: 'Apache-2.0',
        avatarUrl: 'https://github.com/caddyserver.png?size=64'
      },
      createdAt: new Date(now - 1000 * 60 * 60 * 72).toISOString(),
      updatedAt: new Date(now - 1000 * 60 * 60 * 72).toISOString()
    },
    {
      id: 'item_seed_06',
      type: 'article',
      url: 'https://www.anthropic.com/engineering/building-effective-agents',
      title: 'Building Effective Agents — 工程实践指南',
      description: '系统拆解生产级 AI Agent 的核心架构模式：Prompt Chaining、Routing、Orchestrator-Workers 与 Evaluator-Optimizer。',
      notes: '不要一上来就堆复杂框架，先用清晰的工作流组合 + 结构化输出，再逐步引入自主工具调用。',
      selection: 'The most successful implementations use simple, composable patterns rather than complex frameworks.',
      image: '',
      favicon: 'https://www.google.com/s2/favicons?domain=anthropic.com&sz=64',
      siteName: 'Anthropic Engineering',
      domain: 'anthropic.com',
      pinned: false,
      source: 'extension',
      tags: ['AI', 'Agent', '架构'],
      createdAt: new Date(now - 1000 * 60 * 60 * 96).toISOString(),
      updatedAt: new Date(now - 1000 * 60 * 60 * 96).toISOString()
    }
  ];

  const items = rawItems.map((item) => {
    const cls = classifyItem(item);
    return hydrateCoverDefaults({
      ...item,
      categoryId: cls.categoryId,
      category: cls.category,
      tags: cls.tags,
      confidence: cls.confidence,
      autoClassified: true
    });
  });

  const topics = [
    {
      id: 'topic_seed_01',
      title: '打造我的 AI 驱动个人知识库',
      categoryId: 'ai-llm',
      summary: '从浏览器一键采集、自动分类到专题沉淀的完整演进路线。',
      content: `## 核心工作流\n\n1. **无摩擦采集**：看到好项目或长文，通过浏览器插件 \`Alt+Shift+S\` 一键入库。\n2. **自动结构化**：自动抓取 GitHub 封面、Stars/Topics 与网页摘要，按领域归档。\n3. **从收藏到理解**：定期回顾新增卡片，把关键启发沉淀到专题笔记里。`,
      linkedItemIds: ['item_seed_01', 'item_seed_02', 'item_seed_06'],
      createdAt: new Date(now - 1000 * 60 * 60 * 24).toISOString(),
      updatedAt: new Date(now - 1000 * 60 * 60 * 2).toISOString()
    },
    {
      id: 'topic_seed_02',
      title: '独立开发轻量工具栈',
      categoryId: 'tools-productivity',
      summary: '轻量化、可长期维护的前后端与视觉设计工具清单。',
      content: `## 选型原则\n\n- **少即是多**：优先选单二进制、零复杂配置、社区活跃的工具。\n- **端到端顺畅**：从 Biome 到 Caddy 再到视觉图标规范。`,
      linkedItemIds: ['item_seed_03', 'item_seed_04', 'item_seed_05'],
      createdAt: new Date(now - 1000 * 60 * 60 * 40).toISOString(),
      updatedAt: new Date(now - 1000 * 60 * 60 * 18).toISOString()
    }
  ];

  return {
    settings: {
      blogTitle: '墨匣',
      blogSubtitle: '个人卡片博客与知识库',
      clipperToken: token
    },
    items,
    topics
  };
}

class LocalJsonStore {
  constructor() {
    this._ensureDataFile();
  }

  _ensureDataFile() {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (!fs.existsSync(DATA_FILE)) {
      const seed = createInitialSeed();
      this._writeSync(seed);
    }
  }

  _readSync() {
    this._ensureDataFile();
    const raw = fs.readFileSync(DATA_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed.items)) {
      parsed.items = parsed.items.map(hydrateCoverDefaults);
    }
    return parsed;
  }

  _writeSync(data) {
    const tmpFile = `${DATA_FILE}.${process.pid}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(data, null, 2), 'utf8');
    fs.renameSync(tmpFile, DATA_FILE);
  }

  async getSettings() {
    const db = this._readSync();
    return db.settings;
  }

  async rotateClipperToken() {
    const db = this._readSync();
    db.settings.clipperToken = `inkbox_${crypto.randomBytes(12).toString('hex')}`;
    this._writeSync(db);
    return db.settings;
  }

  async updateSettings(patch = {}) {
    const db = this._readSync();
    if (typeof patch.blogTitle === 'string' && patch.blogTitle.trim()) {
      db.settings.blogTitle = patch.blogTitle.trim().slice(0, 60);
    }
    if (typeof patch.blogSubtitle === 'string') {
      db.settings.blogSubtitle = patch.blogSubtitle.trim().slice(0, 140);
    }
    this._writeSync(db);
    return db.settings;
  }

  async listItems(filters = {}) {
    const db = this._readSync();
    let results = [...db.items];

    if (filters.pinnedOnly === 'true') {
      results = results.filter((item) => Boolean(item.pinned));
    }
    if (filters.categoryId && filters.categoryId !== 'all') {
      results = results.filter((item) => item.categoryId === filters.categoryId);
    }
    if (filters.type && filters.type !== 'all') {
      results = results.filter((item) => item.type === filters.type);
    }
    if (filters.tag) {
      const tagLower = filters.tag.toLowerCase();
      results = results.filter((item) =>
        (item.tags || []).some((t) => t.toLowerCase() === tagLower)
      );
    }
    if (filters.q) {
      const q = filters.q.toLowerCase().trim();
      results = results.filter((item) => {
        const hay = [
          item.title,
          item.description,
          item.notes,
          item.selection,
          item.category,
          item.siteName,
          item.github?.language,
          ...(item.tags || [])
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        return hay.includes(q);
      });
    }

    const sort = filters.sort || 'pinned';
    results.sort((a, b) => {
      if (sort === 'pinned') {
        if (Boolean(b.pinned) !== Boolean(a.pinned)) return b.pinned ? 1 : -1;
        return new Date(b.createdAt) - new Date(a.createdAt);
      }
      if (sort === 'stars') {
        const diff = Number(b.github?.stars || 0) - Number(a.github?.stars || 0);
        if (diff !== 0) return diff;
      }
      return new Date(b.createdAt) - new Date(a.createdAt);
    });

    return results;
  }

  async getItem(id) {
    const db = this._readSync();
    return db.items.find((item) => item.id === id) || null;
  }

  async createOrUpdateByUrl(itemData) {
    const db = this._readSync();
    const now = new Date().toISOString();

    const existingIndex = db.items.findIndex(
      (i) => i.url.toLowerCase() === itemData.url.toLowerCase()
    );

    if (existingIndex !== -1) {
      const prev = db.items[existingIndex];
      const mergedTags = Array.from(new Set([...(prev.tags || []), ...(itemData.tags || [])])).slice(0, 10);
      const mergedNotes = itemData.notes
        ? (prev.notes && prev.notes !== itemData.notes ? `${prev.notes}\n\n${itemData.notes}` : itemData.notes)
        : prev.notes;

      const updated = hydrateCoverDefaults({
        ...prev,
        ...itemData,
        id: prev.id,
        image: itemData.image || prev.image || '',
        tags: mergedTags,
        notes: mergedNotes,
        pinned: prev.pinned,
        createdAt: prev.createdAt,
        updatedAt: now
      });
      db.items[existingIndex] = updated;
      this._writeSync(db);
      return { item: updated, deduplicated: true };
    }

    const newItem = hydrateCoverDefaults({
      id: generateId('item'),
      pinned: false,
      ...itemData,
      createdAt: now,
      updatedAt: now
    });
    db.items.unshift(newItem);

    if (itemData.topicId) {
      const topic = db.topics.find((t) => t.id === itemData.topicId);
      if (topic && !topic.linkedItemIds.includes(newItem.id)) {
        topic.linkedItemIds.unshift(newItem.id);
        topic.updatedAt = now;
      }
    }

    this._writeSync(db);
    return { item: newItem, deduplicated: false };
  }

  async updateItem(id, patch = {}) {
    const db = this._readSync();
    const index = db.items.findIndex((i) => i.id === id);
    if (index === -1) return null;

    const current = db.items[index];
    const next = { ...current, updatedAt: new Date().toISOString() };

    if (typeof patch.title === 'string' && patch.title.trim()) next.title = patch.title.trim().slice(0, 180);
    if (typeof patch.description === 'string') next.description = patch.description.trim().slice(0, 500);
    if (typeof patch.image === 'string') next.image = patch.image.trim().slice(0, 800);
    if (typeof patch.notes === 'string') next.notes = patch.notes.slice(0, 5000);
    if (typeof patch.pinned === 'boolean') next.pinned = patch.pinned;
    if (Array.isArray(patch.tags)) {
      next.tags = Array.from(
        new Set(patch.tags.map((t) => String(t).trim().replace(/^#/, '')).filter(Boolean))
      ).slice(0, 10);
    }
    if (typeof patch.categoryId === 'string') {
      const found = CATEGORIES.find((c) => c.id === patch.categoryId);
      if (found) {
        next.categoryId = found.id;
        next.category = found.name;
        next.autoClassified = false;
      }
    }

    db.items[index] = hydrateCoverDefaults(next);
    this._writeSync(db);
    return db.items[index];
  }

  async deleteItem(id) {
    const db = this._readSync();
    const before = db.items.length;
    db.items = db.items.filter((i) => i.id !== id);
    if (db.items.length === before) return false;

    for (const topic of db.topics) {
      topic.linkedItemIds = (topic.linkedItemIds || []).filter((itemId) => itemId !== id);
    }
    this._writeSync(db);
    return true;
  }

  async reclassifyAll() {
    const db = this._readSync();
    let updatedCount = 0;
    const now = new Date().toISOString();

    db.items = db.items.map((item) => {
      const cls = classifyItem(item);
      if (cls.categoryId !== item.categoryId) updatedCount += 1;
      return {
        ...item,
        categoryId: cls.categoryId,
        category: cls.category,
        tags: Array.from(new Set([...(item.tags || []), ...cls.tags])).slice(0, 8),
        confidence: cls.confidence,
        autoClassified: true,
        updatedAt: now
      };
    });

    this._writeSync(db);
    return { total: db.items.length, updatedCount };
  }

  async listTopics() {
    const db = this._readSync();
    return [...db.topics].sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
  }

  async createTopic(data = {}) {
    const db = this._readSync();
    const now = new Date().toISOString();
    const title = String(data.title || '').trim();
    if (!title) throw new Error('专题标题不能为空');

    const cat = CATEGORIES.find((c) => c.id === data.categoryId) || CATEGORIES[0];
    const topic = {
      id: generateId('topic'),
      title: title.slice(0, 100),
      categoryId: cat.id,
      summary: String(data.summary || '').trim().slice(0, 260),
      content: String(data.content || '').trim().slice(0, 20000),
      linkedItemIds: Array.isArray(data.linkedItemIds) ? Array.from(new Set(data.linkedItemIds)) : [],
      createdAt: now,
      updatedAt: now
    };

    db.topics.unshift(topic);
    this._writeSync(db);
    return topic;
  }

  async updateTopic(id, patch = {}) {
    const db = this._readSync();
    const index = db.topics.findIndex((t) => t.id === id);
    if (index === -1) return null;

    const next = { ...db.topics[index], updatedAt: new Date().toISOString() };
    if (typeof patch.title === 'string' && patch.title.trim()) next.title = patch.title.trim().slice(0, 100);
    if (typeof patch.summary === 'string') next.summary = patch.summary.trim().slice(0, 260);
    if (typeof patch.content === 'string') next.content = patch.content.slice(0, 20000);
    if (typeof patch.categoryId === 'string' && CATEGORIES.some((c) => c.id === patch.categoryId)) {
      next.categoryId = patch.categoryId;
    }
    if (Array.isArray(patch.linkedItemIds)) {
      next.linkedItemIds = Array.from(new Set(patch.linkedItemIds));
    }

    db.topics[index] = next;
    this._writeSync(db);
    return next;
  }

  async deleteTopic(id) {
    const db = this._readSync();
    const before = db.topics.length;
    db.topics = db.topics.filter((t) => t.id !== id);
    if (db.topics.length === before) return false;
    this._writeSync(db);
    return true;
  }

  async getKnowledgeOverview() {
    const db = this._readSync();
    const items = db.items;
    const topics = db.topics;

    const categoryStats = CATEGORIES.map((cat) => {
      const catItems = items.filter((i) => i.categoryId === cat.id);
      const tagFreq = new Map();
      for (const item of catItems) {
        for (const tag of item.tags || []) {
          tagFreq.set(tag, (tagFreq.get(tag) || 0) + 1);
        }
      }
      const topTags = Array.from(tagFreq.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 6)
        .map(([tag, count]) => ({ tag, count }));

      return {
        ...cat,
        count: catItems.length,
        githubCount: catItems.filter((i) => i.type === 'github').length,
        articleCount: catItems.filter((i) => i.type !== 'github').length,
        topTags
      };
    });

    const globalTagFreq = new Map();
    for (const item of items) {
      for (const tag of item.tags || []) {
        globalTagFreq.set(tag, (globalTagFreq.get(tag) || 0) + 1);
      }
    }
    const topTags = Array.from(globalTagFreq.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 20)
      .map(([tag, count]) => ({ tag, count }));

    return {
      totalItems: items.length,
      githubCount: items.filter((i) => i.type === 'github').length,
      articleCount: items.filter((i) => i.type !== 'github').length,
      topicCount: topics.length,
      categories: categoryStats,
      topTags
    };
  }
}

module.exports = new LocalJsonStore();
