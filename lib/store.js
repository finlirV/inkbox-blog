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
        license: 'MIT'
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
        license: 'AGPL-3.0'
      },
      createdAt: new Date(now - 1000 * 60 * 60 * 14).toISOString(),
      updatedAt: new Date(now - 1000 * 60 * 60 * 14).toISOString()
    },
    {
      id: 'item_seed_03',
      type: 'article',
      url: 'https://maggieappleton.com/garden-history',
      title: 'A Brief History & Ethos of the Digital Garden',
      description: '关于「数字花园」理念的经典长文：相比按时间线沉底的传统博客，知识应该像花园一样不断整理、生长和互相连接。',
      notes: '核心启发：\n1. 收藏不是终点，加上一句自己的思考才是知识内化的开始。\n2. 用专题和双向关联把碎片链接串成体系。',
      selection: 'Gardens present information in a richly linked landscape that grows slowly over time.',
      siteName: 'Maggie Appleton',
      domain: 'maggieappleton.com',
      pinned: false,
      source: 'extension',
      tags: ['数字花园', '知识管理', '思考'],
      createdAt: new Date(now - 1000 * 60 * 60 * 28).toISOString(),
      updatedAt: new Date(now - 1000 * 60 * 60 * 28).toISOString()
    },
    {
      id: 'item_seed_04',
      type: 'github',
      url: 'https://github.com/biomejs/biome',
      title: 'biomejs/biome',
      description: '用 Rust 编写的高性能前端工具链，一个工具同时替代 ESLint 与 Prettier，格式化和静态检查速度极快。',
      notes: '中小型全栈项目直接用 Biome 配置极简，零插件冲突。',
      selection: '',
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
        license: 'MIT'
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
        license: 'Apache-2.0'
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
    return {
      ...item,
      categoryId: cls.categoryId,
      category: cls.category,
      tags: cls.tags,
      confidence: cls.confidence,
      autoClassified: true
    };
  });

  const topics = [
    {
      id: 'topic_seed_01',
      title: '打造我的 AI 驱动个人知识库',
      categoryId: 'ai-llm',
      summary: '整理从浏览器采集、自动分类、MCP 工具接入到个人对话式知识检索的完整演进路线。',
      content: `## 核心工作流\n\n1. **无摩擦采集**：看到好项目或长文，通过浏览器插件 \`Alt+Shift+S\` 一键入库。\n2. **自动结构化**：自动抓取 GitHub Stars/Topics 与网页元信息，按技术领域归档并打标签。\n3. **从收藏到理解**：每周末回顾本周新增卡片，把关键启发沉淀到对应专题笔记里。\n\n## 下一步演进方向\n- 接入 MCP 协议，让本地编辑器能直接查询我的博客知识库。\n- 上线云端后，结合对话式检索能力实现「向自己的收藏提问」。`,
      linkedItemIds: ['item_seed_01', 'item_seed_02', 'item_seed_03', 'item_seed_06'],
      createdAt: new Date(now - 1000 * 60 * 60 * 24).toISOString(),
      updatedAt: new Date(now - 1000 * 60 * 60 * 2).toISOString()
    },
    {
      id: 'topic_seed_02',
      title: '全栈独立开发效率栈清单',
      categoryId: 'tools-productivity',
      summary: '精选轻量化、可长期维护的前后端与部署工具，降低个人项目的运维负担。',
      content: `## 选型原则\n\n- **少即是多**：优先选单二进制、零复杂配置、社区活跃的工具。\n- **端到端顺畅**：从代码检查（Biome）到反向代理（Caddy）再到云端托管，把精力留给产品本身。`,
      linkedItemIds: ['item_seed_04', 'item_seed_05'],
      createdAt: new Date(now - 1000 * 60 * 60 * 40).toISOString(),
      updatedAt: new Date(now - 1000 * 60 * 60 * 18).toISOString()
    }
  ];

  return {
    settings: {
      blogTitle: '墨匣 · InkBox',
      blogSubtitle: '浏览即沉淀 — 个人精选 GitHub 项目、技术帖子与结构化知识库',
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
    return JSON.parse(raw);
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

    const sort = filters.sort || 'newest';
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

    // 同一 URL 防重复：若已存在则合并更新笔记与元数据
    const existingIndex = db.items.findIndex(
      (i) => i.url.toLowerCase() === itemData.url.toLowerCase()
    );

    if (existingIndex !== -1) {
      const prev = db.items[existingIndex];
      const mergedTags = Array.from(new Set([...(prev.tags || []), ...(itemData.tags || [])])).slice(0, 10);
      const mergedNotes = itemData.notes
        ? (prev.notes && prev.notes !== itemData.notes ? `${prev.notes}\n\n${itemData.notes}` : itemData.notes)
        : prev.notes;

      const updated = {
        ...prev,
        ...itemData,
        id: prev.id,
        tags: mergedTags,
        notes: mergedNotes,
        pinned: prev.pinned,
        createdAt: prev.createdAt,
        updatedAt: now
      };
      db.items[existingIndex] = updated;
      this._writeSync(db);
      return { item: updated, deduplicated: true };
    }

    const newItem = {
      id: generateId('item'),
      pinned: false,
      ...itemData,
      createdAt: now,
      updatedAt: now
    };
    db.items.unshift(newItem);

    // 如果指定了关联知识专题，顺手挂载进去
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

    db.items[index] = next;
    this._writeSync(db);
    return next;
  }

  async deleteItem(id) {
    const db = this._readSync();
    const before = db.items.length;
    db.items = db.items.filter((i) => i.id !== id);
    if (db.items.length === before) return false;

    // 同步清理专题里的引用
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
