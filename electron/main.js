// Electron 메인 프로세스
const { app, BrowserWindow, ipcMain, dialog, shell, clipboard, session, safeStorage } = require('electron');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { Database } = require('./db');
const { Studio } = require('./studio');
const { LocalServer } = require('./server');
const { RulesManager } = require('./rules');
const { fetchCatalog, DEFAULT_GIFTS } = require('./gift-catalog');
const { setupUpdater } = require('./updater');
const zepetoChat = require('./zepeto-chat');
const { moveToSide } = require('./layout-side');
const { QUIET_FIRST, QUIET_CHAT, clearQuietNotice } = require('./notices');
const { setupTranslate } = require('./translate/setup');
const { DEFAULT_SETTINGS, MODULES, THEMES, VERTICAL_LAYOUT, toVerticalLayout, VIP_FX } = require('./defaults');

const EXTENSION_PROTOCOL = 1; // 확장 프로그램과의 통신 규약 버전

// 프로그램 이름이 바뀌어도(0.2.1: ZEPETO LIVE STUDIO → Ctrl+S Live Supporter) 기존 데이터 폴더를 계속 사용
if (path.basename(app.getPath('userData')) === 'Ctrl+S Live Supporter') {
  app.setPath('userData', path.join(app.getPath('appData'), 'ZEPETO LIVE STUDIO'));
}

if (!app.requestSingleInstanceLock()) app.quit();

