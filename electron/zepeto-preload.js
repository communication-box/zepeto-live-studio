// 프로그램 안의 제페토 라이브 창에서 실행되는 preload.
// 제페토 페이지와는 분리된 공간(contextIsolation)에서 실행되며, 페이지에 아무 기능도 노출하지 않는다.
const { ipcRenderer } = require('electron');
const { createZepetoCollector } = require('./zepeto-collector');

let collector = null;

async function start() {
  const rules = await ipcRenderer.invoke('zw:rules');
  if (!rules) return;
  collector = createZepetoCollector({
    rules,
    emit: (event) => ipcRenderer.send('zw:event', event),
    status: (s) => ipcRenderer.send('zw:status', s),
  });
}

ipcRenderer.on('zw:rules', (_e, rules) => collector && rules && collector.setRules(rules));

if (document.readyState === 'loading') window.addEventListener('DOMContentLoaded', start);
else start();
