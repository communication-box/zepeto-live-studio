// 개발용: 확장 프로그램 content script를 가짜 방송 페이지에서 실행해 수집/선택 도우미 동작을 점검
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');
app.disableHardwareAcceleration();
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
app.whenReady().then(async () => { 
  const win = new BrowserWindow({ show: true, width: 800, height: 600 });
  await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(`<html><body>
    <div id="chat-list"><div class="chat-row"><span class="nick">옛날사람</span><span class="text">이전 채팅</span></div></div>
    <div id="alerts"></div></body></html>`));
  // 결과가 직렬화되지 않는 값(함수 등)이면 executeJavaScript가 끝나지 않으므로 항상 0을 반환
  const js = (s) => win.webContents.executeJavaScript(s + '\n;0');
  const get = (s) => win.webContents.executeJavaScript(s);
  await js(`window.__sent=[]; window.chrome={runtime:{sendMessage:(m)=>{window.__sent.push(m);return Promise.resolve()}, onMessage:{addListener:(f)=>{window.__l=f}}}};`);
  await js(fs.readFileSync(path.join(__dirname, '..', 'chrome-extension', 'content.js'), 'utf8'));
  const rules = { livePageUrlPattern: '^data:', chat: { container: '#chat-list', item: '.chat-row', nickname: '.nick', message: '.text' },
    join: { container: '#chat-list', item: '.sys', textPattern: '(.+)님이 입장했습니다' }, donation: null, boost: null };
  await js(`window.__l({type:'rules', rules:${JSON.stringify(rules)}}); window.__l({type:'attach', rules:${JSON.stringify(rules)}})`);
  await js(`const l=document.getElementById('chat-list');
    l.insertAdjacentHTML('beforeend','<div class="chat-row"><span class="nick">딸기</span><span class="text">안녕!</span></div>');
    l.insertAdjacentHTML('beforeend','<div class="sys">구름님이 입장했습니다</div>');`);
  await wait(300);
  // 선택 도우미: 채팅 한 줄을 클릭
  await js(`window.__l({type:'pick', field:'chat.item'})`);
  await wait(50);
  await js(`const t=document.querySelectorAll('.chat-row')[1]; t.dispatchEvent(new MouseEvent('mousemove',{bubbles:true})); t.click();`);
  await wait(100);
  const sent = await get('window.__sent');
  const attached = sent.find((m) => m.type === 'attached');
  const events = sent.filter((m) => m.type === 'event').map((m) => m.event);
  const pick = sent.find((m) => m.type === 'pickResult');
  const ok = attached?.ok && attached.features.chat && events.length === 2 && events[0].payload.nickname === '딸기' && events[0].payload.message === '안녕!'
    && events[1].eventType === 'VIEWER_JOIN' && events[1].payload.nickname === '구름' && pick?.selector === 'div.chat-row'
    && sent.some((m) => m.type === 'page' && m.liveDetected);
  console.log(JSON.stringify({ attached, events, pick }, null, 1));
  console.log(ok ? 'EXTENSION_E2E_PASS' : 'EXTENSION_E2E_FAIL');
  app.exit(ok ? 0 : 1);
});
