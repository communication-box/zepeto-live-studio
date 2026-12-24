// 럭키드롭 모드: 스트리머가 직접 켜는 방송 화면 안내판과 타이머.
// 제페토의 럭키드롭을 읽거나 조작하지 않는다. 미션·젬·시간은 스트리머가 입력한 값이다.
const { EventEmitter } = require('events');

const ENDED_MS = 8000; // 끝난 뒤 "추첨 중" 안내를 보여 주는 시간
const MIN_SEC = 10, MAX_SEC = 3600;
const num = (v, min, max, def) => { const n = Number(v); return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : def; };

class LuckyDrop extends EventEmitter {
  constructor({ now = () => Date.now() } = {}) {
    super();
    this.now = now;
    this.run = null; // { mission, gems, winners, notice, endTitle, endText, endsAt, ended }
    this.timer = null;
  }

  get active() {
    return Boolean(this.run && !this.run.ended);
  }

  start(c) {
    const mission = String(c.mission || '').trim().slice(0, 60);
    if (!mission) throw new Error('미션을 입력하세요');
    this.run = {
      mission, gems: num(c.gems, 0, 9999999, 0), winners: num(c.winners, 0, 99999, 0),
      notice: String(c.notice || '').trim().slice(0, 80),
      endTitle: String(c.endTitle || '').trim().slice(0, 60), endText: String(c.endText || '').trim().slice(0, 80),
      endsAt: this.now() + num(c.seconds, MIN_SEC, MAX_SEC, 180) * 1000, ended: false,
    };
    this.schedule();
    this.emit('change');
  }

  // 제페토 타이머와 어긋났을 때 남은 시간을 맞춘다
  adjust(sec) {
    if (!this.active) return;
    this.run = { ...this.run, endsAt: Math.min(this.now() + MAX_SEC * 1000, Math.max(this.now() + 1000, this.run.endsAt + num(sec, -MAX_SEC, MAX_SEC, 0) * 1000)) };
    this.schedule();
    this.emit('change');
  }

  schedule() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.run = { ...this.run, ended: true };
      this.timer = setTimeout(() => this.stop(), ENDED_MS);
      this.emit('change');
    }, Math.max(0, this.run.endsAt - this.now()));
  }

  stop() {
    clearTimeout(this.timer);
    this.timer = null;
    if (!this.run) return;
    this.run = null;
    this.emit('change');
  }
}

module.exports = { LuckyDrop, ENDED_MS };
