const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  getConfig: () => ipcRenderer.invoke('config:get'),
  setConfig: patch => ipcRenderer.invoke('config:set', patch),
  getSessions: () => ipcRenderer.invoke('sessions:get'),
  listPets: () => ipcRenderer.invoke('pets:list'),
  openPetsDir: () => ipcRenderer.invoke('pets:open-dir'),
  onSessions: cb => ipcRenderer.on('sessions:update', (_e, snap) => cb(snap)),
  onDone: cb => ipcRenderer.on('sessions:done', (_e, done) => cb(done)),
  expand: expanded => ipcRenderer.send('window:expand', expanded),
  quit: () => ipcRenderer.send('app:quit')
});
