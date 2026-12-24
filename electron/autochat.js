// 자동 채팅: 입장 인사, 부스트·후원·팔로우 감사 메시지를 제페토 채팅으로 보낸다.
// 목소리를 낼 수 없는 방송(무음 방송)이나 방송에 집중하느라 채팅을 못 치는 스트리머를 위한 기능.
// - 실제로 보내는 일(send)은 프로그램 안의 제페토 창이 맡고, 여기서는 언제·무엇을 보낼지만 정한다.
// - 도배 방지: 메시지 사이 최소 간격, 대기열 최대 개수, 같은 시청자 재입장·재팔로우 쿨타임,
//   연속 선물·부스트는 묶어서 한 번만 감사한다.
// - 두 방식 중 하나만 동작한다: 이벤트에 반응(event) / 정한 시간마다 이름 없는 인삿말(timer).
// - 테스트 이벤트는 제페토로 보내지 않고 미리보기로만 알린다.
const { EventEmitter } = require('events');

const MAX_LEN = 100; // 제페토 채팅 한 줄에 맞도록 자르는 길이
const GREETING_GAP_MS = 120000; // 이보다 길게 끊기면 정기 인삿말 시간을 처음부터 다시 센다 (짧은 재연결은 이어서 센다)
const PRIORITY = { DONATION: 0, BOOST: 1, FOLLOW: 2, VIEWER_JOIN: 3 };
const KIND = { VIEWER_JOIN: 'join', BOOST: 'boost', DONATION: 'donation', FOLLOW: 'follow' };

function fill(tpl, vars) {
  return String(tpl || '')
    .replace(/\{(nick|item|count|nth|boost)\}/g, (_, k) => (vars[k] == null ? '' : String(vars[k])))
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_LEN);
}

class AutoChat extends EventEmitter {
  /**
   * @param {object} o
   * @param {() => object} o.settings 현재 autoChat 설정
   * @param {() => string} o.myNickname 스트리머 본인 닉네임 (본인 이벤트에는 반응하지 않음)
   * @param {() => boolean} o.canSend 지금 제페토로 보낼 수 있는 상태인지 (방송 연결됨 등)
   * @param {() => boolean} [o.hold] 잠시 쉬는 중인지
   * @param {() => number} [o.now]
   */
  constructor({ settings, myNickname = () => '', canSend = () => true, hold = () => false, now = () => Date.now() }) {
    super();
    this.settings = settings;
    this.myNickname = myNickname;
    this.canSend = canSend;
    this.hold = hold; // true면 새 메시지를 만들지 않는다 (럭키드롭 진행 중)
    this.now = now;
    this.sender = null; // async (text) => ({ ok, reason })
    this.queue = []; // { text, type, nickname, at }
    this.pending = new Map(); // 묶는 중인 선물·부스트: key → { type, nickname, item, count, timer }
    this.lastJoin = new Map(); // 닉네임 → 마지막 인사 시각
    this.lastFollow = new Map();
    this.lastSentAt = 0;
    this.sending = false;
    this.timer = null;
    this.log = []; // 최근 보낸 메시지 (화면 표시용)
    this.greetAt = 0; // 다음 정기 인삿말 시각
    this.greetInterval = 0;
    this.greetActiveAt = null; // 정기 인삿말을 보낼 수 있던 마지막 시각
    this.paused = ''; // 보내기에 실패해 멈춘 이유 (로그인 필요 등). 다시 켜거나 상태 확인이 성공하면 풀린다.
  }

  get cfg() {
    return this.settings() || {};
  }

  // 이벤트 엔진에서 호출
  handle(ctx) {
    const { event: e, isTest } = ctx;
    const kind = KIND[e.eventType];
    const c = this.cfg;
    if (!kind || !c.enabled || c.mode === 'timer') return;
    if (!isTest && this.hold()) return;
    const k = c[kind] || {};
    if (!k.enabled) return;
    const p = e.payload || {};
    const nick = String(p.nickname || '').trim();
    if (!nick) return;
    const me = String(this.myNickname() || '').trim();
    if (p.isStreamer || (me && nick === me)) return; // 스트리머 본인의 입장 등에는 반응하지 않는다

    if (kind === 'join') {
      if (k.target === 'roles' && !(ctx.viewer?.roles?.vip || ctx.viewer?.roles?.manager)) return;
      if (!isTest && !this.cooldownOk(this.lastJoin, nick, k.cooldownMin)) return;
      return this.push({ type: e.eventType, nickname: nick, text: fill(k.text, { nick }) }, isTest);
    }
    if (kind === 'follow') {
      if (!isTest && !this.cooldownOk(this.lastFollow, nick, k.cooldownMin)) return;
      return this.push({ type: e.eventType, nickname: nick, text: fill(k.text, { nick }) }, isTest);
    }
    if (kind === 'donation' && (k.minGems || 0) > 0 && p.gemsKnown !== false && (p.gems || 0) < k.minGems) return;
    // 선물·부스트: 같은 시청자의 연속 이벤트를 잠시 모았다가 한 번만 감사한다
    const item = kind === 'donation' ? String(p.item || '선물') : '';
    const key = `${kind}|${nick}|${item}|${isTest ? 't' : ''}`;
    const count = Math.max(1, Number(p.count) || 1);
    const cur = this.pending.get(key);
    if (cur) { cur.count += count; cur.nth = Math.max(cur.nth, Number(p.nth) || 1); return; }
    const entry = { type: e.eventType, kind, nickname: nick, item, count, nth: Number(p.nth) || 1, isTest };
    entry.timer = setTimeout(() => this.flushPending(key), Math.max(0, Number(k.mergeSec ?? 5)) * 1000);
    this.pending.set(key, entry);
  }

