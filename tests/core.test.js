const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const WebSocket = require('ws');
const { Database } = require('../electron/db');
const { Studio } = require('../electron/studio');
const { LocalServer } = require('../electron/server');
const { validateRules, RulesManager } = require('../electron/rules');

async function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zls-'));
  const db = new Database(dir);
  await db.open();
  const studio = new Studio(db, { appVersion: '0.2.0' });
  const out = [];
  studio.on('overlay', (m) => out.push(m));
  return { dir, db, studio, out };
}

test('실제 채팅은 시청자/기록에 반영되고 테스트 데이터는 제외된다', async () => {
  const { db, studio, out } = await setup();
  studio.startSession();
  studio.engine.ingest({ eventType: 'CHAT_MESSAGE', source: 'extension', payload: { nickname: '하늘', message: '안녕' } });
  studio.runTest('chat');
  const v = studio.listViewers();
  assert.strictEqual(v.length, 1);
  assert.strictEqual(v[0].chat_count, 1);
  assert.strictEqual(db.all('SELECT * FROM events').length, 1);
  assert.strictEqual(out.filter((m) => m.module === 'chat').length, 2);
  assert.strictEqual(out.find((m) => m.module === 'chat' && m.test).test, true);
  db.close();
});

test('VIP/매니저 동시 지정, 배지, 입장 우선순위, 역할 이력', async () => {
  const { db, studio, out } = await setup();
  studio.startSession();
  studio.engine.ingest({ eventType: 'VIEWER_JOIN', source: 'extension', payload: { nickname: '별' } });
  const key = studio.listViewers()[0].key;
  studio.setRole([key], 'vip', true);
  studio.setRole([key], 'manager', true);
  out.length = 0;
  studio.engine.ingest({ eventId: 'join-2', eventType: 'VIEWER_JOIN', source: 'extension', payload: { nickname: '별' } });
  const entry = out.find((m) => m.module === 'entry').data;
  assert.strictEqual(entry.role, 'both');
  assert.strictEqual(entry.primary, 'vip');
  assert.deepStrictEqual(entry.style.badges.map((b) => b.role), ['manager', 'vip']);
  assert.ok(out.find((m) => m.module === 'vip'));
  assert.ok(out.find((m) => m.module === 'manager'));
  assert.strictEqual(studio.roleHistory(key).length, 2);
  db.close();
});

test('개별 커스터마이징이 역할 디자인보다 우선하고, 우선순위 변경이 반영된다', async () => {
  const { db, studio } = await setup();
  studio.addViewerManually('달');
  const key = studio.listViewers()[0].key;
  studio.setRole([key], 'vip', true);
  studio.updateViewer(key, { custom: { nickColor: '#123456' } });
  const view = studio.viewerView(studio.findViewer({ nickname: '달' }));
  assert.strictEqual(studio.resolveStyle(view).nickColor, '#123456');
  studio.saveSetting('priority', ['role', 'individual', 'default']);
  assert.strictEqual(studio.resolveStyle(view).nickColor, studio.settings.design.roles.vip.nickColor);
  db.close();
});

test('중복 이벤트 제거, 금칙어 필터, 젬 목표 누적', async () => {
  const { db, studio, out } = await setup();
  studio.startSession();
  studio.saveSetting('gemGoal', { target: 100, current: 0, autoAccumulate: true });
  const d = { eventType: 'DONATION', source: 'extension', payload: { nickname: 'a', item: '하트', gems: 60 } };
  assert.ok(studio.engine.ingest(d).ok);
  assert.strictEqual(studio.engine.ingest(d).reason, 'duplicate');
  studio.engine.ingest({ ...d, payload: { ...d.payload, item: '별', gems: 50 } });
  assert.strictEqual(studio.settings.gemGoal.current, 110);
  assert.ok(out.find((m) => m.module === 'gemGoal' && m.data.reached));
  studio.saveSetting('filters', { bannedWords: ['나쁜말'], excludeNicknames: [], highlightNicknames: [] });
  out.length = 0;
  studio.engine.ingest({ eventType: 'CHAT_MESSAGE', source: 'extension', payload: { nickname: 'b', message: '이건 나쁜말' } });
  assert.strictEqual(out.filter((m) => m.module === 'chat').length, 0);
  db.close();
});

test('한 모듈의 오류가 다른 모듈을 막지 않는다', async () => {
  const { db, studio, out } = await setup();
  const errors = [];
  studio.engine.on('moduleError', (e) => errors.push(e));
  studio.engine.handlers.splice(2, 0, { name: 'broken', fn: () => { throw new Error('boom'); } });
  studio.runTest('chat');
  assert.strictEqual(errors[0].module, 'broken');
  assert.ok(out.find((m) => m.module === 'chat'));
  db.close();
});

test('설정과 역할이 재시작 후에도 유지된다', async () => {
  const { dir, db, studio } = await setup();
  studio.addViewerManually('유지');
  studio.setRole([studio.listViewers()[0].key], 'vip', true);
  studio.saveSetting('testMode', true);
  db.close();
  const db2 = new Database(dir);
  await db2.open();
  const s2 = new Studio(db2);
  assert.strictEqual(s2.listViewers({ role: 'vip' }).length, 1);
  assert.strictEqual(s2.settings.testMode, true);
  db2.close();
});

test('저장된 가로 배치는 업데이트 후 한 번만 9:16 세로 기본 디자인으로 바뀐다', async () => {
  const { dir, db, studio } = await setup();
  // 0.2.2 이전 사용자: 가로 배치 + 직접 추가한 텍스트, 마이그레이션 기록 없음
  const old = { width: 1920, height: 1080, elements: [
    { id: 'm-chat', type: 'module', module: 'chat', x: 40, y: 380, w: 520, h: 660 },
    { id: 'm-don', type: 'module', module: 'donation', x: 560, y: 260, w: 800, h: 360 },
    { id: 't1', type: 'text', text: '제목', x: 1500, y: 980, w: 400, h: 80 },
  ] };
  studio.saveSetting('layout', old);
  db.run("DELETE FROM settings WHERE key='__layoutVertical'");
  db.close();
  const db2 = new Database(dir);
  await db2.open();
  const s2 = new Studio(db2);
  const L = s2.settings.layout;
  assert.deepStrictEqual([L.width, L.height], [1080, 1920]);
  for (const e of L.elements) assert.ok(e.x >= 0 && e.y >= 0 && e.x + e.w <= 1080 && e.y + e.h <= 1920, `${e.id} 화면 밖`);
  assert.strictEqual(L.elements.find((e) => e.module === 'chat').y, 1140);
  assert.ok(L.elements.some((e) => e.id === 't1'), '직접 추가한 요소 유지');
  assert.strictEqual(L.elements.filter((e) => e.type === 'module').length, 7, '빠진 모듈은 기본 위치로 추가');
  // 이후 사용자가 바꾼 배치는 다시 덮어쓰지 않는다
  s2.saveSetting('layout', { ...L, elements: L.elements.map((e) => (e.module === 'chat' ? { ...e, x: 300 } : e)) });
  db2.close();
  const db3 = new Database(dir);
  await db3.open();
  const s3 = new Studio(db3);
  assert.strictEqual(s3.settings.layout.elements.find((e) => e.module === 'chat').x, 300);
  db3.close();
});

