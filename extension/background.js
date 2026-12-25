const DEFAULT_ENDPOINT = 'http://localhost:8080';

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: 'inkbox-quick-clip',
    title: '一键收录到墨匣博客',
    contexts: ['page', 'selection', 'link']
  });
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== 'inkbox-quick-clip') return;

  const saved = await chrome.storage.sync.get(['endpoint', 'token']);
  const endpoint = String(saved.endpoint || DEFAULT_ENDPOINT).replace(/\/+$/, '');
  const token = String(saved.token || '').trim();

  if (!token) {
    chrome.notifications.create({
      type: 'basic',
      iconUrl: 'icons/icon128.png',
      title: '墨匣 Clipper 未配置密钥',
      message: '请先点击工具栏中的墨匣插件图标，在「设置」中填入 Clipper Token。'
    });
    return;
  }

  const targetUrl = info.linkUrl || info.pageUrl || tab?.url || '';
  if (!targetUrl) return;

  try {
    const res = await fetch(`${endpoint}/api/clip`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Clipper-Token': token
      },
      body: JSON.stringify({
        url: targetUrl,
        title: info.linkUrl ? '' : (tab?.title || ''),
        selection: info.selectionText || '',
        source: 'extension'
      })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);

    chrome.notifications.create({
      type: 'basic',
      iconUrl: 'icons/icon128.png',
      title: `已收录至「${data.item.category}」`,
      message: data.item.title
    });
  } catch (err) {
    chrome.notifications.create({
      type: 'basic',
      iconUrl: 'icons/icon128.png',
      title: '墨匣收录失败',
      message: err.message || '请检查博客服务是否在线'
    });
  }
});
