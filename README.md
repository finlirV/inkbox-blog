# 墨匣 · InkBox — 个人卡片博客、自动分类知识库与浏览器一键收藏插件

> 浏览即沉淀：在浏览器看到优秀的 GitHub 项目或深度帖子，一键收录进个人博客，以卡片墙形式展示，自动按领域分类打标签，并沉淀为结构化个人知识库。

## 核心特性

- **浏览器一键收藏插件（Chrome / Edge Manifest V3）**：
  - 自动识别 GitHub 仓库（提取 Stars、语言、Topics、简介）与普通网页/技术帖子（标题、摘要、划词摘录）。
  - 实时预测自动分类与标签，支持快捷键 `Alt + Shift + S` 与页面/选中文字**右键一键收录**。
- **卡片式个人博客**：
  - 支持按自动分类领域、来源类型（GitHub / 文章）、标签与关键词实时筛选与置顶排序。
  - 点击卡片即可展开侧边详情抽屉，随时写个人批注、调整标签、挂载到知识专题，并查看系统自动推荐的相关卡片。
- **智能自动分类与知识库**：
  - 内置 7 大技术与阅读领域自动分类引擎与标签去重提取。
  - 支持按自动分类浏览领域沉淀、一键将分类转化为 Markdown 知识专题笔记、挂载参考卡片，以及一键导出整座知识库为 `.md` 文件。

## 快速开始

### 1. 启动个人博客与知识库服务

需要 [Node.js](https://nodejs.org/) 20+：

```bash
npm install
npm start
```

启动后在浏览器打开 `http://localhost:8080` 即可使用。首次启动会自动在 `./data/kb-store.json` 初始化示例卡片与个人 `Clipper Token`。

### 2. 安装 Chrome / Edge 浏览器插件

1. 打开 `http://localhost:8080`，切到顶部 **「浏览器插件」** 页面，复制你的 **博客地址** 和 **个人密钥（Clipper Token）**。
2. 在浏览器地址栏访问 `chrome://extensions`（Edge 访问 `edge://extensions`）。
3. 打开右上角 **「开发者模式」**，点击 **「加载已解压的扩展程序」**，选择本仓库中的 `extension/` 目录。
4. 点击工具栏中的 **「墨匣 Clipper」** 图标 → 切换到 **「设置」** → 粘贴博客地址与密钥 → 点击 **「测试连接」** 并保存。
5. 之后在浏览 GitHub 项目或任意帖子时，按下 `Alt + Shift + S` 或右键选择 **「一键收录到墨匣博客」** 即可一键入库！

## 项目结构

```text
├── server.js              # Express 后端服务与 Clipper API
├── lib/
│   ├── classifier.js      # 自动分类、标签提取与关联推荐引擎
│   ├── extractor.js       # GitHub API 与网页 Open Graph 元数据解析器
│   └── store.js           # 持久化存储层（本地 JSON，便于后续无缝迁移云数据库）
├── public/
│   ├── index.html         # 博客卡片墙 / 知识库 / 插件配置前端页面
│   ├── styles.css         # 编排式视觉样式系统
│   └── app.js             # 前端交互逻辑
└── extension/             # Chrome / Edge Manifest V3 浏览器插件
    ├── manifest.json
    ├── popup.html / popup.css / popup.js
    ├── background.js      # 右键菜单后台一键收录
    └── icons/
```

## License

MIT