test('핑크 기본 색은 파스텔 블루로 바뀌고, 직접 바꾼 색은 유지된다', async () => {
  const { dir, db, studio } = await setup();
  assert.strictEqual(studio.settings.design.colors.accent, '#648FF5', '새 설치 기본은 블루');
  const { themeDesign, THEMES } = require('../electron/defaults');
  const pink = themeDesign(THEMES.pink);
  pink.colors.text = '#123456'; // 사용자가 직접 바꾼 색
  pink.chat.radius = 4; // 색 외 설정
  studio.saveSetting('design', pink);
  db.run("DELETE FROM settings WHERE key='__designBlue'");
  db.close();
  const db2 = new Database(dir);
  await db2.open();
  const d = new Studio(db2).settings.design;
  assert.strictEqual(d.colors.accent, '#648FF5');
  assert.strictEqual(d.colors.nick, '#3458B8');
  assert.strictEqual(d.colors.text, '#123456');
  assert.strictEqual(d.chat.radius, 4);
  assert.strictEqual(d.roles.manager.color, '#3458B8');
  assert.strictEqual(d.gemGoal.barColor, '#648FF5');
  db2.close();
});

test('모듈별 색상은 그 모듈에만 저장되고, 되돌리기·전체 테마 적용으로 해제된다', async () => {
  const { studio } = await setup();
  studio.patchSettings({ design: { moduleThemes: { gemGoal: { colors: { track: '#111111', pct: '#222222' } } } } });
  studio.patchSettings({ design: { moduleThemes: { gemGoal: { colors: { panel: '#333333' } } } } });
  studio.patchSettings({ design: { moduleThemes: { ranking: { colors: { accent: '#444444' } } } } });
  const mt = studio.settings.design.moduleThemes;
  assert.deepStrictEqual(mt.gemGoal.colors, { track: '#111111', pct: '#222222', panel: '#333333' });
  assert.strictEqual(studio.settings.design.colors.panel, 'rgba(255,255,255,0.9)', '전체 색은 그대로');
  studio.resetModuleColors('gemGoal');
  assert.strictEqual(studio.settings.design.moduleThemes.gemGoal, undefined);
  assert.strictEqual(studio.settings.design.moduleThemes.ranking.colors.accent, '#444444');
  studio.applyTheme('cyber');
  assert.deepStrictEqual(studio.settings.design.moduleThemes, {});
});

test('입장 문구에 역할 이름이 배지와 겹쳐 나오지 않는다', async () => {
  const { dir, db, studio } = await setup();
  assert.strictEqual(studio.settings.design.roles.vip.welcome, '{nick}님이 입장하셨습니다!');
  // 예전 기본 문구가 저장된 사용자는 접두어가 빠지고, 직접 쓴 문구는 그대로
  const d = JSON.parse(JSON.stringify(studio.settings.design));
  d.roles.vip.welcome = 'VIP {nick}님이 입장하셨습니다!';
  d.roles.manager.welcome = '든든한 {nick} 매니저 등장';
  studio.saveSetting('design', d);
  db.run("DELETE FROM settings WHERE key='__welcomeV2'");
  db.close();
  const db2 = new Database(dir);
  await db2.open();
  const s2 = new Studio(db2);
  assert.strictEqual(s2.settings.design.roles.vip.welcome, '{nick}님이 입장하셨습니다!');
  assert.strictEqual(s2.settings.design.roles.manager.welcome, '든든한 {nick} 매니저 등장');
  // 역할 테스트 닉네임에도 역할 이름이 붙지 않는다
  const out = [];
  s2.on('overlay', (m) => out.push(m));
  s2.runTest('managerJoin');
  await new Promise((r) => setTimeout(r, 50));
  const ev = out.find((m) => m.module === 'entry');
  assert.match(ev.data.text, /^든든한 (든든곰|파란고래|별지기) 매니저 등장$/, '닉네임에 역할 이름이 붙지 않음');
  db2.close();
});

test('시청자 삭제: 기록·역할 이력은 지우고 방송 통계는 유지한다', async () => {
  const { studio } = await setup();
  const a = studio.addViewerManually('지울사람');
  const b = studio.addViewerManually('남길사람');
  studio.setRole([a.key], 'vip', true);
  studio.updateViewer(a.key, { memo: '메모' });
  assert.strictEqual(studio.deleteViewers([a.key, 'nick:없는사람']), 1);
  assert.ok(!studio.db.get('SELECT key FROM viewers WHERE key=?', [a.key]), '삭제된 시청자 기록 없음');
  assert.ok(!studio.listViewers().some((v) => v.key === a.key));
  assert.ok(studio.listViewers().some((v) => v.key === b.key));
  assert.strictEqual(studio.roleHistory(a.key).length, 0);
  assert.strictEqual(studio.listViewers({ role: 'vip' }).length, 0);
});

test('제페토 매니저 배지: 기본 문구는 "매니저", 예전 "공식 매니저"는 바뀌고 같은 배지는 한 번만', async () => {
  const { dir, db, studio } = await setup();
  assert.strictEqual(studio.settings.design.roles.zepetoManager.badge, '매니저');
  const d = JSON.parse(JSON.stringify(studio.settings.design));
  d.roles.zepetoManager = { show: true, badge: '공식 매니저', color: '#6b7280' };
  studio.saveSetting('design', d);
  db.run("DELETE FROM settings WHERE key='__zmBadgeV2'");
  db.close();
  const db2 = new Database(dir);
  await db2.open();
  const s2 = new Studio(db2);
  assert.deepStrictEqual(s2.settings.design.roles.zepetoManager, { show: true, badge: '매니저', color: '#3458B8' });
  // 프로그램 매니저이면서 제페토 매니저인 시청자: "매니저" 배지 하나만
  const out = [];
  s2.on('overlay', (m) => out.push(m));
  const v = s2.addViewerManually('겹치는매니저');
  s2.setRole([v.key], 'manager', true);
  s2.engine.ingest({ eventType: 'CHAT_MESSAGE', source: 'test', payload: { nickname: '겹치는매니저', message: '안녕', zepetoManager: true } });
  await new Promise((r) => setTimeout(r, 50));
  const chat = out.find((m) => m.module === 'chat');
  assert.deepStrictEqual(chat.data.style.badges.map((b) => b.text), ['매니저']);
  db2.close();
});

