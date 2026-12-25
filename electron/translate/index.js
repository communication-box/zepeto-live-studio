// 실시간 번역 모듈: 마이크 → 음성 인식 → 번역 → 자막
// 기존 기능과 분리되어 있으며, 꺼져 있으면 마이크·네트워크·창을 전혀 쓰지 않는다.
const crypto = require('crypto');
const { EventEmitter } = require('events');
const { LANGS, LANG_CODES, INPUT_LANGS, STYLE, merge, normalize } = require('./config');
const { GeminiStt } = require('./stt-gemini');
const { GeminiTranslator } = require('./translator-gemini');
const { Limits } = require('./limits');
const { Pipeline } = require('./pipeline');
const { SubtitleServer } = require('./subtitle-server');
const { SubtitleFiles } = require('./files');
const { Comments } = require('./comments');

const STT_ENGINES = { gemini: GeminiStt };
const TRANSLATORS = { gemini: GeminiTranslator };
const KEY = '__translate'; // '__'로 시작하는 항목은 기존 설정(studio.settings)에서 읽지 않는다
const UNLOCK_KEY = '__extensionPack';
// 확장팩 쿠폰 번호의 SHA-256 (번호 자체는 소스에 적지 않는다). 번호를 바꾸면 이미 연 사용자도 새 번호를 입력해야 한다
const COUPON_HASH = '30018559b8abcd67014ced98ddd341517bf1c90b52f6ec0a1a062dba69ee0c85';
const couponHash = (v) => crypto.createHash('sha256').update(String(v || '').trim().toLowerCase()).digest('hex');
const HOME = { ko: 'Korean', en: 'English', ja: 'Japanese', 'zh-CN': 'Chinese', id: 'Indonesian', es: 'Spanish', th: 'Thai' };
const USAGE_KEY = '__translateUsage';

class TranslateService extends EventEmitter {
  // mic: { start(opts), stop(), configure(opts), devices() } — 이벤트는 onMic*로 들어온다
  constructor({ db, secret, mic, overlayDir, filesDir, engineOptions = {}, sendChat = async () => ({ ok: false, reason: '제페토 창이 열려 있지 않습니다' }) }) {
    super();
    Object.assign(this, { db, secret, mic, engineOptions, filesDir });
    this.config = normalize(this.read(KEY));
    this.couponHash = engineOptions.couponHash || COUPON_HASH;
    this.unlocked = this.read(UNLOCK_KEY)?.coupon === this.couponHash;
    this.stt = null;
    this.pipe = null;
    this.running = false;
    this.st = { stt: 'off', sttError: '', mic: 'off', micError: '', speaking: false, interim: '', busy: 0, problem: '', problemKind: '', fileError: '' };
    this.subs = new SubtitleServer(overlayDir, () => this.config, () => this.unlocked);
    this.comments = new Comments({
      sender: sendChat, engine: () => this.ensureEngine(), ...engineOptions.comments,
      options: () => ({ on: this.unlocked && this.config.comments.on && Boolean(this.secret.get()), langs: this.commentLangs(), suggest: this.config.comments.suggest, sound: this.config.comments.sound && this.config.inputLang === 'ko', home: HOME[this.config.inputLang], glossary: this.config.glossary, speaker: this.config.speaker, models: this.ensureEngine().translator.order('comments', this.config) }),
    });
    this.comments.on('change', () => { if (this.limits) this.write(USAGE_KEY, this.limits.usage); this.push(); });
    this.files = new SubtitleFiles(filesDir, () => this.config, (e) => { if (this.st.fileError !== e) { this.st.fileError = e; this.push(); } });
  }

  read(key) { try { return JSON.parse(this.db.get('SELECT value FROM settings WHERE key=?', [key])?.value); } catch { return null; } }
  write(key, v) { if (this.db.db) this.db.run('INSERT OR REPLACE INTO settings(key,value) VALUES(?,?)', [key, JSON.stringify(v)]); }

