// Electron 메인 프로세스
const { app, BrowserWindow, ipcMain, dialog, shell, clipboard } = require('electron');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { Database } = require('./db');
const { Studio } = require('./studio');
const { LocalServer } = require('./server');
const { RulesManager } = require('./rules');
const { setupUpdater } = require('./updater');
const { MODULES, THEMES } = require('./defaults');

const EXTENSION_PROTOCOL = 1; // 확장 프로그램과의 통신 규약 버전

if (!app.requestSingleInstanceLock()) app.quit();

let win = null;
let studio, server, rules, db, updater;
const USER = () => app.getPath('userData');
const ASSETS = () => path.join(USER(), 'assets');

function send(channel, data) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, data);
}

function pushStatus() {
  send('status', { ...studio.status, sessionId: studio.sessionId, rulesSource: rules.source, rulesError: rules.lastError, rulesVerified: Boolean(currentRules().verified) || hasUserRules() });
}

function hasUserRules() {
  const o = studio.settings.collectorRules || {};
  return Boolean(o.chat && o.chat.item);
}

function currentRules() {
  return rules.effective(studio.settings.collectorRules || {});
}

// ---------- Chrome 실행 ----------
function findChrome() {
  const env = process.env;
  const candidates = [
    path.join(env['PROGRAMFILES'] || 'C:\\Program Files', 'Google\\Chrome\\Application\\chrome.exe'),
    path.join(env['PROGRAMFILES(X86)'] || 'C:\\Program Files (x86)', 'Google\\Chrome\\Application\\chrome.exe'),
    path.join(env['LOCALAPPDATA'] || '', 'Google\\Chrome\\Application\\chrome.exe'),
  ];
  return candidates.find((p) => p && fs.existsSync(p)) || null;
}

function launchChrome(url) {
  const chrome = findChrome();
  if (!chrome) {
    shell.openExternal(url);
    return { ok: false, reason: 'Chrome을 찾지 못해 기본 브라우저로 열었습니다. 확장 프로그램은 Chrome에서만 동작합니다.' };
  }
  spawn(chrome, [url], { detached: true, stdio: 'ignore' }).unref();
  return { ok: true };
}

function extensionDir() {
  return app.isPackaged ? path.join(process.resourcesPath, 'chrome-extension') : path.join(__dirname, '..', 'chrome-extension');
}

// ---------- 확장 프로그램 메시지 ----------
let wantAttached = false;
let verifyTimer = null;

function onExtensionStatus(connected) {
  studio.status.chrome = connected;
  if (!connected) {
    studio.status.liveDetected = false;
    if (studio.status.broadcast === 'connected' || studio.status.broadcast === 'verifying') {
      studio.status.broadcast = 'error';
      studio.status.lastError = 'Chrome 확장 프로그램 연결이 끊어졌습니다. 자동으로 다시 연결을 시도합니다.';
    }
  } else {
    server.sendToExtension({ type: 'rules', protocol: EXTENSION_PROTOCOL, rules: currentRules() });
    if (wantAttached) attach();
  }
  pushStatus();
}

