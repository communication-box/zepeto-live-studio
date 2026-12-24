// 로컬 서버: OBS 브라우저 소스용 오버레이 + 실시간 WebSocket + Chrome 확장 연결
// 127.0.0.1에만 바인딩하여 외부 네트워크에서 접근할 수 없다.
const http = require('http');
const fs = require('fs');
const path = require('path');
const { WebSocketServer } = require('ws');
const { MODULES } = require('./defaults');

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.png': 'image/png', '.gif': 'image/gif', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
  '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg', '.json': 'application/json',
  '.woff2': 'font/woff2',
};

function safeJoin(root, rel) {
  const p = path.normalize(path.join(root, rel));
  return p.startsWith(path.normalize(root + path.sep)) ? p : null;
}

class LocalServer {
  constructor(studio, { overlayDir, assetsDir, fontsDir, onExtensionMessage, onExtensionStatus, subtitles = null }) {
    this.studio = studio;
    this.overlayDir = overlayDir;
    this.fontsDir = fontsDir; // 프로그램에 포함된 글꼴 (dist/fonts)
    this.assetsDir = assetsDir;
    this.onExtensionMessage = onExtensionMessage;
    this.onExtensionStatus = onExtensionStatus;
    this.subtitles = subtitles; // 번역 자막 (electron/translate). 없으면 관련 주소를 쓰지 않는다
    this.overlays = new Set();
    this.ext = null;
    this.server = null;
  }

  start(port) {
    const validPaths = new Set([...MODULES.map((m) => m.path), 'all']);
    this.server = http.createServer((req, res) => {
      const url = new URL(req.url, 'http://127.0.0.1');
      const send = (code, body, type = 'text/plain; charset=utf-8') => {
        res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' });
        res.end(body);
      };
      const m = url.pathname.match(/^\/overlay\/([\w-]+)\/?$/);
      if (m) {
        if (!validPaths.has(m[1])) return send(404, '존재하지 않는 오버레이입니다');
        return send(200, fs.readFileSync(path.join(this.overlayDir, 'index.html')), MIME['.html']);
      }
      let file = null;
      if (url.pathname.startsWith('/overlay-static/')) file = safeJoin(this.overlayDir, decodeURIComponent(url.pathname.slice(16)));
      if (url.pathname.startsWith('/fonts/') && this.fontsDir) file = safeJoin(this.fontsDir, decodeURIComponent(url.pathname.slice(7)));
      if (url.pathname.startsWith('/assets/')) file = safeJoin(this.assetsDir, decodeURIComponent(url.pathname.slice(8)));
      if (file) {
        if (!fs.existsSync(file) || !fs.statSync(file).isFile()) return send(404, 'not found');
        return send(200, fs.readFileSync(file), MIME[path.extname(file).toLowerCase()] || 'application/octet-stream');
      }
      if (url.pathname === '/api/state') return send(200, JSON.stringify(this.studio.overlayState()), MIME['.json']);
      if (this.subtitles && url.pathname.startsWith('/subtitle')) {
        try { if (this.subtitles.handleHttp(url, send)) return; } catch (e) { return send(500, '자막 페이지를 열지 못했습니다'); }
      }
      if (url.pathname === '/') return send(200, 'Ctrl+S Live Supporter 로컬 서버가 실행 중입니다.');
      send(404, 'not found');
    });

    this.wss = new WebSocketServer({ noServer: true, maxPayload: 256 * 1024 });
    this.server.on('upgrade', (req, socket, head) => {
      const url = new URL(req.url, 'http://127.0.0.1');
      const origin = req.headers.origin || '';
      if (url.pathname === '/ws') {
        // 오버레이: OBS 브라우저 소스 또는 로컬 페이지만 허용
        if (origin && !/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin) && origin !== 'null') return socket.destroy();
        this.wss.handleUpgrade(req, socket, head, (ws) => this.attachOverlay(ws, req));
      } else if (url.pathname === '/ext') {
        // Chrome 확장 프로그램만 허용
        if (!origin.startsWith('chrome-extension://')) return socket.destroy();
        this.wss.handleUpgrade(req, socket, head, (ws) => this.attachExtension(ws));
      } else if (!this.subtitles?.handleUpgrade(req, socket, head, url)) socket.destroy();
    });

    return new Promise((resolve, reject) => {
      this.server.once('error', (e) => reject(e.code === 'EADDRINUSE' ? new Error(`포트 ${port}이(가) 이미 사용 중입니다. 설정에서 다른 포트를 지정하세요.`) : e));
      this.server.listen(port, '127.0.0.1', () => resolve(port));
    });
  }

  attachOverlay(ws, req) {
    ws.isObs = /OBS/i.test(req.headers['user-agent'] || '');
    ws.preview = new URL(req.url, 'http://127.0.0.1').searchParams.get('preview') === '1'; // 프로그램 내 미리보기
    ws.alive = true;
    this.overlays.add(ws);
    this.updateCounts();
    ws.send(JSON.stringify({ channel: 'state', data: this.studio.overlayState() }));
    ws.on('pong', () => { ws.alive = true; });
    ws.on('message', () => { /* 오버레이는 읽기 전용 */ });
    ws.on('close', () => { this.overlays.delete(ws); this.updateCounts(); });
  }

  attachExtension(ws) {
    if (this.ext && this.ext !== ws) try { this.ext.close(); } catch { /* 무시 */ }
    this.ext = ws;
    ws.alive = true;
    ws.on('pong', () => { ws.alive = true; });
    ws.on('message', (buf) => {
      let msg;
      try { msg = JSON.parse(buf.toString()); } catch { return; }
      this.onExtensionMessage(msg);
    });
    ws.on('close', () => { if (this.ext === ws) { this.ext = null; this.onExtensionStatus(false); } });
    this.onExtensionStatus(true);
  }

  sendToExtension(msg) {
    if (!this.ext || this.ext.readyState !== 1) return false;
    this.ext.send(JSON.stringify(msg));
    return true;
  }

  updateCounts() {
    this.studio.status.overlayClients = [...this.overlays].filter((w) => !w.preview).length;
    this.studio.status.obsClients = [...this.overlays].filter((w) => w.isObs).length;
    this.studio.emit('status');
  }

  // 오버레이 전송. 테스트 이벤트는 테스트 모드(OBS 미리보기)가 켜져 있을 때만 OBS로 보낸다.
  broadcast(msg) {
    const s = JSON.stringify(msg);
    for (const ws of this.overlays) {
      if (msg.test && !this.studio.settings.testMode && !ws.preview) continue;
      if (ws.readyState === 1) ws.send(s);
    }
  }

  heartbeat() {
    this.subtitles?.heartbeat();
    for (const ws of [...this.overlays, this.ext].filter(Boolean)) {
      if (!ws.alive) { ws.terminate(); continue; }
      ws.alive = false;
      try { ws.ping(); } catch { /* 무시 */ }
    }
  }

  stop() {
    this.subtitles?.stop();
    for (const ws of this.overlays) ws.terminate();
    this.ext && this.ext.terminate();
    this.server && this.server.close();
  }
}

module.exports = { LocalServer };
