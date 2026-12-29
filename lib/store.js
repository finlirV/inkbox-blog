/**
 * 数据持久层（支持内容、动态类别、知识专题全套增删查改）
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { DEFAULT_CATEGORIES, classifyItem } = require('./classifier');

const DATA_DIR = path.join(__dirname, '..', 'data');
const DATA_FILE = path.join(DATA_DIR, 'kb-store.json');

function generateId(prefix = 'item') {
  return `${prefix}_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`;
}

function slugifyCategory(name = '') {
  const ascii = String(name)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 28);
  return ascii || `cat-${crypto.randomBytes(3).toString('hex')}`;
}

function hydrateCoverDefaults(item) {
  const next = { ...item };
  // 不再使用 GitHub 自动生成的文字头像卡片作为封面
  if (next.image && /opengraph\.githubassets\.com|avatars\.githubusercontent\.com/i.test(next.image)) {
    next.image = '';
  }
  if (next.type === 'github' && next.github?.owner && next.github?.repo) {
    if (!next.github.avatarUrl) {
      next.github = {
        ...next.github,
        avatarUrl: `https://github.com/${encodeURIComponent(next.github.owner)}.png?size=64`
      };
    }
    if (!next.favicon) next.favicon = next.github.avatarUrl;
  } else if (!next.favicon && next.domain) {
    next.favicon = `https://www.google.com/s2/favicons?domain=${encodeURIComponent(next.domain)}&sz=64`;
  }
  return next;
}

function cloneDefaultCategories() {
  return DEFAULT_CATEGORIES.map((c, idx) => ({
    ...c,
    order: idx,
    keywords: [...(c.keywords || [])]
  }));
}

function createInitialSeed() {
  const token = process.env.CLIPPER_TOKEN || `inkbox_${crypto.randomBytes(12).toString('hex')}`;
  const now = Date.now();
  const categories = cloneDefaultCategories();

  const rawItems = [
    {
      id: 'item_seed_01',
      type: 'github',
      url: 'https://github.com/modelcontextprotocol/servers',
      title: 'modelcontextprotocol/servers',
      description: 'Model Context Protocol (MCP) 官方参考实现集合，让 AI Agent 安全连接文件系统、数据库、GitHub 与各类外部工具。',
      notes: '非常适合作为个人知识库 Agent 的工具接入标准，后续可以给墨匣写一个 MCP Server。',
      selection: '',
      image: '',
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
      notes: '卡片密度与自动打标签体验参考价值很高。',
      selection: '',
      image: '',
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
      image: 'https://raw.githubusercontent.com/s1dashu/ip-as-logo-skill/main/assets/ip-as-logo-wall.webp',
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
      image: '',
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
      image: '',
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
      notes: '先用清晰的工作流组合 + 结构化输出，再逐步引入自主工具调用。',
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
    const cls = classifyItem(item, categories);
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
    categories,
    items,
    topics
  };
}

class LocalJsonStore {
  constructor() {
    this._ensureDataFile();
  }

  _ensureDataFile() {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    if (!fs.existsSync(DATA_FILE)) this._writeSync(createInitialSeed());
  }

  _readSync() {
    this._ensureDataFile();
    const raw = fs.readFileSync(DATA_FILE, 'utf8');
    const parsed = JSON.parse(raw);

    // 自动兼容旧版数据文件：补全动态 categories 数组
    let migrated = false;
    if (!Array.isArray(parsed.categories) || parsed.categories.length === 0) {
      parsed.categories = cloneDefaultCategories();
      migrated = true;
    }
    parsed.categories = parsed.categories
      .map((c, idx) => ({
        id: c.id,
        name: c.name,
        description: c.description || '',
        accent: c.accent || '#161823',
        order: typeof c.order === 'number' ? c.order : idx,
        keywords: Array.isArray(c.keywords) ? c.keywords : []
      }))
      .sort((a, b) => a.order - b.order);

    const catMap = new Map(parsed.categories.map((c) => [c.id, c]));
    const fallbackCat = parsed.categories[0];

    if (Array.isArray(parsed.items)) {
      parsed.items = parsed.items.map((item) => {
        const hydrated = hydrateCoverDefaults(item);
        const cat = catMap.get(hydrated.categoryId) || fallbackCat;
        if (cat && (hydrated.categoryId !== cat.id || hydrated.category !== cat.name)) {
          hydrated.categoryId = cat.id;
          hydrated.category = cat.name;
        }
        return hydrated;
      });
    } else {
      parsed.items = [];
    }

    if (!Array.isArray(parsed.topics)) parsed.topics = [];
    if (migrated) this._writeSync(parsed);
    return parsed;
  }

  _writeSync(data) {
    const tmpFile = `${DATA_FILE}.${process.pid}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(data, null, 2), 'utf8');
    fs.renameSync(tmpFile, DATA_FILE);
  }

  /* ==================== Settings ==================== */
  async getSettings() {
    return this._readSync().settings;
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

  /* ==================== Categories CRUD ==================== */
  async listCategories() {
    const db = this._readSync();
    return db.categories.map((cat) => ({
      ...cat,
      count: db.items.filter((i) => i.categoryId === cat.id).length
    }));
  }

  async createCategory(data = {}) {
    const db = this._readSync();
    const name = String(data.name || '').trim();
    if (!name) throw new Error('类别名称不能为空');
    if (db.categories.some((c) => c.name.toLowerCase() === name.toLowerCase())) {
      throw new Error(`已存在同名类别「${name}」`);
    }

    let id = data.id ? slugifyCategory(data.id) : slugifyCategory(name);
    if (db.categories.some((c) => c.id === id)) {
      id = `${id}-${crypto.randomBytes(2).toString('hex')}`;
    }

    const keywords = Array.isArray(data.keywords)
      ? data.keywords
      : String(data.keywords || '').split(/[,，\n]/);

    const category = {
      id,
      name: name.slice(0, 32),
      description: String(data.description || '').trim().slice(0, 140),
      accent: /^#[0-9a-f]{3,8}$/i.test(String(data.accent || '').trim())
        ? String(data.accent).trim()
        : '#161823',
      order: db.categories.length,
      keywords: Array.from(new Set(keywords.map((k) => String(k).trim()).filter(Boolean))).slice(0, 40)
    };

    db.categories.push(category);
    this._writeSync(db);
    return { ...category, count: 0 };
  }

  async updateCategory(id, patch = {}) {
    const db = this._readSync();
    const index = db.categories.findIndex((c) => c.id === id);
    if (index === -1) return null;

    // 快捷上移 / 下移排序
    if (patch.move === 'up' && index > 0) {
      const [moved] = db.categories.splice(index, 1);
      db.categories.splice(index - 1, 0, moved);
      db.categories.forEach((c, i) => { c.order = i; });
      this._writeSync(db);
      return { ...moved, count: db.items.filter((it) => it.categoryId === moved.id).length };
    }
    if (patch.move === 'down' && index < db.categories.length - 1) {
      const [moved] = db.categories.splice(index, 1);
      db.categories.splice(index + 1, 0, moved);
      db.categories.forEach((c, i) => { c.order = i; });
      this._writeSync(db);
      return { ...moved, count: db.items.filter((it) => it.categoryId === moved.id).length };
    }

    const current = db.categories[index];
    const next = { ...current };

    if (typeof patch.name === 'string') {
      const cleanName = patch.name.trim();
      if (!cleanName) throw new Error('类别名称不能为空');
      if (db.categories.some((c, i) => i !== index && c.name.toLowerCase() === cleanName.toLowerCase())) {
        throw new Error(`已存在同名类别「${cleanName}」`);
      }
      next.name = cleanName.slice(0, 32);
    }
    if (typeof patch.description === 'string') {
      next.description = patch.description.trim().slice(0, 140);
    }
    if (typeof patch.accent === 'string' && /^#[0-9a-f]{3,8}$/i.test(patch.accent.trim())) {
      next.accent = patch.accent.trim();
    }
    if (patch.keywords !== undefined) {
      const rawKw = Array.isArray(patch.keywords)
        ? patch.keywords
        : String(patch.keywords || '').split(/[,，\n]/);
      next.keywords = Array.from(new Set(rawKw.map((k) => String(k).trim()).filter(Boolean))).slice(0, 40);
    }

    db.categories[index] = next;

    // 同步更新该分类下所有卡片的类别显示名
    if (next.name !== current.name) {
      db.items.forEach((item) => {
        if (item.categoryId === id) item.category = next.name;
      });
    }

    this._writeSync(db);
    return { ...next, count: db.items.filter((it) => it.categoryId === id).length };
  }

  async deleteCategory(id, reassignTo = null) {
    const db = this._readSync();
    if (db.categories.length <= 1) {
      throw new Error('至少需要保留一个类别');
    }
    const exists = db.categories.some((c) => c.id === id);
    if (!exists) return null;

    const remaining = db.categories.filter((c) => c.id !== id);
    const targetCat = remaining.find((c) => c.id === reassignTo) || remaining[0];

    let movedCount = 0;
    db.items.forEach((item) => {
      if (item.categoryId === id) {
        item.categoryId = targetCat.id;
        item.category = targetCat.name;
        movedCount += 1;
      }
    });
    db.topics.forEach((topic) => {
      if (topic.categoryId === id) topic.categoryId = targetCat.id;
    });

    remaining.forEach((c, i) => { c.order = i; });
    db.categories = remaining;
    this._writeSync(db);
    return { ok: true, movedCount, reassignedTo: targetCat };
  }

  /* ==================== Items CRUD ==================== */
  async listItems(filters = {}) {
    const db = this._readSync();
    let results = [...db.items];

    if (filters.pinnedOnly === 'true') results = results.filter((item) => Boolean(item.pinned));
    if (filters.categoryId && filters.categoryId !== 'all') {
      results = results.filter((item) => item.categoryId === filters.categoryId);
    }
    if (filters.type && filters.type !== 'all') {
      results = results.filter((item) => item.type === filters.type);
    }
    if (filters.tag) {
      const tagLower = filters.tag.toLowerCase();
      results = results.filter((item) => (item.tags || []).some((t) => t.toLowerCase() === tagLower));
    }
    if (filters.q) {
      const q = filters.q.toLowerCase().trim();
      results = results.filter((item) => {
        const hay = [
          item.title, item.description, item.notes, item.selection,
          item.category, item.siteName, item.url, item.github?.language,
          ...(item.tags || [])
        ].filter(Boolean).join(' ').toLowerCase();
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
    return this._readSync().items.find((item) => item.id === id) || null;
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
    if (typeof patch.url === 'string' && patch.url.trim()) {
      let cleanUrl = patch.url.trim();
      if (!/^https?:\/\//i.test(cleanUrl)) cleanUrl = `https://${cleanUrl}`;
      try {
        const u = new URL(cleanUrl);
        next.url = cleanUrl;
        next.domain = u.hostname.replace(/^www\./, '');
      } catch {
        throw new Error('链接格式无效');
      }
    }
    if (typeof patch.type === 'string' && (patch.type === 'github' || patch.type === 'article')) {
      next.type = patch.type;
    }
    if (typeof patch.siteName === 'string' && patch.siteName.trim()) {
      next.siteName = patch.siteName.trim().slice(0, 60);
    }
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
      const found = db.categories.find((c) => c.id === patch.categoryId);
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

  async bulkUpdateItems({ action, ids = [], categoryId = null }) {
    const db = this._readSync();
    const idSet = new Set(Array.isArray(ids) ? ids : []);
    if (!idSet.size) return { affected: 0 };

    const now = new Date().toISOString();
    let affected = 0;

    if (action === 'delete') {
      const before = db.items.length;
      db.items = db.items.filter((i) => !idSet.has(i.id));
      affected = before - db.items.length;
      db.topics.forEach((t) => {
        t.linkedItemIds = (t.linkedItemIds || []).filter((id) => !idSet.has(id));
      });
    } else if (action === 'move') {
      const cat = db.categories.find((c) => c.id === categoryId);
      if (!cat) throw new Error('目标类别不存在');
      db.items.forEach((i) => {
        if (idSet.has(i.id)) {
          i.categoryId = cat.id;
          i.category = cat.name;
          i.autoClassified = false;
          i.updatedAt = now;
          affected += 1;
        }
      });
    } else if (action === 'pin' || action === 'unpin') {
      const pinned = action === 'pin';
      db.items.forEach((i) => {
        if (idSet.has(i.id)) {
          i.pinned = pinned;
          i.updatedAt = now;
          affected += 1;
        }
      });
    } else {
      throw new Error('不支持的批量操作');
    }

    this._writeSync(db);
    return { affected };
  }

  async reclassifyAll() {
    const db = this._readSync();
    let updatedCount = 0;
    const now = new Date().toISOString();

    db.items = db.items.map((item) => {
      const cls = classifyItem(item, db.categories);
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

  /* ==================== Topics CRUD ==================== */
  async listTopics() {
    return [...this._readSync().topics].sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
  }

  async createTopic(data = {}) {
    const db = this._readSync();
    const now = new Date().toISOString();
    const title = String(data.title || '').trim();
    if (!title) throw new Error('专题标题不能为空');

    const cat = db.categories.find((c) => c.id === data.categoryId) || db.categories[0];
    const topic = {
      id: generateId('topic'),
      title: title.slice(0, 120),
      categoryId: cat.id,
      kind: data.kind === 'video-column' ? 'video-column' : 'topic',
      author: String(data.author || '').trim().slice(0, 60),
      videoUrl: String(data.videoUrl || '').trim().slice(0, 500),
      videoCover: String(data.videoCover || '').trim().slice(0, 800),
      videoTitle: String(data.videoTitle || '').trim().slice(0, 180),
      summary: String(data.summary || '').trim().slice(0, 320),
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
    if (typeof patch.title === 'string' && patch.title.trim()) next.title = patch.title.trim().slice(0, 120);
    if (typeof patch.summary === 'string') next.summary = patch.summary.trim().slice(0, 320);
    if (typeof patch.content === 'string') next.content = patch.content.slice(0, 20000);
    if (typeof patch.author === 'string') next.author = patch.author.trim().slice(0, 60);
    if (typeof patch.videoUrl === 'string') next.videoUrl = patch.videoUrl.trim().slice(0, 500);
    if (typeof patch.videoCover === 'string') next.videoCover = patch.videoCover.trim().slice(0, 800);
    if (typeof patch.videoTitle === 'string') next.videoTitle = patch.videoTitle.trim().slice(0, 180);
    if (typeof patch.categoryId === 'string' && db.categories.some((c) => c.id === patch.categoryId)) {
      next.categoryId = patch.categoryId;
    }
    if (Array.isArray(patch.linkedItemIds)) {
      next.linkedItemIds = Array.from(new Set(patch.linkedItemIds));
    }

    db.topics[index] = next;
    this._writeSync(db);
    return next;
  }

  async importPresetPack(preset) {
    if (!preset || !Array.isArray(preset.items)) {
      throw new Error('无效的预设合集数据');
    }
    const db = this._readSync();
    const now = Date.now();
    let added = 0;
    let updated = 0;
    const linkedIds = [];

    // 按排名倒序插入（或依次更新），让 Top 1 排在最前面
    const itemsOrdered = [...preset.items];
    for (let idx = 0; idx < itemsOrdered.length; idx += 1) {
      const src = itemsOrdered[idx];
      const urlLower = String(src.url || '').toLowerCase().replace(/\/+$/, '');
      if (!urlLower) continue;

      const catMatch = db.categories.find((c) => c.id === src.categoryId) || classifyItem(src, db.categories);
      const catId = catMatch.id || catMatch.categoryId || db.categories[0].id;
      const catName = catMatch.name || catMatch.category || db.categories[0].name;

      const existingIdx = db.items.findIndex(
        (i) => String(i.url || '').toLowerCase().replace(/\/+$/, '') === urlLower
      );

      if (existingIdx !== -1) {
        const prev = db.items[existingIdx];
        const nextItem = hydrateCoverDefaults({
          ...prev,
          image: src.image || prev.image || '',
          description: src.description || prev.description,
          tags: Array.from(new Set([...(prev.tags || []), ...(src.tags || [])])).slice(0, 10),
          github: src.github ? { ...(prev.github || {}), ...src.github } : prev.github,
          updatedAt: new Date(now).toISOString()
        });
        db.items[existingIdx] = nextItem;
        linkedIds.push(nextItem.id);
        updated += 1;
      } else {
        const stamp = new Date(now - idx * 1000).toISOString();
        const newItem = hydrateCoverDefaults({
          id: generateId('item'),
          type: src.type || 'github',
          url: src.url,
          title: src.title,
          description: src.description || '',
          notes: src.notes || '',
          selection: '',
          image: src.image || '',
          favicon: src.favicon || '',
          siteName: src.siteName || 'GitHub',
          domain: src.domain || 'github.com',
          pinned: Boolean(src.pinned),
          source: 'preset',
          categoryId: catId,
          category: catName,
          tags: Array.isArray(src.tags) ? src.tags.slice(0, 10) : [],
          github: src.github || null,
          createdAt: stamp,
          updatedAt: stamp
        });
        db.items.push(newItem);
        linkedIds.push(newItem.id);
        added += 1;
      }
    }

    // 同步创建或更新对应的《UP主本期推荐》栏目
    let columnTopic = null;
    if (preset.column && preset.column.title) {
      const colIdx = db.topics.findIndex(
        (t) => t.title === preset.column.title || (preset.column.videoUrl && t.videoUrl === preset.column.videoUrl)
      );
      const colCat = db.categories.find((c) => c.id === preset.column.categoryId) || db.categories[0];
      if (colIdx !== -1) {
        db.topics[colIdx] = {
          ...db.topics[colIdx],
          kind: 'video-column',
          author: preset.column.author || db.topics[colIdx].author || '',
          videoUrl: preset.column.videoUrl || db.topics[colIdx].videoUrl || '',
          videoCover: preset.column.videoCover || db.topics[colIdx].videoCover || '',
          videoTitle: preset.column.videoTitle || db.topics[colIdx].videoTitle || '',
          summary: preset.column.summary || db.topics[colIdx].summary || '',
          content: preset.column.content || db.topics[colIdx].content || '',
          linkedItemIds: Array.from(new Set(linkedIds)),
          updatedAt: new Date(now).toISOString()
        };
        columnTopic = db.topics[colIdx];
      } else {
        columnTopic = {
          id: generateId('topic'),
          title: preset.column.title,
          categoryId: colCat.id,
          kind: 'video-column',
          author: preset.column.author || '',
          videoUrl: preset.column.videoUrl || '',
          videoCover: preset.column.videoCover || '',
          videoTitle: preset.column.videoTitle || '',
          summary: preset.column.summary || '',
          content: preset.column.content || '',
          linkedItemIds: Array.from(new Set(linkedIds)),
          createdAt: new Date(now).toISOString(),
          updatedAt: new Date(now).toISOString()
        };
        db.topics.unshift(columnTopic);
      }
    }

    this._writeSync(db);
    return { total: preset.items.length, added, updated, column: columnTopic };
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

    const categoryStats = db.categories.map((cat) => {
      const catItems = items.filter((i) => i.categoryId === cat.id);
      const tagFreq = new Map();
      for (const item of catItems) {
        for (const tag of item.tags || []) tagFreq.set(tag, (tagFreq.get(tag) || 0) + 1);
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
      for (const tag of item.tags || []) globalTagFreq.set(tag, (globalTagFreq.get(tag) || 0) + 1);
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
