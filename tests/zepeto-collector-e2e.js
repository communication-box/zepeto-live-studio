// 개발용: 실제 제페토 라이브 화면 구조(2026-12-18 확인)를 본뜬 페이지에서
// 프로그램 안의 제페토 창과 같은 방식(preload + 수집기)으로 수집이 되는지 점검한다.
// 사용: xvfb-run electron tests/zepeto-collector-e2e.js
const { app, BrowserWindow, ipcMain } = require('electron');
const http = require('http');
const path = require('path');
const rules = require('../rules/default-rules.json').zepetoWeb;
app.disableHardwareAcceleration();

const U = (id) => `https://static-zepeto.pstatic.net/users/${id}/profile/aaaa.png`;
const chatRow = (i, nick, msg, { manager, badge = manager ? '매니저' : '', level = 3, uid = '64acd84c951c8e08ea02b85b' } = {}) => `<div data-index="${i}"><div class="w-full flex items-start gap-[8px] py-[10px]"><img class="w-[28px] h-[28px] rounded-full" alt="${nick} profile" src="${U(uid)}"><div class="flex-1 flex min-w-0 flex-col"><div><div class="Typography__Caption--12--SB flex items-center w-fit break-all"><span class="inline-block truncate align-bottom text-ellipsis">${nick}</span>${badge ? `<span class="bg-white rounded-[4px] text-Gray-72 text-[8px] font-bold">${badge}</span>` : ''}<div class="flex items-center ml-[3px] h-[13px] rounded-[4px] px-[3px]" style="background-color: rgb(255, 94, 0);"><img alt="" class="w-[10px]" src="https://asset-zepetoful.zepeto.io/x"><span class="text-[8px] font-bold text-white">${level}</span></div></div></div><div><div class="Typography__Body--13--M">${msg}</div></div></div></div></div>`;
const sysRow = (i, text, icon, profile = U('5de9131274231e8e73f19a45')) => `<div data-index="${i}"><div class="flex items-center w-full min-h-[44px] py-[6px] "><div class="w-[28px] h-[28px] rounded-full flex-none"><img alt="" class="w-full h-full rounded-full" src="${profile}"></div><div style="display:inline-block"></div><div class="Typography__Body--13--SB Typography__LineClamp">${text}${icon ? '<img alt="" class="inline-block w-[18px]" src="https://asset-zepetoful.zepeto.io/QZ/gift">' : ''}</div></div></div>`;
const banner = (nick, days) => `<div class="relative max-h-[48px] mx-[16px] overflow-hidden box-border enter-message-dummy"><div class="flex items-center w-full min-h-[44px] py-[6px] opacity-0"><div class="w-[28px] h-[28px] rounded-full flex-none"><img alt="" class="w-full h-full rounded-full" src="https://asset-zepetoful.zepeto.io/QA/x/en"></div><div style="display:inline-block"></div><div class="Typography__Body--13--SB Typography__LineClamp">${nick}님이 입장했어요 (${days}일째)</div></div><div class="flex items-center w-full min-h-[44px] py-[6px] absolute top-0"><div class="Typography__Body--13--SB Typography__LineClamp">${nick}님이 입장했어요 (${days}일째)</div></div></div>`;
const page = `<!doctype html><html><head><title>테스트스트리머 - 방송 - ZEPETO Live</title></head><body>
<div class="VirtualList__Wrapper"><div class="VirtualList__RowItemWrapper">
<div data-index="0"><div class="flex items-center min-h-[44px] py-[6px]"><div class="Typography__Body--13--M">“건전한 라이브 방송을 위해 상시 모니터링 중이며…”</div></div></div>
${chatRow(1, '옛날채팅', '연결 전 채팅')}
</div></div>
<script>
// 제페토 페이지가 채팅 행 컴포넌트에 넘기는 선물 목록(liveItems)을 흉내
setTimeout(() => { const r = document.querySelector('[data-index="0"]'); r['__reactFiber$test'] = { child: { memoizedProps: { liveItems: { LIVE_WEBP_4: { id: 'LIVE_WEBP_4', name: '왕관', thumbnail: '6RxcI3Wk88DV4xgFbE1wQKy#' }, LIVE_WEBP_CAKE: { id: 'LIVE_WEBP_CAKE', name: '케이크', thumbnail: 'y#' } } }, child: null, sibling: null } }; }, 100);
</script>
<div class="absolute w-full left-0 bottom-[53px]"><div class="relative w-full h-full" id="enter">${banner('연결전입장', 1)}</div></div></body></html>`;

