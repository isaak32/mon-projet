const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('jarvis', {
  config: () => ipcRenderer.invoke('config'),
  jour: () => ipcRenderer.invoke('jour'),
  activer: id => ipcRenderer.invoke('activer', id),
  applis: () => ipcRenderer.invoke('applis'),
  ouvrir: app => ipcRenderer.invoke('ouvrir', app),
  icone: app => ipcRenderer.invoke('icone', app),
  onApplis: fn => ipcRenderer.on('applis', (e, pas) => fn(pas)),
  lever: () => ipcRenderer.send('lever'),
  onVisible: fn => ipcRenderer.on('visible', (e, on) => fn(on)),
  audio: samples => ipcRenderer.send('audio', samples),
  fini: id => ipcRenderer.send('fini', id),
  onParole: fn => ipcRenderer.on('parole', (e, m) => fn(m)),
  onTaire: fn => ipcRenderer.on('taire', () => fn()),
  onEcoute: fn => ipcRenderer.on('ecoute', (e, s) => fn(s)),
  onResultat: fn => ipcRenderer.on('resultat', (e, r) => fn(r)),
  onMessage: fn => ipcRenderer.on('message', (e, text) => fn(text)),
  onVoice: fn => ipcRenderer.on('voix', (e, on) => fn(on)),
  onFocus: fn => ipcRenderer.on('focus', (e, end) => fn(end))
});