  // ---------- 상태 ----------
  state() {
    if (!this.unlocked) return { locked: true };
    const c = this.config;
    return {
      config: c, langs: LANGS.map(({ code, name, native }) => ({ code, name, native })), inputLangs: INPUT_LANGS.map(({ code, name }) => ({ code, name })), styleDefaults: STYLE,
      hasKey: Boolean(this.secret.get()), keyPersisted: this.secret.persisted, running: this.running, activeLangs: this.activeLangs(),
      comments: { items: this.comments.items.slice(-40), waiting: this.comments.jobs.length + this.comments.active, problem: this.comments.problem, langs: this.commentLangs() },
      ...this.st, filesDir: this.filesDir, usage: this.limits ? { count: this.limits.usage.count, resetAt: this.limits.resetAt() } : null,
      items: (this.pipe?.items || this.lastItems || []).slice(-6).map(({ id, text, at, langs }) => ({ id, text, at, langs })),
    };
  }

  push() {
    if (this.pushTimer) return;
    this.pushTimer = setTimeout(() => { this.pushTimer = null; this.emit('state', this.state()); }, 60);
    this.pushTimer.unref?.();
  }

  inputLang() { return INPUT_LANGS.find((l) => l.code === this.config.inputLang); }
  // 말하는 언어와 같은 언어로는 번역하지 않는다
  activeLangs() {
    const same = this.config.autoDetect ? null : this.inputLang().target;
    return LANG_CODES.filter((l) => this.config.targets[l].on && l !== same);
  }

  // 댓글은 내가 쓰는 언어를 뺀, 켜 둔 번역 언어만 해석한다 (자동 감지와 관계없이)
  commentLangs() { return LANG_CODES.filter((l) => this.config.targets[l].on && l !== this.inputLang().target); }

  // ---------- 확장팩 잠금 ----------
  // 잠겨 있으면 화면뿐 아니라 마이크·번역·댓글 해석도 동작하지 않는다
  need() { if (!this.unlocked) throw new Error('확장팩이 잠겨 있습니다. 쿠폰 번호를 입력하세요.'); }

  unlock(code) {
    if (this.unlocked) return this.state();
    if (!String(code || '').trim()) throw new Error('쿠폰 번호를 입력하세요');
    if (couponHash(code) !== this.couponHash) throw new Error('쿠폰 번호가 올바르지 않습니다');
    this.unlocked = true;
    this.write(UNLOCK_KEY, { coupon: this.couponHash });
    this.subs.sendConfig();
    this.init(); // 예전에 켜 둔 설정이 있으면 이어서 시작
    this.push();
    return this.state();
  }

  // ---------- 설정 ----------
  patch(p) {
    this.need();
    const prev = this.config;
    const next = normalize(merge(prev, p));
    // 언어별 디자인에서 null로 보낸 값은 "공통 설정 따르기"
    if (next.enabled && !prev.enabled && !this.secret.get()) throw new Error('먼저 Gemini API 키를 등록하세요');
    if (next.comments.on && !prev.comments.on && !this.secret.get()) throw new Error('먼저 실시간 번역 메뉴에서 Gemini API 키를 등록하세요');
    this.config = next;
    this.write(KEY, next);
    const changed = (...ks) => ks.some((k) => JSON.stringify(prev[k]) !== JSON.stringify(next[k]));
    if (changed('styles', 'targets')) this.subs.sendConfig();
    if (prev.comments.on && !next.comments.on) this.comments.pause();
    if (changed('plan')) this.limits?.setPlan(next.plan);
    if (changed('fileOutput') && !next.fileOutput) this.files.clear();
    if (changed('enabled')) { if (next.enabled) this.start(); else this.stop(); }
    else if (this.running) {
      if (changed('mic')) this.startMic();
      if (changed('sensitivity')) this.mic.configure({ sensitivity: next.sensitivity });
      if (changed('inputLang', 'autoDetect')) this.startStt();
      else if (changed('glossary')) { clearTimeout(this.vocabTimer); this.vocabTimer = setTimeout(() => { if (this.running) this.startStt(); }, 3000); } // 입력이 끝나면 한 번만 적용
    }
    if (changed('targets')) this.pipe?.pump();
    this.push();
    return this.state();
  }

