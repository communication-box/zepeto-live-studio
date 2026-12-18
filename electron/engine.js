// 공통 이벤트 엔진
// - 이벤트 형식 검증, 중복 제거, 우선순위 대기열, 모듈별 독립 처리(오류 격리)
// - 테스트 데이터(source='test')는 기록/통계에서 제외
const crypto = require('crypto');
const { EventEmitter } = require('events');

const EVENT_TYPES = [
  'CHAT_MESSAGE', 'DONATION', 'VIEWER_JOIN', 'BOOST', 'FOLLOW', 'RANKING_UPDATE', 'GEM_PROGRESS',
  'VIEWER_ROLE_CHANGED', 'VIP_ASSIGNED', 'VIP_REMOVED', 'MANAGER_ASSIGNED', 'MANAGER_REMOVED',
];

const PRIORITY = { DONATION: 0, BOOST: 1, VIEWER_JOIN: 2, CHAT_MESSAGE: 3 };

function fingerprint(e) {
  const p = e.payload || {};
  // 수집기가 eventId를 주지 못하는 경우 내용으로 중복을 판별한다.
  return crypto
    .createHash('sha1')
    .update([e.eventType, p.nickname, p.userId, p.message, p.item, p.amount, p.gems, p.kind].join('|'))
    .digest('hex');
}

class EventEngine extends EventEmitter {
  constructor({ dedupeWindowMs = 4000 } = {}) {
    super();
    this.handlers = []; // { name, fn }
    this.seenIds = new Map();
    this.seenPrints = new Map();
    this.dedupeWindowMs = dedupeWindowMs;
    this.queue = [];
    this.busy = false;
    this.log = []; // 최근 이벤트 로그 (화면 표시용)
    this.errors = {}; // 모듈별 오류 횟수
  }

  use(name, fn) {
    this.handlers.push({ name, fn });
  }

  normalize(raw) {
    if (!raw || typeof raw !== 'object') throw new Error('이벤트 형식이 올바르지 않습니다');
    if (!EVENT_TYPES.includes(raw.eventType)) throw new Error(`알 수 없는 이벤트 유형: ${raw.eventType}`);
    const payload = raw.payload && typeof raw.payload === 'object' ? { ...raw.payload } : {};
    for (const k of ['nickname', 'message', 'item', 'kind', 'userId', 'profile', 'itemImage']) {
      if (payload[k] != null) payload[k] = String(payload[k]).slice(0, 500);
    }
    for (const k of ['amount', 'gems', 'count', 'fanLevel']) {
      if (payload[k] != null) payload[k] = Math.max(0, Math.floor(Number(payload[k]) || 0));
    }
    return {
      eventId: String(raw.eventId || crypto.randomUUID()),
      eventType: raw.eventType,
      timestamp: Number(raw.timestamp) || Date.now(),
      source: raw.source === 'test' ? 'test' : String(raw.source || 'unknown'),
      payload,
    };
  }

  isDuplicate(e, hasExplicitId) {
    const now = Date.now();
    for (const [k, t] of this.seenIds) if (now - t > 60000) this.seenIds.delete(k);
    for (const [k, t] of this.seenPrints) if (now - t > this.dedupeWindowMs) this.seenPrints.delete(k);
    if (this.seenIds.has(e.eventId)) return true;
    this.seenIds.set(e.eventId, now);
    // 내용 기반 중복 판별은 수집기 이벤트(=eventId 없음)에만 적용.
    // 같은 시청자가 같은 말을 두 번 하는 경우를 지우지 않도록 짧은 시간 창만 사용한다.
    if (!hasExplicitId && e.eventType !== 'CHAT_MESSAGE') {
      const fp = fingerprint(e);
      if (this.seenPrints.has(fp)) return true;
      this.seenPrints.set(fp, now);
    }
    return false;
  }

  ingest(raw) {
    let e;
    try {
      e = this.normalize(raw);
    } catch (err) {
      this.emit('rejected', { raw, reason: err.message });
      return { ok: false, reason: err.message };
    }
    if (this.isDuplicate(e, Boolean(raw.eventId))) return { ok: false, reason: 'duplicate' };
    this.queue.push(e);
    this.queue.sort((a, b) => (PRIORITY[a.eventType] ?? 5) - (PRIORITY[b.eventType] ?? 5));
    this.drain();
    return { ok: true, eventId: e.eventId };
  }

  drain() {
    if (this.busy) return;
    this.busy = true;
    try {
      while (this.queue.length) {
        const e = this.queue.shift();
        const ctx = { event: e, isTest: e.source === 'test' };
        for (const h of this.handlers) {
          try {
            h.fn(ctx);
          } catch (err) {
            // 한 모듈의 오류가 다른 모듈에 영향을 주지 않도록 격리
            this.errors[h.name] = (this.errors[h.name] || 0) + 1;
            this.emit('moduleError', { module: h.name, error: err.message, eventType: e.eventType });
          }
        }
        this.log.unshift({ ...e, viewer: ctx.viewer ? { nickname: ctx.viewer.nickname, roles: ctx.viewer.roles } : null });
        if (this.log.length > 300) this.log.length = 300;
        this.emit('processed', e, ctx);
      }
    } finally {
      this.busy = false;
    }
  }
}

module.exports = { EventEngine, EVENT_TYPES };
