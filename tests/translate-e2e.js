// 개발용: 실제 Electron 앱에서 가짜 마이크 소리와 가짜 Gemini 서버로 번역 전체 흐름을 점검하고 화면을 캡처한다.
// 사용: xvfb-run electron tests/translate-e2e.js <출력폴더>
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { mockGemini, KEY } = require('./mock-gemini');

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
  const call = (...a) => js(`window.zls.call(${a.map((x) => JSON.stringify(x)).join(',')})`);
  check('꺼져 있을 때 추가 창 없음', BrowserWindow.getAllWindows().length === 1);
  await js(`[...document.querySelectorAll('nav button')].find(b => b.textContent.includes('실시간 번역')).click()`);
  await wait(1200);
  await shot(win, '1-키없음.png');
  await call('translate:setKey', KEY);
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
  console.log(bad ? `실패 ${bad}개` : '모두 통과');
  app.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); app.exit(1); });
