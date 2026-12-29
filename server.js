const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const store = require('./lib/store');
const { classifyItem, findRelatedItems } = require('./lib/classifier');
const { enrichClipPayload } = require('./lib/extractor');
const { searchGitHubRepos, getRadarRepoCover } = require('./lib/radar');
const { previewVideoColumn, extractGitHubReposFromText } = require('./lib/video-column');

const app = express();
const PORT = Number(process.env.PORT) || 8080;
const HOST = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';

app.use(cors({
  origin: true,
  methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'X-Clipper-Token', 'Authorization']
}));
app.use(express.json({ limit: '1mb' }));
app.use(express.static(path.join(__dirname, 'public')));

app.get('/api/health', async (req, res) => {
  try {
    const settings = await store.getSettings();
    const token = req.header('X-Clipper-Token') || '';
    const tokenValid = !token ? null : token === settings.clipperToken;
    res.json({
      ok: true,
      blogTitle: settings.blogTitle,
      tokenValid,
      timestamp: new Date().toISOString()
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.get('/api/meta', async (req, res) => {
  try {
    const [settings, overview, categories, topics] = await Promise.all([
      store.getSettings(),
      store.getKnowledgeOverview(),
      store.listCategories(),
      store.listTopics()
    ]);
    res.json({
      settings,
      overview,
      categories,
      topicsSummary: topics.map((t) => ({ id: t.id, title: t.title, categoryId: t.categoryId }))
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.patch('/api/settings', async (req, res) => {
  try {
    if (req.body.rotateToken) {
      const settings = await store.rotateClipperToken();
      return res.json({ settings });
    }
    const settings = await store.updateSettings(req.body);
    res.json({ settings });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

/* ==================== 动态类别管理 CRUD ==================== */
app.get('/api/categories', async (req, res) => {
  try {
    const categories = await store.listCategories();
    res.json({ categories });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/categories', async (req, res) => {
  try {
    const category = await store.createCategory(req.body);
    res.status(201).json({ category });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.patch('/api/categories/:id', async (req, res) => {
  try {
    const category = await store.updateCategory(req.params.id, req.body);
    if (!category) return res.status(404).json({ error: '未找到该类别' });
    res.json({ category });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.delete('/api/categories/:id', async (req, res) => {
  try {
    const result = await store.deleteCategory(req.params.id, req.query.reassignTo || null);
    if (!result) return res.status(404).json({ error: '未找到该类别' });
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

/* ==================== 开源雷达（GitHub 发现） ==================== */
app.get('/api/radar/search', async (req, res) => {
  try {
    const [radar, savedItems] = await Promise.all([
      searchGitHubRepos({
        q: req.query.q || '',
        preset: req.query.preset || 'trending',
        sort: req.query.sort || 'stars',
        page: req.query.page || 1
      }),
      store.listItems()
    ]);

    const savedUrls = new Set(savedItems.map((i) => String(i.url || '').toLowerCase().replace(/\/+$/, '')));
    const items = radar.items.map((repo) => ({
      ...repo,
      alreadySaved: savedUrls.has(String(repo.url || '').toLowerCase().replace(/\/+$/, ''))
    }));

    res.json({ ...radar, items });
  } catch (err) {
    res.status(502).json({ error: err.message || 'GitHub 搜索失败，请稍后重试' });
  }
});

app.get('/api/radar/cover', async (req, res) => {
  try {
    const image = await getRadarRepoCover(
      String(req.query.owner || ''),
      String(req.query.repo || ''),
      String(req.query.branch || 'main')
    );
    res.json({ image });
  } catch {
    res.json({ image: '' });
  }
});

/* ==================== 内容卡片 CRUD ==================== */
app.get('/api/items', async (req, res) => {
  try {
    const items = await store.listItems({
      categoryId: req.query.categoryId,
      type: req.query.type,
      tag: req.query.tag,
      q: req.query.q,
      sort: req.query.sort,
      pinnedOnly: req.query.pinnedOnly
    });
    res.json({ items });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/items/reclassify', async (req, res) => {
  try {
    const result = await store.reclassifyAll();
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/items/bulk', async (req, res) => {
  try {
    const result = await store.bulkUpdateItems(req.body || {});
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// 一键刷新已有卡片的封面主图与中文简介
app.post('/api/items/refresh', async (req, res) => {
  try {
    const items = await store.listItems();
    let refreshed = 0;
    for (const item of items) {
      try {
        const enriched = await enrichClipPayload({
          url: item.url,
          title: item.title,
          description: item.originalDescription || item.description,
          notes: item.notes,
          selection: item.selection,
          siteName: item.siteName,
          type: item.type
        });
        await store.updateItem(item.id, {
          description: enriched.description,
          image: enriched.image || item.image || ''
        });
        refreshed += 1;
      } catch {
        // 单条拉取失败不影响其他卡片
      }
    }
    res.json({ total: items.length, refreshed });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/items/:id', async (req, res) => {
  try {
    const [item, allItems] = await Promise.all([
      store.getItem(req.params.id),
      store.listItems()
    ]);
    if (!item) return res.status(404).json({ error: '未找到该收藏卡片' });
    const related = findRelatedItems(item, allItems, 4);
    res.json({ item, related });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/classify-preview', async (req, res) => {
  try {
    const categories = await store.listCategories();
    const result = classifyItem(req.body || {}, categories);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/clip', async (req, res) => {
  try {
    const [settings, categories] = await Promise.all([
      store.getSettings(),
      store.listCategories()
    ]);
    const source = req.body.source === 'extension' ? 'extension' : 'web';

    if (source === 'extension') {
      const providedToken = req.header('X-Clipper-Token') || req.body.token || '';
      if (!providedToken || providedToken !== settings.clipperToken) {
        return res.status(401).json({
          error: 'Clipper Token 验证失败，请从博客「插件」页复制最新密钥。'
        });
      }
    }

    const enriched = await enrichClipPayload(req.body);
    const classification = classifyItem({ ...enriched, tags: req.body.tags }, categories);

    let categoryId = classification.categoryId;
    let category = classification.category;
    let autoClassified = true;
    if (req.body.categoryId && req.body.categoryId !== 'auto') {
      const manualCat = categories.find((c) => c.id === req.body.categoryId);
      if (manualCat) {
        categoryId = manualCat.id;
        category = manualCat.name;
        autoClassified = false;
      }
    }

    const { item, deduplicated } = await store.createOrUpdateByUrl({
      ...enriched,
      categoryId,
      category,
      tags: classification.tags,
      confidence: classification.confidence,
      autoClassified,
      source,
      topicId: req.body.topicId || null
    });

    res.status(deduplicated ? 200 : 201).json({ item, deduplicated, classification });
  } catch (err) {
    res.status(400).json({ error: err.message || '收录失败，请检查链接格式' });
  }
});

app.patch('/api/items/:id', async (req, res) => {
  try {
    const updated = await store.updateItem(req.params.id, req.body);
    if (!updated) return res.status(404).json({ error: '未找到该收藏卡片' });
    res.json({ item: updated });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.delete('/api/items/:id', async (req, res) => {
  try {
    const ok = await store.deleteItem(req.params.id);
    if (!ok) return res.status(404).json({ error: '未找到该收藏卡片' });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/* ==================== 知识专题 CRUD ==================== */
app.get('/api/topics', async (req, res) => {
  try {
    const [topics, items] = await Promise.all([store.listTopics(), store.listItems()]);
    const itemMap = new Map(items.map((i) => [i.id, i]));
    const hydrated = topics.map((t) => ({
      ...t,
      linkedItems: (t.linkedItemIds || []).map((id) => itemMap.get(id)).filter(Boolean)
    }));
    res.json({ topics: hydrated });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/topics', async (req, res) => {
  try {
    const topic = await store.createTopic(req.body);
    res.status(201).json({ topic });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.patch('/api/topics/:id', async (req, res) => {
  try {
    const topic = await store.updateTopic(req.params.id, req.body);
    if (!topic) return res.status(404).json({ error: '未找到该知识专题' });
    res.json({ topic });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.delete('/api/topics/:id', async (req, res) => {
  try {
    const ok = await store.deleteTopic(req.params.id);
    if (!ok) return res.status(404).json({ error: '未找到该知识专题' });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/* ==================== 预设合集一键导入（如 2026 GitHub Top 50） ==================== */
app.post('/api/presets/import/:presetId', async (req, res) => {
  try {
    const presetId = String(req.params.presetId || '').replace(/[^a-z0-9_-]/gi, '');
    const presetFile = path.join(__dirname, 'presets', `${presetId}.json`);
    if (!fs.existsSync(presetFile)) {
      return res.status(404).json({ error: '未找到该预设合集' });
    }
    const preset = JSON.parse(fs.readFileSync(presetFile, 'utf8'));
    const result = await store.importPresetPack(preset);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/* ==================== UP 主视频推荐栏目 ==================== */
app.post('/api/video-column/preview', async (req, res) => {
  try {
    const data = await previewVideoColumn({
      url: req.body?.url || '',
      extraText: req.body?.extraText || ''
    });
    res.json(data);
  } catch (err) {
    res.status(400).json({ error: err.message || '视频链接解析失败' });
  }
});

app.post('/api/video-column/create', async (req, res) => {
  try {
    const categories = await store.listCategories();
    const author = String(req.body?.author || 'UP 主').trim();
    const videoUrl = String(req.body?.videoUrl || '').trim();
    const videoTitle = String(req.body?.videoTitle || '').trim();
    const videoCover = String(req.body?.videoCover || '').trim();
    const columnTitle = String(req.body?.columnTitle || `《${author} 本期推荐》`).trim();
    const forceCategoryId = req.body?.categoryId && req.body.categoryId !== 'auto' ? req.body.categoryId : null;

    let rawRepos = Array.isArray(req.body?.repos) ? req.body.repos : [];
    if (typeof req.body?.extraReposText === 'string' && req.body.extraReposText.trim()) {
      const extra = extractGitHubReposFromText(req.body.extraReposText).map((r) => r.url);
      rawRepos = [...rawRepos, ...extra];
    }

    const uniqueUrls = Array.from(
      new Set(
        rawRepos
          .map((r) => (typeof r === 'string' ? r : r?.url || ''))
          .map((u) => u.trim())
          .filter(Boolean)
      )
    ).slice(0, 50);

    if (!uniqueUrls.length) {
      return res.status(400).json({ error: '请至少保留一个 GitHub 项目链接' });
    }

    const linkedItemIds = [];
    const savedItems = [];

    // 并发 4 个批量抓取主封面 + 中文翻译 + 自动归类
    const queue = [...uniqueUrls];
    async function worker() {
      while (queue.length) {
        const repoUrl = queue.shift();
        if (!repoUrl) break;
        try {
          const enriched = await enrichClipPayload({
            url: repoUrl,
            notes: `收录自 ${columnTitle}${videoUrl ? `\n原视频：${videoUrl}` : ''}`
          });
          const cls = classifyItem(enriched, categories);
          const chosenCat = forceCategoryId
            ? (categories.find((c) => c.id === forceCategoryId) || cls)
            : cls;

          const { item } = await store.createOrUpdateByUrl({
            ...enriched,
            categoryId: chosenCat.id || chosenCat.categoryId,
            category: chosenCat.name || chosenCat.category,
            tags: Array.from(new Set([...(cls.tags || []), author])).slice(0, 8),
            confidence: cls.confidence,
            autoClassified: !forceCategoryId,
            source: 'video-column'
          });
          linkedItemIds.push(item.id);
          savedItems.push(item);
        } catch {
          // 单个无效链接不阻断整个栏目创建
        }
      }
    }

    await Promise.all(Array.from({ length: Math.min(4, queue.length) }, worker));

    if (!linkedItemIds.length) {
      return res.status(400).json({ error: '未能成功解析其中的任何 GitHub 项目' });
    }

    const primaryCatId = savedItems[0]?.categoryId || categories[0]?.id;
    const summary = videoTitle
      ? `来自 ${author} 的视频《${videoTitle}》，共收录 ${linkedItemIds.length} 个推荐开源项目。`
      : `${author} 本期视频推荐合集，共收录 ${linkedItemIds.length} 个开源项目。`;
    const content = [
      videoUrl ? `## 原视频\n- **UP 主**：${author}\n- **链接**：${videoUrl}` : `## UP 主\n- ${author}`,
      '',
      '## 本期推荐清单',
      ...savedItems.map((it, i) => `${i + 1}. **${it.title}**：${it.description}`)
    ].join('\n');

    const topic = await store.createTopic({
      title: columnTitle,
      categoryId: primaryCatId,
      kind: 'video-column',
      author,
      videoUrl,
      videoCover,
      videoTitle,
      summary,
      content,
      linkedItemIds
    });

    res.status(201).json({
      topic,
      importedCount: linkedItemIds.length,
      items: savedItems
    });
  } catch (err) {
    res.status(400).json({ error: err.message || '创建视频推荐栏目失败' });
  }
});

app.get('/api/export/markdown', async (req, res) => {
  try {
    const [settings, categories, items, topics] = await Promise.all([
      store.getSettings(),
      store.listCategories(),
      store.listItems(),
      store.listTopics()
    ]);
    const itemMap = new Map(items.map((i) => [i.id, i]));
    const lines = [
      `# ${settings.blogTitle} — 个人知识库导出`,
      `> 导出时间：${new Date().toISOString()} · 共 ${items.length} 条收藏，${topics.length} 个知识专题`,
      ''
    ];

    if (topics.length) {
      lines.push('## 一、知识专题笔记', '');
      for (const t of topics) {
        lines.push(`### ${t.title}`, '');
        if (t.summary) lines.push(`> ${t.summary}`, '');
        if (t.content) lines.push(t.content, '');
        const linked = (t.linkedItemIds || []).map((id) => itemMap.get(id)).filter(Boolean);
        if (linked.length) {
          lines.push('**关联参考卡片：**');
          linked.forEach((it) => lines.push(`- [${it.title}](${it.url}) (${it.category})`));
          lines.push('');
        }
      }
    }

    lines.push('## 二、分类收藏归档', '');
    for (const cat of categories) {
      const catItems = items.filter((i) => i.categoryId === cat.id);
      if (!catItems.length) continue;
      lines.push(`### ${cat.name} (${catItems.length})`, '');
      for (const it of catItems) {
        const starText = it.type === 'github' && it.github?.stars ? ` ★ ${it.github.stars.toLocaleString()}` : '';
        lines.push(`- **[${it.title}](${it.url})**${starText}`);
        if (it.description) lines.push(`  - 简介：${it.description}`);
        if (it.tags?.length) lines.push(`  - 标签：${it.tags.map((t) => `#${t}`).join(' ')}`);
        if (it.notes) lines.push(`  - 笔记：${it.notes.replace(/\n/g, ' ')}`);
      }
      lines.push('');
    }

    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="inkbox-knowledge-base.md"');
    res.send(lines.join('\n'));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, HOST, () => {
  console.log(`InkBox Personal Blog & Knowledge Base running at http://localhost:${PORT}`);
});
