// 외국어 댓글: 켜 둔 번역 언어로 쓴 댓글만 골라 해석하고, 추천 답변을 만들고, 내가 쓴 답변을 그 언어로 번역한다.
// 제페토로 보내는 일은 사용자가 보내기를 누를 때만 한다 (자동으로 답하지 않는다).
const { EventEmitter } = require('events');
const { ServiceError } = require('./errors');
const { norm } = require('./pipeline');

const MAX_LEN = 100; // 제페토 채팅 한 줄 길이
const KEEP = 60;
const BATCH = 5;
const STALE_MS = 90000;
const MAX_WAITING = 30; // 댓글이 몰리면 오래된 것부터 건너뛴다
const GATHER_MS = 400; // 거의 동시에 올라온 댓글은 묶어서 요청

// 글자 모양으로 가능한 언어를 좁힌다. 켜 둔 언어일 수 없는 댓글은 요청하지 않는다. (라틴 글자·한자는 번역 모델이 최종 판단)
function candidates(text, langs) {
  const t = String(text || '').replace(/https?:\/\/\S+/gi, ' ').replace(/@\S+/g, ' ');
  const n = (re) => (t.match(re) || []).length;
  const hangul = n(/[\p{Script=Hangul}]/gu), kana = n(/[\p{Script=Hiragana}\p{Script=Katakana}]/gu), han = n(/\p{Script=Han}/gu), thai = n(/\p{Script=Thai}/gu), latin = n(/\p{Script=Latin}/gu);
  if (hangul && hangul >= Math.max(kana + han, thai, latin / 3)) return [];
  let c = [];
  if (thai && thai >= latin / 2) c = ['th'];
  else if (kana) c = ['ja'];
  else if (han && han >= latin / 3) c = ['zh-CN', 'zh-TW', 'ja'];
  else if (latin >= 2) c = ['en', 'id', 'es'];
  return c.filter((l) => langs.includes(l));
}

class Comments extends EventEmitter {
  // options(): { on, langs, suggest, home, glossary, speaker, models }, engine(): { translator, limits }
  constructor({ options, engine, sender, retryMs = 1500 }) {
    super();
    Object.assign(this, { options, engine, sender, retryMs });
    this.items = []; // { id, nickname, text, at, test, status, lang, meaning, replies, error, sent }
    this.jobs = [];
    this.nextId = 1;
    this.active = 0;
    this.recent = new Map();
    this.problem = '';
    this.stopped = false;
  }

