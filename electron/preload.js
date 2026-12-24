// 렌더러에 안전하게 노출하는 API (Node 기능 직접 노출 없음)
const { contextBridge, ipcRenderer } = require('electron');

const listeners = ['status', 'settings', 'event', 'overlayEvent', 'moduleError', 'update', 'pickResult', 'notice', 'autoChat', 'translate'];

contextBridge.exposeInMainWorld('zls', {
  call: async (name, ...args) => {
    const r = await ipcRenderer.invoke(name, ...args);
    if (!r.ok) throw new Error(r.error);
    return r.data;
  },
  on: (channel, fn) => {
    if (!listeners.includes(channel)) return () => {};
    const h = (_e, data) => fn(data);
    ipcRenderer.on(channel, h);
    return () => ipcRenderer.removeListener(channel, h);
  },
});
