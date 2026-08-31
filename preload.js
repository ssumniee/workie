const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  getConfig: () => ipcRenderer.invoke('config:get'),
  setConfig: patch => ipcRenderer.invoke('config:set', patch),
  getSessions: () => ipcRenderer.invoke('sessions:get'),
  onSessions: cb => ipcRenderer.on('sessions:update', (_e, snap) => cb(snap)),
  onDone: cb => ipcRenderer.on('sessions:done', (_e, done) => cb(done)),
  onCpu: cb => ipcRenderer.on('cpu:update', (_e, load) => cb(load)),
  onActivity: cb => ipcRenderer.on('activity:update', (_e, data) => cb(data)),
  listCalendars: () => ipcRenderer.invoke('calendar:list'),
  getCalendar: () => ipcRenderer.invoke('calendar:get'),
  refreshCalendar: () => ipcRenderer.send('calendar:refresh'),
  onCalendar: cb => ipcRenderer.on('calendar:update', (_e, data) => cb(data)),
  listPets: () => ipcRenderer.invoke('pets:list'),
  petData: id => ipcRenderer.invoke('pets:data', id),
  openPetsDir: () => ipcRenderer.invoke('pets:open-dir'),
  listTargets: () => ipcRenderer.invoke('targets:list'),
  focusTarget: fav => ipcRenderer.send('targets:focus', fav),
  setInteractive: v => ipcRenderer.send('mouse:interactive', v),
  sendHitRegions: regions => ipcRenderer.send('hit:regions', regions),
  dragAt: (x, y) => ipcRenderer.send('drag:at', { x, y }),
  onDisplayJump: cb => ipcRenderer.on('display:jumped', (_e, p) => cb(p)),
  onRecenter: cb => ipcRenderer.on('pet:recenter', (_e, p) => cb(p)),
  notify: (type, title, body) => ipcRenderer.send('notify', { type, title, body }),
  getAutostart: () => ipcRenderer.invoke('autostart:get'),
  setAutostart: on => ipcRenderer.send('autostart:set', on),
  quit: () => ipcRenderer.send('app:quit')
});