test('부스트는 기본으로 입장 알림 영역에, 설정하면 전용 영역에 표시된다', async () => {
  const { studio, out } = await setup();
  studio.engine.ingest({ eventType: 'BOOST', source: 'test', payload: { nickname: '로켓', kind: '부스트', count: 2 } });
  await new Promise((r) => setTimeout(r, 30));
  const e1 = out.find((m) => m.module === 'entry' && m.data.role === 'boost');
  assert.strictEqual(e1.data.text, '🚀 로켓님이 부스트를 보냈어요! ×2');
  assert.ok(!out.some((m) => m.module === 'boost'));
  out.length = 0;
  studio.patchSettings({ design: { boost: { showIn: 'own' } } });
  studio.engine.ingest({ eventType: 'BOOST', source: 'test', payload: { nickname: '로켓1', kind: '부스트', count: 1 } }); // 같은 닉네임은 4초 안 중복으로 걸러지므로 다른 이름
  await new Promise((r) => setTimeout(r, 30));
  assert.ok(out.some((m) => m.module === 'boost'));
  assert.ok(!out.some((m) => m.module === 'entry'));
  // 입장 알림 모듈을 끄면 전용 영역으로
  out.length = 0;
  studio.patchSettings({ design: { boost: { showIn: 'entry' } }, modules: { entry: { enabled: false } } });
  studio.engine.ingest({ eventType: 'BOOST', source: 'test', payload: { nickname: '로켓2', kind: '부스트', count: 1 } });
  await new Promise((r) => setTimeout(r, 30));
  assert.ok(out.some((m) => m.module === 'boost'));
});

test('VIP 후원 효과: VIP만 효과, 일반은 그대로, 지정·랜덤·끄기, 미리보기, 재실행 후 유지', async () => {
  const { dir, db, studio, out } = await setup();
  const wait = () => new Promise((r) => setTimeout(r, 30));
  const vip = studio.addViewerManually('브이아이피');
  studio.setRole([vip.key], 'vip', true);
  const mgr = studio.addViewerManually('매니저님');
  studio.setRole([mgr.key], 'manager', true);
  const don = (nick, item) => studio.engine.ingest({ eventType: 'DONATION', source: 'zepeto-web', eventId: 'd-' + nick + item, payload: { nickname: nick, item, count: 1, gems: 100 } });

  // 일반·매니저 후원: 효과 없음, 배지·역할 스타일 없이 이름·후원명·젬만
  don('일반시청자', '꽃'); don('매니저님', '꽃');
  await wait();
  for (const m of out.filter((x) => x.module === 'donation')) {
    assert.strictEqual(m.data.vip, false);
    assert.strictEqual(m.data.vipFx, null);
    assert.strictEqual(m.data.style, undefined, '역할 배지·색 없음');
    assert.deepStrictEqual([m.data.item, m.data.gems], ['꽃', 100]);
  }
  // VIP 후원: 기본 효과
  out.length = 0; don('브이아이피', '왕관'); await wait();
  assert.strictEqual(out.find((x) => x.module === 'donation').data.vipFx, 'bluePop');
  // 같은 후원이 다시 들어오면 한 번만 처리
  out.length = 0; don('브이아이피', '왕관'); await wait();
  assert.strictEqual(out.filter((x) => x.module === 'donation').length, 0, '중복 이벤트 무시');
  // VIP별 지정 효과
  studio.updateViewer(vip.key, { custom: { vipFx: 'diamond' } });
  out.length = 0; don('브이아이피', '반지'); await wait();
  assert.strictEqual(out.find((x) => x.module === 'donation').data.vipFx, 'diamond');
  // 지정 효과를 끄면 기본 효과로
  studio.patchSettings({ design: { vipFx: { effects: { diamond: { enabled: false } } } } });
  out.length = 0; don('브이아이피', '목걸이'); await wait();
  assert.strictEqual(out.find((x) => x.module === 'donation').data.vipFx, 'bluePop');
  // 랜덤: 켜진 효과 중에서만
  const ids = require('../electron/defaults').VIP_FX.map((f) => f.id);
  studio.patchSettings({ design: { vipFx: { mode: 'random', effects: Object.fromEntries(ids.map((id) => [id, { enabled: id === 'cloudPop' || id === 'angelWings' }])) } } });
  studio.updateViewer(vip.key, { custom: {} });
  for (let i = 0; i < 6; i++) {
    out.length = 0; don('브이아이피', '선물' + i); await wait();
    assert.ok(['cloudPop', 'angelWings'].includes(out.find((x) => x.module === 'donation').data.vipFx));
  }
  // 효과 사용을 끄면 VIP도 일반 후원 처리
  studio.patchSettings({ design: { vipFx: { enabled: false } } });
  out.length = 0; don('브이아이피', '끈뒤'); await wait();
  assert.strictEqual(out.find((x) => x.module === 'donation').data.vip, false);
  // 미리보기: 테스트 표시로만 보내고 후원 기록은 만들지 않음
  out.length = 0;
  studio.previewVipFx('galaxyPortal');
  assert.deepStrictEqual(out.map((m) => [m.module, m.data.fxPreview, m.test]), [['donation', 'galaxyPortal', true]]);
  assert.throws(() => studio.previewVipFx('없는효과'));
  // 재실행 후 설정 유지
  db.close();
  const db2 = new Database(dir);
  await db2.open();
  const s2 = new Studio(db2);
  assert.strictEqual(s2.settings.design.vipFx.mode, 'random');
  assert.strictEqual(s2.settings.design.vipFx.enabled, false);
  assert.strictEqual(s2.settings.design.vipFx.effects.cloudPop.enabled, true);
  assert.strictEqual(s2.settings.design.vipFx.effects.bluePop.enabled, false);
  db2.close();
});

test('모든 후원 알림은 2초 뒤에 표시 (예전에 저장한 연출 시간은 쓰지 않음)', async () => {
  const { studio, out } = await setup();
  studio.saveSetting('giftEffects', { 왕관: 9 });
  for (const item of ['왕관', '꽃']) studio.engine.ingest({ eventType: 'DONATION', source: 'zepeto-web', eventId: 'g' + item, payload: { nickname: 'a', item, count: 1 } });
  await new Promise((r) => setTimeout(r, 30));
  assert.deepStrictEqual(out.filter((m) => m.module === 'donation').map((m) => [m.data.item, m.data.delayMs]), [['왕관', 2000], ['꽃', 2000]]);
});

test('선물 목록 미리 채우기: 이름만 추가, 이미 있는 선물은 그대로, 처음 받을 때 그림 채움', async () => {
  const { studio } = await setup();
  studio.saveSetting('knownGifts', [{ name: '케이크', image: 'https://x/cake.png', firstSeen: 1 }]);
  assert.strictEqual(studio.mergeGiftCatalog([{ id: 'A', name: '왕관' }, { id: 'B', name: '케이크' }, { id: 'C', name: '' }, { id: 'A', name: '왕관' }]), 1);
  assert.deepStrictEqual(studio.settings.knownGifts.map((g) => [g.name, g.image]), [['케이크', 'https://x/cake.png'], ['왕관', '']]);
  studio.engine.ingest({ eventType: 'DONATION', source: 'zepeto-web', eventId: 'w1', payload: { nickname: 'a', item: '왕관', count: 1, itemImage: 'https://x/crown.png' } });
  await new Promise((r) => setTimeout(r, 30));
  assert.strictEqual(studio.settings.knownGifts.find((g) => g.name === '왕관').image, 'https://x/crown.png');
  assert.strictEqual(studio.settings.knownGifts.length, 2, '중복 추가 없음');
});

