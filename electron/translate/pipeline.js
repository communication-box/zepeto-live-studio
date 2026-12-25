// 확정된 문장 → 언어별 번역. 중복 제거, 캐시, 묶음 요청, 언어별 상태, 재시도를 맡는다.
// 모든 번역은 원문에서 바로 한다 (번역 결과를 다시 번역하지 않는다).
const { EventEmitter } = require('events');
const { ServiceError } = require('./errors');

const norm = (s) => String(s || '').normalize('NFC').toLowerCase().replace(/[\s.,!?~…。！？、·"'“”‘’]+/g, '');
const FILLER = /^[음어아으흠엄응]{1,4}$/; // 말버릇만 있는 자막은 만들지 않는다
const DUP_MS = 3000;
const STALE_MS = 20000; // 이보다 오래 밀린 문장은 버린다 (방송 자막은 최신이 중요)
const BATCH = 6;
const CACHE_MAX = 500;

class Pipeline extends EventEmitter {
  // options(): { langs, glossary, speaker, inputName, split, models }
  constructor({ translator, limits, options, staleMs = STALE_MS, retryMs = 700 }) {
    super();
    Object.assign(this, { translator, limits, options, staleMs, retryMs });
    this.items = []; // 최근 문장 { id, text, at, langs: { [lang]: { status, text, error } } }
    this.jobs = []; // { item, lang, tries, at }
    this.cache = new Map();
    this.nextId = 1;
    this.active = 0;
    this.last = null;
    this.stopped = false;
  }

  terms(text, lang) {
    const t = norm(text);
    return this.options().glossary.filter((g) => g.source && g[lang] && t.includes(norm(g.source)));
  }

  key(text, lang) {
    const o = this.options();
    return [lang, o.speaker, norm(text), text.match(/[?？!！]/g)?.join('') || '', this.terms(text, lang).map((g) => `${g.source}=${g[lang]}`).join('|')].join('\u0001');
  }

  add(raw) {
    const text = String(raw || '').replace(/\s+/g, ' ').trim().slice(0, 600);
    const n = norm(text);
    if (!/[\p{L}\p{N}]/u.test(text) || FILLER.test(n)) return null;
    const now = Date.now();
    if (this.last && this.last.n === n && now - this.last.at < DUP_MS) { this.last.at = now; return null; }
    this.last = { n, at: now };
    const item = { id: this.nextId++, text, at: now, langs: {} };
    this.items.push(item);
    if (this.items.length > 30) this.items.shift();
    this.emit('source', item);
    for (const lang of this.options().langs) this.request(item, lang);
    this.pump();
    return item;
  }

  request(item, lang) {
    const hit = this.cache.get(this.key(item.text, lang));
    if (hit) return this.set(item, lang, { status: 'done', text: hit });
    this.set(item, lang, { status: 'waiting' });
    this.jobs.push({ item, lang, tries: 0, at: Date.now() });
  }

  set(item, lang, v) { item.langs[lang] = v; this.emit('lang', item, lang, v); }

  // 실패한 언어만 다시 요청
  retry(id, lang) {
    const item = this.items.find((i) => i.id === id);
    if (!item || !['failed', 'skipped'].includes(item.langs[lang]?.status)) return false;
    this.request(item, lang);
    this.pump();
    return true;
  }

  pump() {
    clearTimeout(this.timer);
    if (this.stopped) return;
    const now = Date.now();
    const on = this.options().langs;
    this.jobs = this.jobs.filter((j) => {
      if (!on.includes(j.lang)) { this.set(j.item, j.lang, { status: 'skipped', error: '언어를 껐습니다' }); return false; }
      if (now - j.at > this.staleMs) { this.set(j.item, j.lang, { status: 'skipped', error: '번역이 밀려 건너뛰었습니다' }); return false; }
      return true;
    });
    let next = Infinity;
    while (this.active < (this.options().split ? 14 : 2)) {
      const ready = this.jobs.filter((j) => !(j.notBefore > now));
      if (!ready.length) { for (const j of this.jobs) next = Math.min(next, j.notBefore - now); break; }
      const got = this.limits.take(this.options().models);
      if (!got.model) {
        if (got.wait === Infinity) {
          const err = new ServiceError('quota', '오늘의 번역 한도를 모두 썼습니다.', { daily: true });
          for (const j of this.jobs.splice(0)) this.set(j.item, j.lang, { status: 'failed', error: err.message });
          this.emit('problem', err);
          return;
        }
        next = Math.min(next, got.wait);
        break;
      }
      this.run(got.model, this.batch(ready));
    }
    this.emit('busy', this.active + this.jobs.length);
    if (next !== Infinity) this.timer = setTimeout(() => this.pump(), Math.max(20, next));
  }

  // 한 번에 보낼 묶음. 무료: 밀린 문장 × 모든 언어, 유료: 한 언어씩 따로(동시에)
  batch(ready) {
    const lead = ready[0];
    const same = this.options().split ? ready.filter((j) => j.lang === lead.lang) : ready;
    const ids = [...new Set(same.map((j) => j.item.id))].slice(0, BATCH);
    const jobs = same.filter((j) => ids.includes(j.item.id));
    this.jobs = this.jobs.filter((j) => !jobs.includes(j));
    return jobs;
  }

  async run(model, jobs) {
    this.active++;
    const o = this.options();
    const langs = [...new Set(jobs.map((j) => j.lang))];
    const items = [...new Set(jobs.map((j) => j.item))].sort((a, b) => a.id - b.id);
    for (const j of jobs) this.set(j.item, j.lang, { status: 'working' });
    const keys = new Map(jobs.map((j) => [j, this.key(j.item.text, j.lang)]));
    const glossary = [...new Set(items.flatMap((i) => langs.flatMap((l) => this.terms(i.text, l))))];
    const context = this.items.filter((i) => i.id < items[0].id && items[0].at - i.at < 60000).slice(-3).map((i) => i.text);
    let result = {}, err = null;
    try {
      result = await this.translator.translate({ model, items, langs, context, glossary, speaker: o.speaker, inputName: o.inputName });
    } catch (e) { err = e instanceof ServiceError ? e : new ServiceError('bad', `번역하지 못했습니다 (${e.message})`); }
    this.active--;
    if (this.stopped) return;
    if (err && (err.kind === 'quota' || err.kind === 'model')) this.limits.hit(model, err);
    if (err) this.emit('problem', err); else this.emit('ok');
    for (const j of jobs) {
      const text = result[j.item.id]?.[j.lang];
      if (text) {
        this.cache.set(keys.get(j), text);
        if (this.cache.size > CACHE_MAX) this.cache.delete(this.cache.keys().next().value);
        this.set(j.item, j.lang, { status: 'done', text });
        continue;
      }
      const e = err || new ServiceError('bad', '이 언어의 번역 결과가 비어 있습니다.');
      const limited = e.kind === 'quota' || e.kind === 'model'; // 다른 모델이나 잠시 뒤에 다시. 횟수로 세지 않고 STALE_MS로 끝낸다
      if (e.kind !== 'auth' && e.kind !== 'config' && (limited || j.tries < 2)) {
        this.set(j.item, j.lang, { status: 'waiting', error: e.message });
        this.jobs.push({ ...j, tries: j.tries + (limited ? 0 : 1), notBefore: limited ? 0 : Date.now() + this.retryMs * (j.tries + 1) });
      } else this.set(j.item, j.lang, { status: 'failed', error: e.message });
    }
    this.jobs.sort((a, b) => a.item.id - b.item.id);
    this.pump();
  }

  stop() {
    this.stopped = true;
    clearTimeout(this.timer);
    for (const i of this.items) for (const [l, v] of Object.entries(i.langs)) if (v.status === 'waiting' || v.status === 'working') i.langs[l] = { status: 'skipped', error: '번역을 껐습니다' };
    this.removeAllListeners();
  }
}

module.exports = { Pipeline, norm };