app.whenReady().then(async () => {
  const srv = http.createServer((req, res) => { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(page); }).listen(0, '127.0.0.1');
  await new Promise((r) => srv.once('listening', r));
  const port = srv.address().port;
  const events = [];
  const statuses = [];
  ipcMain.handle('zw:rules', () => rules);
  ipcMain.on('zw:event', (_e, ev) => events.push(ev));
  ipcMain.on('zw:status', (_e, s) => statuses.push(s));
  const win = new BrowserWindow({ show: true, webPreferences: { preload: path.join(__dirname, '..', 'electron', 'zepeto-preload.js'), contextIsolation: true, sandbox: false, backgroundThrottling: false } });
  await win.loadURL(`http://127.0.0.1:${port}/ko/live/27739450`);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  await wait(2500);
  const add = (html) => win.webContents.executeJavaScript(`document.querySelector('.VirtualList__RowItemWrapper').insertAdjacentHTML('beforeend', ${JSON.stringify(html)}); 0`);
  await add(chatRow(2, '로야', '안녕하세요', { manager: true, level: 6 }));
  await add(sysRow(3, '🎀설이 L &nbsp;<div class="Typography__Body--13--M !inline">님이 ZOY 마이크 선물을 보냈어요</div>', true));
  await add(sysRow(4, '설이 L &nbsp;<div class="Typography__Body--13--M !inline">님이 부스트를 보냈어요.</div>'));
  await add(sysRow(5, 'gisel 𖢲𖤍 &nbsp;<div class="Typography__Body--13--M !inline">님이 2번째 부스트를 보냈어요.</div>')); // 실제 화면에서 본 형태
  await add(sysRow(6, '유하리 님이 스트리머를 팔로우했어요'));
  await add(chatRow(7, '로야', '안녕하세요', { manager: true, level: 6 })); // 같은 사람이 같은 말을 다시 해도 수집
  await add(chatRow(8, '통신함 V·', '안녕하세요😊', { badge: '스트리머' })); // 스트리머 본인 채팅 (실제 화면에서 본 형태)
  // 사진 없는 후원 줄: 기본 프로필을 상품 사진으로 착각하지 않고, 라이브 창의 선물 목록에서 찾아 붙인다
  await add(sysRow(9, '별 님이 왕관 선물을 보냈어요', false, 'https://asset-zepetoful.zepeto.io/QA/default/en'));
  // 입장 배너: 새 배너가 뜨면 수집, 같은 배너가 다시 그려져도 한 번만
  const enter = (html) => win.webContents.executeJavaScript(`document.getElementById('enter').innerHTML = ${JSON.stringify(html)}; 0`);
  await wait(200); await enter(banner('🌸뿌링ꕤ', 1));
  await wait(200); await enter(banner('🌸뿌링ꕤ', 1));
  await wait(200); await enter(banner('이안', 2));
  // 가상 목록이 오래된 행을 지우고 다시 그려도 중복 수집되지 않아야 함
  await win.webContents.executeJavaScript(`document.querySelector('[data-index="2"]').remove(); 0`);
  await add(chatRow(2, '로야', '안녕하세요', { manager: true, level: 6 }));
  await wait(9000); // 선물 목록은 8초 뒤 첫 시도
  const summary = events.map((e) => [e.eventType, e.payload.nickname, e.payload.message || e.payload.item || e.payload.kind || '', e.payload.userId ? 'id' : '-', e.payload.zepetoManager ? 'M' : '', e.payload.fanLevel ?? '', e.payload.itemImage ? 'img' : '', e.payload.visitDays ?? ''].join('|'));
  console.log(JSON.stringify({ statuses: [...new Set(statuses.map((s) => s.type))], summary }, null, 1));
  const expect = [
    'CHAT_MESSAGE|로야|안녕하세요|id|M|6||',
    'DONATION|🎀설이 L|ZOY 마이크|id|||img|',
    'BOOST|설이 L|부스트|id||||',
    'BOOST|gisel 𖢲𖤍|2번째 부스트|id||||',
    'FOLLOW|유하리||id||||',
    'CHAT_MESSAGE|로야|안녕하세요|id|M|6||',
    'CHAT_MESSAGE|통신함 V·|안녕하세요😊|id||3||',
    'DONATION|별|왕관|-|||img|',
    'VIEWER_JOIN|🌸뿌링ꕤ||-||||1',
    'VIEWER_JOIN|이안||-||||2',
  ];
  const catalog = statuses.find((s) => s.type === 'catalog');
  console.log('CATALOG', JSON.stringify(catalog && catalog.items));
  const streamerFlags = events.filter((e) => e.eventType === 'CHAT_MESSAGE').map((e) => `${e.payload.nickname}:${Boolean(e.payload.isStreamer)}`);
  console.log(JSON.stringify(streamerFlags));
  const ok = JSON.stringify(summary) === JSON.stringify(expect) && streamerFlags.includes('통신함 V·:true') && streamerFlags.includes('로야:false') && statuses.some((s) => s.type === 'attached') && JSON.stringify(catalog && catalog.items.map((i) => i.name)) === JSON.stringify(['왕관', '케이크']) && events.find((e) => e.payload.item === '왕관').payload.itemImage === '6RxcI3Wk88DV4xgFbE1wQKy#';
  console.log(ok ? 'ZEPETO_COLLECTOR_PASS' : 'ZEPETO_COLLECTOR_FAIL');
  srv.close();
  app.exit(ok ? 0 : 1);
});