test('테마 내보내기/가져오기와 유효성 검사', async () => {
  const { db, studio } = await setup();
  studio.applyTheme('cyber');
  const text = studio.exportTheme('t');
  studio.applyTheme('pink');
  studio.importTheme(text);
  assert.strictEqual(studio.settings.design.themeId, 'cyber');
  assert.throws(() => Studio.validateTheme('{"format":"x"}'), /테마 파일이 아닙니다/);
  assert.throws(() => Studio.validateTheme(JSON.stringify({ format: 'zls-theme', formatVersion: 1, design: { colors: {} }, assets: { '../evil.exe': 'x' } })), /허용되지 않는/);
  db.close();
});

test('수집 규칙 검증', () => {
  assert.ok(validateRules({ version: '1.0.0', chat: { container: '.c', item: '.i' } }, '0.1.0'));
  assert.throws(() => validateRules({ version: '1.0.0', chat: { script: 'x' } }, '0.1.0'), /허용되지 않는/);
  assert.throws(() => validateRules({ version: '1.0.0', minAppVersion: '9.0.0' }, '0.1.0'), /이상이 필요/);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zls-r-'));
  const rm = new RulesManager(dir, '0.2.0');
  const eff = rm.effective({ chat: { container: '#chat', item: '.msg', nickname: '', message: '.t' } });
  assert.deepStrictEqual(eff.chat, { container: '#chat', item: '.msg', message: '.t' });
});

test('로컬 서버: 오버레이 페이지, 실시간 WebSocket, 확장 프로그램 출처 검사', async () => {
  const { db, studio } = await setup();
  const msgs = [];
  const server = new LocalServer(studio, {
    overlayDir: path.join(__dirname, '..', 'overlay'), assetsDir: os.tmpdir(),
    onExtensionMessage: (m) => msgs.push(m), onExtensionStatus: () => {},
  });
  studio.on('overlay', (m) => server.broadcast(m));
  const port = await server.start(0).then(() => server.server.address().port);
  const res = await fetch(`http://127.0.0.1:${port}/overlay/chat`);
  assert.strictEqual(res.status, 200);
  assert.match(await res.text(), /<html/);
  assert.strictEqual((await fetch(`http://127.0.0.1:${port}/overlay/nope`)).status, 404);
  assert.strictEqual((await fetch(`http://127.0.0.1:${port}/assets/..%2F..%2Fetc%2Fpasswd`)).status, 404);

  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`, { headers: { 'User-Agent': 'Mozilla OBS/30.0' } });
  const received = [];
  ws.on('message', (b) => received.push(JSON.parse(b)));
  await new Promise((r) => ws.on('open', r));
  await new Promise((r) => setTimeout(r, 50));
  assert.strictEqual(received[0].channel, 'state');
  assert.strictEqual(studio.status.obsClients, 1);
  studio.engine.ingest({ eventType: 'CHAT_MESSAGE', source: 'extension', payload: { nickname: 'x', message: 'hi' } });
  studio.runTest('chat'); // 테스트 모드 꺼짐 → OBS로 전송되지 않음
  await new Promise((r) => setTimeout(r, 50));
  assert.strictEqual(received.filter((m) => m.module === 'chat').length, 1);

  const bad = new WebSocket(`ws://127.0.0.1:${port}/ext`, { origin: 'https://evil.example' });
  await new Promise((r) => bad.on('error', r).on('close', r));
  const ext = new WebSocket(`ws://127.0.0.1:${port}/ext`, { origin: 'chrome-extension://abc' });
  await new Promise((r) => ext.on('open', r));
  ext.send(JSON.stringify({ type: 'hello', version: '0.1.0' }));
  await new Promise((r) => setTimeout(r, 50));
  assert.strictEqual(msgs[0].type, 'hello');
  ws.close(); ext.close(); server.stop(); db.close();
});

test('0.2.0: 선물 젬 값, 아이템 자동 등록, 팔로우, 공식 매니저 배지', async () => {
  const { db, studio, out } = await setup();
  studio.startSession();
  studio.saveSetting('gemGoal', { target: 100, current: 0, autoAccumulate: true });
  studio.engine.ingest({ eventId: 'g1', eventType: 'DONATION', source: 'zepeto-web', payload: { nickname: '설이', userId: 'abc123abc123', item: 'ZOY 마이크', count: 1 } });
  assert.strictEqual(studio.settings.gemGoal.current, 0); // 젬 값 미설정
  assert.strictEqual(out.find((m) => m.module === 'donation').data.gemsKnown, false);
  assert.deepStrictEqual(studio.settings.knownGifts.map((g) => g.name), ['ZOY 마이크']);
  studio.saveSetting('giftValues', { 'ZOY 마이크': 30 });
  studio.engine.ingest({ eventId: 'g2', eventType: 'DONATION', source: 'zepeto-web', payload: { nickname: '설이', userId: 'abc123abc123', item: 'ZOY 마이크', count: 1 } });
  assert.strictEqual(studio.settings.gemGoal.current, 30);
  assert.strictEqual(studio.listViewers()[0].donation_amount, 30);

  out.length = 0;
  studio.engine.ingest({ eventId: 'f1', eventType: 'FOLLOW', source: 'zepeto-web', payload: { nickname: '유하리' } });
  assert.strictEqual(out.find((m) => m.module === 'entry').data.role, 'follow');
  assert.strictEqual(studio.findViewer({ nickname: '유하리' }).follow_count, 1);

  studio.engine.ingest({ eventId: 'c1', eventType: 'CHAT_MESSAGE', source: 'zepeto-web', payload: { nickname: '로야', userId: 'def456def456', message: 'hi', zepetoManager: true, fanLevel: 6 } });
  const v = studio.findViewer({ userId: 'def456def456' });
  assert.strictEqual(v.zepeto_manager, 1);
  assert.strictEqual(v.fan_level, 6);
  const chat = out.filter((m) => m.module === 'chat').pop().data;
  assert.ok(chat.style.badges.some((b) => b.role === 'zepetoManager'));
  assert.strictEqual(db.all("SELECT * FROM events WHERE type='FOLLOW'").length, 1);
  db.close();
});

test('0.1.x 데이터베이스가 0.2.0 구조로 자동 변환되고 백업된다', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zls-mig-'));
  const { MIGRATIONS } = require('../electron/db');
  const initSqlJs = require('sql.js');
  const SQL = await initSqlJs();
  const old = new SQL.Database();
  old.exec(MIGRATIONS[0].sql);
  old.run("INSERT INTO settings(key,value) VALUES('__schema','1')");
  old.run("INSERT INTO viewers(key,nickname,is_vip) VALUES('nick:예전VIP','예전VIP',1)");
  fs.writeFileSync(path.join(dir, 'zls.db'), Buffer.from(old.export()));
  const db = new Database(dir);
  await db.open();
  const s = new Studio(db);
  const v = s.listViewers({ role: 'vip' });
  assert.strictEqual(v.length, 1);
  assert.strictEqual(v[0].zepeto_manager, 0);
  assert.ok(fs.readdirSync(path.join(dir, 'backups')).length === 1);
  db.close();
});

