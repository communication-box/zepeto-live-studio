// 요청 속도와 하루 한도 관리 (모델별)
// 무료 등급은 분당 요청 수가 적다. 처음 몇 문장은 바로 보내고, 계속 말하면 간격을 두어 여러 문장을 묶어 보낸다.
const PLANS = { free: { burst: 3, perMin: 7 }, paid: { burst: 60, perMin: 600 } }; // free: 어느 1분을 잡아도 최대 10번
const DAY_FMT = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' });
const quotaDay = (now = Date.now()) => DAY_FMT.format(now); // 하루 한도는 태평양 시간 자정에 초기화된다

class Limits {
  constructor(models, plan = 'free', saved = null, now = Date.now) {
    this.now = now;
    this.models = models;
    this.state = new Map(models.map((m) => [m, { tokens: PLANS[plan].burst, at: now(), until: 0, dead: false }]));
    this.plan = plan;
    this.usage = saved && saved.day === quotaDay(now()) ? saved : { day: quotaDay(now()), count: 0, spent: [] };
  }

  setPlan(plan) { if (plan !== this.plan) { this.plan = plan; for (const s of this.state.values()) { s.tokens = PLANS[plan].burst; s.at = this.now(); } } }

  roll() {
    const day = quotaDay(this.now());
    if (this.usage.day !== day) this.usage = { day, count: 0, spent: [] };
  }

  // 지금 쓸 수 있는 모델. 없으면 기다릴 시간(ms). 모두 하루 한도를 넘겼으면 Infinity
  take(skip = []) {
    this.roll();
    const p = PLANS[this.plan];
    let wait = Infinity;
    for (const m of this.models) {
      const s = this.state.get(m);
      if (s.dead || skip.includes(m) || this.usage.spent.includes(m)) continue;
      const t = this.now();
      s.tokens = Math.min(p.burst, s.tokens + ((t - s.at) * p.perMin) / 60000);
      s.at = t;
      if (s.until <= t && s.tokens >= 1) { s.tokens -= 1; this.usage.count++; return { model: m }; }
      wait = Math.min(wait, Math.max(s.until - t, ((1 - s.tokens) * 60000) / p.perMin, 50));
    }
    return { wait };
  }

  hit(model, err) {
    const s = this.state.get(model);
    if (err.kind === 'model') s.dead = true;
    else if (err.daily) this.usage.spent.push(model);
    else { s.until = this.now() + Math.min(err.waitMs || 20000, 60000); s.tokens = 0; }
  }

  // 하루 한도가 다시 열리는 시각
  resetAt() {
    const day = quotaDay(this.now());
    let t = this.now();
    while (quotaDay(t) === day) t += 15 * 60000;
    return Math.floor(t / 900000) * 900000;
  }
}

module.exports = { Limits, quotaDay, PLANS };