function onExtensionMessage(msg) {
  const s = studio.status;
  switch (msg.type) {
    case 'hello':
      s.extensionVersion = msg.version || null;
      if (msg.protocol !== EXTENSION_PROTOCOL) s.lastError = '확장 프로그램 버전이 프로그램과 맞지 않습니다. 설정 > 확장 프로그램에서 새 버전으로 다시 설치하세요.';
      break;
    case 'page':
      s.pageUrl = String(msg.url || '').slice(0, 500);
      s.pageTitle = String(msg.title || '').slice(0, 200);
      s.liveDetected = Boolean(msg.liveDetected);
      s.loggedIn = msg.loggedIn === undefined ? null : msg.loggedIn;
      break;
    case 'attached':
      if (!msg.ok) {
        s.broadcast = 'error';
        s.lastError = msg.reason || '현재 페이지에서 수집 대상을 찾지 못했습니다.';
      } else {
        s.broadcast = 'verifying';
        s.lastError = '';
        for (const k of ['donation', 'join', 'boost']) s.eventsCollecting[k] = msg.features?.[k] ? null : false;
        clearTimeout(verifyTimer);
        verifyTimer = setTimeout(() => {
          if (studio.status.broadcast === 'verifying' && !studio.status.chatCollecting) {
            studio.status.lastError = '연결 후 60초 동안 채팅이 수집되지 않았습니다. 방송 채팅이 실제로 올라오고 있는지, 수집 규칙이 맞는지 확인하세요.';
            pushStatus();
          }
        }, 60000);
      }
      break;
    case 'event':
      if (msg.event && msg.event.source !== 'test') {
        const r = studio.engine.ingest({ ...msg.event, source: 'extension' });
        if (r.ok && msg.event.eventType === 'CHAT_MESSAGE' && s.broadcast === 'verifying') {
          s.broadcast = 'connected';
          studio.startSession();
        }
      }
      break;
    case 'detached':
      s.broadcast = 'idle';
      break;
    case 'pickResult':
      send('pickResult', { field: msg.field, selector: msg.selector, sample: String(msg.sample || '').slice(0, 200) });
      break;
    case 'error':
      s.lastError = String(msg.message || '').slice(0, 300);
      break;
  }
  pushStatus();
}

function attach() {
  wantAttached = true;
  studio.status.chatCollecting = false;
  studio.status.broadcast = 'verifying';
  const ok = server.sendToExtension({ type: 'attach', rules: currentRules() });
  if (!ok) {
    studio.status.broadcast = 'error';
    studio.status.lastError = 'Chrome 확장 프로그램이 연결되어 있지 않습니다. Chrome에 확장 프로그램을 설치하고 제페토 페이지를 열어 주세요.';
  }
  pushStatus();
}

function detach() {
  wantAttached = false;
  server.sendToExtension({ type: 'detach' });
  studio.status.broadcast = 'idle';
  studio.status.chatCollecting = false;
  studio.endSession();
  pushStatus();
}

