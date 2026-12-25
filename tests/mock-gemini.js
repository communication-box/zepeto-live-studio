// 시험용 가짜 Gemini 서버: 실시간 음성 인식(WebSocket)과 번역(HTTP)
const http = require('http');
const { WebSocketServer } = require('ws');

const COUPON = 'test-coupon';

async function mockGemini(opts = {}) {
  const m = { calls: [], sessions: [], audio: 0, ends: 0, opts, detect: (t) => (/[ぁ-ん]/.test(t) ? 'ja' : /[ก-๛]/.test(t) ? 'th' : /bonjour/i.test(t) ? 'other' : 'en'), say: ['안녕하세요! 오늘 방송에 와주셔서 정말 감사합니다.'] };
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (d) => { body += d; });
    req.on('end', async () => {
      const send = (code, o) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
      if (req.headers['x-goog-api-key'] !== 'test-key-1234567890abcdef') return send(400, { error: { status: 'INVALID_ARGUMENT', message: 'API key not valid.', details: [{ reason: 'API_KEY_INVALID' }] } });
      const model = req.url.match(/models\/([\w.-]+)/)[1];
      if (req.method === 'GET') return send(200, { name: model });
      const b = JSON.parse(body);
      const input = JSON.parse(b.contents[0].parts[0].text);
      const schema = b.generationConfig.responseSchema || JSON.parse(b.systemInstruction.parts[0].text.split('matching this schema:\n')[1]);
      const props = (schema.items || schema).properties;
      const kind = props.lang ? 'comments' : props.n ? 'subtitle' : 'reply';
      const langs = kind === 'subtitle' ? Object.keys(props).filter((k) => k !== 'n') : kind === 'comments' ? props.lang.enum : [];
      const call = { kind, config: b.generationConfig, model, langs, input, system: b.systemInstruction.parts[0].text, at: Date.now() };
      m.calls.push(call);
      const special = m.opts.onCall && (await m.opts.onCall(call, m.calls.length));
      if (special?.status) return send(special.status, special.body || {});
      const say = (o, wrap = '') => send(200, { candidates: [{ content: { parts: [{ text: '생각', thought: true }, { text: wrap + JSON.stringify(o) + wrap }] } }] });
      const fixed = m.opts.answer && m.opts.answer(kind, input);
      if (fixed) return say(fixed);
      if (kind === 'reply') return say({ sound: props.sound && '발음', text: `<${input.answer}>`, meaning: `뜻 ${input.answer}`, ...special?.reply }, special?.wrap);
      if (kind === 'comments') return say(input.items.map((i) => ({ n: i.n, meaning: `해석: ${i.text}`, lang: m.detect(i.text), sound: props.sound && '발음', replies: props.replies ? [{ text: 'Thank you!', meaning: '고마워요!', sound: '땡큐!' }, { text: 'x'.repeat(120), meaning: '너무 긴 답변' }] : undefined })), special?.wrap);
      const list = input.items.map((i) => ({ n: i.n, ...Object.fromEntries(langs.filter((l) => !special?.omit?.includes(l)).map((l) => [l, `[${l}] ${i.text}`])) }));
      send(200, { candidates: [{ content: { parts: [{ text: JSON.stringify(list) }] } }] });
    });
  });
  const wss = new WebSocketServer({ server });
  wss.on('connection', (ws, req) => {
    const s = { ws, setup: null, audio: 0 };
    m.sessions.push(s);
    ws.on('message', (buf) => {
      const d = JSON.parse(buf.toString());
      if (d.setup) {
        s.setup = d.setup;
        if (req.headers['x-goog-api-key'] !== 'test-key-1234567890abcdef') return ws.close(1008, 'API key not valid. Please pass a valid API key.');
        const no = m.opts.onSetup && m.opts.onSetup(d.setup, m.sessions.length);
        if (no) return ws.close(no[0], no[1]);
        return ws.send(JSON.stringify({ setupComplete: {} }));
      }
      if (d.realtimeInput?.audio) {
        s.audio++; m.audio++;
        if (s.audio === 3) ws.send(JSON.stringify({ serverContent: { interimInputTranscription: { text: m.say[0]?.slice(0, 5) || '...' } } }));
      }
      if (d.realtimeInput?.audioStreamEnd) { m.ends++; s.audio = 0; const t = m.say.length > 1 ? m.say.shift() : m.say[0]; ws.send(JSON.stringify({ serverContent: { inputTranscription: { text: t } } })); }
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  m.engineOptions = { couponHash: require('crypto').createHash('sha256').update(COUPON).digest('hex'), stt: { urlBase: `ws://127.0.0.1:${port}/live`, backoffMs: 30 }, translator: { urlBase: `http://127.0.0.1:${port}/v1beta`, timeoutMs: 1500 }, pipeline: { retryMs: 20 }, comments: { retryMs: 20 } };
  m.close = () => { for (const s of m.sessions) s.ws.terminate(); wss.close(); server.closeAllConnections?.(); server.close(); };
  return m;
}
module.exports = { mockGemini, COUPON, KEY: 'test-key-1234567890abcdef' };
