// 키 간단 등록: 키 만들기 페이지를 열고, 사용자가 복사한 키를 알아채 등록할지 묻는다.
// 클립보드는 이 과정을 진행하는 동안에만 읽고, 키 모양이 아닌 내용은 저장하거나 넘기지 않는다.
const SHAPE = /^(AIza[\w-]{35}|AQ\.[\w.-]{20,150})$/;
const LIMIT_MS = 10 * 60 * 1000;

class KeyFlow {
  constructor({ read = () => '', clear = () => {}, open = () => {}, onFound = () => {}, onChange = () => {}, everyMs = 700, limitMs = LIMIT_MS }) {
    Object.assign(this, { read, clear, open, onFound, onChange, everyMs, limitMs });
    this.status = 'off'; // off | waiting | found | timeout
    this.key = '';
    this.use = 'subtitle';
  }

  // 화면에는 키 전체를 넘기지 않는다
  state() { return { status: this.status, use: this.use, masked: this.key ? `${this.key.slice(0, 4)}…${this.key.slice(-4)}` : '' }; }

  start(use) {
    this.stop();
    this.use = use === 'comments' ? 'comments' : 'subtitle';
    this.status = 'waiting';
    this.until = Date.now() + this.limitMs;
    this.open();
    this.timer = setInterval(() => this.look(), this.everyMs);
    this.timer.unref?.();
    this.look(); // 이미 복사해 둔 키
    this.onChange();
  }

  look() {
    if (this.status !== 'waiting') return;
    let text = '';
    try { text = String(this.read() || '').trim(); } catch { /* 다른 프로그램이 클립보드를 쓰는 중: 다음에 다시 */ }
    if (SHAPE.test(text)) {
      clearInterval(this.timer);
      this.key = text;
      this.status = 'found';
      this.onFound();
      this.onChange();
    } else if (Date.now() > this.until) { clearInterval(this.timer); this.status = 'timeout'; this.onChange(); }
  }

  // 등록이 끝나면 방송 채팅 등에 잘못 붙여넣지 않게 클립보드에 남은 키를 지운다
  finish() { try { if (this.key && String(this.read() || '').trim() === this.key) this.clear(); } catch { /* 무시 */ } this.stop(); }
  stop() { clearInterval(this.timer); this.status = 'off'; this.key = ''; this.onChange(); }
}

module.exports = { KeyFlow, SHAPE };
