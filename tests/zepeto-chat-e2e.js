// 개발용: 자동 채팅 전송(zepeto-chat.js)을 실제 Electron 창에서 점검한다.
// 제페토 웹은 React로 만들어져 있으므로, React 입력창(Enter 전송)과 버튼 전송, 로그인 전 화면을 흉내 낸 페이지를 쓴다.
// 사용: xvfb-run electron tests/zepeto-chat-e2e.js
const { app, BrowserWindow } = require('electron');
const http = require('http');
const fs = require('fs');
const path = require('path');
const { sendChat, probe } = require('../electron/zepeto-chat');
app.disableHardwareAcceleration();

const umd = (p) => fs.readFileSync(path.join(__dirname, '..', 'node_modules', p), 'utf8');
const PAGES = {
  // React 입력창: Enter(한글 조합 중이 아닐 때)로 전송
  '/react': `<!doctype html><body><div id="root"></div><script>${umd('react/umd/react.development.js')}</script><script>${umd('react-dom/umd/react-dom.development.js')}</script><script>
    const e = React.createElement;
    function App() {
      const [v, setV] = React.useState(''); const [list, setList] = React.useState([]);
      return e('div', null, e('ul', { id: 'list' }, list.map((m, i) => e('li', { key: i }, m))),
        e('textarea', { placeholder: '채팅 보내기', maxLength: 100, rows: 1, value: v, onChange: (ev) => setV(ev.target.value),
          onKeyDown: (ev) => { if (ev.key === 'Enter' && !ev.nativeEvent.isComposing) { ev.preventDefault(); if (v.trim()) { setList((l) => [...l, v]); setV(''); } } } }));
    }
    ReactDOM.createRoot(document.getElementById('root')).render(e(App));
  </script></body>`,
  // 버튼으로만 보내는 입력창
  '/button': `<!doctype html><body><input id="search" type="search" placeholder="검색"><ul id="list"></ul><div class="bar"><input type="text" placeholder="메시지 보내기"><button aria-label="전송" onclick="const i=document.querySelector('[placeholder=&quot;메시지 보내기&quot;]'); if(i.value){const li=document.createElement('li'); li.textContent=i.value; list.append(li); i.value='';}">↑</button></div></body>`,
  // 로그인 전: 입력창 대신 로그인 버튼
  '/login': `<!doctype html><body><header><button type="button"><div class="Header__Login">로그인</div></button></header><ul id="list"></ul><aside><div class="relative"><textarea placeholder="로그인 후 채팅이 가능합니다" maxlength="100"></textarea></div></aside></body>`,
};

app.whenReady().then(async () => {
  const srv = http.createServer((req, res) => { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(PAGES[req.url] || ''); }).listen(0, '127.0.0.1');
  await new Promise((r) => srv.once('listening', r));
  const base = `http://127.0.0.1:${srv.address().port}`;
  const results = {};
  // 창을 띄우지 않은(포커스 없는) 상태에서도 보내져야 한다
  const win = new BrowserWindow({ show: false, webPreferences: { contextIsolation: true, sandbox: false, backgroundThrottling: false } });
  const list = () => win.webContents.executeJavaScript(`[...document.querySelectorAll('#list li')].map((l) => l.textContent)`);
  for (const p of ['/react', '/button', '/login']) {
    await win.loadURL(base + p);
    await new Promise((r) => setTimeout(r, 300));
    const pr = await probe(win.webContents, {});
    const r1 = await sendChat(win.webContents, {}, '하늘님 어서오세요! 반가워요 😊');
    const r2 = await sendChat(win.webContents, {}, '별님 ZOY 마이크 3개 선물 감사합니다! 💝');
    results[p] = { probe: pr, r1, r2, list: await list() };
  }
  console.log(JSON.stringify(results, null, 1));
  const ok = results['/react'].list.length === 2 && results['/button'].list.length === 2 && results['/login'].r1.fatal && results['/login'].probe.loggedIn === false && results['/login'].list.length === 0 && results['/react'].probe.loggedIn === true;
  console.log(ok ? 'E2E OK' : 'E2E FAIL');
  app.exit(ok ? 0 : 1);
});