test('수집 규칙: 기본 제페토 웹 규칙이 유효하고, 위험한 값은 거부된다', () => {
  const def = require('../rules/default-rules.json');
  const appVersion = require('../package.json').version;
  assert.ok(validateRules(def, appVersion));
  assert.strictEqual(def.zepetoWeb.enterMessage, '.enter-message-dummy', '입장 배너 선택자');
  assert.throws(() => validateRules(def, '0.2.3'), /0\.2\.4 이상/, '입장 배너 규칙은 이전 버전에 적용하지 않음');
  assert.throws(() => validateRules({ version: '9.0.0', zepetoWeb: { evil: 'x' } }, '0.2.0'), /허용되지 않는/);
  assert.throws(() => validateRules({ version: '9.0.0', liveStartUrl: 'https://evil.example/' }, '0.2.0'), /zepeto.me/);
});

// ---------- 자동 채팅 ----------
const { AutoChat, fill } = require('../electron/autochat');
const { DEFAULT_SETTINGS } = require('../electron/defaults');
const flush = () => new Promise((r) => setImmediate(r));

function autoChatHarness(t, over = {}) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_000_000 });
  const cfg = { ...JSON.parse(JSON.stringify(DEFAULT_SETTINGS.autoChat)), enabled: true, ...over };
  const sent = [];
  const ac = new AutoChat({ settings: () => cfg, myNickname: () => '스트리머' });
  ac.sender = async (text) => { sent.push(text); return { ok: true }; };
  const ev = (eventType, payload, extra = {}) => ac.handle({ event: { eventType, source: 'zepeto-web', payload }, isTest: false, ...extra });
  const tick = async (ms) => { t.mock.timers.tick(ms); await flush(); await flush(); };
  return { ac, cfg, sent, ev, tick };
}

test('자동 채팅: 문구 치환과 길이 제한', () => {
  assert.strictEqual(fill('{nick}님 {item} 감사!', { nick: '별', item: 'ZOY 마이크 3개' }), '별님 ZOY 마이크 3개 감사!');
  assert.ok(fill('{nick}'.repeat(10), { nick: 'ㄱ'.repeat(30) }).length <= 100);
});

test('자동 채팅: 입장 인사·쿨타임·본인 제외·최소 간격', async (t) => {
  const { sent, ev, tick } = autoChatHarness(t, { minIntervalSec: 3 });
  ev('VIEWER_JOIN', { nickname: '하늘' });
  ev('VIEWER_JOIN', { nickname: '하늘' }); // 쿨타임 안 재입장
  ev('VIEWER_JOIN', { nickname: '스트리머' }); // 본인
  ev('VIEWER_JOIN', { nickname: '바다' });
  await tick(0);
  assert.deepStrictEqual(sent, ['하늘님 어서오세요! 반가워요 😊']);
  await tick(2000);
  assert.strictEqual(sent.length, 1, '3초 간격 전에는 보내지 않음');
  await tick(1000);
  assert.deepStrictEqual(sent, ['하늘님 어서오세요! 반가워요 😊', '바다님 어서오세요! 반가워요 😊']);
});

test('자동 채팅: 연속 선물·부스트는 묶어서 한 번, 후원이 입장보다 먼저', async (t) => {
  const { sent, ev, tick } = autoChatHarness(t, { minIntervalSec: 1 });
  ev('DONATION', { nickname: '별', item: 'ZOY 마이크', count: 1 });
  ev('DONATION', { nickname: '별', item: 'ZOY 마이크', count: 1 });
  ev('DONATION', { nickname: '별', item: 'ZOY 마이크', count: 1 });
  ev('BOOST', { nickname: '달', count: 1 });
  ev('BOOST', { nickname: '달', count: 1 });
  await tick(5000); // 선물 묶기 5초
  assert.deepStrictEqual(sent, ['별님 ZOY 마이크 3개 선물 감사합니다! 💝']);
  ev('VIEWER_JOIN', { nickname: '구름' });
  await tick(1000);
  await tick(5000); // 부스트 묶기 10초가 끝나면 입장 인사보다 먼저
  await tick(1000);
  await tick(1000);
  assert.strictEqual(sent.filter((s) => s.startsWith('달님 부스트')).length, 1);
  assert.ok(sent.includes('구름님 어서오세요! 반가워요 😊'));
});

test('자동 채팅: 꺼져 있거나 테스트 이벤트면 제페토로 보내지 않는다', async (t) => {
  const { ac, cfg, sent, ev, tick } = autoChatHarness(t);
  ac.handle({ event: { eventType: 'VIEWER_JOIN', source: 'test', payload: { nickname: '테스트' } }, isTest: true });
  assert.strictEqual(ac.log[0].status, 'preview');
  cfg.enabled = false;
  ev('VIEWER_JOIN', { nickname: '하늘' });
  cfg.enabled = true;
  cfg.follow.enabled = false;
  ev('FOLLOW', { nickname: '하늘' });
  await tick(10000);
  assert.deepStrictEqual(sent, []);
});

test('자동 채팅: 로그인이 풀리면 멈추고 대기열을 비운다, 넘치는 입장 인사는 건너뛴다', async (t) => {
  const { ac, sent, ev, tick } = autoChatHarness(t, { minIntervalSec: 1, maxQueue: 2 });
  ac.sender = async (text) => { sent.push(text); return { ok: false, reason: '로그인 필요', fatal: true }; };
  for (const n of ['a', 'b', 'c', 'd']) ev('VIEWER_JOIN', { nickname: n });
  assert.ok(ac.log.some((l) => l.status === 'dropped'));
  await tick(0);
  assert.strictEqual(ac.paused, '로그인 필요');
  ev('VIEWER_JOIN', { nickname: 'e' });
  await tick(5000);
  assert.strictEqual(sent.length, 1);
  ac.resume();
  ac.sender = async (text) => { sent.push(text); return { ok: true }; };
  ev('VIEWER_JOIN', { nickname: 'f' });
  await tick(1000);
  assert.strictEqual(sent.at(-1), 'f님 어서오세요! 반가워요 😊');
});