// ---------- 창 ----------
function createWindow() {
  win = new BrowserWindow({
    width: 1400, height: 900, minWidth: 1100, minHeight: 700,
    title: 'ZEPETO LIVE STUDIO',
    backgroundColor: '#14121c',
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  win.setMenuBarVisibility(false);
  win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
}

// ---------- IPC ----------
function ipc() {
  const h = (name, fn) => ipcMain.handle(name, async (_e, ...args) => {
    try { return { ok: true, data: await fn(...args) }; } catch (e) { return { ok: false, error: e.message }; }
  });
  h('init', () => ({
    version: app.getVersion(), modules: MODULES, themes: Object.fromEntries(Object.entries(THEMES).map(([k, v]) => [k, v.name])),
    settings: studio.settings, port: studio.settings.port, extensionDir: extensionDir(), userData: USER(), rules: currentRules(),
  }));
  h('settings:patch', (patch) => { studio.patchSettings(patch); return studio.settings; });
  h('theme:apply', (id, moduleId) => { studio.applyTheme(id, moduleId); return studio.settings; });
  h('theme:export', async () => {
    const r = await dialog.showSaveDialog(win, { defaultPath: '내 테마.zls-theme', filters: [{ name: 'ZLS 테마', extensions: ['zls-theme'] }] });
    if (r.canceled) return null;
    // 디자인에서 참조하는 에셋을 함께 포함
    const json = JSON.stringify(studio.settings.design) + JSON.stringify(studio.settings.layout);
    const assets = {};
    for (const f of fs.existsSync(ASSETS()) ? fs.readdirSync(ASSETS()) : []) {
      if (json.includes(`/assets/${encodeURIComponent(f)}`) || json.includes(`/assets/${f}`)) assets[f] = fs.readFileSync(path.join(ASSETS(), f)).toString('base64');
    }
    fs.writeFileSync(r.filePath, studio.exportTheme(path.basename(r.filePath, '.zls-theme'), assets));
    return r.filePath;
  });
  h('theme:import', async () => {
    const r = await dialog.showOpenDialog(win, { filters: [{ name: 'ZLS 테마', extensions: ['zls-theme'] }], properties: ['openFile'] });
    if (r.canceled) return null;
    const text = fs.readFileSync(r.filePaths[0], 'utf8');
    const t = Studio.validateTheme(text);
    fs.mkdirSync(ASSETS(), { recursive: true });
    for (const [n, b64] of Object.entries(t.assets || {})) fs.writeFileSync(path.join(ASSETS(), path.basename(n)), Buffer.from(b64, 'base64'));
    studio.importTheme(text);
    return t.name;
  });
  h('asset:add', async () => {
    const r = await dialog.showOpenDialog(win, { filters: [{ name: '이미지/소리', extensions: ['png', 'gif', 'jpg', 'jpeg', 'webp', 'mp3', 'wav', 'ogg'] }], properties: ['openFile', 'multiSelections'] });
    if (r.canceled) return [];
    fs.mkdirSync(ASSETS(), { recursive: true });
    return r.filePaths.map((p) => {
      const name = `${Date.now()}-${path.basename(p).replace(/[^\w.\-가-힣]/g, '_')}`;
      fs.copyFileSync(p, path.join(ASSETS(), name)); // 원본 그대로 복사하여 PNG 투명도 유지
      return { name, url: `/assets/${encodeURIComponent(name)}` };
    });
  });
  h('asset:list', () => (fs.existsSync(ASSETS()) ? fs.readdirSync(ASSETS()) : []).map((name) => ({ name, url: `/assets/${encodeURIComponent(name)}` })));
  h('asset:remove', (name) => { const p = path.join(ASSETS(), path.basename(name)); if (fs.existsSync(p)) fs.unlinkSync(p); return true; });

  h('viewers:list', (q) => studio.listViewers(q));
  h('viewers:add', (nick) => studio.addViewerManually(nick));
  h('viewers:setRole', (keys, role, on) => studio.setRole(keys, role, on));
  h('viewers:update', (key, patch) => studio.updateViewer(key, patch));
  h('viewers:detail', (key) => studio.viewerStats(key));

  h('test:run', (kind) => studio.runTest(kind));
  h('test:clear', () => studio.clearTestData());
  h('events:log', () => studio.engine.log.slice(0, 100));

  h('gem:set', (patch) => { studio.saveSetting('gemGoal', { ...studio.settings.gemGoal, ...patch }); studio.broadcast('gemGoal', studio.settings.gemGoal, false); return studio.settings.gemGoal; });

  h('stats:list', () => studio.stats());
  h('stats:detail', (id) => studio.sessionDetail(id));
  h('stats:csv', async (id) => {
    const r = await dialog.showSaveDialog(win, { defaultPath: `방송기록-${id}.csv`, filters: [{ name: 'CSV', extensions: ['csv'] }] });
    if (r.canceled) return null;
    fs.writeFileSync(r.filePath, studio.csvForSession(id), 'utf8');
    return r.filePath;
  });

  h('backup:create', async () => {
    const r = await dialog.showSaveDialog(win, { defaultPath: `zls-backup-${new Date().toISOString().slice(0, 10)}.db`, filters: [{ name: '백업', extensions: ['db'] }] });
    if (r.canceled) return null;
    db.backupTo(r.filePath);
    return r.filePath;
  });
  h('backup:restore', async () => {
    const r = await dialog.showOpenDialog(win, { filters: [{ name: '백업', extensions: ['db'] }], properties: ['openFile'] });
    if (r.canceled) return null;
    const head = fs.readFileSync(r.filePaths[0]).subarray(0, 16).toString('latin1');
    if (!head.startsWith('SQLite format 3')) throw new Error('올바른 백업 파일이 아닙니다');
    db.close();
    fs.copyFileSync(db.file, db.file + '.before-restore');
    fs.copyFileSync(r.filePaths[0], db.file);
    app.relaunch();
    app.exit(0);
  });

  h('connect:chrome', () => launchChrome(studio.settings.collector.liveUrl));
  h('connect:attach', () => attach());
  h('connect:detach', () => detach());
  h('connect:pick', (field) => {
    if (!server.sendToExtension({ type: 'pick', field })) throw new Error('Chrome 확장 프로그램이 연결되어 있지 않습니다');
  });
  h('rules:save', (overrides) => { studio.saveSetting('collectorRules', overrides); server.sendToExtension({ type: 'rules', protocol: EXTENSION_PROTOCOL, rules: currentRules() }); return currentRules(); });
  h('rules:refresh', async () => { const r = await rules.refresh(studio.settings.collector.rulesUrl); pushStatus(); server.sendToExtension({ type: 'rules', protocol: EXTENSION_PROTOCOL, rules: currentRules() }); return { ...r, rules: currentRules() }; });
  h('open:extensionDir', () => shell.openPath(extensionDir()));
  h('open:url', (u) => { if (/^https?:\/\//.test(u)) shell.openExternal(u); });
  h('clipboard', (text) => clipboard.writeText(String(text)));

  h('update:check', () => updater.check(true));
  h('update:install', () => updater.installNow());
  h('update:state', () => updater.state);
}

// ---------- 시작 ----------
app.whenReady().then(async () => {
  db = new Database(USER());
  try {
    await db.open();
  } catch (e) {
    dialog.showErrorBox('데이터베이스 오류', e.message);
    app.exit(1);
    return;
  }
  studio = new Studio(db, { appVersion: app.getVersion() });
  rules = new RulesManager(USER(), app.getVersion());
  server = new LocalServer(studio, {
    overlayDir: path.join(__dirname, '..', 'overlay'), assetsDir: ASSETS(), onExtensionMessage, onExtensionStatus,
  });
  studio.on('overlay', (m) => { server.broadcast(m); send('overlayEvent', m); });
  studio.on('state', () => { server.broadcast({ channel: 'state', data: studio.overlayState() }); send('settings', studio.settings); });
  studio.on('status', pushStatus);
  studio.engine.on('processed', (e) => send('event', studio.engine.log[0]));
  studio.engine.on('moduleError', (err) => send('moduleError', err));

  ipc();
  createWindow();

  try {
    await server.start(studio.settings.port);
  } catch (e) {
    studio.status.lastError = e.message;
  }
  setInterval(() => server.heartbeat(), 15000);
  // 채팅 수집 중단 감지
  setInterval(() => {
    const s = studio.status;
    if (s.broadcast === 'connected' && s.lastChatAt && Date.now() - s.lastChatAt > 5 * 60000 && s.chatCollecting) {
      s.chatCollecting = false;
      s.lastError = '5분 동안 새 채팅이 없습니다. 방송 페이지가 열려 있는지 확인하세요.';
      pushStatus();
    }
  }, 30000);

  rules.refresh(studio.settings.collector.rulesUrl).then(pushStatus);
  setInterval(() => rules.refresh(studio.settings.collector.rulesUrl), 6 * 3600 * 1000);

  updater = setupUpdater({
    send, isBroadcasting: () => studio.status.broadcast === 'connected', getSettings: () => studio.settings.updates,
    userData: USER(), version: app.getVersion(), beforeInstall: () => { studio.endSession(); db.flush(); },
  });
});

app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.on('window-all-closed', () => app.quit());
app.on('before-quit', () => {
  try { studio && studio.endSession(); } catch { /* 무시 */ }
  try { server && server.stop(); } catch { /* 무시 */ }
  try { db && db.db && db.close(); } catch { /* 무시 */ }
});
