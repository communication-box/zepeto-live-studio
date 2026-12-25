// OBS 자막 페이지: /subtitle/<언어>, /subtitle/all 과 전용 WebSocket
// 기존 오버레이(/overlay, /ws)와 연결을 나누어, 자막 쪽 문제가 다른 오버레이에 영향을 주지 않는다.
const fs = require('fs');
const path = require('path');
const { WebSocketServer } = require('ws');
const { LANGS, LANG_CODES, styleFor } = require('./config');

const FILES = { 'subtitle.js': 'text/javascript; charset=utf-8', 'subtitle.css': 'text/css; charset=utf-8' };
const pageOf = (s) => (String(s).toLowerCase() === 'all' ? 'all' : LANG_CODES.find((c) => c.toLowerCase() === String(s).toLowerCase()) || null);

class SubtitleServer {
  constructor(dir, getConfig, isOpen = () => true) {
    this.isOpen = isOpen; // 확장팩이 잠겨 있으면 빈 자막 화면만 준다
    this.dir = dir;
    this.getConfig = getConfig;
    this.clients = new Set();
    this.wss = new WebSocketServer({ noServer: true, maxPayload: 1024 });
  }

  // 자막 주소이면 처리하고 true
  handleHttp(url, send) {
    const m = url.pathname.match(/^\/subtitle(?:-static)?\/([\w.-]+)\/?$/);
    if (!m) return false;
    if (url.pathname.startsWith('/subtitle-static/')) {
      if (!FILES[m[1]]) send(404, 'not found'); else send(200, fs.readFileSync(path.join(this.dir, m[1])), FILES[m[1]]);
    } else if (!pageOf(m[1])) send(404, '지원하지 않는 자막 언어입니다');
    else send(200, fs.readFileSync(path.join(this.dir, 'subtitle.html')), 'text/html; charset=utf-8');
    return true;
  }

  handleUpgrade(req, socket, head, url) {
    if (url.pathname !== '/subtitle-ws') return false;
    const page = pageOf(url.searchParams.get('page'));
    const origin = req.headers.origin || '';
    if (!page || (origin && !/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin))) { socket.destroy(); return true; }
    this.wss.handleUpgrade(req, socket, head, (ws) => {
      ws.page = page;
      ws.alive = true;
      this.clients.add(ws);
      ws.on('pong', () => { ws.alive = true; });
      ws.on('close', () => this.clients.delete(ws));
      ws.on('error', () => {});
      ws.send(JSON.stringify(this.configMsg(page)));
    });
    return true;
  }

  configMsg(page) {
    const c = this.getConfig();
    const langs = LANGS.filter((l) => this.isOpen() && (page === 'all' || page === l.code) && c.targets[l.code].on && c.targets[l.code].show)
      .map((l) => ({ code: l.code, own: c.styles[l.code] || {} }));
    return { type: 'config', page, style: styleFor(c, page), langs };
  }

  each(fn) { for (const ws of this.clients) { const m = fn(ws); if (m && ws.readyState === 1) ws.send(JSON.stringify(m)); } }
  sendConfig() { this.each((ws) => this.configMsg(ws.page)); }
  // 언어별 주소에는 그 언어의 번역만 보낸다
  line(item, lang, text) {
    if (!this.getConfig().targets[lang]?.show) return;
    this.each((ws) => (ws.page === 'all' || ws.page === lang) && { type: 'line', id: item.id, lang, text, source: item.text });
  }
  source(text, final) { this.each(() => ({ type: 'source', text, final })); }
  clear() { this.each(() => ({ type: 'clear' })); }

  heartbeat() { for (const ws of this.clients) { if (!ws.alive) { ws.terminate(); continue; } ws.alive = false; try { ws.ping(); } catch { /* 무시 */ } } }
  stop() { for (const ws of this.clients) ws.terminate(); }
}

module.exports = { SubtitleServer };