test('자동 채팅: 스튜디오 이벤트 엔진과 연결, 방송 연결 전에는 보내지 않음', async (t) => {
  const { db, studio } = await setup();
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 2_000_000 });
  const sent = [];
  studio.autoChat.sender = async (text) => { sent.push(text); return { ok: true }; };
  studio.patchSettings({ autoChat: { enabled: true, follow: { text: '{nick}님 고마워요' } } });
  studio.engine.ingest({ eventType: 'FOLLOW', source: 'zepeto-web', payload: { nickname: '유하리' } });
  t.mock.timers.tick(0); await flush();
  assert.deepStrictEqual(sent, [], '제페토 창이 방송에 연결되지 않으면 보내지 않음');
  assert.strictEqual(studio.autoChat.log[0].status, 'skipped');
  studio.status.broadcast = 'connected';
  studio.status.zepetoWindow = true;
  studio.engine.ingest({ eventType: 'FOLLOW', source: 'zepeto-web', payload: { nickname: '이안' } });
  t.mock.timers.tick(3000); await flush(); await flush();
  assert.deepStrictEqual(sent, ['이안님 고마워요']);
  studio.patchSettings({ autoChat: { enabled: false } });
  db.close();
});

test('자동 채팅: 정기 인삿말은 정한 시간마다 한 번, 이벤트에는 반응하지 않는다', async (t) => {
  const { ac, cfg, sent, ev, tick } = autoChatHarness(t, { mode: 'timer', timer: { intervalMin: 10, text: '{nick} 안녕하세요!' } });
  let live = true;
  ac.canSend = () => live;
  const run = async (sec) => { for (let i = 0; i < sec; i++) { ac.tickGreeting(); await tick(1000); } };
  ev('VIEWER_JOIN', { nickname: '하늘' });
  ev('DONATION', { nickname: '별', item: 'ZOY 마이크', count: 1 });
  await run(599);
  assert.deepStrictEqual(sent, [], '한 주기가 지나기 전에는 보내지 않음');
  await run(3);
  assert.deepStrictEqual(sent, ['안녕하세요!']);
  await run(600);
  assert.strictEqual(sent.length, 2);
  live = false; await run(60); live = true; // 짧은 재연결은 이어서 센다
  await run(545);
  assert.strictEqual(sent.length, 3);
  live = false; await run(1200); live = true; // 오래 끊기면 처음부터
  await run(590);
  assert.strictEqual(sent.length, 3);
  await run(20);
  assert.strictEqual(sent.length, 4);
  cfg.timer.intervalMin = 1; // 간격을 바꿔도 바로 보내지 않는다
  await run(30);
  assert.strictEqual(sent.length, 4);
  cfg.timer.text = ' ';
  await run(120);
  assert.strictEqual(sent.length, 4, '빈 문구는 보내지 않음');
});

test('자동 채팅: 예전 설정은 시청자 반응 방식으로 유지되고, 방식을 바꾸면 기다리던 메시지를 버린다', async () => {
  const { db, studio } = await setup();
  const { mode, timer, ...old } = studio.settings.autoChat;
  studio.db.run('INSERT OR REPLACE INTO settings(key,value) VALUES(?,?)', ['autoChat', JSON.stringify({ ...old, enabled: true })]);
  studio.settings = studio.loadSettings();
  assert.strictEqual(studio.settings.autoChat.mode, 'event');
  assert.strictEqual(studio.settings.autoChat.timer.intervalMin, 10);
  studio.engine.ingest({ eventType: 'BOOST', source: 'zepeto-web', payload: { nickname: '달' } });
  assert.strictEqual(studio.autoChat.pending.size, 1);
  studio.patchSettings({ autoChat: { mode: 'timer' } });
  assert.strictEqual(studio.autoChat.pending.size, 0);
  db.close();
});

test('자동 채팅: N번째 부스트 문구', async (t) => {
  const { sent, ev, tick } = autoChatHarness(t, { minIntervalSec: 1 });
  ev('BOOST', { nickname: '달', nth: 1 });
  ev('BOOST', { nickname: '별', nth: 2 });
  ev('BOOST', { nickname: '별', nth: 3 }); // 묶이면 마지막 번째로
  await tick(10000); await tick(1000);
  assert.deepStrictEqual(sent.sort(), ['달님 부스트 감사합니다! ⚡', '별님 3번째 부스트 감사합니다! ⚡'].sort());
});

test('N번째 부스트는 부스트 알림에 "2번째 부스트"로 표시된다 (예전 문구를 저장해 둔 경우 포함)', async () => {
  const { studio, out } = await setup();
  studio.engine.ingest({ eventType: 'BOOST', source: 'test', payload: { nickname: '로켓', kind: '2번째 부스트', nth: 2, count: 1 } });
  await new Promise((r) => setTimeout(r, 30));
  assert.strictEqual(out.find((m) => m.module === 'entry' && m.data.role === 'boost').data.text, '🚀 로켓님이 2번째 부스트를 보냈어요!');
  out.length = 0;
  studio.patchSettings({ design: { boost: { entryText: '🚀 {nick}님이 부스트를 보냈어요!' } } }); // 0.2.9까지의 기본 문구
  studio.engine.ingest({ eventType: 'BOOST', source: 'test', payload: { nickname: '로켓1', nth: 5, count: 1 } });
  studio.engine.ingest({ eventType: 'BOOST', source: 'test', payload: { nickname: '로켓2', count: 1 } });
  await new Promise((r) => setTimeout(r, 30));
  const texts = out.filter((m) => m.module === 'entry').map((m) => m.data.text);
  assert.deepStrictEqual(texts, ['🚀 로켓1님이 5번째 부스트를 보냈어요!', '🚀 로켓2님이 부스트를 보냈어요!']);
  out.length = 0;
  studio.patchSettings({ design: { boost: { showIn: 'own' } } });
  studio.engine.ingest({ eventType: 'BOOST', source: 'test', payload: { nickname: '로켓3', nth: 3, count: 1 } });
  await new Promise((r) => setTimeout(r, 30));
  assert.strictEqual(out.find((m) => m.module === 'boost').data.kind, '3번째 부스트');
});

test('자동 채팅: "스트리머" 배지 채팅으로 본인 닉네임을 알아내 본인 입장에는 인사하지 않는다', async (t) => {
  const { db, studio } = await setup();
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 3_000_000 });
  const sent = [];
  studio.autoChat.sender = async (text) => { sent.push(text); return { ok: true }; };
  studio.status.broadcast = 'connected';
  studio.status.zepetoWindow = true;
  studio.saveSetting('collector', { ...studio.settings.collector, lastStreamer: '⌬ 통신함 𝓥₊·' }); // 방송 제목의 이름은 채팅 닉네임과 다르다
  studio.patchSettings({ autoChat: { enabled: true } });
  studio.engine.ingest({ eventType: 'CHAT_MESSAGE', source: 'zepeto-web', payload: { nickname: '통신함 V·', message: '안녕하세요😊', isStreamer: true } });
  t.mock.timers.tick(0); await flush();
  assert.strictEqual(studio.myNickname(), '통신함 V·');
  studio.engine.ingest({ eventType: 'VIEWER_JOIN', source: 'zepeto-web', payload: { nickname: '통신함 V·' } });
  studio.engine.ingest({ eventType: 'VIEWER_JOIN', source: 'zepeto-web', payload: { nickname: '루나토끼' } });
  t.mock.timers.tick(5000); await flush(); await flush();
  assert.deepStrictEqual(sent, ['루나토끼님 어서오세요! 반가워요 😊']);
  studio.patchSettings({ autoChat: { enabled: false } });
  db.close();
});

