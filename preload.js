const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  getConfig: () => ipcRenderer.invoke('config:get'),
  setConfig: patch => ipcRenderer.invoke('config:set', patch),
  getSessions: () => ipcRenderer.invoke('sessions:get'),
  onSessions: cb => ipcRenderer.on('sessions:update', (_e, snap) => cb(snap)),
  onDone: cb => ipcRenderer.on('sessions:done', (_e, done) => cb(done)),
  onCpu: cb => ipcRenderer.on('cpu:update', (_e, load) => cb(load)),
  listPets: () => ipcRenderer.invoke('pets:list'),
  petData: id => ipcRenderer.invoke('pets:data', id),
  openPetsDir: () => ipcRenderer.invoke('pets:open-dir'),
  listApps: () => ipcRenderer.invoke('apps:list'),
  focusApp: name => ipcRenderer.send('apps:focus', name),
  setInteractive: v => ipcRenderer.send('mouse:interactive', v),
  dragAt: (x, y) => ipcRenderer.send('drag:at', { x, y }),
  onDisplayJump: cb => ipcRenderer.on('display:jumped', (_e, p) => cb(p)),
  notify: (title, body) => ipcRenderer.send('notify', { title, body }),
  quit: () => ipcRenderer.send('app:quit')
});
