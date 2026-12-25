// 개발용: 실제 Electron 앱을 띄워 각 화면을 캡처하고 기본 동작을 점검한다.
// 사용: xvfb-run electron tests/screenshot-main.js <출력폴더>
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');

const out = process.argv[process.argv.length - 1];
fs.mkdirSync(out, { recursive: true });
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'zls-shot-')));
app.disableHardwareAcceleration();
require('../electron/main.js');

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
app.on('browser-window-created', (_e, win) => {
  win.webContents.on('console-message', (_ev, level, msg) => { if (level >= 2) console.log('[renderer]', msg); });
  win.webContents.once('did-finish-load', async () => {
    await wait(1500);
    const js = (s) => win.webContents.executeJavaScript(s);
    // 메뉴는 카테고리를 펼쳐야 보이므로, 나올 때까지 카테고리를 차례로 펼친다
    const click = (label) => js(`(async () => {
      const find = () => [...document.querySelectorAll('.navsub button, nav .cat:not([aria-expanded])')].find(b => b.textContent.includes(${JSON.stringify(label)}));
      for (const c of document.querySelectorAll('nav .cat[aria-expanded]')) { if (find()) break; if (c.getAttribute('aria-expanded') === 'false') c.click(); await new Promise(r => setTimeout(r, 100)); }
      find().click();
    })()`);
    // 테스트 이벤트 몇 개 발생
    for (const k of ['chat', 'vipChat', 'managerChat', 'bothChat', 'vipJoin', 'donation']) await js(`window.zls.call('test:run', '${k}')`);
    await js(`window.zls.call('viewers:add', '별빛토끼').then(v => window.zls.call('viewers:setRole', [v.key], 'vip', true))`);
    await js(`window.zls.call('viewers:add', '하늘고래').then(v => Promise.all([window.zls.call('viewers:setRole', [v.key], 'vip', true), window.zls.call('viewers:setRole', [v.key], 'manager', true)]))`);
    const pages = ['대시보드', '방송 연결', '실시간 채팅', '젬 목표', '입장 알림', 'VIP 관리', '시청자 통합 관리', '오버레이 편집기', '테마 관리', '방송 통계', '설정'];
    for (const [i, p] of pages.entries()) {
      await click(p);
      await wait(400);
      if (p === '실시간 채팅' || p === '입장 알림') { for (const k of ['chat', 'vipChat', 'bothJoin', 'managerJoin']) await js(`window.zls.call('test:run', '${k}')`); await wait(900); }
      if (p === '오버레이 편집기') { await js(`document.querySelector('.ed-el').dispatchEvent(new MouseEvent('mousedown', {bubbles:true, clientX: 10, clientY: 10})); window.dispatchEvent(new MouseEvent('mouseup'))`); await wait(300); }
      const img = await win.webContents.capturePage();
      fs.writeFileSync(path.join(out, `${String(i).padStart(2, '0')}-${p}.png`), img.toPNG());
    }
    const errs = await js(`document.body.innerText.includes('프로그램을 시작하지 못했습니다')`);
    console.log('START_ERROR', errs);
    app.exit(0);
  });
});
