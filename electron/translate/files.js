// OBS 텍스트 소스용 파일 출력 (UTF-8). 언어별 <코드>.txt, 통합 all.txt
const fs = require('fs');
const path = require('path');
const { LANG_CODES, styleFor } = require('./config');

class SubtitleFiles {
  constructor(dir, getConfig, onError = () => {}) {
    Object.assign(this, { dir, getConfig, onError });
    this.lines = {}; // page → [{ id, text }]
    this.timers = {};
    this.queue = Promise.resolve();
  }

  write(page) {
    const text = (this.lines[page] || []).map((l) => l.text).join('\r\n');
    this.queue = this.queue.then(async () => {
      await fs.promises.mkdir(this.dir, { recursive: true });
      await fs.promises.writeFile(path.join(this.dir, `${page}.txt`), text, 'utf8');
    }).then(() => this.onError(''), (e) => this.onError(`자막 파일을 쓰지 못했습니다 (${e.code || e.message})`));
    return this.queue;
  }

  update(item) {
    const c = this.getConfig();
    if (!c.fileOutput) return;
    const shown = LANG_CODES.filter((l) => c.targets[l].on && c.targets[l].show && item.langs[l]?.status === 'done');
    for (const page of [...shown, 'all']) {
      const st = styleFor(c, page);
      const rows = (page === 'all' ? shown : [page]).map((l) => item.langs[l].text);
      if (!rows.length) continue;
      const text = [...(st.showOriginal ? [item.text] : []), ...rows].join('\r\n');
      const prev = this.lines[page] || [];
      if (prev.some((l) => l.id === item.id && l.text === text)) continue;
      this.lines[page] = [...prev.filter((l) => l.id !== item.id), { id: item.id, text }].sort((a, b) => a.id - b.id).slice(-st.lines);
      clearTimeout(this.timers[page]);
      if (st.autoClear) { this.timers[page] = setTimeout(() => { this.lines[page] = []; this.write(page); }, st.durationSec * 1000); this.timers[page].unref?.(); }
      this.write(page);
    }
  }

  // 끄거나 종료할 때 마지막 자막이 방송에 남지 않게 비운다
  clear(sync = false) {
    for (const t of Object.values(this.timers)) clearTimeout(t);
    const pages = Object.keys(this.lines);
    this.lines = {};
    if (sync) { for (const p of pages) try { fs.writeFileSync(path.join(this.dir, `${p}.txt`), ''); } catch { /* 무시 */ } } else for (const p of pages) this.write(p);
  }
}

module.exports = { SubtitleFiles };