// ---------- 럭키드롭 · 안내 문구 ----------
test('럭키드롭: 진행 중에는 자동 채팅과 부스트·팔로우 알림을 쉬고, 끝나면 돌아온다', async (t) => {
  const { db, studio, out } = await setup();
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 3_000_000 });
  const sent = [];
  studio.autoChat.sender = async (text) => { sent.push(text); return { ok: true }; };
  studio.status.broadcast = 'connected';
  studio.status.zepetoWindow = true;
  studio.startSession();
  studio.patchSettings({ autoChat: { enabled: true } });
  assert.throws(() => studio.startLuckyDrop(), /미션/);
  studio.patchSettings({ luckyDrop: { mission: '팔로우하기', seconds: 60 } });
  const ev = (eventType, nickname) => studio.engine.ingest({ eventType, source: 'zepeto-web', payload: { nickname } });
  ev('BOOST', '전'); // 묶는 중이던 감사 메시지도 버린다
  studio.startLuckyDrop();
  out.length = 0;
  ev('BOOST', '가'); ev('FOLLOW', '나'); ev('DONATION', '다');
  t.mock.timers.tick(20000); await flush();
  assert.deepStrictEqual(sent, []);
  assert.ok(!out.some((m) => m.module === 'entry'), '알림 숨김');
  assert.ok(out.some((m) => m.module === 'donation'), '후원 알림은 유지');
  assert.strictEqual(db.all("SELECT * FROM events WHERE type='FOLLOW'").length, 1, '기록은 남김');
  studio.luckyDrop.adjust(10);
  t.mock.timers.tick(45000);
  assert.ok(studio.luckyDrop.active);
  t.mock.timers.tick(5000);
  assert.strictEqual(studio.overlayState().luckyDrop.ended, true);
  out.length = 0;
  ev('FOLLOW', '라');
  t.mock.timers.tick(3000); await flush();
  assert.deepStrictEqual(sent, ['라님 팔로우 감사합니다! 💕']);
  assert.ok(out.some((m) => m.module === 'entry'));
  t.mock.timers.tick(8000);
  assert.strictEqual(studio.status.luckyDrop, null);
  studio.patchSettings({ autoChat: { enabled: false } });
  db.close();
});

test('럭키드롭: 저장된 배치에 안내판을 한 번만 추가한다', async () => {
  const { db, studio } = await setup();
  const without = (L) => ({ ...L, elements: L.elements.filter((e) => e.module !== 'luckyDrop') });
  studio.saveSetting('layout', without(studio.settings.layout));
  db.run("DELETE FROM settings WHERE key='__luckyDropLayout'");
  const s2 = new Studio(db);
  assert.strictEqual(s2.settings.layout.elements.filter((e) => e.module === 'luckyDrop').length, 1);
  s2.saveSetting('layout', without(s2.settings.layout));
  assert.ok(!new Studio(db).settings.layout.elements.some((e) => e.module === 'luckyDrop'), '직접 지우면 다시 넣지 않음');
  db.close();
});

test('조용한 방송 안내만 지우고 다른 오류는 남긴다', () => {
  const { QUIET_FIRST, QUIET_CHAT, clearQuietNotice } = require('../electron/notices');
  for (const m of [QUIET_FIRST, QUIET_CHAT]) {
    const st = { lastError: m };
    assert.ok(clearQuietNotice(st));
    assert.strictEqual(st.lastError, '');
  }
  const st = { lastError: '제페토 페이지를 열지 못했습니다' };
  assert.ok(!clearQuietNotice(st));
  assert.strictEqual(st.lastError, '제페토 페이지를 열지 못했습니다');
});

test('색깔별 테마: 글자가 잘 읽히고, 적용해도 글꼴은 유지된다', async () => {
  const { THEMES, contrast } = require('../electron/defaults');
  const ids = Object.keys(THEMES).filter((k) => !THEMES[k].font);
  assert.strictEqual(ids.length, 28);
  for (const id of ids) {
    const t = THEMES[id], bg = t.group === 'dark' ? t.bg : '#ffffff', nicks = [t.nick, t.vipNick || t.vip, t.managerNick || t.manager, t.ink || t.accent];
    assert.ok(contrast(t.text, bg) >= 7, `${id} 글자`);
    for (const c of nicks) assert.ok(contrast(c, bg) >= 4.5, `${id} 닉네임·숫자`);
    assert.ok(contrast(t.vip, '#3a3a4a') >= 4.5 && contrast(t.manager, '#3a3a4a') >= 4.5 && contrast(t.pct, t.accent) >= 4.5 && (!t.track || contrast(t.pct, t.track) >= 4.5), `${id} 배지`);
  }
  const { db, studio } = await setup();
  studio.patchSettings({ design: { font: '"Jua"' } });
  studio.applyTheme('greenDark');
  assert.strictEqual(studio.settings.design.font, '"Jua"');
  assert.strictEqual(studio.settings.design.colors.accent, THEMES.greenDark.accent);
  studio.applyTheme('red', 'gemGoal');
  assert.strictEqual(studio.settings.design.moduleThemes.gemGoal.colors.bar, THEMES.red.accent);
  assert.strictEqual(studio.settings.design.colors.accent, THEMES.greenDark.accent, '다른 모듈은 그대로');
  db.close();
});

test('글씨 두께: 모듈별로 저장되고, 테마를 바꿔도 유지된다', async () => {
  const { db, studio } = await setup();
  assert.deepStrictEqual(studio.settings.design.fontWeights, {}, '기본은 실시간 채팅과 같은 두께(400)');
  studio.patchSettings({ design: { fontWeights: { donation: 700 } } });
  studio.patchSettings({ design: { fontWeights: { entry: 300 } } });
  studio.applyTheme('greenDark');
  studio.applyTheme('red', 'donation');
  studio.resetModuleColors('donation');
  assert.deepStrictEqual(studio.settings.design.fontWeights, { donation: 700, entry: 300 });
  db.close();
});

