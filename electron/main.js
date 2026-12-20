// Electron 메인 프로세스
const { app, BrowserWindow, ipcMain, dialog, shell, clipboard, session } = require('electron');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { Database } = require('./db');
const { Studio } = require('./studio');
const { LocalServer } = require('./server');
const { RulesManager } = require('./rules');
const { setupUpdater } = require('./updater');
const { MODULES, THEMES, VERTICAL_LAYOUT, toVerticalLayout, VIP_FX } = require('./defaults');

const EXTENSION_PROTOCOL = 1; // 확장 프로그램과의 통신 규약 버전

// 프로그램 이름이 바뀌어도(0.2.1: ZEPETO LIVE STUDIO → Ctrl+S Live Supporter) 기존 데이터 폴더를 계속 사용
if (path.basename(app.getPath('userData')) === 'Ctrl+S Live Supporter') {
  app.setPath('userData', path.join(app.getPath('appData'), 'ZEPETO LIVE STUDIO'));
}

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

// ---------- 프로그램 안의 제페토 라이브 창 ----------
// 확장 프로그램 없이, 프로그램이 직접 연 창에서 채팅·후원·부스트·팔로우를 읽는다. 로그인은 필요 없다.
let zw = null;
let zwFirstEventTimer = null;
// 제페토 웹 채팅은 오래 켜 두면 갱신이 멈추는 경우가 있어(2026-12-18 확인), 일정 시간 새 줄이 없으면 창을 새로고침한다
const ZW_STALL_MS = 3 * 60 * 1000;
let zwLastIndex = -1;
let zwLastChange = Date.now();

function zepetoRules() {
  const r = currentRules();
  return r.zepetoWeb || null;
}