let win = null;
let studio, server, rules, db, updater;
let translate = null; // 실시간 번역 모듈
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
        if (r.ok) clearQuietNotice(s);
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
// 확장 프로그램 없이, 프로그램이 직접 연 창에서 채팅·후원·부스트·팔로우를 읽는다.
// 읽기에는 로그인이 필요 없고, 자동 채팅을 쓸 때만 이 창에서 스트리머 계정으로 로그인한다.
let zw = null;
// 제페토 창 크기 (화면 안쪽 기준). 폭 1200 이상이어야 채팅 입력창이 있는 넓은 화면이 나온다 (2026-12 실측). 1366×768 노트북 화면에도 들어가는 크기.
const ZW_SIZE = { width: 1240, height: 680 };
// 제페토 로그인에 쓰이는 외부 로그인 화면 (이 창 안에서 열어야 로그인이 이어진다)
const AUTH_HOST = /^https:\/\/(accounts\.google\.com|appleid\.apple\.com|(kauth|accounts)\.kakao\.com|nid\.naver\.com|access\.line\.me|(www|m)\.facebook\.com|(api\.)?(twitter|x)\.com)\//;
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
    if (clearQuietNotice(studio.status)) pushStatus(); // 사용자가 창을 확인했으므로 안내를 지운다
    return { ok: true, reopened: true };
  }
  const start = currentRules().liveStartUrl || studio.settings.collector.liveUrl || 'https://web.zepeto.me/ko/live';
  zw = new BrowserWindow({
    // 크기 고정: 제페토 웹은 페이지를 열 때 폭이 1200px보다 좁으면 채팅 입력창이 없는 좁은 화면으로 바뀐다.
    // 창을 줄이거나 확대(Ctrl +)하면 자동 채팅이 입력창을 못 찾으므로 크기와 배율을 바꾸지 못하게 한다.
    width: ZW_SIZE.width, height: ZW_SIZE.height, useContentSize: true,
    resizable: false, maximizable: false, fullscreenable: false,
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
    // 로그인 창(구글·애플·카카오 등)은 같은 저장 공간을 쓰는 작은 창으로 연다
    if (AUTH_HOST.test(url)) return { action: 'allow', overrideBrowserWindowOptions: { parent: zw, width: 520, height: 720, autoHideMenuBar: true, title: '제페토 로그인' } };
    if (/^https:\/\/([\w-]+\.)*zepeto\.me\//.test(url)) { zw.loadURL(url).catch(() => {}); return { action: 'deny' }; }
    if (/^https?:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  zw.webContents.on('will-navigate', (e, url) => {
    if (!/^https:\/\/([\w-]+\.)*zepeto\.me\//.test(url) && !/^https:\/\/([\w-]+\.)*(naver|zepeto)\.(com|io|me)\//.test(url) && !/^https:\/\/z3p\.me\//.test(url) && !AUTH_HOST.test(url)) { e.preventDefault(); shell.openExternal(url); }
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
    clearQuietNotice(studio.status);
    if (studio.status.broadcast !== 'idle' && !studio.status.chrome) {
      studio.status.broadcast = 'idle';
      studio.status.chatCollecting = false;
      studio.endSession();
    }
    pushStatus();
  });
  // 페이지 확대·축소 막기 (Ctrl +/-/0, Ctrl+휠, 터치패드 확대). 확대하면 페이지 폭이 좁아져 입력창이 사라진다.
  zw.webContents.on('before-input-event', (e, input) => {
    if ((input.control || input.meta) && ['+', '=', '-', '_', '0'].includes(input.key)) e.preventDefault();
  });
  zw.webContents.on('zoom-changed', () => zw.webContents.setZoomLevel(0));
  zw.webContents.setVisualZoomLevelLimits(1, 1).catch(() => {});
  // 일반 Chrome과 같은 브라우저 정보로 접속 (프로그램 이름은 붙이지 않음)
  zw.webContents.setUserAgent(zw.webContents.getUserAgent().replace(/\s(zepeto-live-studio|Electron)\/\S+/gi, ''));
  zw.webContents.on('did-finish-load', () => {
    zw.webContents.setZoomLevel(0); // 예전 버전에서 확대해 둔 배율이 남아 있을 수 있다
    if (/제페토 페이지를 열지 못했습니다|비정상 종료/.test(studio.status.lastError)) { studio.status.lastError = ''; pushStatus(); }
  });
  zw.loadURL(start).catch(() => {});
  studio.status.zepetoWindow = true;
  studio.status.lastError = '';
  pushStatus();
  return { ok: true };
}

// 방송 링크·번호 → 열 주소.
// 로그인한 계정으로는 제페토 목록에 내 방송이 나오지 않으므로, 앱의 공유 링크(https://z3p.me/XXXX)도 받는다.
function castUrl(input) {
  const s = String(input || '').trim();
  const short = s.match(/(?:https?:\/\/)?z3p\.me\/([A-Za-z0-9_-]{3,32})/i);
  if (short) return `https://z3p.me/${short[1]}`; // 제페토가 /ko/live/번호로 넘겨준다
  const m = s.match(/(?:live\/)?(\d{5,})/);
  return m ? `https://web.zepeto.me/ko/live/${m[1]}` : '';
}

// ---------- 자동 채팅 (스트리머 계정으로 제페토 채팅 보내기) ----------
function setAutoChatStatus(patch) {
  studio.status.autoChat = { ...studio.status.autoChat, ...patch };
  pushStatus();
}

async function sendZepetoChat(text) {
  if (!zw || zw.isDestroyed()) return { ok: false, reason: '제페토 창이 열려 있지 않습니다', fatal: true };
  try {
    const r = await zepetoChat.sendChat(zw.webContents, zepetoRules(), text);
    if (r.ok) setAutoChatStatus({ checked: true, loggedIn: true, inputFound: true, reason: '' });
    else if (r.fatal) setAutoChatStatus({ checked: true, loggedIn: /로그인/.test(r.reason) ? false : studio.status.autoChat.loggedIn, inputFound: /입력창/.test(r.reason) ? false : studio.status.autoChat.inputFound, reason: r.reason });
    return r;
  } catch (e) {
    return { ok: false, reason: `채팅을 보내지 못했습니다 (${e.message})` };
  }
}

// 외국어 댓글 답변: 사용자가 보내기를 눌렀을 때 한 줄을 보낸다
async function sendReply(text, nickname) {
  let r = await sendZepetoChat(text);
  if (!r.ok && /이미 다른 글자/.test(r.reason)) { await new Promise((ok) => setTimeout(ok, 1200)); r = await sendZepetoChat(text); } // 자동 채팅이 보내는 중이었을 수 있다
  studio.autoChat.record({ text, type: 'REPLY', nickname, status: r.ok ? 'sent' : 'failed', reason: r.reason });
  return r;
}

async function checkAutoChat() {
  if (!zw || zw.isDestroyed()) {
    setAutoChatStatus({ checked: true, loggedIn: null, inputFound: null, reason: '제페토 창이 열려 있지 않습니다. 방송 연결에서 제페토 창을 여세요.' });
    return studio.status.autoChat;
  }
  const p = await zepetoChat.probe(zw.webContents, zepetoRules()).catch((e) => ({ error: e.message }));
  let reason = '';
  if (p.error) reason = `확인하지 못했습니다 (${p.error})`;
  else if (!studio.status.liveDetected) reason = '제페토 창에서 내 방송 화면을 열어 주세요.';
  else if (p.loggedIn === false) reason = '제페토에 로그인되어 있지 않습니다. 제페토 창에서 스트리머 계정으로 로그인하세요.';
  else if (!p.inputFound) reason = '채팅 입력창을 찾지 못했습니다. 로그인 후 방송 화면을 새로고침해 보세요.';
  else if (p.disabled) reason = '채팅 입력창이 잠겨 있습니다.';
  setAutoChatStatus({ checked: true, loggedIn: p.loggedIn ?? null, inputFound: p.inputFound ?? null, placeholder: p.placeholder || '', reason });
  if (!reason) studio.autoChat.resume();
  return studio.status.autoChat;
}

function onZepetoStatus(s) {
  const st = studio.status;
  if (s.type === 'catalog') { studio.mergeGiftCatalog(s.items); return; }
  if (s.type === 'page' || s.type === 'left' || s.type === 'attached') clearQuietNotice(st);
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
    if (s.type === 'attached') {
      zwLastIndex = -1; zwLastChange = Date.now();
      if (studio.settings.autoChat?.enabled) setTimeout(() => checkAutoChat().catch(() => {}), 2000); // 자동 채팅을 쓸 수 있는지 미리 확인
    }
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
          studio.status.lastError = QUIET_FIRST;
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
  if (r.ok) clearQuietNotice(st);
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
  win.on('closed', () => { translate?.close(); if (zw && !zw.isDestroyed()) zw.destroy(); });
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
}

// ---------- IPC ----------
function ipc() {
  const h = (name, fn) => ipcMain.handle(name, async (_e, ...args) => {
    try { return { ok: true, data: await fn(...args) }; } catch (e) { return { ok: false, error: e.message }; }
  });
  h('init', () => ({
    version: app.getVersion(), modules: MODULES, verticalLayout: VERTICAL_LAYOUT, vipFx: VIP_FX, themes: Object.fromEntries(Object.entries(THEMES).map(([k, v]) => [k, v.name])),
    themeInfo: Object.fromEntries(Object.entries(THEMES).map(([k, v]) => [k, { group: v.group || 'mood', swatch: [v.bg, v.accent, v.nick] }])),
    luckyDropDefaults: DEFAULT_SETTINGS.luckyDrop,
    settings: studio.settings, port: studio.settings.port, extensionDir: extensionDir(), userData: USER(), rules: currentRules(),
  }));
  h('layout:toVertical', (layout, w, hgt) => toVerticalLayout(layout, w, hgt));
  h('layout:toSide', (module, side) => { const r = moveToSide(studio.settings.layout, module, side === 'right' ? 'right' : 'left'); if (r.moved.length) studio.saveSetting('layout', r.layout); return { settings: studio.settings, moved: r.moved, overlap: r.overlap }; });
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

  h('status:dismiss', () => { studio.status.lastError = ''; pushStatus(); return true; });
  h('lucky:start', () => studio.startLuckyDrop());
  h('lucky:adjust', (sec) => studio.luckyDrop.adjust(sec));
  h('lucky:stop', () => studio.luckyDrop.stop());
  h('zepeto:open', () => openZepetoWindow());
  h('autochat:check', () => checkAutoChat());
  h('autochat:log', () => studio.autoChat.log);
  h('autochat:send', async (text) => {
    // 화면에서 직접 보내 보는 시험 전송 (스트리머가 입력한 문구)
    text = String(text || '').trim().slice(0, 100);
    if (!text) throw new Error('보낼 문구를 입력하세요');
    const r = await sendZepetoChat(text);
    studio.autoChat.record({ text, type: 'MANUAL', nickname: '', status: r.ok ? 'sent' : 'failed', reason: r.reason });
    if (!r.ok) throw new Error(r.reason);
    studio.autoChat.resume();
    return true;
  });
  h('autochat:logout', async () => {
    await session.fromPartition('persist:zepeto').clearStorageData();
    if (zw && !zw.isDestroyed()) zw.webContents.reload();
    setAutoChatStatus({ checked: false, loggedIn: null, inputFound: null, reason: '' });
    return true;
  });
  h('zepeto:close', () => { if (zw && !zw.isDestroyed()) zw.close(); return true; });
  h('zepeto:openLast', () => {
    const id = studio.settings.collector.lastCastId;
    if (!id) throw new Error('이전에 연결한 방송이 없습니다');
    openZepetoWindow();
    zw.loadURL(`https://web.zepeto.me/ko/live/${encodeURIComponent(id)}`).catch(() => {});
    return true;
  });
  h('zepeto:openCast', (input) => {
    const url = castUrl(input);
    if (!url) throw new Error('방송 링크나 방송 번호를 확인하세요');
    openZepetoWindow();
    zw.loadURL(url).catch(() => {});
    return true;
  });
  // 복사해 둔 제페토 방송 링크 (방송 연결 화면에서 "복사한 링크로 열기"에 사용)
  h('zepeto:clipboardLink', () => {
    const text = String(clipboard.readText() || '').trim().slice(0, 300);
    return /z3p\.me\/|zepeto\.me\/\S*live\/\d/i.test(text) ? castUrl(text) : '';
  });
  h('gifts:setValue', (name, value) => {
    const v = { ...studio.settings.giftValues };
    if (value === null || value === '' || !Number.isFinite(Number(value))) delete v[name]; else v[name] = Math.max(0, Math.floor(Number(value)));
    studio.saveSetting('giftValues', v);
    return v;
  });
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

  translate?.registerIpc(h);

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
  // 번역 모듈에 문제가 있어도 프로그램은 그대로 시작한다
  try {
    translate = setupTranslate({ db, userData: USER(), overlayDir: path.join(__dirname, '..', 'overlay'), safeStorage, send, sendChat: sendReply, focus: () => { if (win && !win.isDestroyed()) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); win.flashFrame(true); win.once('focus', () => win.flashFrame(false)); } } });
    translate.watchChat(studio);
  } catch (e) { console.error('번역 모듈을 시작하지 못했습니다', e); }
  server = new LocalServer(studio, {
    overlayDir: path.join(__dirname, '..', 'overlay'), fontsDir: path.join(__dirname, '..', 'dist', 'fonts'), assetsDir: ASSETS(), onExtensionMessage, onExtensionStatus, subtitles: translate?.service.subs,
  });
  studio.on('overlay', (m) => { server.broadcast(m); send('overlayEvent', m); });
  studio.on('state', () => { server.broadcast({ channel: 'state', data: studio.overlayState() }); send('settings', studio.settings); });
  studio.on('status', pushStatus);
  studio.engine.on('processed', (e) => send('event', studio.engine.log[0]));
  studio.engine.on('moduleError', (err) => send('moduleError', err));
  studio.engine.on('notice', (msg) => send('notice', msg));
  studio.autoChat.sender = sendZepetoChat;
  studio.autoChat.startClock();
  studio.autoChat.on('log', (item) => send('autoChat', item));

  ipc();
  createWindow();

  try {
    await server.start(studio.settings.port);
  } catch (e) {
    studio.status.lastError = e.message;
  }
  setInterval(() => server.heartbeat(), 15000);
  try { translate?.service.init(); } catch (e) { console.error('번역을 시작하지 못했습니다', e); }
  // 채팅 수집 중단 감지
  setInterval(() => {
    const s = studio.status;
    if (s.broadcast === 'connected' && s.lastChatAt && Date.now() - s.lastChatAt > 5 * 60000 && s.chatCollecting) {
      s.chatCollecting = false;
      s.lastError = QUIET_CHAT;
      pushStatus();
    }
  }, 30000);

  const refreshRules = () => rules.refresh(studio.settings.collector.rulesUrl).then((r) => {
    if (r.updated && zw && !zw.isDestroyed()) zw.webContents.send('zw:rules', zepetoRules());
    pushStatus();
  });
  refreshRules();
  setInterval(refreshRules, 3 * 3600 * 1000);

  // 선물 사진·젬 값 미리 준비: 처음에는 프로그램에 든 목록, 이어서 제페토의 최신 목록 (실패하면 가지고 있던 목록을 그대로 쓴다)
  if (!studio.settings.knownGifts.some((g) => Number.isFinite(g.price))) studio.mergeGiftCatalog(DEFAULT_GIFTS);
  const refreshGifts = () => fetchCatalog().then((items) => studio.mergeGiftCatalog(items)).catch((e) => console.error('선물 목록을 받지 못했습니다', e.message));
  refreshGifts();
  setInterval(refreshGifts, 3 * 3600 * 1000);

  updater = setupUpdater({
    send, isBroadcasting: () => studio.status.broadcast === 'connected', getSettings: () => studio.settings.updates,
    userData: USER(), version: app.getVersion(), beforeInstall: () => { studio.endSession(); db.flush(); },
  });
});

app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.on('window-all-closed', () => app.quit());
app.on('before-quit', () => {
  try { studio && studio.endSession(); } catch { /* 무시 */ }
  try { translate && translate.close(); } catch { /* 무시 */ }
  try { server && server.stop(); } catch { /* 무시 */ }
  try { db && db.db && db.close(); } catch { /* 무시 */ }
});