  add({ nickname, text, test = false }) {
    const o = this.options();
    text = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 300);
    if ((!o.on && !test) || !candidates(text, o.langs).length) return null;
    const now = Date.now();
    for (const [k, at] of this.recent) if (now - at > 10000) this.recent.delete(k);
    const key = `${nickname}|${norm(text) || text}`;
    if (this.recent.has(key)) return null; // 같은 사람이 같은 말을 되풀이
    this.recent.set(key, now);
    const item = { id: this.nextId++, nickname: String(nickname || '').slice(0, 60), text, at: now, test, status: 'waiting', lang: null, meaning: '', sound: '', replies: [], error: '', sent: '' };
    this.queue(item);
    return item;
  }

  queue(item, delay = GATHER_MS) {
    this.jobs.push({ item, tries: item.tries || 0, at: Date.now() });
    while (this.jobs.length > MAX_WAITING) this.jobs.shift();
    this.wake(delay);
  }

  wake(ms) { clearTimeout(this.timer); if (!this.stopped) this.timer = setTimeout(() => this.pump(), Math.max(20, ms)); }

  pump() {
    if (this.stopped || this.active || !this.jobs.length) return;
    const now = Date.now();
    this.jobs = this.jobs.filter((j) => now - j.at < STALE_MS);
    if (!this.jobs.length) return;
    const o = this.options();
    const { translator, limits } = this.engine();
    const got = limits.take(o.models);
    if (!got.model) {
      if (got.wait !== Infinity) return this.wake(got.wait);
      this.problem = '오늘의 번역 한도를 모두 써서 댓글을 해석하지 못했습니다.';
      for (const j of this.jobs.splice(0)) this.show(j.item, { status: 'failed', error: this.problem });
      return;
    }
    this.run(translator, limits, got.model, this.jobs.splice(0, BATCH));
  }

  async run(translator, limits, model, jobs) {
    this.active++;
    const o = this.options();
    let out = {}, err = null;
    try {
      out = await translator.comments({ model, items: jobs.map((j) => ({ id: j.item.id, text: j.item.text })), langs: o.langs, home: o.home, suggest: o.suggest, sound: o.sound, speaker: o.speaker, glossary: o.glossary });
      this.problem = '';
    } catch (e) { err = e instanceof ServiceError ? e : new ServiceError('bad', `댓글을 해석하지 못했습니다 (${e.message})`); }
    this.active--;
    if (this.stopped) return;
    const limited = err && (err.kind === 'quota' || err.kind === 'model');
    if (limited) limits.hit(model, err);
    for (const j of jobs) {
      const r = out[j.item.id];
      if (r && !o.langs.includes(r.lang)) { this.remove(j.item); continue; } // 켜 두지 않은 언어
      if (r && r.meaning) {
        this.show(j.item, { status: 'done', error: '', lang: r.lang, meaning: r.meaning, sound: r.sound, replies: r.replies.filter((x) => x.text.length <= MAX_LEN) });
        continue;
      }
      const e = err || new ServiceError('bad', '해석 결과가 비어 있습니다.');
      if (e.kind !== 'auth' && e.kind !== 'config' && (limited || j.tries < 2)) this.jobs.push({ ...j, tries: j.tries + (limited ? 0 : 1) });
      else { if (err) this.problem = e.message; this.show(j.item, { status: 'failed', error: e.message }); }
    }
    this.jobs.sort((a, b) => a.item.id - b.item.id);
    if (this.jobs.length) this.wake(err && !limited ? this.retryMs : 20);
    this.emit('change');
  }

  // 언어가 확인된 뒤에만 목록에 올린다 (켜 두지 않은 언어의 댓글이 나타났다 사라지지 않게)
  show(item, v) {
    Object.assign(item, v);
    if (!this.items.includes(item)) { this.items.push(item); this.items.sort((a, b) => a.id - b.id); }
    if (this.items.length > KEEP) this.items.shift();
    this.emit('change');
  }

  remove(item) { this.items = this.items.filter((i) => i !== item); this.emit('change'); }
  find(id) { const i = this.items.find((x) => x.id === id); if (!i) throw new Error('목록에서 사라진 댓글입니다'); return i; }
  dismiss(id) { this.items = this.items.filter((i) => i.id !== id); this.emit('change'); return true; }
  clear() { this.items = []; this.emit('change'); return true; }
  retry(id) { const i = this.find(id); if (i.status !== 'failed') return false; this.show(i, { status: 'waiting', error: '' }); this.queue(i, 20); return true; }

  // 내가 쓴 답변을 댓글의 언어로 번역한다. 보내기 전에 뜻을 확인할 수 있게 되돌린 뜻도 받는다.
  async translateReply(id, text) {
    const item = this.find(id);
    text = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 300);
    if (!text) throw new Error('답변을 입력하세요');
    if (!item.lang) throw new Error('아직 언어를 확인하지 못한 댓글입니다');
    const o = this.options();
    const { translator, limits } = this.engine();
    const end = Date.now() + 20000;
    let last = '번역하지 못했습니다. 잠시 뒤 다시 시도하세요.';
    for (let tries = 0; tries < 4 && Date.now() < end;) {
      const got = limits.take(o.models);
      if (!got.model) {
        if (got.wait === Infinity) throw new Error('오늘의 번역 한도를 모두 썼습니다.');
        await new Promise((r) => setTimeout(r, Math.min(got.wait, Math.max(0, end - Date.now()))));
        continue;
      }
      try {
        const r = await translator.reply({ model: got.model, text, lang: item.lang, home: o.home, sound: o.sound, comment: item.text, speaker: o.speaker, glossary: o.glossary, max: MAX_LEN });
        return { ...r, tooLong: r.text.length > MAX_LEN };
      } catch (e) {
        last = e.message;
        if (e.kind === 'quota' || e.kind === 'model') limits.hit(got.model, e); else tries++;
        if (e.kind === 'auth' || e.kind === 'config') break;
      }
    }
    throw new Error(last);
  }

  async send(id, text) {
    const item = this.find(id);
    text = String(text || '').replace(/\s+/g, ' ').trim();
    if (item.test) throw new Error('시험 댓글에는 실제로 보내지 않습니다');
    if (!text) throw new Error('보낼 내용이 없습니다');
    if (text.length > MAX_LEN) throw new Error(`제페토 채팅은 ${MAX_LEN}자까지 보낼 수 있습니다 (지금 ${text.length}자)`);
    if (item.sending) throw new Error('보내는 중입니다');
    item.sending = true;
    try {
      const r = await this.sender(text, item.nickname);
      if (!r?.ok) throw new Error(r?.reason || '보내지 못했습니다');
      item.sent = text;
    } finally { item.sending = false; this.emit('change'); }
    return true;
  }

  // 요청을 멈춘다. 이미 해석한 댓글은 남긴다
  pause() { clearTimeout(this.timer); this.jobs = []; this.recent.clear(); this.problem = ''; }
  stop() { this.stopped = true; this.pause(); this.removeAllListeners(); }
}

module.exports = { Comments, candidates, MAX_LEN };
