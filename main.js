const { app, BrowserWindow, ipcMain, Tray, Menu, nativeImage, screen, Notification, shell } = require('electron');
const { pathToFileURL } = require('url');
const { execFile } = require('child_process');
const path = require('path');
const os = require('os');
const fs = require('fs');
const { SessionTracker } = require('./sessions');

// 창은 작업 영역 전체를 덮는 투명 클릭 통과 레이어 — 펫을 화면 어디로든 옮길 수 있다

const DEFAULT_ROOTS = [
  path.join(os.homedir(), '.claude', 'projects'),
  path.join(os.homedir(), '.codex', 'sessions')
];

let win = null;
let tray = null;
let tracker = null;

// ---------- config ----------
const configPath = () => path.join(app.getPath('userData'), 'config.json');
function readConfig() {
  try { return JSON.parse(fs.readFileSync(configPath(), 'utf8')); } catch { return {}; }
}
function writeConfig(patch) {
  const next = { ...readConfig(), ...patch };
  fs.writeFileSync(configPath(), JSON.stringify(next, null, 2));
  return next;
}
function getRoots() {
  const cfg = readConfig();
  return Array.isArray(cfg.roots) && cfg.roots.length ? cfg.roots : DEFAULT_ROOTS;
}

// ---------- window / tray ----------
function createWindow() {
  const wa = screen.getPrimaryDisplay().workArea;
  win = new BrowserWindow({
    width: wa.width,
    height: wa.height,
    x: wa.x,
    y: wa.y,
    transparent: true,
    frame: false,
    resizable: false,
    hasShadow: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true
    }
  });
  win.setAlwaysOnTop(true, 'screen-saver');
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  // 기본은 클릭 통과 — 펫/패널 위에서만 렌더러가 해제 요청
  win.setIgnoreMouseEvents(true, { forward: true });
  win.loadFile('index.html');
}

function createTray() {
  tray = new Tray(nativeImage.createEmpty());
  tray.setTitle('🐾');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: '펫 보이기/숨기기', click: () => (win.isVisible() ? win.hide() : win.show()) },
    { type: 'separator' },
    { label: '종료', click: () => app.quit() }
  ]));
}

// ---------- 세션 트래커 ----------
function startTracker() {
  tracker = new SessionTracker();
  tracker.setRoots(getRoots());
  const push = () => win && !win.isDestroyed() && win.webContents.send('sessions:update', tracker.snapshot());
  tracker.on('update', push);
  tracker.on('done', done => {
    if (readConfig().notify !== false) {
      new Notification({
        title: '답변 도착 🔔',
        body: `${done.label} — ${Math.round(done.durationMs / 1000)}초 작업 완료`
      }).show();
    }
    if (win && !win.isDestroyed()) win.webContents.send('sessions:done', done);
  });
}

// ---------- Codex 호환 펫 ----------
function petsDirs() {
  return [
    path.join(os.homedir(), '.codex', 'pets'),
    path.join(app.getPath('userData'), 'pets')
  ];
}

function scanPets() {
  const pets = [];
  for (const dir of petsDirs()) {
    let entries = [];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { continue; }
    for (const e of entries) {
      if (!e.isDirectory()) continue;
      const petDir = path.join(dir, e.name);
      let manifest = {};
      try { manifest = JSON.parse(fs.readFileSync(path.join(petDir, 'pet.json'), 'utf8')); } catch { }
      const sheet = manifest.spritesheetPath
        ? path.resolve(petDir, manifest.spritesheetPath)
        : ['spritesheet.webp', 'spritesheet.png'].map(f => path.join(petDir, f)).find(f => fs.existsSync(f));
      if (!sheet || !fs.existsSync(sheet)) continue;
      pets.push({
        id: manifest.id || e.name,
        displayName: manifest.displayName || e.name,
        description: manifest.description || '',
        sheetUrl: pathToFileURL(sheet).href
      });
    }
  }
  return pets;
}

// ---------- 실행 중인 앱 (CPU 기준) ----------
function listApps() {
  return new Promise(resolve => {
    execFile('ps', ['-Ao', 'pcpu=,comm='], (err, stdout) => {
      if (err) return resolve([]);
      const agg = new Map();
      for (const line of stdout.split('\n')) {
        const m = line.match(/^\s*([\d.]+)\s+(.+)$/);
        if (!m) continue;
        const cpu = parseFloat(m[1]);
        const appMatch = m[2].match(/([^/]+)\.app\//); // .app 번들 프로세스만
        if (!appMatch) continue;
        const name = appMatch[1];
        if (name === 'Electron' || name === 'work-pet') continue;
        agg.set(name, (agg.get(name) || 0) + cpu);
      }
      const apps = [...agg.entries()]
        .map(([name, cpu]) => ({ name, cpu: Math.round(cpu * 10) / 10 }))
        .sort((a, b) => b.cpu - a.cpu)
        .slice(0, 6);
      resolve(apps);
    });
  });
}

function focusApp(name) {
  const safe = String(name).replace(/["\\]/g, '');
  execFile('osascript', ['-e', `tell application "${safe}" to activate`], () => { });
}

// ---------- IPC ----------
ipcMain.handle('config:get', () => ({ ...readConfig(), roots: getRoots() }));
ipcMain.handle('config:set', (_e, patch) => {
  const next = writeConfig(patch);
  if (patch.roots) tracker.setRoots(getRoots());
  return { ...next, roots: getRoots() };
});
ipcMain.handle('sessions:get', () => tracker.snapshot());
ipcMain.handle('pets:list', () => scanPets());
ipcMain.handle('pets:open-dir', () => {
  const dir = petsDirs()[1];
  fs.mkdirSync(dir, { recursive: true });
  return shell.openPath(dir);
});
ipcMain.handle('apps:list', () => listApps());
ipcMain.on('apps:focus', (_e, name) => focusApp(name));
ipcMain.on('mouse:interactive', (_e, interactive) => {
  if (!win) return;
  if (interactive) win.setIgnoreMouseEvents(false);
  else win.setIgnoreMouseEvents(true, { forward: true });
});
ipcMain.on('notify', (_e, { title, body }) => {
  if (readConfig().notify !== false) new Notification({ title, body }).show();
});
ipcMain.on('app:quit', () => app.quit());

app.whenReady().then(() => {
  if (process.platform === 'darwin' && app.dock) app.dock.hide();
  createWindow();
  createTray();
  startTracker();
  win.webContents.on('did-finish-load', () =>
    win.webContents.send('sessions:update', tracker.snapshot()));
});

app.on('window-all-closed', () => app.quit());
app.on('quit', () => tracker && tracker.dispose());
