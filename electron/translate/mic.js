// 마이크 수신: 화면에 보이지 않는 전용 창에서 처리해 기존 화면·수집 창과 분리한다.
const path = require('path');
const { BrowserWindow, ipcMain, session, systemPreferences } = require('electron');

class Mic {
  constructor() {
    this.win = null;
    this.on = {};
    this.wanted = null;
    const mine = (fn) => (e, ...a) => { if (this.win && !this.win.isDestroyed() && e.sender === this.win.webContents) fn(...a); };
    ipcMain.on('mic:audio', mine((b) => this.on.audio(Buffer.from(b.buffer, b.byteOffset, b.byteLength))));
    ipcMain.on('mic:pause', mine(() => this.on.pause()));
    ipcMain.on('mic:level', mine((v, open) => this.on.level(Number(v) || 0, Boolean(open))));
    ipcMain.on('mic:devices', mine((list) => { this.list = list; this.on.devices(list); }));
    ipcMain.on('mic:state', mine((s, code) => this.on.state(s, this.explain(code))));
  }

  explain(code) {
    if (!code) return '';
    let blocked = false;
    try { blocked = ['denied', 'restricted'].includes(systemPreferences.getMediaAccessStatus('microphone')); } catch { /* 지원하지 않는 환경 */ }
    if (blocked || code === 'NotAllowedError') return 'Windows에서 마이크 사용이 막혀 있습니다. Windows 설정 > 개인 정보 > 마이크에서 데스크톱 앱의 마이크 사용을 켜세요.';
    if (code === 'NotFoundError') return '연결된 마이크가 없습니다. 마이크를 연결하면 자동으로 다시 시작합니다.';
    if (code === 'selected-missing') return '선택한 마이크를 찾지 못했습니다. 다시 연결하거나 다른 마이크를 고르세요.';
    if (code === 'NotReadableError') return '마이크를 열지 못했습니다. 다른 프로그램이 마이크를 독점하고 있는지 확인하세요.';
    return `마이크를 시작하지 못했습니다 (${code}). 자동으로 다시 시도합니다.`;
  }

  open() {
    if (this.win && !this.win.isDestroyed()) return this.ready;
    const ses = session.fromPartition('persist:zls-mic');
    ses.setPermissionRequestHandler((_w, perm, cb, d) => cb(perm === 'media' && !(d.mediaTypes || []).includes('video')));
    ses.setPermissionCheckHandler((_w, perm) => perm === 'media');
    this.win = new BrowserWindow({
      show: false, width: 200, height: 100, skipTaskbar: true,
      webPreferences: { preload: path.join(__dirname, 'mic-preload.js'), partition: 'persist:zls-mic', contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false },
    });
    const w = this.win;
    w.webContents.on('render-process-gone', () => {
      if (this.win !== w) return;
      this.close();
      if (this.wanted) { this.on.state('error', '마이크 처리가 중단되어 다시 시작합니다.'); setTimeout(() => this.wanted && this.start(this.wanted), 2000); }
    });
    this.ready = w.loadFile(path.join(__dirname, 'mic.html')).catch(() => {});
    return this.ready;
  }

  cmd(...a) { const w = this.win; this.ready?.then(() => { if (w && !w.isDestroyed()) w.webContents.send('mic:cmd', ...a); }); }
  start(opts) { this.wanted = opts; this.open(); this.cmd('start', opts); }
  configure(opts) { if (this.wanted) this.wanted = { ...this.wanted, ...opts }; if (this.win) this.cmd('configure', opts); }
  // 설정 화면에서 장치 목록을 볼 때만 잠깐 연다 (소리는 받지 않는다)
  devices() { this.open(); this.cmd('devices'); }
  release() { if (!this.wanted) this.close(); }
  stop() { this.wanted = null; this.close(); }
  close() { const w = this.win; this.win = null; if (w && !w.isDestroyed()) w.destroy(); }
}

module.exports = { Mic };
