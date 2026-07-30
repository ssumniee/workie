const { app, BrowserWindow, ipcMain, Tray, Menu, nativeImage, screen, Notification, shell } = require('electron');
const { pathToFileURL } = require('url');
const path = require('path');
const os = require('os');
const fs = require('fs');
const { SessionTracker } = require('./sessions');

const COLLAPSED = { w: 230, h: 270 };
const EXPANDED = { w: 340, h: 560 };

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
  const { width, height } = screen.getPrimaryDisplay().workAreaSize;
  win = new BrowserWindow({
    width: COLLAPSED.w,
    height: COLLAPSED.h,
    x: width - COLLAPSED.w - 24,
    y: height - COLLAPSED.h - 24,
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

// ---------- tracker ----------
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

// ---------- Codex 호환 펫 스캔 ----------
// 펫 = <폴더>/pet.json + spritesheet.webp(png)  (Codex 커뮤니티 표준 포맷)
function petsDirs() {
  return [
    path.join(os.homedir(), '.codex', 'pets'),              // Codex가 쓰는 위치 (petdex 등에서 설치한 펫)
    path.join(app.getPath('userData'), 'pets')              // 이 앱 전용 위치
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
      const manifestPath = path.join(petDir, 'pet.json');
      let manifest = {};
      try { manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')); } catch { /* manifest 없어도 시트만으로 허용 */ }
      let sheet = manifest.spritesheetPath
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

ipcMain.handle('pets:list', () => scanPets());
ipcMain.handle('pets:open-dir', () => {
  const dir = petsDirs()[1];
  fs.mkdirSync(dir, { recursive: true });
  return shell.openPath(dir);
});

// ---------- IPC ----------
ipcMain.handle('config:get', () => ({ ...readConfig(), roots: getRoots() }));
ipcMain.handle('config:set', (_e, patch) => {
  const next = writeConfig(patch);
  if (patch.roots) tracker.setRoots(getRoots());
  return { ...next, roots: getRoots() };
});
ipcMain.handle('sessions:get', () => tracker.snapshot());
ipcMain.on('window:expand', (_e, expanded) => {
  if (!win) return;
  const [x, y] = win.getPosition();
  const size = expanded ? EXPANDED : COLLAPSED;
  const cur = win.getSize();
  win.setBounds({ x, y: y + (cur[1] - size.h), width: size.w, height: size.h });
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
