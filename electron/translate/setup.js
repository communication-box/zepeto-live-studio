// Electron과 번역 모듈을 잇는다: 마이크 창, 화면(IPC) 연결
const path = require('path');
const fs = require('fs');
const { shell } = require('electron');
const { TranslateService } = require('./index');
const { SecretStore } = require('./secret');
const { Mic } = require('./mic');

function setupTranslate({ db, userData, overlayDir, safeStorage, send, engineOptions = global.__zlsTranslateEngineOptions }) {
  const mic = new Mic();
  const service = new TranslateService({ db, secret: new SecretStore(userData, safeStorage), mic, overlayDir, filesDir: path.join(userData, 'subtitles'), engineOptions });
  mic.on = {
    audio: (b) => service.onMicAudio(b), pause: () => service.onMicPause(), state: (s, e) => service.onMicState(s, e),
    level: (db_, open) => send('translate', { type: 'level', db: db_, open }), devices: (list) => send('translate', { type: 'devices', list }),
  };
  service.on('state', (state) => send('translate', { type: 'state', state }));
  let closed = false;

  return {
    service,
    registerIpc(h) {
      h('translate:state', () => service.state());
      h('translate:patch', (p) => service.patch(p));
      h('translate:setKey', (k) => service.setKey(k));
      h('translate:clearKey', () => service.clearKey());
      h('translate:devices', () => { mic.devices(); return true; });
      h('translate:leave', () => { mic.release(); return true; }); // 설정 화면을 벗어남
      h('translate:retry', (id, lang) => service.retry(id, lang));
      h('translate:restart', () => service.restart());
      h('translate:test', (t) => service.testText(t));
      h('translate:openFolder', () => { fs.mkdirSync(service.filesDir, { recursive: true }); return shell.openPath(service.filesDir); });
      h('translate:micSettings', () => shell.openExternal('ms-settings:privacy-microphone'));
    },
    close() { if (closed) return; closed = true; service.shutdown(); },
  };
}

module.exports = { setupTranslate };
