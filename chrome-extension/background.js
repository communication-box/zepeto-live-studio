// 백그라운드: 내 PC의 Ctrl+S Live Supporter(127.0.0.1)와 WebSocket 연결을 유지하고
// 제페토 탭의 content script와 메시지를 중계한다. 외부 서버로는 아무것도 보내지 않는다.
const PROTOCOL = 1;
let ws = null;
let port = 17890;
let rules = null;
let attached = false;
let activeTabId = null;
let retry = 0;

chrome.storage.local.get({ port: 17890 }, (v) => { port = v.port; connect(); });
chrome.storage.onChanged.addListener((c) => { if (c.port) { port = c.port.newValue; try { ws && ws.close(); } catch (e) { /* 무시 */ } } });

function sendApp(msg) {
  if (ws && ws.readyState === 1) ws.send(JSON.stringify(msg));
}

function connect() {
  try { ws = new WebSocket(`ws://127.0.0.1:${port}/ext`); } catch (e) { return schedule(); }
  ws.onopen = () => {
    retry = 0;
    sendApp({ type: 'hello', version: chrome.runtime.getManifest().version, protocol: PROTOCOL });
    requestPage();
  };
  ws.onmessage = (ev) => {
    let m;
    try { m = JSON.parse(ev.data); } catch (e) { return; }
    if (m.type === 'rules') { rules = m.rules; toTab({ type: 'rules', rules }); }
    if (m.type === 'attach') { rules = m.rules || rules; attached = true; toTab({ type: 'attach', rules }, true); }
    if (m.type === 'detach') { attached = false; toTab({ type: 'detach' }); sendApp({ type: 'detached' }); }
    if (m.type === 'pick') toTab({ type: 'pick', field: m.field }, true);
  };
  ws.onclose = () => { ws = null; schedule(); };
  ws.onerror = () => {};
}

function schedule() {
  // 프로그램이 꺼져 있으면 점점 간격을 늘려 재시도 (최대 5초)
  setTimeout(connect, Math.min(5000, 1000 + 500 * retry++));
}

// 제페토 탭 찾기 (마지막으로 상태를 보고한 탭 → 활성 탭)
async function findTab() {
  if (activeTabId != null) {
    try { await chrome.tabs.get(activeTabId); return activeTabId; } catch (e) { activeTabId = null; }
  }
  const tabs = await chrome.tabs.query({ url: '*://*.zepeto.me/*' });
  const t = tabs.find((x) => x.active) || tabs[0];
  return t ? t.id : null;
}

async function toTab(msg, reportFailure) {
  const id = await findTab();
  if (id == null) {
    if (reportFailure) sendApp({ type: msg.type === 'attach' ? 'attached' : 'error', ok: false, reason: '열려 있는 제페토 탭을 찾지 못했습니다. Chrome에서 제페토 라이브 방송 페이지를 열어 주세요.', message: '열려 있는 제페토 탭이 없습니다' });
    return;
  }
  chrome.tabs.sendMessage(id, msg).catch(() => {
    if (reportFailure) sendApp({ type: 'error', message: '제페토 탭과 통신하지 못했습니다. 탭을 새로고침한 뒤 다시 시도하세요.' });
  });
}

async function requestPage() {
  const id = await findTab();
  if (id != null) chrome.tabs.sendMessage(id, { type: 'status?' }).catch(() => {});
  else sendApp({ type: 'page', url: '', title: '', liveDetected: false });
}

chrome.runtime.onMessage.addListener((m, sender, reply) => {
  if (m.type === 'popup?') {
    reply({ connected: Boolean(ws && ws.readyState === 1), attached, port });
    return;
  }
  if (!sender.tab) return;
  if (m.type === 'page') {
    if (m.liveDetected || activeTabId == null) activeTabId = sender.tab.id;
    sendApp(m);
    if (rules) chrome.tabs.sendMessage(sender.tab.id, { type: 'rules', rules }).catch(() => {});
    if (attached && m.liveDetected && !m.attached) chrome.tabs.sendMessage(sender.tab.id, { type: 'attach', rules }).catch(() => {}); // 새로고침 후 자동 재연결
  }
  if (['event', 'attached', 'pickResult', 'error'].includes(m.type)) sendApp(m);
});

chrome.tabs.onRemoved.addListener((id) => { if (id === activeTabId) { activeTabId = null; sendApp({ type: 'page', url: '', title: '', liveDetected: false }); } });