test('후원 상품 사진: 선물 목록에서 채우고, 후원 줄에 사진이 없어도 알림에 나온다', async () => {
  const { db, studio, out } = await setup();
  const last = async () => { await new Promise((r) => setTimeout(r, 30)); return out.filter((m) => m.module === 'donation').pop().data; };
  assert.strictEqual(studio.sampleGift(), null);
  studio.saveSetting('knownGifts', [{ name: '왕관', image: '', firstSeen: 1 }]);
  studio.mergeGiftCatalog([{ name: '왕관', image: 'https://x/crown#' }, { name: '케이크', image: 'javascript:alert(1)' }]);
  assert.deepStrictEqual(studio.settings.knownGifts.map((g) => g.image), ['https://x/crown', ''], 'https 주소만 저장');
  studio.engine.ingest({ eventType: 'DONATION', source: 'zepeto-web', eventId: 'p1', payload: { nickname: 'a', item: '왕관', count: 1 } });
  assert.strictEqual((await last()).itemImage, 'https://x/crown');
  studio.engine.ingest({ eventType: 'DONATION', source: 'zepeto-web', eventId: 'p2', payload: { nickname: 'a', item: '왕관', count: 1, itemImage: 'https://x/live.png' } });
  assert.strictEqual((await last()).itemImage, 'https://x/live.png', '후원 줄의 사진 우선');
  studio.engine.ingest({ eventType: 'DONATION', source: 'zepeto-web', eventId: 'p3', payload: { nickname: 'a', item: '모르는 선물', count: 1 } });
  assert.strictEqual((await last()).itemImage, '');
  studio.runTest('donation');
  assert.strictEqual((await last()).itemImage, 'https://x/crown', '테스트 후원도 사진 표시');
  // 실제 제페토 선물 목록은 사진 주소 대신 ID만 준다
  const mic = 'https://asset-zepetoful.zepeto.io/6R/ttn7jks47ozr/6RxcI3Wk88DV4xgFbE1wQKy/en';
  studio.mergeGiftCatalog([{ name: '케이크', image: '6RxcI3Wk88DV4xgFbE1wQKy#' }]);
  assert.strictEqual(studio.settings.knownGifts.find((g) => g.name === '케이크').image, mic, 'ID를 주소로 바꿔 빈 사진을 채움');
  studio.engine.ingest({ eventType: 'DONATION', source: 'zepeto-web', eventId: 'p4', payload: { nickname: 'a', item: '새 선물', count: 1, itemImage: '6RxcI3Wk88DV4xgFbE1wQKy#' } });
  assert.strictEqual((await last()).itemImage, mic, '처음 받은 선물도 바로 사진 표시');
  assert.strictEqual(studio.settings.knownGifts.find((g) => g.name === '새 선물').image, mic);
  db.close();
});

test('선물 젬 값: 제페토 목록의 값을 자동으로 쓰고, 직접 정한 값이 우선', async () => {
  const { db, studio, out } = await setup();
  const { parseCatalog, fetchCatalog, DEFAULT_GIFTS } = require('../electron/gift-catalog');
  let n = 0;
  const give = async (item, extra = {}) => {
    studio.engine.ingest({ eventType: 'DONATION', source: 'zepeto-web', eventId: 'gp' + ++n, payload: { nickname: 'a', item, count: 1, ...extra } });
    await new Promise((r) => setTimeout(r, 30));
    const d = out.filter((m) => m.module === 'donation').pop().data;
    return [d.gems, d.gemsKnown];
  };
  const micId = '6RxcI3Wk88DV4xgFbE1wQKy';
  const micUrl = `https://asset-zepetoful.zepeto.io/6R/ttn7jks47ozr/${micId}/en`;
  studio.saveSetting('knownGifts', [{ name: 'ZOY 마이크', image: micUrl, firstSeen: 1 }]);
  studio.saveSetting('giftValues', { 왕관: 77, 꽃: 0 });
  studio.mergeGiftCatalog(DEFAULT_GIFTS);
  assert.ok(studio.settings.knownGifts.filter((g) => g.catalog).every((g) => /^https:/.test(g.image) && g.price > 0), '모든 기본 선물에 사진과 젬 값');
  assert.deepStrictEqual(await give('마이크'), [10, true]);
  assert.deepStrictEqual(await give('하트', { count: 3 }), [15, true], '수량만큼 곱함');
  assert.deepStrictEqual(await give('ZOY 마이크'), [10, true], '이름이 바뀐 선물은 같은 사진으로 찾음');
  assert.deepStrictEqual(await give('새 이름 마이크', { itemImage: micUrl }), [10, true]);
  assert.deepStrictEqual(await give('왕관'), [77, true], '직접 정한 값 우선');
  assert.deepStrictEqual(await give('꽃'), [0, true], '직접 정한 0도 유지');
  assert.deepStrictEqual(await give('모르는 선물'), [0, false]);
  // 최신 목록: 값이 바뀌면 따라가고, 젬이 아닌 재화의 값은 쓰지 않는다
  const items = await fetchCatalog(async () => ({ contents: [{ title: '마이크', price: 12, isZem: true, thumbnail: micId + '#' }, { title: '코인 선물', price: 900, isZem: false, thumbnail: '' }] }));
  studio.mergeGiftCatalog(items);
  assert.deepStrictEqual(await give('마이크'), [12, true]);
  assert.deepStrictEqual(await give('코인 선물'), [0, false]);
  // 라이브 창에서 읽은 목록(젬 값 없음)이 가격을 지우지 않는다
  studio.mergeGiftCatalog([{ name: '마이크', image: micId + '#' }]);
  assert.deepStrictEqual(await give('마이크'), [12, true]);
  assert.deepStrictEqual(parseCatalog(null), []);
  await assert.rejects(fetchCatalog(async () => ({})));
  db.close();
});

test('나오는 방향: 예전 설정은 왼쪽 그대로이고, 상자를 옮기면 겹치는 모듈도 자리를 바꾼다', () => {
  const { DEFAULT_SETTINGS } = require('../electron/defaults');
  const { deepMerge } = require('../electron/studio');
  const { moveToSide, sideOf } = require('../electron/layout-side');
  const old = JSON.parse(JSON.stringify(DEFAULT_SETTINGS.design));
  delete old.chat.side; delete old.entry.side; delete old.boost.side;
  const now = deepMerge(JSON.parse(JSON.stringify(DEFAULT_SETTINGS.design)), old);
  assert.deepStrictEqual([now.chat.side, now.entry.side, now.boost.side], ['left', 'left', '']);
  const L = DEFAULT_SETTINGS.layout;
  const box = (l, m) => l.elements.find((e) => e.module === m);
  const apart = (l) => l.elements.every((a, i) => l.elements.every((b, k) => k <= i || a.module === 'luckyDrop' || b.module === 'luckyDrop' || !(a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h)));
  const c = moveToSide(L, 'chat', 'right');
  assert.deepStrictEqual([c.moved, box(c.layout, 'chat').x, sideOf(c.layout, box(c.layout, 'chat'))], [['chat'], 340, 'right']);
  const e = moveToSide(L, 'entry', 'right');
  assert.deepStrictEqual([e.moved.sort(), e.overlap, apart(e.layout)], [['boost', 'entry', 'ranking'], false, true]);
  assert.strictEqual(box(L, 'entry').x, 40, '원래 배치는 건드리지 않는다');
  assert.deepStrictEqual(moveToSide(L, 'chat', 'left').moved, []);
  const locked = { ...L, elements: L.elements.map((x) => (x.module === 'ranking' ? { ...x, locked: true } : x)) };
  assert.strictEqual(moveToSide(locked, 'entry', 'right').overlap, true);
  assert.throws(() => moveToSide({ ...L, elements: [] }, 'chat', 'right'), /찾지 못/);
});
