const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const WebSocket = require('ws');
const { Database } = require('../electron/db');
const { Studio } = require('../electron/studio');
const { LocalServer } = require('../electron/server');
const { TranslateService } = require('../electron/translate');
const { SecretStore } = require('../electron/translate/secret');
const { Limits } = require('../electron/translate/limits');
const { Gate } = require('../electron/translate/gate');
const { normalize, LANG_CODES } = require('../electron/translate/config');
const { GEMMA, FLASH } = require('../electron/translate/translator-gemini');
const { candidates } = require('../electron/translate/comments');
const { mockGemini, KEY } = require('./mock-gemini');

const OVERLAY = path.join(__dirname, '..', 'overlay');
const safeStorage = { isEncryptionAvailable: () => true, encryptString: (s) => Buffer.from(s).map((b) => b ^ 90), decryptString: (b) => Buffer.from(b).map((x) => x ^ 90).toString() };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 4000) { const end = Date.now() + ms; while (Date.now() < end) { if (fn()) return; await wait(10); } assert.fail('시간 초과: ' + fn); }

async function setup(opts, { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zls-tr-')), key = true, langs = ['ja', 'en'] } = {}) {
  const mock = await mockGemini(opts);
  const sent = [];
  const db = new Database(dir);
  await db.open();
  const mic = { calls: [], start(o) { this.calls.push(['start', o]); }, stop() { this.calls.push(['stop']); }, configure(o) { this.calls.push(['configure', o]); } };
  const make = () => new TranslateService({ db, secret: new SecretStore(dir, safeStorage), mic, overlayDir: OVERLAY, filesDir: path.join(dir, 'subtitles'), engineOptions: mock.engineOptions, sendChat: async (text, nick) => { sent.push([nick, text]); return mock.sendResult || { ok: true }; } });
  const tr = make();
  if (key) await tr.setKey(KEY);
  tr.patch({ targets: Object.fromEntries(LANG_CODES.map((l) => [l, { on: langs.includes(l) }])) });
  const speak = () => { const b = Buffer.alloc(3200, 1); for (let i = 0; i < 4; i++) tr.onMicAudio(b); tr.onMicPause(); };
  const close = () => { tr.shutdown(); mock.close(); db.db && db.close(); };
  return { sent, mock, db, mic, tr, dir, speak, make, close };
}
const done = (tr, n, lang) => () => tr.pipe?.items[n]?.langs[lang]?.status === 'done';

test('번역: 말한 문장을 켠 언어로만 원문에서 바로 번역한다', async () => {
  const x = await setup({}, { langs: ['ja', 'zh-CN', 'en', 'zh-TW'] });
  x.tr.patch({ enabled: true });
  await until(() => x.tr.st.stt === 'ready');
  assert.deepStrictEqual(x.mock.sessions[0].setup.inputAudioTranscription.languageCodes, ['ko-KR']);
  x.speak();
  await until(done(x.tr, 0, 'zh-TW'));
  assert.strictEqual(x.mock.calls.length, 1, '무료 요금제는 모든 언어를 한 번에 요청');
  assert.deepStrictEqual(x.mock.calls[0].langs, ['ja', 'zh-CN', 'en', 'zh-TW']);
  assert.strictEqual(x.mock.calls[0].input.items[0].text, x.mock.say[0]);
  assert.match(x.mock.calls[0].system, /never convert the zh-CN text/);
  assert.deepStrictEqual(Object.keys(x.tr.pipe.items[0].langs), ['ja', 'zh-CN', 'en', 'zh-TW']);
  x.close();
});

test('번역: 7개 언어 동시, 유료 요금제는 언어별로 따로 요청', async () => {
  const x = await setup({}, { langs: LANG_CODES });
  x.tr.testText('첫 문장입니다');
  await until(() => LANG_CODES.every((l) => done(x.tr, 0, l)()));
  assert.strictEqual(x.mock.calls.length, 1);
  x.tr.patch({ plan: 'paid' });
  x.tr.testText('둘째 문장입니다');
  await until(() => LANG_CODES.every((l) => done(x.tr, 1, l)()));
  assert.deepStrictEqual(x.mock.calls.slice(1).map((c) => c.langs.length), Array(7).fill(1));
  x.close();
});

test('번역: 한 언어만 실패해도 나머지는 나오고, 그 언어만 다시 요청한다', async () => {
  let broken = true;
  const x = await setup({ onCall: () => broken && { omit: ['en'] } });
  x.tr.testText('안녕하세요');
  await until(() => x.tr.pipe.items[0].langs.en.status === 'failed');
  assert.strictEqual(x.tr.pipe.items[0].langs.ja.status, 'done');
  assert.deepStrictEqual(x.mock.calls.map((c) => c.langs), [['ja', 'en'], ['en'], ['en']]);
  broken = false;
  x.tr.limits.state.get('gemini-3.5-flash-lite').tokens = 3;
  assert.strictEqual(x.tr.retry(x.tr.pipe.items[0].id, 'en'), true);
  assert.strictEqual(x.tr.retry(x.tr.pipe.items[0].id, 'ja'), false, '성공한 언어는 다시 요청하지 않는다');
  await until(done(x.tr, 0, 'en'));
  assert.deepStrictEqual(x.mock.calls.at(-1).langs, ['en']);
  x.close();
});

test('번역: 중복 문장·말버릇·빈 문장은 걸러지고, 같은 문장은 캐시를 쓴다', async () => {
  const x = await setup();
  const pipe = x.tr.ensurePipe();
  assert.ok(pipe.add('감사합니다'));
  assert.strictEqual(pipe.add('감사합니다.'), null);
  for (const s of ['', '   ', '...', '음', '어...', '♪']) assert.strictEqual(pipe.add(s), null, s);
  await until(done(x.tr, 0, 'en'));
  pipe.last = null;
  pipe.add('감사합니다');
  assert.strictEqual(pipe.items[1].langs.en.status, 'done');
  assert.strictEqual(x.mock.calls.length, 1);
  x.close();
});

test('번역: 분당 한도가 차면 밀린 문장을 묶고, 하루 한도가 차면 다음 모델로 넘어간다', async () => {
  const x = await setup({ onCall: (c) => c.model === 'gemini-3.5-flash-lite' && { status: 429, body: { error: { status: 'RESOURCE_EXHAUSTED', details: [{ quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier' }] } } } });
  x.tr.testText('첫째 문장');
  await until(done(x.tr, 0, 'en'));
  assert.deepStrictEqual(x.mock.calls.map((c) => c.model), ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite']);
  for (const m of GEMMA) { x.tr.limits.state.get(m).until = Date.now() + 200; }
  const s = x.tr.limits.state.get('gemini-3.1-flash-lite');
  s.tokens = 0; s.at = Date.now();
  for (const t of ['둘째 문장', '셋째 문장', '넷째 문장']) x.tr.pipe.add(t);
  await wait(50);
  assert.strictEqual(x.mock.calls.length, 2, '한도를 넘겨 보내지 않는다');
  s.tokens = 1;
  x.tr.pipe.pump();
  await until(done(x.tr, 3, 'en'));
  assert.strictEqual(x.mock.calls.length, 3);
  assert.strictEqual(x.mock.calls[2].input.items.length, 3);
  assert.deepStrictEqual(x.mock.calls[2].input.context, ['첫째 문장']);
  x.tr.limits.hit('gemini-3.1-flash-lite', { kind: 'quota', daily: true });
  x.tr.pipe.add('다른 문장');
  await until(done(x.tr, 4, 'en'));
  assert.strictEqual(x.mock.calls[3].model, 'gemma-4-26b-a4b-it', 'Flash-Lite를 다 쓰면 Gemma 4로 이어진다');
  for (const m of GEMMA) x.tr.limits.hit(m, { kind: 'quota', daily: true });
  x.tr.pipe.add('다섯째 문장');
  assert.strictEqual(x.tr.pipe.items[5].langs.en.status, 'failed');
  assert.strictEqual(x.tr.state().problemKind, 'daily');
  x.close();
});

test('번역: 어느 1분을 잡아도 무료 요청은 모델마다 10번을 넘지 않고, 하루가 지나면 다시 열린다', () => {
  let t = Date.parse('2026-12-25T00:00:00Z');
  const l = new Limits(['a'], 'free', null, () => t);
  const times = [];
  for (let i = 0; i < 3000; i++) { if (l.take().model) times.push(t); t += 100; }
  for (const s of times) assert.ok(times.filter((x) => x >= s && x < s + 60000).length <= 10);
  l.hit('a', { kind: 'quota', daily: true });
  assert.strictEqual(l.take().wait, Infinity);
  assert.strictEqual(new Date(l.resetAt()).toISOString(), '2026-12-25T08:00:00.000Z'); // 한국 시간 오후 5시
  t = l.resetAt() + 1000;
  assert.strictEqual(l.take().model, 'a');
});

test('번역: 너무 오래 밀린 문장은 버린다', async () => {
  const x = await setup();
  const p = x.tr.ensurePipe();
  p.staleMs = 30;
  for (const s of x.tr.limits.state.values()) s.tokens = 0;
  p.add('늦은 문장');
  await wait(60); p.pump();
  assert.strictEqual(p.items[0].langs.en.status, 'skipped');
  assert.strictEqual(x.mock.calls.length, 0);
  x.close();
});

test('용어 사전: 문장에 나온 용어만 언어별로 넘기고, 음성 인식에도 알려 준다', async () => {
  const x = await setup();
  x.tr.patch({ glossary: [{ source: '연월', en: 'Yeonwol', ja: 'ヨンウォル' }, { source: '쿠지', en: 'Kuji' }], enabled: true });
  await until(() => x.tr.st.stt === 'ready');
  assert.deepStrictEqual(x.mock.sessions[0].setup.inputAudioTranscription.customVocabulary, ['연월', '쿠지']);
  x.tr.testText('연월님 어서 오세요');
  await until(done(x.tr, 0, 'en'));
  const sys = x.mock.calls[0].system;
  assert.match(sys, /"연월": ja="ヨンウォル", en="Yeonwol"/);
  assert.doesNotMatch(sys, /쿠지/);
  assert.match(sys, /ordinary meaning/);
  x.close();
});

test('음성 인식: 끊기면 다시 연결하고, 그동안의 소리를 이어서 보낸다', async () => {
  const x = await setup();
  x.tr.patch({ enabled: true });
  await until(() => x.tr.st.stt === 'ready');
  const down = new Promise((r) => x.tr.stt.on('state', (v) => v === 'reconnecting' && r()));
  x.mock.sessions[0].ws.terminate();
  await down;
  x.speak();
  await until(done(x.tr, 0, 'en'));
  assert.strictEqual(x.mock.sessions.length, 2);
  assert.strictEqual(x.mock.audio, 4);
  x.close();
});

test('음성 인식: 열리자마자 끊기기를 되풀이하면 간격을 늘려 다시 연결한다', async () => {
  const x = await setup({ onSetup: () => null });
  x.tr.patch({ enabled: true });
  const t = setInterval(() => x.mock.sessions.forEach((s) => s.setup && s.ws.terminate()), 2);
  await wait(500);
  clearInterval(t);
  assert.ok(x.mock.sessions.length <= 6, `연결 ${x.mock.sessions.length}번`);
  x.close();
});

test('음성 인식: 연결 시간 제한 전에 말이 끊긴 틈에 새 연결로 넘어가며 마지막 문장을 잃지 않는다', async () => {
  const x = await setup();
  x.mock.engineOptions.stt.rotateMs = 0;
  x.tr.patch({ enabled: true });
  await until(() => x.tr.st.stt === 'ready');
  await wait(5);
  x.speak();
  await until(done(x.tr, 0, 'en'));
  await until(() => x.mock.sessions.length === 2 && x.tr.st.stt === 'ready');
  x.close();
});

test('음성 인식: 새 모델이 없거나 선택 항목을 거부하면 대안으로 넘어간다', async () => {
  const x = await setup({ onSetup: (s) => (s.model.includes('transcribe-live-1') ? [1008, 'models/gemini-transcribe-live-1 is not found for API version v1beta'] : s.inputAudioTranscription.customVocabulary ? [1007, 'Invalid JSON payload: Unknown name "customVocabulary"'] : null) });
  x.tr.patch({ glossary: [{ source: '레이', en: 'Ray' }], enabled: true });
  await until(() => x.tr.st.stt === 'ready');
  assert.strictEqual(x.mock.sessions.at(-1).setup.model, 'models/gemini-3.5-transcribe-live');
  x.close();
});

test('API 키: 없으면 켜지 못하고, 잘못된 키는 저장하지 않으며, DB와 백업에 남지 않는다', async () => {
  const x = await setup({}, { key: false });
  assert.throws(() => x.tr.patch({ enabled: true }), /API 키를 등록/);
  assert.throws(() => x.tr.testText('안녕'), /API 키를 등록/);
  await assert.rejects(x.tr.setKey('wrong-key-1234567890abcdef'), /올바르지 않/);
  assert.strictEqual(x.tr.state().hasKey, false);
  await x.tr.setKey(KEY);
  const backup = path.join(x.dir, 'b.db');
  x.db.backupTo(backup);
  assert.ok(!fs.readFileSync(backup).includes(KEY));
  assert.ok(!fs.readFileSync(path.join(x.dir, 'translate-key.dat')).includes(KEY));
  assert.ok(!JSON.stringify(x.tr.state()).includes(KEY), '화면으로도 키를 보내지 않는다');
  x.close();
});

test('API 키가 방송 중 무효가 되면 멈추고 안내한다', async () => {
  const x = await setup({ onSetup: () => [1008, 'API key not valid'] });
  x.tr.patch({ enabled: true });
  await until(() => x.tr.st.stt === 'error');
  assert.match(x.tr.state().sttError, /키가 올바르지/);
  await wait(100);
  assert.strictEqual(x.mock.sessions.length, 1, '계속 다시 시도하지 않는다');
  x.close();
});

test('설정: 껐다 켜거나 다시 실행해도 유지되고, 기존 설정과 섞이지 않는다', async () => {
  const x = await setup({}, { langs: ['th', 'es'] });
  x.tr.patch({ styles: { th: { fontSize: 60 } }, speaker: 'female', enabled: true });
  x.tr.patch({ enabled: false });
  const again = x.make();
  assert.deepStrictEqual(again.activeLangs(), ['es', 'th']);
  assert.strictEqual(again.config.styles.th.fontSize, 60);
  assert.strictEqual(again.config.styles.es.fontSize, undefined);
  assert.strictEqual(again.secret.get(), KEY);
  const studio = new Studio(x.db);
  assert.ok(!Object.keys(studio.settings).some((k) => /translate/i.test(k)));
  again.patch({ styles: { th: { fontSize: null } } });
  assert.strictEqual(again.config.styles.th.fontSize, undefined, '공통 디자인으로 되돌리기');
  assert.deepStrictEqual(normalize({ targets: 'x', styles: null, glossary: [null, { source: 1 }], sensitivity: 'a' }).glossary, [{ source: '1' }]);
  x.close();
});

test('꺼져 있으면 마이크·연결·요청이 전혀 없다', async () => {
  const x = await setup();
  x.mic.calls.length = 0;
  x.tr.init();
  x.speak();
  await wait(50);
  assert.deepStrictEqual([x.mic.calls.length, x.mock.sessions.length, x.mock.calls.length], [0, 0, 0]);
  x.close();
});

test('자막 주소: 언어별로 그 언어만, 통합은 표시로 켠 언어만 보내고 기존 오버레이와 섞이지 않는다', async () => {
  const x = await setup();
  const studio = new Studio(x.db);
  const server = new LocalServer(studio, { overlayDir: OVERLAY, assetsDir: os.tmpdir(), onExtensionMessage() {}, onExtensionStatus() {}, subtitles: x.tr.subs });
  await server.start(0);
  const port = server.server.address().port;
  const get = (p) => fetch(`http://127.0.0.1:${port}${p}`).then((r) => r.status);
  for (const l of [...LANG_CODES, 'all', 'zh-tw']) assert.strictEqual(await get(`/subtitle/${l}`), 200, l);
  assert.deepStrictEqual([await get('/subtitle/fr'), await get('/subtitle-static/subtitle.js'), await get('/subtitle-static/index.html'), await get('/overlay/chat')], [404, 200, 404, 200]);
  const open = async (page, headers) => { const got = []; const ws = new WebSocket(`ws://127.0.0.1:${port}/subtitle-ws?page=${page}`, { headers }); ws.on('message', (b) => got.push(JSON.parse(b))); ws.on('error', () => got.push('error')); await until(() => got.length); return { ws, got, lines: () => got.filter((m) => m.type === 'line').map((m) => m.lang) }; };
  const en = await open('en'), ja = await open('ja'), all = await open('all');
  assert.strictEqual((await open('en', { Origin: 'https://evil.example' })).got[0], 'error');
  assert.strictEqual(studio.status.overlayClients, 0);
  x.tr.testText('안녕하세요');
  await until(() => all.lines().length === 2);
  assert.deepStrictEqual([en.lines(), ja.lines()], [['en'], ['ja']]);
  x.tr.patch({ targets: { ja: { show: false } } });
  await until(() => all.got.at(-1).type === 'config');
  assert.deepStrictEqual(all.got.at(-1).langs.map((l) => l.code), ['en']);
  x.tr.testText('반갑습니다');
  await until(() => all.lines().length === 3);
  await wait(30);
  assert.deepStrictEqual(ja.lines(), ['ja']);
  for (const c of [en, ja, all]) c.ws.terminate();
  server.stop(); server.server.closeAllConnections();
  x.close();
});

test('텍스트 파일: 언어별로 쓰고, 표시 시간이 지나거나 끄면 비운다', async () => {
  const x = await setup();
  x.tr.patch({ fileOutput: true, styles: { common: { durationSec: 1 } } });
  x.tr.testText('안녕하세요');
  const f = (n) => path.join(x.dir, 'subtitles', n);
  const read = (n) => { try { return fs.readFileSync(f(n), 'utf8'); } catch { return null; } };
  await until(() => read('all.txt')?.includes('[en]') && read('en.txt'));
  assert.strictEqual(read('en.txt'), '[en] 안녕하세요');
  assert.strictEqual(read('all.txt'), '[ja] 안녕하세요\r\n[en] 안녕하세요');
  await until(() => read('en.txt') === '' && read('all.txt') === '');
  x.close();
});

test('말소리 구간: 조용할 때와 짧은 잡음은 보내지 않고, 말이 끊기면 문장을 끝낸다', () => {
  const g = new Gate(60);
  const loud = new Float32Array(1600).fill(0.1), quiet = new Float32Array(1600).fill(0.0005);
  const run = (list) => list.map((c) => g.push(c));
  assert.ok(run([quiet, quiet, loud, quiet, quiet]).every((r) => !r.send.length && !r.pause));
  const r = run([loud, loud, loud, ...Array(7).fill(quiet)]);
  assert.strictEqual(r[1].send.length, 5, '말 시작 부분을 앞에서부터 이어 보낸다');
  assert.deepStrictEqual(r.map((v) => v.pause), [...Array(9).fill(false), true]);
  const long = run(Array(260).fill(loud));
  assert.strictEqual(long.filter((v) => v.pause).length, 1, '쉬지 않고 말해도 20초마다 끊는다');
});

test('말하는 언어와 같은 언어로는 번역하지 않는다', async () => {
  const x = await setup();
  x.tr.patch({ inputLang: 'en' });
  assert.deepStrictEqual(x.tr.activeLangs(), ['ja']);
  x.tr.patch({ autoDetect: true });
  assert.deepStrictEqual(x.tr.activeLangs(), ['ja', 'en']);
  x.close();
});

test('Gemma 4: 한도 우선이면 처음부터 쓰고, 생각을 끄며, 답 형식을 거부하면 형식 없이 다시 요청한다', async () => {
  const x = await setup({ onCall: (c) => (c.config.responseSchema ? { status: 400, body: { error: { status: 'INVALID_ARGUMENT', message: 'JSON mode is not enabled for this model' } } } : null) });
  x.tr.patch({ modelMode: 'volume' });
  x.tr.testText('안녕하세요');
  await until(done(x.tr, 0, 'en'));
  assert.deepStrictEqual(x.mock.calls.map((c) => [c.model, Boolean(c.config.responseSchema), c.config.thinkingConfig?.thinkingLevel]), [[GEMMA[0], true, 'MINIMAL'], [GEMMA[0], false, 'MINIMAL']]);
  assert.strictEqual(x.tr.pipe.items[0].langs.ja.text, '[ja] 안녕하세요');
  x.tr.testText('반가워요');
  await until(done(x.tr, 1, 'en'));
  assert.strictEqual(x.mock.calls.length, 3, '다음부터는 바로 통하는 형식으로 요청');
  assert.ok(!x.tr.translator.order('subtitle', { plan: 'paid', modelMode: 'volume' }).some((m) => GEMMA.includes(m)), '유료에서는 무료 전용 모델을 쓰지 않는다');
  x.close();
});

test('외국어 댓글: 켠 언어일 수 있는 댓글만 고른다', () => {
  const all = LANG_CODES;
  const c = (t, l = all) => candidates(t, l).join();
  assert.strictEqual(c('오늘 방송 재밌어요 lol'), '');
  assert.strictEqual(c('ㅋㅋㅋㅋ'), '');
  for (const t of ['😊😊', '12345', '!!!', 'https://example.com', '❤️', 'w']) assert.strictEqual(c(t), '', t);
  assert.strictEqual(c('かわいい！'), 'ja');
  assert.strictEqual(c('かわいい！', ['en']), '');
  assert.strictEqual(c('สวยมาก'), 'th');
  assert.strictEqual(c('你好可爱'), 'zh-CN,zh-TW,ja'.split(',').join());
  assert.strictEqual(c('你好', ['zh-TW', 'en']), 'zh-TW');
  assert.strictEqual(c('so cute!!', ['es', 'th']), 'es');
  assert.strictEqual(c('so cute!!', ['ja', 'th']), '');
});

test('외국어 댓글: 해석과 추천 답변을 만들고, 켜지 않은 언어는 목록에 올리지 않는다', async () => {
  const x = await setup();
  x.tr.onComment({ nickname: 'Amy', text: 'You look great' });
  await wait(30);
  assert.strictEqual(x.mock.calls.length, 0, '꺼져 있으면 요청하지 않는다');
  x.tr.patch({ comments: { on: true } });
  for (const [nickname, text] of [['Amy', 'You look great'], ['Amy', 'You look great!'], ['유키', 'かわいい！'], ['Luc', 'Bonjour à tous'], ['민수', '안녕하세요'], ['Som', 'สวยมาก']]) x.tr.onComment({ nickname, text });
  await until(() => x.tr.comments.items.length === 2 && !x.tr.comments.active);
  assert.strictEqual(x.mock.calls.length, 1, '여러 댓글을 묶어 한 번에');
  assert.strictEqual(x.mock.calls[0].model, GEMMA[1], '자막과 다른 모델을 써서 한도를 나눈다');
  assert.deepStrictEqual(x.mock.calls[0].input.items.map((i) => i.text), ['You look great', 'かわいい！', 'Bonjour à tous']);
  assert.ok(!JSON.stringify(x.mock.calls[0].input).includes('Amy'), '닉네임은 보내지 않는다');
  const [a, b] = x.tr.state().comments.items;
  assert.deepStrictEqual([a.lang, a.meaning, a.replies.length, b.lang], ['en', '해석: You look great', 1, 'ja'], '100자를 넘는 추천 답변은 뺀다');
  assert.strictEqual(x.sent.length, 0, '자동으로 답하지 않는다');
  x.close();
});

test('외국어 댓글: 내가 쓴 답변을 번역하고, 보내기를 눌렀을 때만 채팅에 보낸다', async () => {
  const x = await setup({ onCall: (c) => (c.kind === 'reply' ? { wrap: '```' } : null) });
  x.tr.patch({ comments: { on: true, suggest: false }, glossary: [{ source: '연월', en: 'Yeonwol' }] });
  x.tr.onComment({ nickname: 'Amy', text: 'hello there' });
  await until(() => x.tr.comments.items[0]?.status === 'done');
  const { id, replies } = x.tr.comments.items[0];
  assert.deepStrictEqual(replies, []);
  const r = await x.tr.comments.translateReply(id, '연월이라고 불러 주세요');
  assert.deepStrictEqual(r, { text: '<연월이라고 불러 주세요>', meaning: '뜻 연월이라고 불러 주세요', sound: '발음', tooLong: false });
  assert.match(x.mock.calls.at(-1).system, /en="Yeonwol"/);
  assert.strictEqual(x.sent.length, 0);
  await assert.rejects(x.tr.comments.send(id, 'a'.repeat(101)), /100자까지/);
  x.mock.sendResult = { ok: false, reason: '제페토에 로그인되어 있지 않습니다' };
  await assert.rejects(x.tr.comments.send(id, r.text), /로그인/);
  assert.strictEqual(x.tr.comments.items[0].sent, '');
  x.mock.sendResult = null;
  await x.tr.comments.send(id, r.text);
  assert.strictEqual(x.tr.comments.items[0].sent, r.text);
  assert.deepStrictEqual(x.sent.at(-1), ['Amy', r.text]);
  x.close();
});

test('외국어 댓글: 실패하면 다시 해석할 수 있고, 시험 댓글은 보내지 않으며, 자막 번역에 영향을 주지 않는다', async () => {
  let broken = true;
  const x = await setup({ onCall: (c) => broken && c.kind === 'comments' && { status: 500 } });
  x.tr.testComment('hello there');
  x.tr.testText('안녕하세요');
  await until(() => x.tr.comments.items[0]?.status === 'failed');
  assert.ok(done(x.tr, 0, 'en')());
  assert.strictEqual(x.tr.state().problem, '');
  broken = false;
  x.tr.comments.retry(x.tr.comments.items[0].id);
  await until(() => x.tr.comments.items[0].status === 'done');
  await assert.rejects(x.tr.comments.send(x.tr.comments.items[0].id, 'hi'), /시험 댓글/);
  assert.throws(() => x.tr.testComment('안녕하세요'), /켜 둔 번역 언어/);
  x.close();
});

test('한글 발음: 일본어와 영어에만 붙이고, 끄면 요청하지 않으며, 채팅에는 보내지 않는다', async () => {
  const x = await setup({}, { langs: ['ja', 'en', 'th'] });
  x.tr.patch({ comments: { on: true } });
  for (const t of ['hello there', 'かわいい！', 'สวยมาก']) x.tr.onComment({ nickname: 'a', text: t });
  await until(() => x.tr.comments.items.length === 3);
  const [en, ja, th] = x.tr.comments.items;
  assert.deepStrictEqual([en.sound, ja.sound, th.sound, en.replies[0].sound, th.replies[0].sound], ['발음', '발음', '', '땡큐!', '']);
  assert.match(x.mock.calls[0].system, /only for "ja" and "en"/);
  assert.strictEqual((await x.tr.comments.translateReply(th.id, '고마워요')).sound, '');
  const r = await x.tr.comments.translateReply(ja.id, '고마워요');
  assert.strictEqual(r.sound, '발음');
  await x.tr.comments.send(ja.id, r.text);
  assert.deepStrictEqual(x.sent, [['a', '<고마워요>']]);
  x.tr.patch({ comments: { sound: false } });
  x.tr.onComment({ nickname: 'b', text: 'good night' });
  await until(() => x.tr.comments.items.length === 4);
  assert.strictEqual(x.tr.comments.items[3].sound, '');
  assert.doesNotMatch(x.mock.calls.at(-1).system, /Hangul/);
  x.close();
});

test('키 간단 등록: 진행 중일 때만 클립보드를 보고, 키 모양만 알아채며, 확인을 눌러야 등록한다', async () => {
  const x = await setup({}, { key: false });
  let clip = '비밀 메모', reads = 0, opened = 0, front = 0;
  const f = x.tr.keyFlow;
  Object.assign(f, { read: () => { reads++; return clip; }, clear: () => { clip = ''; }, open: () => opened++, onFound: () => front++, everyMs: 10 });
  await wait(40);
  assert.strictEqual(reads, 0);
  f.start('subtitle');
  await wait(40);
  assert.deepStrictEqual([f.state(), opened], [{ status: 'waiting', use: 'subtitle', masked: '' }, 1]);
  assert.ok(!JSON.stringify(x.tr.state()).includes('비밀'));
  const wrong = `AIza${'x'.repeat(35)}`;
  clip = ` ${wrong}\n`;
  await until(() => f.status === 'found');
  assert.strictEqual(front, 1);
  assert.strictEqual(x.tr.state().hasKey, false, '누르기 전에는 등록하지 않는다');
  assert.ok(!JSON.stringify(x.tr.state()).includes(wrong), '화면에는 키 일부만');
  const seen = reads;
  await wait(40);
  assert.strictEqual(reads, seen, '찾은 뒤에는 더 읽지 않는다');
  await assert.rejects(x.tr.acceptKey(), /올바르지 않/);
  assert.strictEqual(f.status, 'found');
  f.key = KEY; clip = KEY; // 모의 서버가 받아들이는 키
  await x.tr.acceptKey();
  assert.deepStrictEqual([x.tr.state().hasKey, x.tr.state().running, clip, f.status], [true, true, '', 'off']);
  f.limitMs = 0; f.start('comments');
  await until(() => f.status === 'timeout');
  x.close();
});