function openZepetoWindow() {
  if (zw && !zw.isDestroyed()) {
    if (zw.isMinimized()) zw.restore();
    zw.show();
    zw.focus();
    return { ok: true, reopened: true };
  }
  const start = currentRules().liveStartUrl || studio.settings.collector.liveUrl || 'https://web.zepeto.me/ko/live';
  zw = new BrowserWindow({
    width: 1100, height: 820, minWidth: 420, minHeight: 500,
    title: '제페토 라이브 - Ctrl+S Live Supporter',
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'zepeto-preload.js'),
      contextIsolation: true, nodeIntegration: false, sandbox: false,
      partition: 'persist:zepeto', // 프로그램 본체와 분리된 저장 공간
      backgroundThrottling: false, // 창을 내리거나 가려도 수집이 멈추지 않도록
    },
  });
  // 제페토 사이트 밖으로 나가는 링크는 기본 브라우저로 연다
  zw.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\/([\w-]+\.)*zepeto\.me\//.test(url)) { zw.loadURL(url).catch(() => {}); return { action: 'deny' }; }
    if (/^https?:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  zw.webContents.on('will-navigate', (e, url) => {
    if (!/^https:\/\/([\w-]+\.)*zepeto\.me\//.test(url) && !/^https:\/\/([\w-]+\.)*(naver|zepeto)\.(com|io|me)\//.test(url)) { e.preventDefault(); shell.openExternal(url); }
  });
  zw.webContents.on('did-fail-load', (_e, code, desc, url, isMain) => {
    if (!isMain || code === -3) return;
    studio.status.lastError = `제페토 페이지를 열지 못했습니다 (${desc}). 인터넷 연결을 확인하세요. 10초 뒤 다시 시도합니다.`;
    pushStatus();
    setTimeout(() => { if (zw && !zw.isDestroyed()) zw.loadURL(url).catch(() => {}); }, 10000);
  });
  zw.webContents.on('render-process-gone', () => {
    studio.status.lastError = '제페토 창이 비정상 종료되어 다시 엽니다.';
    pushStatus();
    setTimeout(() => { if (zw && !zw.isDestroyed()) zw.webContents.reload(); }, 2000);
  });
  zw.on('closed', () => {
    zw = null;
    studio.status.zepetoWindow = false;
    studio.status.liveDetected = false;
    if (studio.status.broadcast !== 'idle' && !studio.status.chrome) {
      studio.status.broadcast = 'idle';
      studio.status.chatCollecting = false;
      studio.endSession();
    }
    pushStatus();
  });
  // 일반 Chrome과 같은 브라우저 정보로 접속 (프로그램 이름은 붙이지 않음)
  zw.webContents.setUserAgent(zw.webContents.getUserAgent().replace(/\s(zepeto-live-studio|Electron)\/\S+/gi, ''));
  zw.webContents.on('did-finish-load', () => {
    if (/제페토 페이지를 열지 못했습니다|비정상 종료/.test(studio.status.lastError)) { studio.status.lastError = ''; pushStatus(); }
  });
  zw.loadURL(start).catch(() => {});
  studio.status.zepetoWindow = true;
  studio.status.lastError = '';
  pushStatus();
  return { ok: true };
}

function onZepetoStatus(s) {
  const st = studio.status;
  if (s.type === 'catalog') { studio.mergeGiftCatalog(s.items); return; }
  if (s.type === 'page') {
    st.liveDetected = false;
    st.pageUrl = String(s.url || '').slice(0, 300);
    if (st.broadcast !== 'idle') { st.broadcast = 'idle'; st.chatCollecting = false; studio.endSession(); }
  } else if (s.type === 'waiting' || s.type === 'attached') {
    const changed = st.castId !== s.castId;
    st.liveDetected = true;
    st.castId = String(s.castId || '');
    st.pageTitle = String(s.title || '').replace(/\s*-\s*ZEPETO Live\s*$/i, '').slice(0, 200);
    st.pageUrl = `https://web.zepeto.me/live/${st.castId}`;
    if (changed && studio.sessionId) studio.endSession(); // 다른 방송으로 옮긴 경우 이전 기록 종료
    if (s.type === 'attached') { zwLastIndex = -1; zwLastChange = Date.now(); }
    if (s.type === 'attached' && st.broadcast !== 'connected') {
      st.broadcast = 'verifying';
      st.chatCollecting = false;
      st.lastError = '';
      st.eventsCollecting = { donation: null, join: null, boost: null, follow: null }; // 입장은 채팅 목록 아래 배너에서 수집
      const streamer = st.pageTitle.split(' - ')[0] || '';
      studio.saveSetting('collector', { ...studio.settings.collector, lastCastId: st.castId, lastStreamer: streamer });
      clearTimeout(zwFirstEventTimer);
      zwFirstEventTimer = setTimeout(() => {
        if (studio.status.broadcast === 'verifying') {
          studio.status.lastError = '방송에 연결했지만 1분 동안 새 채팅이나 이벤트가 없습니다. 방송이 진행 중인지 확인하세요.';
          pushStatus();
        }
      }, 60000);
    }
  } else if (s.type === 'heartbeat') {
    if (s.maxIndex !== zwLastIndex) { zwLastIndex = s.maxIndex; zwLastChange = Date.now(); }
    else if ((st.broadcast === 'connected' || st.broadcast === 'verifying') && Date.now() - zwLastChange > ZW_STALL_MS && zw && !zw.isDestroyed()) {
      zwLastChange = Date.now();
      zwLastIndex = -1;
      zw.webContents.reload();
      studio.engine.emit('notice', '채팅이 3분 동안 멈춰 있어 제페토 창을 새로고침했습니다.');
    }
    return;
  } else if (s.type === 'left') {
    st.liveDetected = false;
    if (st.broadcast !== 'idle') { st.broadcast = 'idle'; st.chatCollecting = false; studio.endSession(); }
  }
  pushStatus();
}

function onZepetoEvent(ev) {
  if (!ev || typeof ev !== 'object') return;
  const r = studio.engine.ingest({ ...ev, source: 'zepeto-web' });
  const st = studio.status;
  if (r.ok && st.broadcast === 'verifying') {
    st.broadcast = 'connected';
    st.lastError = '';
    studio.startSession();
  }
  if (r.ok && !studio.sessionId && st.broadcast === 'connected') studio.startSession();
  pushStatus();
}

ipcMain.handle('zw:rules', (e) => (zw && e.sender === zw.webContents ? zepetoRules() : null));
ipcMain.on('zw:event', (e, ev) => { if (zw && e.sender === zw.webContents) onZepetoEvent(ev); });
ipcMain.on('zw:status', (e, s) => { if (zw && e.sender === zw.webContents && s && typeof s === 'object') onZepetoStatus(s); });

// ---------- 창 ----------
function createWindow() {
  win = new BrowserWindow({
    width: 1400, height: 900, minWidth: 1100, minHeight: 700,
    title: 'Ctrl+S Live Supporter',
    backgroundColor: '#14121c',
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  win.setMenuBarVisibility(false);
  win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  win.on('closed', () => { if (zw && !zw.isDestroyed()) zw.destroy(); });
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
}

// ---------- IPC ----------
function ipc() {
  const h = (name, fn) => ipcMain.handle(name, async (_e, ...args) => {
    try { return { ok: true, data: await fn(...args) }; } catch (e) { return { ok: false, error: e.message }; }
  });
  h('init', () => ({
    version: app.getVersion(), modules: MODULES, verticalLayout: VERTICAL_LAYOUT, vipFx: VIP_FX, themes: Object.fromEntries(Object.entries(THEMES).map(([k, v]) => [k, v.name])),
    settings: studio.settings, port: studio.settings.port, extensionDir: extensionDir(), userData: USER(), rules: currentRules(),
  }));
  h('layout:toVertical', (layout, w, hgt) => toVerticalLayout(layout, w, hgt));
  h('settings:patch', (patch) => { studio.patchSettings(patch); return studio.settings; });
  h('design:resetModuleColors', (id) => { studio.resetModuleColors(id); return studio.settings; });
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
  h('vipfx:preview', (id) => studio.previewVipFx(id));
  h('viewers:delete', (keys) => studio.deleteViewers(keys));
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

  h('zepeto:open', () => openZepetoWindow());
  h('zepeto:close', () => { if (zw && !zw.isDestroyed()) zw.close(); return true; });
  h('zepeto:openLast', () => {
    const id = studio.settings.collector.lastCastId;
    if (!id) throw new Error('이전에 연결한 방송이 없습니다');
    openZepetoWindow();
    zw.loadURL(`https://web.zepeto.me/ko/live/${encodeURIComponent(id)}`).catch(() => {});
    return true;
  });
  h('zepeto:openCast', (input) => {
    const m = String(input || '').match(/(?:live\/)?(\d{5,})/);
    if (!m) throw new Error('방송 링크나 방송 번호를 확인하세요');
    openZepetoWindow();
    zw.loadURL(`https://web.zepeto.me/ko/live/${m[1]}`).catch(() => {});
    return true;
  });
  h('gifts:setValue', (name, value) => {
    const v = { ...studio.settings.giftValues };
    if (value === null || value === '' || !Number.isFinite(Number(value))) delete v[name]; else v[name] = Math.max(0, Math.floor(Number(value)));
    studio.saveSetting('giftValues', v);
    return v;
  });
  h('gifts:setEffect', (name, seconds) => studio.setGiftEffect(name, seconds));
  h('gifts:add', (name) => {
    name = String(name || '').trim();
    if (!name) throw new Error('아이템 이름을 입력하세요');
    if (!studio.settings.knownGifts.some((g) => g.name === name)) studio.saveSetting('knownGifts', [...studio.settings.knownGifts, { name, image: '', firstSeen: Date.now(), manual: true }]);
    return studio.settings.knownGifts;
  });
  h('connect:chrome', () => launchChrome(studio.settings.collector.liveUrl));
  h('connect:attach', () => attach());
  h('connect:detach', () => detach());
  h('connect:pick', (field) => {
    if (!server.sendToExtension({ type: 'pick', field })) throw new Error('Chrome 확장 프로그램이 연결되어 있지 않습니다');
  });
  h('rules:save', (overrides) => { studio.saveSetting('collectorRules', overrides); server.sendToExtension({ type: 'rules', protocol: EXTENSION_PROTOCOL, rules: currentRules() }); return currentRules(); });
  h('rules:refresh', async () => { const r = await rules.refresh(studio.settings.collector.rulesUrl); pushStatus(); if (zw && !zw.isDestroyed()) zw.webContents.send('zw:rules', zepetoRules()); server.sendToExtension({ type: 'rules', protocol: EXTENSION_PROTOCOL, rules: currentRules() }); return { ...r, rules: currentRules() }; });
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
    overlayDir: path.join(__dirname, '..', 'overlay'), fontsDir: path.join(__dirname, '..', 'dist', 'fonts'), assetsDir: ASSETS(), onExtensionMessage, onExtensionStatus,
  });
  studio.on('overlay', (m) => { server.broadcast(m); send('overlayEvent', m); });
  studio.on('state', () => { server.broadcast({ channel: 'state', data: studio.overlayState() }); send('settings', studio.settings); });
  studio.on('status', pushStatus);
  studio.engine.on('processed', (e) => send('event', studio.engine.log[0]));
  studio.engine.on('moduleError', (err) => send('moduleError', err));
  studio.engine.on('notice', (msg) => send('notice', msg));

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

  const refreshRules = () => rules.refresh(studio.settings.collector.rulesUrl).then((r) => {
    if (r.updated && zw && !zw.isDestroyed()) zw.webContents.send('zw:rules', zepetoRules());
    pushStatus();
  });
  refreshRules();
  setInterval(refreshRules, 3 * 3600 * 1000);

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
