// 프로그램 안의 제페토 라이브 창에서 실행되는 preload.
// 제페토 페이지와는 분리된 공간(contextIsolation)에서 실행되며, 페이지에 아무 기능도 노출하지 않는다.
const { ipcRenderer, webFrame } = require('electron');
const { createZepetoCollector } = require('./zepeto-collector');

let collector = null;

// 후원 줄에 상품 사진이 없으면, 그 순간 라이브 창의 선물 목록에서 이름으로 찾아 붙인다 (오래 걸리면 그냥 보낸다)
async function sendEvent(event) {
  const p = event.payload;
  if (event.eventType === 'DONATION' && p.item && !p.itemImage) {
    const items = await Promise.race([readCatalog(), new Promise((r) => setTimeout(r, 700, null))]);
    const hit = items && items.find((i) => i.name === p.item && i.image);
    if (hit) event = { ...event, payload: { ...p, itemImage: hit.image } };
  }
  ipcRenderer.send('zw:event', event);
}

async function start() {
  const rules = await ipcRenderer.invoke('zw:rules');
  if (!rules) return;
  collector = createZepetoCollector({
    rules,
    emit: sendEvent,
    status: (s) => ipcRenderer.send('zw:status', s),
  });
}

ipcRenderer.on('zw:rules', (_e, rules) => collector && rules && collector.setRules(rules));

if (document.readyState === 'loading') window.addEventListener('DOMContentLoaded', start);
else start();

// 현재 라이브 선물 목록(이름·사진 주소) 읽기: 제페토 페이지가 채팅 목록에 넘기는 선물 목록 데이터를 읽기만 한다.
// 페이지 구조가 바뀌어 못 읽으면 조용히 넘어간다 (선물은 받을 때 자동으로 추가되므로 기능에는 영향 없음).
const CATALOG_JS = `(() => {
  try {
    const rows = document.querySelectorAll('.VirtualList__RowItemWrapper > [data-index]');
    for (const r of rows) {
      const k = Object.keys(r).find((x) => x.startsWith('__reactFiber$'));
      if (!k) continue;
      const q = [[r[k].child, 0]];
      while (q.length) {
        const [f, d] = q.shift();
        if (!f || d > 8) continue;
        const items = f.memoizedProps && f.memoizedProps.liveItems;
        if (items && typeof items === 'object') return Object.values(items).map((i) => ({ id: String(i.id || ''), name: String(i.name || ''), image: String(i.thumbnail || '') })).filter((i) => i.name);
        q.push([f.child, d + 1]); q.push([f.sibling, d]);
      }
    }
  } catch (e) {}
  return null;
})()`;
let catalogDone = false;
async function readCatalog() {
  try {
    const items = await webFrame.executeJavaScript(CATALOG_JS);
    if (Array.isArray(items) && items.length) { catalogDone = true; ipcRenderer.send('zw:status', { type: 'catalog', items: items.slice(0, 300) }); return items; }
  } catch (e) { /* 무시 */ }
  return null;
}
// 방송 화면이 그려진 뒤 30초마다 시도, 한 번 읽으면 10분마다 새 선물 확인
let catalogTick = 0;
setInterval(() => { catalogTick++; if (!catalogDone || catalogTick % 20 === 0) readCatalog(); }, 30000);
setTimeout(readCatalog, 8000);
