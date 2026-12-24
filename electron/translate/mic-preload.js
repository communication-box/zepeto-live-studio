const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('mic', {
  on: (fn) => ipcRenderer.on('mic:cmd', (_e, cmd, arg) => fn(cmd, arg)),
  audio: (buf) => ipcRenderer.send('mic:audio', new Uint8Array(buf)),
  pause: () => ipcRenderer.send('mic:pause'),
  level: (v, open) => ipcRenderer.send('mic:level', v, open),
  devices: (list) => ipcRenderer.send('mic:devices', list),
  state: (s, code) => ipcRenderer.send('mic:state', s, code || ''),
});
