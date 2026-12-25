// 개발용: 채팅·입장·부스트가 고른 쪽에 붙어서 그쪽에서 나오는지 실제 오버레이 화면으로 점검한다.
// 사용: xvfb-run electron tests/side-e2e.js <출력폴더>
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const out = process.argv[process.argv.length - 1];
fs.mkdirSync(out, { recursive: true });
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'zls-side-')));
app.disableHardwareAcceleration();
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let bad = 0;
const check = (n, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', n, more); };
(async () => {
  const first = new Promise((r) => app.once('browser-window-created', (_e, w) => r(w)));
  require('../electron/main.js');
  const win = await first;
  win.webContents.on('console-message', (_e, l, m) => { if (l >= 2) console.log('[renderer]', m); });
  await new Promise((r) => win.webContents.once('did-finish-load', r));
  await wait(1500);
  const js = (s) => win.webContents.executeJavaScript(s);
  const call = (...a) => js(`window.zls.call(${a.map((x) => JSON.stringify(x)).join(',')})`);
  const shot = async (w, n) => fs.writeFileSync(path.join(out, n), (await w.webContents.capturePage()).toPNG());
  const port = (await call('init')).port;
  await call('settings:patch', { testMode: true, design: { entry: { seconds: 20 }, boost: { seconds: 20 } } });
  const open = async (p, w, h) => { const o = new BrowserWindow({ width: w, height: h, useContentSize: true, frame: false, backgroundColor: '#5b6b8c' }); await o.loadURL(`http://127.0.0.1:${port}/overlay/${p}`); await wait(700); return o; };
  // 요소가 상자의 어느 쪽에 붙었는지, 애니메이션 첫 순간에 어느 쪽으로 밀려 있는지
  const where = (o, sel, boxSel) => o.webContents.executeJavaScript(`(() => { const e = document.querySelector('${sel}'); if (!e) return 'none'; const t = (${JSON.stringify(sel)}.includes('msg') ? e.querySelector('.body') : e).getBoundingClientRect(), b = e.closest('${boxSel}').getBoundingClientRect(); const a = e.getAnimations()[0]; let from = 'none'; if (a) { a.pause(); a.currentTime = 0; const x = new DOMMatrix(getComputedStyle(e).transform).e; from = x < 0 ? 'left' : x > 0 ? 'right' : 'none'; a.finish(); } const l = t.left - b.left, r = b.right - t.right; return (Math.abs(l - r) < 4 ? 'center' : l < r ? 'left' : 'right') + '/' + from; })()`);
  const run = async (o, kind, sel, box) => { await call('test:run', kind); let r = 'none'; for (let i = 0; i < 60 && r === 'none'; i++) { await wait(30); r = await where(o, sel, box); } return r; };
  const chat = await open('chat', 620, 420), entry = await open('entry', 700, 300);
  check('채팅 기본: 왼쪽', (await run(chat, 'chat', '.msg', '.chat')) === 'left/left');
  check('입장 기본: 왼쪽', (await run(entry, 'vipJoin', '.entry', '.entry-list')) === 'left/left');
  await call('settings:patch', { design: { chat: { side: 'right' }, entry: { side: 'right' } } });
  await wait(500);
  check('채팅 오른쪽', (await run(chat, 'chat', '.msg', '.chat')) === 'right/right');
  await call('test:run', 'vipChat'); await call('test:run', 'managerChat'); await wait(600);
  await shot(chat, '채팅-오른쪽.png');
  check('입장 오른쪽', (await run(entry, 'vipJoin', '.entry', '.entry-list')) === 'right/right');
  check('부스트는 입장 알림을 따라 오른쪽', (await run(entry, 'boost', '.entry.role-boost', '.entry-list')) === 'right/right');
  await call('settings:patch', { design: { boost: { side: 'left' } } });
  await wait(500);
  check('부스트만 왼쪽으로', (await run(entry, 'boost', '.entry.role-boost', '.entry-list')) === 'left/left');
  await call('test:run', 'vipJoin'); await wait(600);
  await shot(entry, '입장-부스트.png');
  chat.destroy(); entry.destroy();
  const boost = await open('boost', 700, 220);
  for (const [side, want] of [['', 'center'], ['left', 'left/left'], ['right', 'right/right']]) {
    await call('settings:patch', { design: { boost: { showIn: 'own', side } } });
    await wait(400);
    const r = await run(boost, 'boost', '.alert.bs', '.alerts');
    check(`부스트 전용 영역 ${side || '가운데'}`, side ? r === want : r.startsWith(want), r);
  }
  boost.destroy();
  await call('settings:patch', { design: { boost: { showIn: 'entry', side: '' } } });
  // 화면에서 버튼으로 상자까지 옮기기
  const menu = async (cat, item) => { await js(`(() => { const b = [...document.querySelectorAll('nav .cat')].find(b => b.textContent.includes('${cat}')); if (b.getAttribute('aria-expanded') === 'false') b.click(); })()`); await wait(150); await js(`[...document.querySelectorAll('.navsub button')].find(b => b.textContent.includes('${item}')).click()`); await wait(700); };
  const move = () => js(`[...document.querySelectorAll('.warnbox button')].find(b => b.textContent.includes('상자를')).click()`);
  await menu('꾸미기', '입장 알림'); await shot(win, '입장-설정.png'); await move(); await wait(500);
  check('옮기면 안내가 사라짐', !(await js(`document.body.innerText.includes('상자를 오른쪽으로')`)));
  await menu('꾸미기', '실시간 채팅'); await move(); await wait(500);
  await menu('꾸미기', '부스트'); await shot(win, '부스트-설정.png');
  const all = await open('all', 540, 960);
  for (const k of ['chat', 'vipChat', 'managerChat', 'vipJoin', 'boost', 'ranking']) await call('test:run', k);
  await wait(1200);
  await shot(all, '통합-오른쪽.png');
  console.log(bad ? `실패 ${bad}개` : '모두 통과');
  app.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); app.exit(1); });