  // 정기 인삿말: 1초마다 tickGreeting으로 시간이 됐는지 확인한다
  startClock() {
    if (this.clock) return;
    this.clock = setInterval(() => this.tickGreeting(), 1000);
    this.clock.unref?.();
  }

  tickGreeting() {
    const c = this.cfg;
    if (!c.enabled || c.mode !== 'timer') { this.greetActiveAt = null; return; }
    if (this.paused || !this.canSend() || this.hold()) return;
    const now = this.now();
    const interval = Math.max(1, Number(c.timer?.intervalMin) || 10) * 60000;
    const restart = this.greetActiveAt == null || now - this.greetActiveAt > GREETING_GAP_MS || interval !== this.greetInterval;
    this.greetActiveAt = now;
    this.greetInterval = interval;
    if (restart) { this.greetAt = now + interval; return; } // 켜자마자 보내지 않고 한 주기 뒤부터
    if (now < this.greetAt) return;
    this.greetAt = now + interval;
    if (this.sending || this.queue.length) return;
    this.push({ type: 'GREETING', nickname: '', text: fill(c.timer?.text, {}) }, false);
  }

  cooldownOk(map, nick, minutes) {
    const now = this.now();
    const last = map.get(nick);
    const ms = Math.max(0, Number(minutes) || 0) * 60000;
    if (last != null && now - last < ms) return false;
    map.set(nick, now);
    if (map.size > 5000) map.delete(map.keys().next().value);
    return true;
  }

  flushPending(key) {
    const en = this.pending.get(key);
    if (!en) return;
    this.pending.delete(key);
    const k = this.cfg[en.kind] || {};
    const item = en.kind === 'donation' && en.count > 1 ? `${en.item} ${en.count}개` : en.item;
    const boost = en.nth > 1 ? `${en.nth}번째 부스트` : '부스트';
    this.push({ type: en.type, nickname: en.nickname, text: fill(k.text, { nick: en.nickname, item, count: en.count, nth: en.nth, boost }) }, en.isTest);
  }

  push(msg, isTest) {
    if (!msg.text) return;
    if (isTest) {
      // 테스트는 제페토로 보내지 않는다
      this.record({ ...msg, status: 'preview' });
      return;
    }
    if (this.paused) { this.record({ ...msg, status: 'skipped', reason: this.paused }); return; }
    this.queue.push({ ...msg, at: this.now() });
    this.queue.sort((a, b) => (PRIORITY[a.type] ?? 9) - (PRIORITY[b.type] ?? 9) || a.at - b.at);
    const max = Math.max(1, Number(this.cfg.maxQueue) || 5);
    while (this.queue.length > max) {
      // 넘치면 우선순위가 가장 낮은 것(대개 입장 인사)부터 버린다
      const dropped = this.queue.pop();
      this.record({ ...dropped, status: 'dropped', reason: '대기 중인 메시지가 너무 많아 건너뜀' });
    }
    this.schedule();
  }

  schedule() {
    if (this.timer || this.sending || !this.queue.length) return;
    const gap = Math.max(1, Number(this.cfg.minIntervalSec) || 3) * 1000;
    const wait = Math.max(0, this.lastSentAt + gap - this.now());
    this.timer = setTimeout(() => { this.timer = null; this.next(); }, wait);
  }

  async next() {
    if (this.sending || !this.queue.length) return;
    const msg = this.queue.shift();
    // 너무 오래 기다린 입장 인사는 의미가 없으므로 버린다
    if (msg.type === 'VIEWER_JOIN' && this.now() - msg.at > 60000) {
      this.record({ ...msg, status: 'dropped', reason: '1분 넘게 기다려 건너뜀' });
      return this.schedule();
    }
    if (!this.cfg.enabled) { this.queue.length = 0; return; }
    if (!this.sender || !this.canSend()) {
      this.record({ ...msg, status: 'skipped', reason: '방송에 연결된 제페토 창이 없습니다' });
      return this.schedule();
    }
    this.sending = true;
    let r;
    try { r = await this.sender(msg.text); } catch (err) { r = { ok: false, reason: err.message }; }
    this.sending = false;
    this.lastSentAt = this.now();
    if (r && r.ok) this.record({ ...msg, status: 'sent' });
    else {
      const reason = (r && r.reason) || '보내지 못했습니다';
      this.record({ ...msg, status: 'failed', reason });
      // 로그인이 풀렸거나 입력창이 없으면 계속 시도하지 않고 멈춘다
      if (r && r.fatal) this.pause(reason);
    }
    this.schedule();
  }

  pause(reason) {
    this.paused = reason;
    for (const m of this.queue) this.record({ ...m, status: 'skipped', reason });
    this.queue.length = 0;
    this.emit('paused', reason);
  }

  resume() {
    if (!this.paused) return;
    this.paused = '';
    this.emit('paused', '');
  }

  record(entry) {
    const item = { text: entry.text, type: entry.type, nickname: entry.nickname, status: entry.status, reason: entry.reason || '', ts: this.now() };
    this.log.unshift(item);
    if (this.log.length > 50) this.log.length = 50;
    this.emit('log', item);
  }

  reset() {
    for (const p of this.pending.values()) clearTimeout(p.timer);
    this.pending.clear();
    this.queue.length = 0;
    clearTimeout(this.timer);
    this.timer = null;
  }
}

module.exports = { AutoChat, fill, MAX_LEN };
