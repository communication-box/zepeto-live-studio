// 음성 인식 엔진: Gemini 실시간 음성 인식 (Live API, WebSocket)
// 엔진 규약: start() / push(pcm16) / endUtterance() / stop(), 이벤트 state·interim·final·fatal
// 다른 엔진으로 바꾸려면 같은 규약의 클래스를 만들어 index.js의 STT_ENGINES에 등록한다.
const { EventEmitter } = require('events');
const WebSocket = require('ws');
const { classify } = require('./errors');

const URL_BASE = 'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent';
const MODELS = ['gemini-transcribe-live-1', 'gemini-3.5-transcribe-live'];
const ROTATE_MS = 8 * 60 * 1000; // 한 번의 연결은 10분까지만 된다. 8분이 지나면 말이 끊긴 틈에 새로 연결
const FORCE_MS = 9.5 * 60 * 1000; // 쉬지 않고 말해도 이때는 새로 연결
const MAX_PENDING = 100; // 다시 연결하는 동안 보관할 소리 (100ms × 100 = 10초)

class GeminiStt extends EventEmitter {
  constructor({ apiKey, languageCodes = [], vocabulary = [], urlBase = URL_BASE, models = MODELS, rotateMs = ROTATE_MS, forceMs = FORCE_MS, backoffMs = 1000, setupTimeoutMs = 10000 }) {
    super();
    Object.assign(this, { apiKey, languageCodes, vocabulary, urlBase, models, rotateMs, forceMs, backoffMs, setupTimeoutMs });
    this.modelIndex = 0;
    this.simple = false; // 선택 항목을 거부당하면 꼭 필요한 항목만 보낸다
    this.pending = [];
    this.ws = null;
    this.ready = false;
    this.running = false;
    this.fails = 0;
    this.speaking = false;
  }

  start() { this.running = true; this.connect(); }

  setup() {
    const t = { languageCodes: this.languageCodes };
    if (!this.simple && this.vocabulary.length) t.customVocabulary = this.vocabulary.slice(0, 100);
    return { setup: { model: `models/${this.models[this.modelIndex]}`, generationConfig: { responseModalities: ['TEXT'] }, inputAudioTranscription: t } };
  }

  connect() {
    if (!this.running) return;
    clearTimeout(this.retryTimer);
    this.ready = false;
    this.emit('state', this.fails ? 'reconnecting' : 'connecting');
    const ws = new WebSocket(this.urlBase, { headers: { 'x-goog-api-key': this.apiKey }, handshakeTimeout: this.setupTimeoutMs });
    this.ws = ws;
    let done = false;
    const fail = (status, text) => {
      if (done) return;
      done = true;
      clearTimeout(setupTimer);
      if (this.ws !== ws) return; // 교체되어 물러난 연결
      this.ws = null;
      const wasReady = this.ready;
      this.ready = false;
      try { ws.terminate(); } catch { /* 무시 */ }
      if (this.running) this.onDown(status, text, wasReady);
    };
    const setupTimer = setTimeout(() => fail(0, 'timeout'), this.setupTimeoutMs);
    ws.on('open', () => ws.send(JSON.stringify(this.setup())));
    ws.on('unexpected-response', (_q, res) => {
      let body = '';
      res.on('data', (d) => { if (body.length < 5000) body += d; });
      res.on('end', () => fail(res.statusCode, body));
      res.on('error', () => fail(res.statusCode, body));
    });
    ws.on('error', (e) => fail(0, e.message));
    ws.on('close', (code, reason) => fail(code === 1007 ? 400 : 0, reason.toString()));
    ws.on('message', (buf) => {
      let m;
      try { m = JSON.parse(buf.toString()); } catch { return; }
      if (m.setupComplete && this.ws === ws) {
        clearTimeout(setupTimer);
        this.ready = true;
        this.openedAt = Date.now();
        this.emit('state', 'ready');
        for (const x of this.pending.splice(0)) this.send(x);
      }
      const c = m.serverContent;
      if (c?.interimInputTranscription?.text && this.ws === ws) this.emit('interim', String(c.interimInputTranscription.text));
      if (c?.inputTranscription?.text) this.emit('final', String(c.inputTranscription.text)); // 물러난 연결의 마지막 문장도 받는다
      if (m.goAway && this.ws === ws) this.rotateSoon = true;
    });
  }

  onDown(status, text, wasReady) {
    const err = classify(status, text);
    if (!wasReady) {
      if (err.kind === 'config' && !this.simple) { this.simple = true; return this.connect(); }
      if (err.kind === 'model' || err.kind === 'config') {
        if (this.modelIndex < this.models.length - 1) { this.modelIndex++; this.simple = false; return this.connect(); }
        this.running = false;
        return this.emit('fatal', err);
      }
    }
    if (err.kind === 'auth') { this.running = false; return this.emit('fatal', err); }
    const stable = wasReady && Date.now() - this.openedAt > 5000; // 잘 되다가 끊긴 연결은 바로, 열리자마자 끊기면 간격을 늘리며 다시 연결
    this.fails = stable ? 1 : this.fails + 1;
    this.emit('state', 'reconnecting');
    const wait = err.kind === 'quota' ? Math.max(err.waitMs, 15000) : stable ? 0 : Math.min(30000, this.backoffMs * 2 ** Math.min(this.fails - 1, 5));
    this.retryTimer = setTimeout(() => this.connect(), wait);
  }

  send(x) { this.ws.send(JSON.stringify(x === 'end' ? { realtimeInput: { audioStreamEnd: true } } : { realtimeInput: { audio: { data: x.toString('base64'), mimeType: 'audio/pcm;rate=16000' } } })); }

  put(x) {
    if (this.ready && this.ws?.readyState === 1) return this.send(x);
    this.pending.push(x);
    if (this.pending.length > MAX_PENDING) this.pending.shift();
  }

  push(pcm) {
    if (!this.running) return;
    if (this.ready && Date.now() - this.openedAt > this.forceMs) this.rotate();
    this.speaking = true;
    this.put(pcm);
  }

  // 말이 끊김: 바로 문장을 확정하게 한다
  endUtterance() {
    if (!this.running || !this.speaking) return;
    this.speaking = false;
    this.put('end');
    if (this.ready && (this.rotateSoon || Date.now() - this.openedAt > this.rotateMs)) this.rotate();
  }

  // 새 연결로 넘어가고, 이전 연결은 마지막 문장을 받을 때까지 잠깐 남겨 둔다
  rotate() {
    const old = this.ws;
    if (this.speaking) this.send('end');
    this.rotateSoon = false;
    setTimeout(() => { try { old.close(); } catch { /* 무시 */ } }, 5000).unref?.();
    this.connect();
  }

  stop() {
    this.running = false;
    clearTimeout(this.retryTimer);
    const ws = this.ws;
    this.ws = null;
    this.ready = false;
    this.pending = [];
    if (ws) { ws.on('error', () => {}); try { ws.readyState === 1 ? ws.close() : ws.terminate(); } catch { /* 무시 */ } }
    this.removeAllListeners();
  }
}

module.exports = { GeminiStt, MODELS };
