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
  const studio = new Studio(db, { appVersion: '0.1.0' });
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
  const rm = new RulesManager(dir, '0.1.0');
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
