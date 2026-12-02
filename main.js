// 豆包多账号管理器 · 手搓版 v0.1
// 架构：主窗口(左侧账号池 index.html) + WebContentsView(右侧豆包网页)
// 隔离：每个账号独立 partition(persist:acc-<id>)，Cookie/LocalStorage 互不干扰
// 数据：全部存本目录 data/accounts.json，不上传任何服务器
const { app, BrowserWindow, WebContentsView, ipcMain, session } = require('electron');
const path = require('path');
const fs = require('fs');

const DATA_DIR = path.join(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'accounts.json');
const SIDEBAR_W = 300;
const DOUBAO_URL = 'https://www.doubao.com/chat/';

function loadAccounts() {
  try {
    return JSON.parse(fs.readFileSync(DATA_FILE, 'utf-8'));
  } catch (e) {
    return [];
  }
}
function saveAccounts(list) {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(DATA_FILE, JSON.stringify(list, null, 2), 'utf-8');
}
function nextName() {
  const list = loadAccounts();
  let maxSeq = 0;
  for (const a of list) {
    const m = /^豆包账号(\d+)$/.test(a.name) ? parseInt(RegExp.$1, 10) : 0;
    if (m > maxSeq) maxSeq = m;
  }
  return `豆包账号${maxSeq + 1}`;
}
// 登录态判据：分区 cookie 里存在 sessionid*（豆包登录后写入）
async function isLoggedIn(id) {
  try {
    const ses = session.fromPartition(`persist:acc-${id}`);
    const cookies = await ses.cookies.get({});
    return cookies.some(c => /^sessionid/i.test(c.name));
  } catch (e) {
    return false;
  }
}

let mainWindow = null;
let contentView = null; // 当前展示豆包页面的视图
let loginWin = null;    // 添加账号时的登录小窗

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1000,
    minHeight: 640,
    title: '豆包多账号管理器 · 手搓版',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });
  mainWindow.loadFile('index.html');
  mainWindow.on('resize', fitContent);
  mainWindow.on('maximize', fitContent);
  mainWindow.on('unmaximize', fitContent);
}

function fitContent() {
  if (!mainWindow || !contentView) return;
  const [w, h] = mainWindow.getContentSize();
  contentView.setBounds({ x: SIDEBAR_W, y: 0, width: Math.max(w - SIDEBAR_W, 100), height: h });
}

// 切换/展示某个账号的豆包页面
function showAccount(id) {
  if (!mainWindow) return;
  if (contentView) {
    mainWindow.contentView.removeChildView(contentView);
    contentView = null;
  }
  const partition = `persist:acc-${id}`;
  contentView = new WebContentsView({
    webPreferences: { partition, contextIsolation: true, nodeIntegration: false }
  });
  mainWindow.contentView.addChildView(contentView);
  contentView.webContents.loadURL(DOUBAO_URL);
  fitContent();
}

function createMainWindow() { createWindow(); }

app.whenReady().then(createMainWindow);
app.on('window-all-closed', () => app.quit());

/* ---------------- IPC ---------------- */

ipcMain.handle('accounts:list', async () => loadAccounts());

// 添加账号：开登录小窗，扫码后自动检测登录态（轮询 cookie），关窗即入库
ipcMain.handle('account:add', async () => {
  const id = 'acc_' + Date.now();
  const partition = `persist:acc-${id}`;
  loginWin = new BrowserWindow({
    width: 1100,
    height: 820,
    title: '登录豆包（扫码后自动完成，也可点「登录完成」）',
    webPreferences: { partition, contextIsolation: true, nodeIntegration: false }
  });
  loginWin.loadURL('https://www.doubao.com/');
  const ses = session.fromPartition(partition);
  const timer = setInterval(async () => {
    if (!loginWin || loginWin.isDestroyed()) { clearInterval(timer); return; }
    try {
      const cookies = await ses.cookies.get({});
      if (cookies.some(c => /^sessionid/i.test(c.name))) loginWin.close();
    } catch (e) { /* ignore */ }
  }, 2000);
  return new Promise(resolve => {
    loginWin.on('closed', async () => {
      clearInterval(timer);
      const ok = await isLoggedIn(id);
      const acc = { id, name: nextName(), loggedIn: ok, addedAt: Date.now() };
      const list = loadAccounts();
      list.push(acc);
      saveAccounts(list);
      if (mainWindow) mainWindow.webContents.send('accounts:changed');
      resolve(acc);
    });
  });
});

ipcMain.handle('account:switch', async (e, id) => { showAccount(id); return true; });

ipcMain.handle('account:rename', async (e, id, name) => {
  const list = loadAccounts();
  const acc = list.find(a => a.id === id);
  if (acc && name) { acc.name = String(name).slice(0, 30); saveAccounts(list); }
  mainWindow.webContents.send('accounts:changed');
  return true;
});

// 删除账号：清分区存储 + 从名册移除
ipcMain.handle('account:remove', async (e, id) => {
  if (contentView) { mainWindow.contentView.removeChildView(contentView); contentView = null; }
  try {
    await session.fromPartition(`persist:acc-${id}`).clearStorageData();
  } catch (err) { /* ignore */ }
  saveAccounts(loadAccounts().filter(a => a.id !== id));
  mainWindow.webContents.send('accounts:changed');
  return true;
});

// 检查登录态（单个/全部）
ipcMain.handle('account:check', async (e, id) => ({ id, loggedIn: await isLoggedIn(id) }));
ipcMain.handle('account:checkAll', async () => {
  const list = loadAccounts();
  const out = [];
  for (const a of list) out.push({ id: a.id, loggedIn: await isLoggedIn(a.id) });
  return out;
});

// 手动兜底：用户点「登录完成」
ipcMain.handle('account:login-done', async () => {
  if (loginWin && !loginWin.isDestroyed()) loginWin.close();
  return true;
});