  async setKey(key) {
    this.need();
    key = String(key || '').trim();
    if (!/^[\w.-]{20,200}$/.test(key)) throw new Error('API 키 모양이 올바르지 않습니다. 복사한 키 전체를 붙여넣으세요.');
    await this.newTranslator(key).check(); // 실제로 쓸 수 있는 키인지 확인한 뒤에만 저장
    this.secret.set(key);
    this.stop();
    this.pipe = null;
    this.translator = null;
    this.comments.pause();
    this.limits = null; // 새 키의 한도는 따로 센다
    this.write(USAGE_KEY, null);
    if (this.config.enabled) this.start();
    this.push();
    return this.state();
  }

  clearKey() {
    this.stop();
    this.pipe = null;
    this.translator = null;
    this.comments.pause();
    this.secret.clear();
    this.config = { ...this.config, enabled: false, comments: { ...this.config.comments, on: false } };
    this.write(KEY, this.config);
    this.push();
    return this.state();
  }

  newTranslator(key) { return new TRANSLATORS[this.config.engine]({ apiKey: key, ...this.engineOptions.translator }); }

  // ---------- 실행 ----------
  init() { if (this.config.enabled && this.secret.get()) this.start(); }

  // 자막과 댓글이 한도 계산을 함께 쓴다
  ensureEngine() {
    this.translator ||= this.newTranslator(this.secret.get());
    this.limits ||= new Limits(this.translator.models, this.config.plan, this.read(USAGE_KEY));
    return this;
  }

  // 방송 채팅에서 온 댓글
  onComment({ nickname, text }) { if (this.unlocked && this.config.comments.on) this.comments.add({ nickname, text }); }

  testComment(text) {
    this.need();
    if (!this.secret.get()) throw new Error('먼저 실시간 번역 메뉴에서 Gemini API 키를 등록하세요');
    if (!this.comments.add({ nickname: '시험 시청자', text, test: true })) throw new Error('켜 둔 번역 언어로 쓴 댓글이 아니거나, 방금 시험한 댓글입니다');
    this.push();
    return true;
  }

  ensurePipe() {
    if (this.pipe) return this.pipe;
    const { translator } = this.ensureEngine();
    const pipe = new Pipeline({
      translator, limits: this.limits, ...this.engineOptions.pipeline,
      options: () => ({ langs: this.activeLangs(), glossary: this.config.glossary, speaker: this.config.speaker, split: this.config.plan === 'paid', models: translator.order('subtitle', this.config), inputName: this.config.autoDetect ? '' : HOME[this.config.inputLang] }),
    });
    pipe.on('source', (item) => { this.st.interim = ''; this.subs.source(item.text, true); this.push(); });
    pipe.on('lang', (item, lang, v) => {
      if (v.status === 'done') { this.subs.line(item, lang, v.text); this.files.update(item); }
      this.push();
    });
    pipe.on('busy', (n) => { this.st.busy = n; this.write(USAGE_KEY, this.limits.usage); this.push(); });
    pipe.on('ok', () => { if (this.st.problem) { this.st.problem = ''; this.st.problemKind = ''; } });
    pipe.on('problem', (e) => {
      this.st.problem = e.message;
      this.st.problemKind = e.kind === 'quota' && e.daily && !this.dayDone() ? 'busy' : e.kind === 'quota' ? (e.daily ? 'daily' : 'busy') : e.kind;
      if (this.st.problemKind === 'busy') this.st.problem = '요청이 많아 잠시 기다리고 있습니다.';
      if (e.kind === 'auth') this.halt(e.message);
      this.push();
    });
    this.pipe = pipe;
    return pipe;
  }

