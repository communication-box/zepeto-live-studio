// 개발용: 실제 Electron 앱에서 가짜 마이크 소리와 가짜 Gemini 서버로 번역 전체 흐름을 점검하고 화면을 캡처한다.
// 사용: xvfb-run electron tests/translate-e2e.js <출력폴더>
const { app, BrowserWindow, ipcMain, session } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { mockGemini } = require('./mock-gemini');

const out = process.argv[process.argv.length - 1];
fs.mkdirSync(out, { recursive: true });
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'zls-tr-e2e-'));
app.setPath('userData', data);
app.disableHardwareAcceleration();

// 1.5초 소리 + 1.5초 조용함을 되풀이하는 마이크
const rate = 48000, n = rate * 3, wav = Buffer.alloc(44 + n * 2);
wav.write('RIFF', 0); wav.writeUInt32LE(36 + n * 2, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
wav.writeUInt32LE(rate, 24); wav.writeUInt32LE(rate * 2, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(n * 2, 40);
for (let i = 0; i < n / 2; i++) wav.writeInt16LE(Math.round(Math.sin(i / 20) * 9000 * (0.6 + 0.4 * Math.sin(i / 2500)) + (Math.random() - 0.5) * 4000), 44 + i * 2);
const wavFile = path.join(data, 'mic.wav');
fs.writeFileSync(wavFile, wav);
app.commandLine.appendSwitch('use-fake-device-for-media-stream');
app.commandLine.appendSwitch('use-file-for-fake-audio-capture', wavFile);

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let bad = 0;
const check = (name, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', name, more); };
const shot = async (w, name) => fs.writeFileSync(path.join(out, name), (await w.webContents.capturePage()).toPNG());

(async () => {
  const mock = await mockGemini();
  global.__zlsTranslateEngineOptions = mock.engineOptions;
  const first = new Promise((r) => app.once('browser-window-created', (_e, w) => r(w)));
  require('../electron/main.js');
  const win = await first;
  win.webContents.on('console-message', (_ev, level, msg) => { if (level >= 2) console.log('[renderer]', msg); });
  await new Promise((r) => win.webContents.once('did-finish-load', r));
  await wait(1500);
  const js = (s) => win.webContents.executeJavaScript(s);
  // 카테고리를 펼친 뒤 메뉴를 누른다
  const menu = async (cat, item) => {
    await js(`(() => { const b = [...document.querySelectorAll('nav .cat')].find(b => b.textContent.includes('${cat}')); if (b.getAttribute('aria-expanded') === 'false') b.click(); })()`);
    await wait(150);
    await js(`[...document.querySelectorAll('.navsub button')].find(b => b.textContent.includes('${item}')).click()`);
  };
  const call = (...a) => js(`window.zls.call(${a.map((x) => JSON.stringify(x)).join(',')})`);
  check('꺼져 있을 때 추가 창 없음', BrowserWindow.getAllWindows().length === 1);
  await menu('확장팩', '실시간 번역');
  await wait(1200);
  await shot(win, '1-키없음.png');
  const shown = () => js(`[...document.querySelectorAll('nav button')].map(b => b.textContent.replace(/[^가-힣A-Z ]/g, '').trim()).join('|')`);
  check('누른 카테고리의 메뉴만 보임', (await shown()).endsWith('확장팩|실시간 번역|외국어 댓글|시청자|꾸미기|설정') && !(await shown()).includes('대시보드'), await shown());
  await js(`[...document.querySelectorAll('nav .cat')].find(b => b.textContent.includes('꾸미기')).click()`);
  await wait(200);
  check('다른 카테고리를 누르면 바뀌고 화면은 그대로', (await shown()).includes('오버레이 편집기') && !(await shown()).includes('외국어 댓글') && await js(`document.querySelector('.page-head h2').textContent`) === '실시간 번역');
  await shot(win, '8-메뉴.png');
  // 간단 등록: 버튼 → 복사 → 등록 (브라우저는 열지 않고 기록만)
  const { shell, clipboard } = require('electron');
  let opened = '';
  shell.openExternal = async (u) => { opened = u; };
  const press = (t) => js(`[...document.querySelectorAll('.start-key button')].find(b => b.textContent === '${t}').click()`);
  await press('무료로 시작하기');
  await wait(500);
  check('키 만들기 페이지를 엶', opened === 'https://aistudio.google.com/apikey');
  await shot(win, '1-키기다림.png');
  clipboard.writeText(`AIza${'k'.repeat(35)}`);
  await wait(1500);
  check('복사한 키를 알아채고 물어봄', await js(`document.querySelector('.start-key').textContent.includes('이 키를 등록할까요?')`));
  await shot(win, '1-키찾음.png');
  mock.opts.anyKey = true;
  await press('등록');
  await wait(900);
  check('등록하면 번역이 바로 켜짐', (await call('translate:state')).running && !(await js(`Boolean(document.querySelector('.start-key'))`)));
  check('클립보드에 남은 키를 지움', clipboard.readText() === '');
  await call('translate:patch', { enabled: false });
  await wait(300);
  mock.audio = mock.ends = 0;
  const all = Object.fromEntries(['ja', 'zh-CN', 'en', 'zh-TW', 'id', 'es', 'th'].map((l) => [l, { on: true }]));
  const devs = await js(`[...document.querySelectorAll('select')].flatMap(s => [...s.options].map(o => o.textContent)).filter(t => /fake/i.test(t))`);
  check('마이크 목록이 화면에 나옴', devs.length > 0, devs.join(' / '));
  await call('translate:patch', { targets: all, enabled: true, fileOutput: true, styles: { common: { showOriginal: true, durationSec: 20 } }, glossary: [{ source: '연월', en: 'Yeonwol', ja: 'ヨンウォル' }] });
  let st;
  for (let i = 0; i < 100; i++) { st = await call('translate:state'); if (st.items[0]?.langs.th?.status === 'done') break; await wait(100); }
  check('마이크 켜짐', st.mic === 'on', st.micError);
  check('소리가 전달됨', mock.audio > 10, `${mock.audio}조각`);
  check('말이 끊긴 곳에서 문장 확정', mock.ends >= 1);
  check('7개 언어 번역 완료', Object.values(st.items[0]?.langs || {}).filter((v) => v.status === 'done').length === 7);
  await wait(6500);
  const secs = mock.ends;
  check('조용할 때는 보내지 않음', secs >= 2 && mock.audio / secs < 28, `문장당 ${(mock.audio / secs).toFixed(1)}조각`);
  const port = (await call('init')).port;
  const sub = async (p, w, h, name) => { const s = new BrowserWindow({ show: true, width: w, height: h, useContentSize: true, backgroundColor: '#5b6b8c', frame: false }); await s.loadURL(`http://127.0.0.1:${port}/subtitle/${p}${name.includes('예시') ? '?preview=1' : ''}`); await wait(500); return { s, text: () => s.webContents.executeJavaScript('document.getElementById("box").innerText'), snap: () => shot(s, name) }; };
  await call('translate:patch', { enabled: false });
  check('끄면 마이크 창 닫힘', BrowserWindow.getAllWindows().length === 1 || (await wait(300), BrowserWindow.getAllWindows().length === 1));
  const ex = await sub('all', 1080, 800, '2-통합자막-예시.png'); await ex.snap(); ex.s.destroy();
  const en = await sub('en', 1080, 300, '3-영어자막.png');
  check('대기 중에는 빈 투명 화면', (await en.text()).trim() === '');
  await call('translate:test', '오늘 방송에 와주셔서 감사합니다 연월님!');
  await wait(1200);
  const t = await en.text();
  check('영어 주소에는 원문과 영어만', t.includes('[en]') && !t.includes('[ja]'), JSON.stringify(t));
  await en.snap(); en.s.destroy();
  check('텍스트 파일 출력', fs.readFileSync(path.join(data, 'subtitles', 'th.txt'), 'utf8').includes('[th]'));
  win.setContentSize(1400, 2300);
  await wait(800);
  await shot(win, '4-설정화면.png');
  await js(`document.querySelector('.content').scrollTo(0, 99999)`);
  await wait(500);
  await shot(win, '5-설정화면-아래.png');
  // 외국어 댓글: 가짜 제페토 방송 페이지에서 받은 댓글을 해석하고, 답변을 그 페이지의 입력창으로 보낸다
  session.fromPartition('persist:zepeto').protocol.handle('https', () => new Response(`<!doctype html><body><ul id="list"></ul><textarea placeholder="채팅 보내기" maxlength="100" onkeydown="if(event.key==='Enter'){event.preventDefault();const li=document.createElement('li');li.textContent=this.value;list.append(li);this.value=''}"></textarea></body>`, { headers: { 'Content-Type': 'text/html; charset=utf-8' } }));
  win.setContentSize(1400, 1150);
  await call('zepeto:open');
  await wait(1200);
  const zw = BrowserWindow.getAllWindows().find((w) => /zepeto\.me/.test(w.webContents.getURL()));
  const chat = (nickname, message, more = {}) => ipcMain.emit('zw:event', { sender: zw.webContents }, { eventType: 'CHAT_MESSAGE', payload: { nickname, message, ...more } });
  const real = {
    'Your outfit is so cute today! Where did you get it?': ['en', '오늘 옷 너무 귀여워요! 어디서 샀어요?', [['Aww thank you so much! 💕', '어머 정말 고마워요! 💕', '아 땡큐 쏘 머치'], ['Glad you like it! Which part do you like most?', '마음에 든다니 기뻐요! 어디가 제일 마음에 들어요?', '글래드 유 라이킷! 위치 파트 두 유 라이크 모스트?']], '유어 아웃핏 이즈 쏘 큐트 투데이! 웨어 디쥬 게릿?'],
    'はじめまして！声がとても素敵ですね': ['ja', '처음 뵙겠습니다! 목소리가 정말 멋지네요', [['はじめまして！来てくれてありがとう😊', '처음 뵙겠습니다! 와 줘서 고마워요 😊', '하지메마시테! 키테쿠레테 아리가토-'], ['わぁ、嬉しいです！ゆっくりしていってね', '와, 기뻐요! 편하게 있다 가요', '와-, 우레시-데스! 윳쿠리시테잇테네']], '하지메마시테! 코에가 토테모 스테키데스네'],
  };
  mock.opts.answer = (kind, input) => (kind === 'comments' ? input.items.map((i) => { const r = real[i.text]; return { n: i.n, lang: r ? r[0] : 'other', meaning: r ? r[1] : '', sound: r ? r[3] : '', replies: r ? r[2].map(([text, meaning, sound]) => ({ text, meaning, sound })) : [] }; }) : kind === 'reply' ? { text: '日本から来てくれたんですか？すごく嬉しいです！', meaning: '일본에서 와 준 거예요? 정말 기뻐요!', sound: '니혼카라 키테쿠레탄데스카? 스고쿠 우레시-데스!' } : null);
  await call('translate:patch', { comments: { on: true } });
  await wait(300);
  await menu('방송', '대시보드');
  chat('Amy', Object.keys(real)[0]); chat('민수', '안녕하세요!'); chat('Luc', 'Bonjour tout le monde'); chat('ゆき', Object.keys(real)[1]);
  chat('스트리머', 'Thank you all!', { isStreamer: true });
  let cs;
  for (let i = 0; i < 50; i++) { cs = (await call('translate:state')).comments; if (cs.items.length === 2) break; await wait(100); }
  await wait(300);
  check('켠 언어의 댓글만 목록에 나옴', cs.items.map((i) => i.lang).join() === 'en,ja', JSON.stringify(cs.items.map((i) => i.text)));
  check('메뉴에 새 댓글 수 표시', await js(`document.querySelector('nav .unread')?.textContent`) === '2');
  await shot(win, '6-대시보드.png');
  await menu('확장팩', '외국어 댓글');
  await wait(400);
  const list = () => zw.webContents.executeJavaScript(`[...document.querySelectorAll('#list li')].map((l) => l.textContent)`);
  check('누르기 전에는 보내지 않음', (await list()).length === 0);
  // 화면의 단추를 실제로 누른다: Amy에게 추천 답변, ゆき에게 직접 쓴 답변
  await js(`[...document.querySelectorAll('.fc')].find(f => f.textContent.includes('Amy')).querySelector('.fc-reply button:last-child').click()`);
  await wait(1800);
  check('추천 답변이 제페토 입력창으로 전송됨', (await list())[0] === 'Aww thank you so much! 💕', JSON.stringify(await list()));
  await js(`(() => { const f = [...document.querySelectorAll('.fc')].find(f => f.textContent.includes('ゆき')); const i = f.querySelector('form input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, '일본에서 와 준 거예요? 정말 기뻐요!'); i.dispatchEvent(new Event('input', { bubbles: true })); setTimeout(() => f.querySelector('form button').click(), 100); })()`);
  await wait(1200);
  check('번역만 하고 아직 보내지 않음', (await list()).length === 1);
  await shot(win, '7-외국어댓글.png');
  await js(`document.querySelector('.fc-draft button.primary').click()`);
  await wait(1800);
  check('직접 쓴 답변이 번역되어 전송됨', (await list())[1] === '日本から来てくれたんですか？すごく嬉しいです！', JSON.stringify(await list()));
  console.log(bad ? `실패 ${bad}개` : '모두 통과');
  app.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); app.exit(1); });
