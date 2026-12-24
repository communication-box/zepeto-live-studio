// 말소리 구간 찾기: 조용할 때와 짧은 잡음은 보내지 않고, 말이 끊기면 문장을 확정하게 한다.
// 입력은 100ms 단위. 반환 { send: 보낼 조각들, pause: 말이 끊겼는지, db, open }
class Gate {
  constructor(sensitivity = 60) { this.setSensitivity(sensitivity); this.reset(); }
  setSensitivity(s) { this.threshold = -20 - s * 0.4; } // 0 → -20dB(큰 소리만), 100 → -60dB(작은 소리까지)
  reset() { this.open = false; this.loud = 0; this.quiet = 0; this.length = 0; this.pre = []; }
  push(chunk) {
    let sum = 0;
    for (let i = 0; i < chunk.length; i++) sum += chunk[i] * chunk[i];
    const db = 10 * Math.log10(sum / chunk.length + 1e-10);
    const above = db > (this.open ? this.threshold - 6 : this.threshold); // 말끝이 작아져도 끊기지 않게
    if (!this.open) {
      this.loud = above ? this.loud + 1 : 0;
      this.pre.push(chunk);
      if (this.pre.length > 5) this.pre.shift();
      if (this.loud < 2) return { send: [], pause: false, db, open: false }; // 0.1초짜리 잡음은 무시
      this.open = true; this.quiet = 0; this.length = 0;
      return { send: this.pre.splice(0), pause: false, db, open: true };
    }
    this.length++;
    this.quiet = above ? 0 : this.quiet + 1;
    // 오래 말할수록 짧은 쉼에서도 끊어, 자막이 늦지 않게 한다
    const pause = this.quiet >= (this.length > 80 ? 3 : 7) || this.length >= 200;
    if (pause) this.reset();
    return { send: [chunk], pause, db, open: !pause };
  }
}
if (typeof module !== 'undefined') module.exports = { Gate };