  dayDone() { return this.translator.order('subtitle', this.config).every((m) => this.limits.usage.spent.includes(m) || this.limits.state.get(m).dead); }

  start() {
    if (!this.unlocked || this.running || !this.secret.get()) return;
    this.running = true;
    Object.assign(this.st, { problem: '', problemKind: '', sttError: '' });
    this.ensurePipe();
    this.startStt();
    this.startMic();
    this.push();
  }

  startStt() {
    clearTimeout(this.vocabTimer);
    this.stt?.stop();
    const vocabulary = [...new Set(this.config.glossary.map((g) => g.source.trim()).filter(Boolean))];
    const stt = new STT_ENGINES[this.config.engine]({ apiKey: this.secret.get(), languageCodes: this.config.autoDetect ? [] : [this.inputLang().stt], vocabulary, ...this.engineOptions.stt });
    this.stt = stt;
    stt.on('state', (s) => { this.st.stt = s; if (s === 'ready') this.st.sttError = ''; this.push(); });
    stt.on('interim', (t) => { this.st.interim = t; this.subs.source(t, false); this.push(); });
    stt.on('final', (t) => { this.st.interim = ''; if (!this.pipe.add(t)) this.subs.source('', false); this.push(); });
    stt.on('fatal', (e) => this.halt(e.message));
    stt.start();
  }

  startMic() {
    this.st.mic = 'starting';
    this.st.micError = '';
    this.mic.start({ ...this.config.mic, sensitivity: this.config.sensitivity });
  }

  // 계속할 수 없는 오류: 마이크와 음성 인식만 멈춘다. 프로그램의 다른 기능은 그대로 동작한다.
  halt(message) {
    this.stopCapture();
    this.running = false;
    this.st.stt = 'error';
    this.st.sttError = message;
    this.push();
  }

  stopCapture() {
    clearTimeout(this.vocabTimer);
    this.stt?.stop();
    this.stt = null;
    this.mic.stop();
    Object.assign(this.st, { stt: 'off', mic: 'off', micError: '', speaking: false, interim: '' });
  }

  stop() {
    this.running = false;
    this.stopCapture();
    if (this.pipe) { this.lastItems = this.pipe.items; this.pipe.stop(); this.pipe = null; }
    Object.assign(this.st, { sttError: '', problem: '', problemKind: '', busy: 0 });
    this.subs.clear();
    this.files.clear();
    this.push();
  }

  restart() { this.stop(); if (this.config.enabled) this.start(); return this.state(); }

  retry(id, lang) { return this.pipe ? this.pipe.retry(id, lang) : false; }

  // 마이크 없이 문장을 번역해 자막까지 확인한다 (실제 번역 요청을 한 번 쓴다)
  testText(text) {
    this.need();
    if (!this.secret.get()) throw new Error('먼저 Gemini API 키를 등록하세요');
    if (!this.activeLangs().length) throw new Error('번역할 언어를 하나 이상 켜세요');
    if (!this.ensurePipe().add(text)) throw new Error('번역할 문장을 입력하세요 (같은 문장은 3초 뒤에 다시 보낼 수 있습니다)');
    return true;
  }

  // ---------- 마이크에서 오는 신호 ----------
  onMicState(s, error = '') { if (!this.running) return; this.st.mic = s; this.st.micError = error; if (s !== 'on') { this.st.speaking = false; this.stt?.endUtterance(); } this.push(); }
  onMicAudio(buf) { if (!this.running || !buf.length) return; if (!this.st.speaking) { this.st.speaking = true; this.push(); } this.stt?.push(buf); }
  onMicPause() { if (!this.running) return; this.st.speaking = false; this.stt?.endUtterance(); this.push(); }

  shutdown() { this.stopCapture(); this.comments.stop(); this.pipe?.stop(); this.files.clear(true); this.subs.stop(); clearTimeout(this.pushTimer); }
}

module.exports = { TranslateService, STT_ENGINES, TRANSLATORS };
