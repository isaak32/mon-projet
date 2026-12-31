const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('jarvis', {
  config: () => ipcRenderer.invoke('config'),
  jour: () => ipcRenderer.invoke('jour'),
  activer: id => ipcRenderer.invoke('activer', id),
  onMessage: fn => ipcRenderer.on('message', (e, text) => fn(text)),
  onVoice: fn => ipcRenderer.on('voix', (e, on) => fn(on)),
  onFocus: fn => ipcRenderer.on('focus', (e, end) => fn(end))
});
