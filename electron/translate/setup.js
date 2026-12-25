// Electron과 번역 모듈을 잇는다: 마이크 창, 화면(IPC) 연결
const path = require('path');
const fs = require('fs');
const { shell, clipboard } = require('electron');
const { TranslateService } = require('./index');
const { SecretStore } = require('./secret');
const { Mic } = require('./mic');

function setupTranslate({ db, userData, overlayDir, safeStorage, send, sendChat, focus = () => {}, engineOptions = global.__zlsTranslateEngineOptions }) {
  const mic = new Mic();
  const service = new TranslateService({ db, secret: new SecretStore(userData, safeStorage), mic, overlayDir, filesDir: path.join(userData, 'subtitles'), engineOptions, sendChat,
    keyTools: { read: () => clipboard.readText(), clear: () => clipboard.clear(), open: () => shell.openExternal('https://aistudio.google.com/apikey'), onFound: focus },
  });
  mic.on = {
    audio: (b) => service.onMicAudio(b), pause: () => service.onMicPause(), state: (s, e) => service.onMicState(s, e),
    level: (db_, open) => send('translate', { type: 'level', db: db_, open }), devices: (list) => send('translate', { type: 'devices', list }),
  };
  service.on('state', (state) => send('translate', { type: 'state', state }));
  let closed = false;

  return {
    service,
    // 이벤트 엔진에 붙는 독립 모듈. 여기서 난 오류는 다른 모듈로 번지지 않는다
    watchChat(studio) {
      studio.engine.use('foreignComments', ({ event: e, isTest, filtered }) => {
        if (e.eventType !== 'CHAT_MESSAGE' || isTest || filtered || studio.isMe(e.payload)) return; // 내가 보낸 답변은 해석하지 않는다
        service.onComment({ nickname: e.payload.nickname, text: e.payload.message });
      });
    },
    registerIpc(h) {
      h('comments:test', (t) => service.testComment(t));
      h('comments:retry', (id) => service.comments.retry(id));
      h('comments:dismiss', (id) => service.comments.dismiss(id));
      h('comments:clear', () => service.comments.clear());
      h('comments:translate', (id, t) => service.comments.translateReply(id, t));
      h('comments:send', (id, t) => service.comments.send(id, t));
      h('translate:state', () => service.state());
      h('translate:patch', (p) => service.patch(p));
      h('translate:setKey', (k) => service.setKey(k));
      h('translate:keyStart', (use) => { service.keyFlow.start(use); return true; });
      h('translate:keyAccept', () => service.acceptKey());
      h('translate:keyCancel', () => { service.keyFlow.stop(); return true; });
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
